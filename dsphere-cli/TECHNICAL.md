# DSphere CLI Technical Reference

This document describes the current `dsphere-cli` codebase in this repository. It focuses on the live command surface, runtime architecture, scheduler, memory/telemetry hooks, the active automation pipelines, the end-to-end browser automation workflow, and forward-looking efficiency improvements.

User setup and everyday usage live in [README.md](./README.md). Browser-extension internals live in [src/agent/browser-extension/TECHNICAL.md](./src/agent/browser-extension/TECHNICAL.md).

## 1. Package Overview


| Item                 | Current implementation                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Runtime              | Node.js `>=20`, ESM package (`"type": "module"`)                                                                 |
| CLI entry            | `src/cli.js` (`package.json` -> `bin.dsphere`)                                                                   |
| Primary transports   | WebSocket RPC to `/ws/dsphere-cli`; HTTP bridge endpoints for browser-extension and crawl-html flows             |
| Config bootstrap     | `dotenv.config()` in `src/config.js`, then best-effort remote sync from Technical Center via `runner.config.get` |
| Local state          | `.dsphere-session.json`, `.runner-workspace/`, local memory cache, automation archives                           |
| Direct dependencies  | `ws`, `cheerio`, `jsdom`, `jszip`, OpenTelemetry packages                                                        |
| QA execution runtime | `ExecutionService` executes leased QA job scripts as standalone Node.js processes in per-run workspaces          |


Notes:

- The npm package includes `src/` plus build/install scripts, but excludes `src/agent/browser-extension/` and test files via `package.json.files`.
- The CLI still contains browser-extension orchestration code even though the extension source is excluded from the published package.

## 2. Source Map

```text
dsphere-cli/
  src/
    agent/
      navigator/           # Plan-Execute-Verify browser navigator
        navigatorEngine.js  # core PEV loop, route cache, crawl-html integration
        navigatorPlanner.js # WS RPC wrappers for plan/verify calls
        navigatorOsActions.js # OS-level fallbacks (file upload, pyautogui)
        navigatorLogPrinter.js
        navigationRouteCache.js # on-disk + server-synced route cache
      browser-extension/   # Chrome extension source (excluded from npm publish)
      browser/             # legacy browser automation hooks
      computer/            # OS-level automation (Python/pyautogui path)
      dom-compiler/        # HTML → structured markdown for LLMs
      extractor/           # model scripts, sandbox, quality gate, code-agent memory
      filesystem/          # file tool runtime
      terminal/            # terminal tool runtime
      codeAgentOps/        # coding-agent integrations
    agentDoorkeeper/       # DoorKeeper-aware WS invocation helpers
    automation/
      executor/            # shared orchestration layer (JobExecutor, bridge, crawl)
      pipeline/            # structured NL pipeline (intent → plan → subprocess → checkpoint)
        intentDetector.js   # structured intent analysis from user message
        commandPlanner.js   # fast-path, extension-bridge, and fallback plan builders
        subprocessRunner.js # child dsphere process spawner
        checkpointEngine.js # file-backed multi-step resume
        planSchema.js       # typed intent/plan/result structs
        summaryFormatter.js # result envelopes and human-readable summaries
      orchestration/       # coding-agent interrupt paths
      prompt/              # prompt builders for terminal, filesystem, browser, coding-agent
      taskClassifier.js    # automation profile / route classification
      taskWorkspacePaths.js
    commands/
      commandRegistry.js   # flat command entries + namespace resolver
      commandHandlers.js   # factory wiring
      shared/flags.js
      ui/console.js, processCleanup.js
      modules/
        browser/
          adaptiveBrowserLoop.js  # iterative bridge + planner + extraction loop
          browserExtensionCommand.js
          bridgeClientHelpers.js
          crawlHtmlBridgeWorkflow.js
        navigatorCommand.js
        naturalLanguageCommand.js  # main NL controller (cmdMessage)
        naturalLanguageCommand.helpers.js  # intent heuristics
        crawlCommand.js, crawlHtmlCommand.js
        extractorCommand.js
        schedulerCommand.js  # scheduler diagnostics
        syncCacheCommand.js
        codePlannerRelay.js
        unknownCommandPlan.js
        ...                  # auth, daemon, rdtask, manual, computer, file, terminal, etc.
    memory/
      localMemoryStore.js          # journal/ack file I/O, envelope append
      memorySchema.js              # categories, caller types, validation
      interactionRecorder.js       # start/finish/sub-interaction recording + sync
      memorySyncClient.js          # batch upload of unsynced envelopes to server
      memorySyncProgress.js        # optional stderr progress
      memoryRetrievalClient.js     # server hint queries (runner.cli.memory.hints)
      memoryCacheSync.js           # bidirectional cache sync (routes, extractors, skills)
      browserExtensionTaskArchive.js  # compile/archive task manifests for upload
      automationScreenshotSync.js  # upload step screenshots for TC preview
      automationSessionId.js       # stable session id via env
      skillMemoryBridge.js         # skill memory hints under memory-skill/
      taskReplay.js                # read replay manifest / build replay plan from stored events
    telemetry/             # optional OpenTelemetry bootstrap + spans
    main.js                # desktop runner controller
    jobPoller.js           # scheduler / worker loop
    executionService.js    # QA run execution
    artifactUploader.js    # chunked artifact upload
    apiClient.js           # WS RPC facade
    wsClient.js            # raw request/response socket client
    config.js              # local + remote runtime config
```

## 3. Entry and Routing

### 3.1 `src/cli.js`

Startup is:

1. Parse raw argv and decide whether output is machine-readable (`--json`, `--progress-json`).
2. Install timestamped `console.*` prefixes for normal human-readable output.
3. Best-effort sync remote runner config with `syncConfigFromServer()`.
4. Bootstrap OpenTelemetry if enabled.
5. Start background memory-cache push/pull sync.
6. Record interaction start/end through `memory/interactionRecorder.js`.
7. Route the request to help, implicit natural-language handling, a registered command handler, or the unknown-command planner.

### 3.2 Special routing rules

The CLI has two different entry styles:

- Registered commands from `commands/commandRegistry.js`
- Special-cased natural-language routing handled directly in `src/cli.js`

Important detail: `message` is effectively a virtual entrypoint, not a registered command. `cmdMessage` lives in `commands/modules/naturalLanguageCommand.js`, but `commandRegistry.js` does not register a `message` entry. Today, natural-language execution is reached by:

- `dsphere --message "..."` or `dsphere --text "..."`
- bare quoted text
- implicit natural-language input from some integrations
- the runner's in-process relay path

When updating help or docs, treat `message` as a CLI behavior, not as a normal registry-backed command.

### 3.3 High-level routing flow

```mermaid
flowchart TD
    A["src/cli.js"] --> B{"help-like?"}
    B -->|yes| H["cmdHelp()"]
    B -->|no| C["sync config + telemetry + memory sync"]
    C --> D{"implicit NL input?"}
    D -->|yes| M["cmdMessage()"]
    D -->|no| E{"registered command?"}
    E -->|yes| R["registry handler"]
    E -->|no, command empty| S["default start handler"]
    E -->|no, command present| U["unknown command planner"]
```



## 4. Current Command Surface

### 4.1 Registered commands

`commands/commandRegistry.js` merges six groups (general, auth, daemon, rdtask, manual, tools):


| Group          | Commands (aliases in parentheses)                                                                                                                                                                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| General        | `help` (`--help`, `-h`), `config`, `ai-models` (`models`, `ai:models`), `setup` (`install`, `bootstrap`), `doctor` (`check`, `verify`), `internal` (`app-assistant`, `assistant:internal`), `code-plan` (`codeplan`, `code:plan`)                                                                                                           |
| Authentication | `signin`, `signout`, `whoami`                                                                                                                                                                                                                                                                                                               |
| Daemon         | `start`, hidden `start:foreground`, `stop`, `pid`, `status`                                                                                                                                                                                                                                                                                 |
| RDTASK         | `rdtask:list` (`rdtask:ls`), `rdtask:create` (`rdtask:new`), `rdtask:claim` (`rdtask:start`), `rdtask:move`, `rdtask:delete` (`rdtask:rm`), `rdtask:update`, `rdtask:prompt`, `rdtask:cursor` (`rdtask:start:cursor`)                                                                                                                       |
| Product Manual | `manual:init`, `manual:queue`, `manual:status`, `manual:upload`                                                                                                                                                                                                                                                                             |
| Tools          | `browser-extension`, `coding-agent`, `computer`, `file` (`filesystem`, `fs`), `terminal`, `dom:rerender`, `html:compile`, `scan-rules`, `archives`, `archive`, `memory:health`, `automation-tasks:sync`, `extractor`, `navigate` (`nav`, `navigator`), `crawl`, `crawl-html` (alias), `multi-page-crawl` (alias), `sync-cache`, `scheduler` |


Aliases are registered on the same map in each command entry.

### 4.2 Namespace shortcuts

`COMMAND_NAMESPACES` in the registry maps multi-word prefixes to flat command names:


| Namespace | Example                 | Resolves to         |
| --------- | ----------------------- | ------------------- |
| `runner`  | `dsphere runner start`  | `start`             |
| `task`    | `dsphere task list`     | `rdtask:list`       |
| `web`     | `dsphere web navigate`  | `navigate`          |
| `agent`   | `dsphere agent message` | `message` (virtual) |


### 4.3 Commands that no longer exist as top-level tools

Older documentation referenced a top-level `browser` command. The current registry does not expose one. The active browser-facing entrypoints are:

- `browser-extension`
- `navigate`
- `crawl`
- `computer browser ...` for OS-level browser control

## 5. Configuration, Session, and Workspace

### 5.1 Local config

`src/config.js` is the central runtime config module.

- Loads `.env` with `dotenv`
- Defaults `RUNNER_SERVER_URL` to `http://127.0.0.1:8443`
- Derives `workspaceDir` and `logDir`
- Tracks scheduler weights/limits, request timeouts, memory/telemetry flags, and feature toggles

Config groups:


| Group                      | Keys (representative)                                                                                                                                                                                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Core / paths               | `serverUrl`, `workspaceDir`, `logDir`, `runnerVersion`                                                                                                                                                                                                                                                 |
| Intervals / timeouts       | `pollIntervalMs`, `heartbeatIntervalMs`, `requestTimeoutMs`, `execTimeoutMs`, `automationTimeoutMs`                                                                                                                                                                                                    |
| Runtime booleans           | `keepRunWorkspace`, `verbose`, `headless`, `printAiConversation`                                                                                                                                                                                                                                       |
| Scheduler                  | `schedulerMaxConcurrentGlobal`, per-channel limits, dynamic concurrency, priority scheduling, credit policy, task-type caps, worker pool, channel weights                                                                                                                                              |
| Navigator efficiency flags | 15 boolean toggles controlling adaptive settle, tiered verify, parallel capture, merged plan+verify, incremental DOM, plan cache, persistent bridge, smart DOM pruning, action lookahead, extension queue, route prefetch, speculative plan, model routing, streaming plan, browser navigate fast path |
| Other CLI flags            | `inProcessCommandChainEnabled`, `commandChainCheckpointEnabled`, `isolatedExtractorEnabled`                                                                                                                                                                                                            |
| Observability              | `otelEnabled`, `otelExporter`, `otelOtlpEndpoint`                                                                                                                                                                                                                                                      |
| Upload limits              | `uploadChunkSizeBytes`, `maxArtifactUploadBytes`                                                                                                                                                                                                                                                       |


All settings are configurable from the Technical Center UI (DSphere CLI > DSPhereCLI Configuration) and persisted server-side via `sanitizeRunnerSettings` in `dspherecli.runner.service.js`.

### 5.2 Remote config sync

`src/runnerConfigSync.js` and `main.js` both pull `runner.config.get` over WebSocket.

Remote config can update:

- `jobFolderPath`
- `workspaceDir` / `logDir` (indirectly through `jobFolderPath`)
- `userRole`
- runner settings: scheduler limits/weights, navigator efficiency flags, OTel config, upload limits, timeouts, verbosity, and other automation settings

`applyRemoteRunnerSettings()` in `config.js` applies the server-provided settings object to the local `config` singleton, using type-safe coercion (`toBool`, `toInt`, `sanitizeString`).

### 5.3 Session

`src/sessionStore.js` persists local sign-in state in `.dsphere-session.json`.

The session is used by:

- daemon startup validation
- bridge HTTP auth headers
- internal assistant and planner calls
- memory envelopes when `userId` is missing in the initial payload

### 5.4 Workspace layout

By default, work is stored under `dsphere-cli/.runner-workspace/`. Once the server provides a `jobFolderPath`, the runtime switches to:

```text
<jobFolderPath>/.runner-workspace/
```

That directory is the anchor for logs, QA runs, automation archives, extraction outputs, task-progress snapshots, and local memory.

## 6. Transport Layer

### 6.1 WebSocket RPC

`src/wsClient.js` provides a simple request/response client:

- connects to `ws(s)://<host>/ws/dsphere-cli`
- sends `{ id, action, payload }`
- resolves matching `{ id, ok, data | error }`
- keeps one socket open until idle timeout

`src/apiClient.js` is a thin typed facade over that transport. Current actions include:

- runner heartbeat / config / local projects
- manual jobs
- web CLI relay jobs
- rule scan jobs
- QA run completion / artifacts
- CLI memory RPCs
- chunked file upload RPCs
- `runner.cli.crawl-html.awaitPage` — push-based page capture notification (see §11.6)
- `runner.cli.bridge.executeAction` — direct bridge action execution with `tabUrl` targeting

### 6.2 Bridge transport

Browser-facing automation supports two execution paths:

- **WS (preferred):** `runner.cli.bridge.executeAction` sends the action + `tabUrl` directly over the existing WebSocket. Used when the WS client is available (e.g., `navigatorCommand.js` passes `ws` into `createBridgeActionClient`).
- **HTTP (fallback):** POST task creation + polling for result. Used when no WS is available or when the WS path fails.

Both paths propagate `tabUrl` so the server can thread it into `createTaskSession` and the extension's `ensureTaskTab` can target the correct browser tab.

Additional HTTP-only flows:

- crawl-html session management (create, pages, stop)
- bridge screenshot requests
- automation archive uploads

Auth headers are assembled from the local session and localhost is normalized to `127.0.0.1` when needed.

## 7. Desktop Runner

`src/main.js` exposes `createDesktopRunnerController()`.

Startup responsibilities:

- create `${workspaceDir}/.runner.lock.json`
- tee console output into `logs/runner-<timestamp>-<pid>.log`
- instantiate `ApiClient`, `HeartbeatService`, `ExecutionService`, `ArtifactUploader`, `JobPoller`
- sync remote config and rebuild the local `RdtaskQueue` when config changes
- scan for pending command-chain checkpoints and task-progress files

Shutdown responsibilities:

- stop the poller
- stop heartbeat timer
- send an offline heartbeat best-effort
- release the lock file
- close file logging

## 8. Scheduler and Queues

`src/jobPoller.js` is the active scheduler. It is not a single FIFO loop.

### 8.1 Channels


| Channel        | Priority Tier | Purpose                                            |
| -------------- | ------------- | -------------------------------------------------- |
| `webCliRelay`  | HIGH          | execute web-originated CLI relay jobs in-process   |
| `manual`       | MEDIUM        | product-manual queue                               |
| `ruleScan`     | MEDIUM        | local rule scan jobs                               |
| `rdtask`       | MEDIUM        | filesystem-backed local R&D queue                  |
| `skillInstall` | MEDIUM        | install skill packages to disk                     |
| `qaRun`        | LOW           | leased QA runs executed through `ExecutionService` |


### 8.2 Scheduling policy

The poller supports three layers of policy from `config.js`, selectable via feature flags:

**Layer 1 — Weighted round-robin** (default): Each channel has a `schedulerWeight`* config key. `buildChannelSchedule()` expands channel names proportionally to produce a cycled dispatch order.

**Layer 2 — Priority scheduling** (`schedulerPrioritySchedulingEnabled`): Fixed tier order HIGH → MEDIUM → LOW. All HIGH-tier work is attempted before MEDIUM, etc.

**Layer 3 — Credit-based fairness** (`schedulerCreditPolicyEnabled`): Each channel accumulates credits over time and consumes them on dispatch, preventing starvation.

Concurrency enforcement:

- `schedulerMaxConcurrentGlobal` — hard cap across all channels
- Per-channel limits: `schedulerMaxConcurrentWebCliRelay`, `...Manual`, `...RuleScan`, `...Rdtask`, `...SkillInstall`, `...QaRun`
- `schedulerDynamicConcurrencyEnabled` — adjusts global limit based on CPU and RAM utilization at runtime
- Task-type caps: `schedulerTaskTypeLimitBrowser`, `...ApiFile`, `...Lightweight` — separate concurrency limits by work category

Worker loop count is `min(schedulerWorkerPoolSize, effectiveGlobalLimit)`.

### 8.3 Web CLI relay execution

`processOneWebCliRelayJob` leases a job from the server and runs it in-process via `runDsphereMessageRelayInProcess`. Stdout/stderr are patched to stream buffered log lines back to the server (`RELAY_LOG_FLUSH_MS`). The relay first tries `resolveCommandHandler` for direct `dsphere <cmd>` messages; otherwise it falls through to `cmdMessage`.

### 8.4 Side work by worker 1

The first worker also performs background maintenance each tick:

- `writeSchedulerSnapshot` — optional diagnostics snapshot
- `maybeSyncAutomationArchives` — uploads pending browser-extension task archives (interval from `DSPHERE_AUTOMATION_ARCHIVE_SYNC_MS`)
- `maybeStartCrawlHtmlWorkflow` — detects and resumes active crawl-html sessions (skips workspaces whose id starts with `nav-crawl-` to avoid conflicting with navigator-owned sessions)

## 9. QA Run Execution

QA jobs are handled by `ExecutionService` and `ArtifactUploader`.

### 9.1 `ExecutionService`

For each leased QA run it:

1. creates a per-run workspace under `${workspaceDir}/${runId}/`
2. writes the job script to the workspace
3. executes the script as a standalone Node.js process
4. collects traces, videos, screenshots, and logs

### 9.2 `ArtifactUploader`

Artifacts are uploaded through chunked WS RPC when possible, with fallback to legacy whole-file upload. Oversized files are skipped according to config thresholds.

## 10. Memory and Telemetry

### 10.1 Interaction memory

`memory/interactionRecorder.js` writes envelopes for:

- command start
- command finish
- high-frequency sub-interactions during automation tasks

Envelopes are appended locally first (append-only JSONL in `journal/<segment>.jsonl`), then synced in batches via `memorySyncClient.js`. Sub-interactions are throttled (`DSPHERE_SUB_INTERACTION_THROTTLE_MS`, default 450ms) and use deferred sync (`DSPHERE_MEMORY_SYNC_EVERY_MS`, default 2500ms minimum interval) to avoid flooding the server during fast automation loops.

### 10.2 Memory cache sync

On CLI startup, `src/cli.js` kicks off:

- push of unsynced local cache files
- pull of remote cache entries
- periodic background sync (`startPeriodicSync`, default 5 min interval)

Synced cache types:


| Cache type                | Content                            |
| ------------------------- | ---------------------------------- |
| `navigation-route-cache`  | Cached navigator routes for replay |
| `extraction-script-cache` | Successful extractor scripts       |
| `code-agent-memory`       | Code agent memory hints            |
| `memory-skill`            | Skill memory artifacts             |


State is tracked in `.cache-sync-state.json` (pull version, push timestamps). The explicit maintenance command is `dsphere sync-cache`.

### 10.3 Automation screenshot sync

`memory/automationScreenshotSync.js` intercepts `ai_interaction` progress events and uploads step screenshots to Technical Center via `apiClient.uploadFile`. Controlled by `DSPHERE_AUTOMATION_SCREENSHOT_SYNC` (default on) and `DSPHERE_AUTOMATION_SCREENSHOT_MAX_BYTES` (default 4MB). The enriched event gains `screenshotFilePath` / `screenshotFileUrl` fields for server-side preview.

### 10.4 Browser-extension task archives

Completed browser-extension tasks can be archived locally and later synced to Technical Center. Relevant modules live under `memory/browserExtensionTaskArchive.js`, and the manual sync command is:

- `dsphere automation-tasks:sync`

The runner's worker 1 also calls `syncPendingAutomationTaskArchives` periodically during idle ticks.

### 10.5 Task replay

`memory/taskReplay.js` provides `readTaskReplayManifest` and `buildReplayPlanFromManifest` — reading stored progress events from automation task manifests and producing ordered step-by-step replay plans. This supports replaying or debugging completed automation runs.

### 10.6 Skill memory bridge

`memory/skillMemoryBridge.js` manages skill-specific memory hints under the `memory-skill/` cache directory, tied into the bidirectional cache push/pull system.

### 10.7 Telemetry

`telemetry/otelBootstrap.js` registers a tracer provider only when `DSPHERE_OTEL_ENABLED=1`.

Supported exporters:

- `console`
- `otlp`

The executor also emits spans/events around command chains, bridge tasks, deferred extraction, and related sub-operations.

## 11. Automation Pipelines

### 11.1 Natural-language orchestration

`commands/modules/naturalLanguageCommand.js` is the main natural-language controller.

Key components:

- `TopAiPlanner` for unknown-command planning and extension-step planning
- `JobExecutor` for shared command-chain lifecycle management
- fallback builders for browser-extension, crawl, computer, file, terminal, and multi-agent chains
- checkpoint persistence in `message-multi-agent-checkpoints.json`

Capabilities:

- route natural-language input to concrete CLI commands
- execute multi-step or multi-agent chains
- resume or reset saved checkpoints
- use special fast routes for crawl/extraction intents

### 11.2 Structured NL pipeline (`automation/pipeline/`)

The `automation/pipeline/` module refactors NL routing into a typed, testable pipeline:

```
detectIntent → tryPrePlannerFastPath / tryExtensionBridgePlan / buildFallbackPlan → runDsphereCommand → runMultiStepWithCheckpoint → buildResultEnvelope
```


| Stage      | Module                | Purpose                                                                                                                                                                       |
| ---------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intent     | `intentDetector.js`   | Produces `IntentAnalysis` struct from user text via `buildAutomationProfile` + heuristic helpers (adaptive browser, crawl-browser chain, multi-agent, coding, manual intents) |
| Plan       | `commandPlanner.js`   | `tryPrePlannerFastPath` (URL → navigate, coding → code-plan, etc.), `tryExtensionBridgePlan` (bridge action mapping), `buildFallbackPlan` (TopAiPlanner + post-processing)    |
| Execute    | `subprocessRunner.js` | Spawns `node cli.js <command> ...` child processes per step; passes session, automation session id, bridge flags                                                              |
| Checkpoint | `checkpointEngine.js` | `runMultiStepWithCheckpoint` — file-backed resume with per-stage `stageDone` + `csvPath` tracking                                                                             |
| Summary    | `summaryFormatter.js` | `buildResultEnvelope`, `formatOneLinerSummary`, `formatDetailedSummary`                                                                                                       |


All types are defined in `planSchema.js` (`IntentAnalysis`, `CommandPlan`, `PipelineResult`).

### 11.3 Shared executor layer

`src/automation/executor/` is the current orchestration boundary.

Important modules:

- `jobExecutor.js` - command-chain execution, retry policy, bridge-task lifecycle, log archiving
- `topAiPlanner.js` - DoorKeeper-aware planner transport
- `bridgeActionClient.js` - action-only browser-extension client
- `multiPageCrawlExecutor.js` - crawl orchestration
- `processHtmlPage.js` / `pageFetcher.js` - per-page fetch and extraction
- `crawlStrategyPlanner.js` - crawl strategy resolution and relay extractors
- `crawlWorkspace.js` - crawl artifact layout
- `commandChainCheckpoint.js` / `taskProgressStore.js` - resumability
- `runtimePolicy.js` - per-command retry policy (browser-extension: 1 retry transient-only; computer: 2 retries; terminal: 1 retry; default: no retry)

### 11.4 Browser extension

Primary entrypoint:

- `commands/modules/browser/browserExtensionCommand.js`

Current behavior:

- action subcommands such as `navigate`, `click`, `scroll`, `type`, `press`, `search`, `screenshot`, `extract-table`
- record flow: `record start|stop|status`
- optional DoorKeeper session correlation
- live progress polling and planner conversation printing
- optional local automation archive generation and upload

Important current constraint:

- free-form natural-language `bridge.generic.web_task` execution is intentionally rejected unless the payload contains an explicit `action` object

`JobExecutor` still supports deferred CLI extraction for non-`bridge.generic.web_task` bridge results.

### 11.5 Adaptive browser loop

Primary module:

- `commands/modules/browser/adaptiveBrowserLoop.js`

The adaptive browser loop is an iterative browser automation cycle imported by `cmdMessage` for extraction-oriented browser tasks. It differs from the navigator in that it combines browsing with data extraction in a single loop:

1. Start or attach crawl-html session
2. Navigate to target URL via bridge
3. Capture page state (DOM + compiled markdown + screenshot)
4. Plan next action via `TopAiPlanner` (with history, nav links, pagination detection)
5. Execute bridge action (click, type, scroll, goto, etc.)
6. If extraction is ready, run extractor pipeline or code-agent interrupt for CSV/table output
7. Quality gate on extracted data
8. If pagination detected, continue to next page
9. Repeat until goal achieved, max steps (`DEFAULT_MAX_STEPS = 50`), or stuck (`STUCK_REPEAT_THRESHOLD = 4`)

The loop maintains its own history (`MAX_HISTORY = 14`), supports code-agent memory hints for extraction optimization, and writes all artifacts to the automation task workspace.

### 11.6 Navigator

Primary entrypoint:

- `commands/modules/navigatorCommand.js`

Core engine:

- `agent/navigator/navigatorEngine.js`

Flow:

1. capture page state (screenshot + DOM + compiled markdown)
2. ask planner for next action
3. execute through the bridge
4. verify result with a separate verifier
5. archive per-step artifacts
6. cache successful routes for replay

The navigator uses a Plan-Execute-Verify loop rather than a one-shot prompt.

Full workflow diagram:

```mermaid
flowchart TD
    A["cmdNavigate<br/>validate startUrl and target<br/>create BridgeActionClient + WsClient<br/>register shutdown guard"] --> B["runNavigatorEngine"]
    B --> C["initCrawlHtmlSession<br/>start or attach DOM capture session<br/>store crawlSessionId + bridgeTaskId"]
    C --> D{"route cache enabled?"}

    D -->|exact hit| E["goto startUrl"]
    E --> F["replayRoute<br/>raw steps replayed as-is<br/>filter steps re-planned"]
    F --> G{"replay succeeded?"}
    G -->|yes| H["recordRouteOutcome(success)<br/>return success with cacheHit=true"]
    G -->|no| I["recordRouteOutcome(failure)<br/>fall back to fresh navigation"]

    D -->|prefix hit| J["goto startUrl and replay shared prefix"]
    J --> K{"prefix bootstrap succeeded?"}
    K -->|yes| L["use prefix state + prefix recordedRoute"]
    K -->|no| I

    D -->|miss or no-cache| M["goto startUrl"]
    I --> M
    M --> N["capturePageState<br/>poll crawl-html page HTML<br/>compile DOM to markdown<br/>take screenshot"]
    L --> O{"stepCount < maxSteps?"}
    N --> O

    O -->|no| P["return max_steps_exceeded"]
    O -->|yes| Q["requestNavigatorPlan<br/>runner.cli.navigator.plan<br/>input: url, title, domHtml, compiledMarkdown, screenshot, history"]

    Q --> R{"planner says arrived?"}
    R -->|yes| S["requestNavigatorVerify arrival_check"]
    S --> T{"arrival verified?"}
    T -->|yes| U["archive final artifacts<br/>writeCachedRoute if recordedRoute exists<br/>return success"]
    T -->|no| V["append arrival rejection to history"] --> O

    R -->|no| W{"nextAction present?"}
    W -->|no| X["return planner_no_action or planner failure"]
    W -->|yes| Y["map planner action to bridge action<br/>save before state<br/>increment step count"]

    Y --> Z["flush pending crawl-html pages"]
    Z --> AA["execute bridge action"]
    AA --> AB["capture after state<br/>HTML + compiled markdown + screenshot"]
    AB --> AC["requestNavigatorVerify action result"]
    AC --> AD{"verified?"}

    AD -->|yes| AE["archive step artifacts<br/>append recordedRoute<br/>reset consecutiveReplans<br/>advance state"] --> O
    AD -->|no| AF{"page unchanged and retries left?"}
    AF -->|yes| Z
    AF -->|no| AG["append failed history<br/>increment consecutiveReplans"]
    AG --> AH{"replan limit reached?"}
    AH -->|yes| AI["return navigator_stuck"]
    AH -->|no| AJ["flush pending pages and recapture current state"] --> O

    H --> AK["finally: stop crawl-html session<br/>cancel crawl-html bridge task"]
    U --> AK
    P --> AK
    X --> AK
    AI --> AK
```



#### Bridge action mapping

The planner returns a `nextAction` struct which is mapped to bridge actions via `mapPlannerActionToBridge`:


| Planner action      | Bridge action                                  |
| ------------------- | ---------------------------------------------- |
| `click`             | `{ type: 'click', selector }`                  |
| `click_xy`          | `{ type: 'click_xy', x, y }`                   |
| `type`              | `{ type: 'type', selector, text }`             |
| `press`             | `{ type: 'press', key, selector? }`            |
| `scroll`            | `{ type: 'scroll', direction, amount }`        |
| `wait`              | `{ type: 'wait', seconds }`                    |
| `goto` / `navigate` | `{ type: 'goto', url }`                        |
| unknown             | `{ type: 'wait', seconds: 1 }` (safe fallback) |


#### OS-level fallbacks (`navigatorOsActions.js`)

When the planner returns `upload_file` or `computer_action`, the navigator bypasses the bridge and uses OS-level automation:

- `**executeUploadFileAction**`: Click file input → clipboard paste file path → Enter (macOS uses "Go to folder" flow)
- `**executeComputerAction**`: Generic OS automation via Python/pyautogui with a small step budget (`COMPUTER_ACTION_MAX_STEPS = 8`)
- **Enter key OS fallback**: After `ENTER_OS_FALLBACK_AFTER_DOM_FAILURES` (2) consecutive DOM Enter failures with `page_unchanged`, the navigator falls back to OS-level Enter via `executeComputerAction` and re-verifies

#### Stuck detection

- `consecutiveReplans` increments when verify fails without a successful verified step
- If the same URL pattern repeats `MAX_CONSECUTIVE_REPLANS` (3) times → `navigator_stuck` exit
- Enter OS fallback is attempted before declaring stuck when the action was a press-Enter

Implementation notes:

- **Page capture — push then poll.** `capturePageState()` first tries `awaitCrawlHtmlPage` (WebSocket `runner.cli.crawl-html.awaitPage`), which subscribes to the server-side `pageIngestEmitter` for the current session. If the WS path fails or times out, it falls back to `pollCrawlHtmlPage` (HTTP polling at `CRAWL_PENDING_POLL_MS = 2000ms`, up to `CRAWL_PENDING_MAX_WAIT_MS = 20000ms`). After-step captures use `maxPollMs = 15000ms` to allow time for navigation/DOM changes. The push path returns `{ page, fallback }` — when `fallback: true` (WS failure), the caller polls fully; when `fallback: false` with no page, the shorter 5s poll is used.
- **Tab URL threading.** All `bridgeClient.executeAction` calls pass the current page URL as `tabUrl` (`state.url || startUrl` in the PEV loop, `prefixBeforeState?.url || startUrl` in prefix replay, `beforeState?.url` in filter replans). This flows through the WS handler → `extensionBridge.executeActionDirect` → `createTaskSession` and into the extension's `ensureTaskTab` for accurate tab targeting.
- **Extension tab resolution.** `ensureTaskTab` uses a 3-tier fallback: (1) exact URL match, (2) same-origin match, (3) active HTTP/HTTPS tab in the last-focused window (never `chrome://`). Only creates a new tab as a last resort.
- **Prefix replay validation.** Each prefix step is validated after execution: the engine checks `actionResult.ok === false` to immediately detect failed actions (e.g., `selector_not_found`), then compares before/after URL, HTML, and title. If none changed, the prefix is aborted and PEV resumes from the last valid state. When prefix fails but `prefixBeforeState` has valid HTML/URL, it is reused directly for the PEV loop without a redundant `goto`.
- **Route cache similarity-first ranking.** `findBestPrefixRoute` in `navigationRouteCache.js` prioritizes higher target similarity (`targetSimilarity` Jaccard on keyword intersection, minimum threshold `MIN_PREFIX_TARGET_SIMILARITY = 0.3`) over longer prefix length. Prefix length is used only as a tiebreaker when similarity scores are equal.
- **Deterministic verification guards.** `tryDeterministicVerify` (gated by `navigatorTieredVerifyEnabled`) short-circuits vision verify for `goto`/`scroll`/`wait`/`type` actions. For `click` and `press` actions that navigated, it now requires `afterState?.html` to be non-empty — preventing false positives from stale screenshot URLs.
- **Grounded click planning.** `capturePageState()` now also asks the extension for `pageContext.actionCandidates`: a bounded list of visible interactive targets with deterministic `candidateId`, `selectorHint`, label text, confidence, and viewport center coordinates. Navigator planner payloads forward those candidates so the model can choose a grounded `candidateId` instead of inventing selectors.
- **Candidate-aware execution + self-heal.** `mapPlannerActionToBridge()` preserves `candidateId` for `click` / `type` / `press`. In-page execution first resolves by `candidateId`, then falls back to selector, then bounded text-hint matching over the same candidate list. Executor diagnostics (`resolution`, `resolvedCandidateId`, `selfHealUsed`, `targetLabel`, geometry) are logged into navigator history and archived with the step.
- **Filter value extraction.** `extractFilterValues` first tries quoted strings (via `extractQuotedStrings`), then falls back to natural language patterns (`name is X`, `name: X`, `called X`, `named X`) to extract filter values even when unquoted. `tryDirectFilterAction` uses this to attempt zero-LLM filter steps.
- **Filter replan action validation.** Both `tryNoVisionFilterPlan` and `replanFilterStep` reject `goto` or `navigate` actions returned by the planner — filter steps must be in-page actions (type, click, etc.).
- Exact cache hits are still verified. `replayRoute()` replays structural steps directly, but content-dependent "filter" steps are re-planned against the current page before execution (`tryDirectFilterAction` → `tryNoVisionFilterPlan` → full vision replan).
- The main loop uses `requestNavigatorPlan()` for the "Thinker" step and `requestNavigatorVerify()` for the "Eyes" step. Action verification can retry the same action up to `MAX_RETRIES_PER_ACTION` (2, meaning up to 3 attempts total) when the page is unchanged.
- **Cache safety for grounded actions.** Both server-side and CLI-side navigator plan caches now include the normalized action-candidate snapshot in their cache key, preventing stale `candidateId` plans from being reused on superficially similar DOM states.
- Every verified or failed step archives DOM, markdown, screenshots, planner payloads, verifier payloads, and metadata under `automation/<taskSessionId>/navigation/steps/`.
- `emitNavigatorProgress` → `enrichAutomationProgressEventForMemory` → `recordSubInteraction` for real-time progress tracking and screenshot upload to Technical Center.
- Cleanup is centralized in `finally`: the engine stops the crawl-html session and cancels the associated crawl bridge task before returning.
- Planner DOM input is truncated to `PLANNER_DOM_MAX_BYTES` (400KB UTF-8). History is capped at `MAX_HISTORY` (20) entries. Default max steps is `DEFAULT_MAX_STEPS` (30), overridable up to 50.

### 11.7 Crawl

Primary entrypoint:

- `commands/modules/crawlCommand.js`

Subcommands:

- `crawl list`
- `crawl html`

`crawl list`:

- requires a signed-in session and bridge access
- captures listing HTML
- compiles DOM to markdown
- optionally asks Technical Center for crawl strategy via `runner.cli.crawl.strategy`
- runs either URL listing, listing extraction, or detail-page crawl
- writes outputs through `crawlWorkspace`

`crawl html`:

- starts or attaches to a crawl-html session
- archives captured pages incrementally
- supports `--init` / `--finalize` for automation chains

### 11.8 Extractor

Primary entrypoint:

- `commands/modules/extractorCommand.js`

Current behavior:

- accepts HTML, markdown, JSON, CSV, and plain text
- compiles HTML to markdown when possible
- uses the planner pipeline in `agent/extractor/extractorPlannerPipeline.js`
- validates output with extraction quality gates
- caches successful extractor scripts
- writes CSV or TSV output plus task artifacts

Important current detail: while flags still mention older strategy names, the command currently normalizes accepted strategy input to the planner pipeline path.

### 11.9 Other automation commands

These commands remain active and are implemented as separate modules over the shared runtime/planner stack:

- `computer`
- `file`
- `terminal`
- `coding-agent`
- `internal`
- `code-plan`
- `html:compile`
- `dom:rerender`

## 12. Persistent Files and Artifacts


| Path                                                               | Purpose                                                                                           |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `.dsphere-session.json`                                            | local sign-in/session state                                                                       |
| `.runner-workspace/logs/`                                          | daemon log files                                                                                  |
| `.runner-workspace/<runId>/`                                       | QA run workspaces                                                                                 |
| `.runner-workspace/automation/<taskSessionId>/`                    | automation task artifacts and archived logs                                                       |
| `.runner-workspace/message-multi-agent-checkpoints.json`           | resumable NL multi-agent chain state                                                              |
| `.runner-workspace/.dsphere/.memory/`                              | local memory envelopes, cache, sync metadata                                                      |
| `.runner-workspace/.../page-crawl/`                                | crawl-specific artifacts such as listing HTML, compiled markdown, CSV, coverage, per-page outputs |
| `.runner-workspace/.dsphere/.memory/<hash>/journal/`               | append-only JSONL interaction envelopes                                                           |
| `.runner-workspace/.dsphere/.memory/<hash>/ack/last-ack.json`      | server sync watermark                                                                             |
| `.runner-workspace/.dsphere/.memory/<hash>/meta/manifest.json`     | sequence tracking and segment metadata                                                            |
| `.runner-workspace/.dsphere/.memory/<hash>/.cache-sync-state.json` | cache pull version and push timestamps                                                            |
| `.runner-workspace/automation/<taskSessionId>/navigation/steps/`   | per-step navigator artifacts (DOM, markdown, screenshots, planner/verifier payloads)              |
| `.runner-workspace/automation/<taskSessionId>/navigation/pages/`   | per-page crawl-html artifacts from navigator sessions                                             |


## 13. End-to-End Browser Automation Workflow

This section walks through the complete lifecycle of a browser automation task, from user input to final result.

### 13.1 Entry: How a browser task begins

There are three primary paths into browser automation:

**Path A — Natural language (`dsphere message "..."` or web CLI relay)**

```text
User message → cmdMessage → detectIntent → plan → executeCommandChain
                                                     └── spawns: dsphere navigate / browser-extension / crawl / ...
```

**Path B — Direct navigator (`dsphere navigate --url ... --target ...`)**

```text
cmdNavigate → validate args → create bridge client + WS → runNavigatorEngine
```

**Path C — Web CLI relay (server-dispatched)**

```text
Server → leaseNextWebCliRelayJob → runDsphereMessageRelayInProcess → cmdMessage (same as Path A)
```

### 13.2 Perception: How the CLI sees the browser

The CLI has no in-process browser engine. All perception flows through the DSphere server and browser extension:

```text
┌──────────────────────────────────────────────────┐
│ Browser extension (user's Chrome)                │
│  ├── captures SPA-aware merged DOM               │
│  ├── executes actions (click, type, scroll, ...) │
│  ├── takes viewport screenshots                  │
│  └── ensureTaskTab: 3-tier tab resolution        │
│       (exact URL → same origin → active http tab)│
└──────────┬───────────────────────────────────────┘
           │ HTTP bridge + WS push notifications
           ▼
┌──────────────────────────────────────────────────┐
│ DSphere server                                   │
│  ├── crawl-html session + pageIngestEmitter      │
│  ├── bridge task queue (create → poll → result)  │
│  ├── WS: awaitPage push, executeAction direct    │
│  ├── navigator plan/verify WS RPCs               │
│  └── planner/extractor AI orchestration          │
└──────────┬───────────────────────────────────────┘
           │ WS + HTTP
           ▼
┌──────────────────────────────────────────────────┐
│ dsphere-cli (local)                              │
│  ├── bridgeActionClient: WS (preferred) or HTTP  │
│  ├── crawl-html: push-based await + poll fallback│
│  ├── dom-compiler: HTML → structured markdown    │
│  └── navigatorEngine: PEV loop + tab URL routing │
└──────────────────────────────────────────────────┘
```

**State capture (`capturePageState`)** assembles three signals per step:

1. **DOM HTML** — push-first via `awaitCrawlHtmlPage` (WS `runner.cli.crawl-html.awaitPage`, backed by `pageIngestEmitter`); falls back to HTTP polling (`pollCrawlHtmlPage`) if push fails or returns no page
2. **Compiled markdown** — `compileDomCached` converts DOM to LLM-friendly structured markdown (full-page and nav-focused profiles)
3. **Screenshot** — bridge screenshot action with stale-detection retries (compare to previous reference image)

### 13.3 Decision: The Plan-Execute-Verify loop

For each step in a navigation task:

```text
Step N:
  ┌─────────────────────────────────────────┐
  │ 1. PLAN (Thinker)                       │
  │    WS: runner.cli.navigator.plan        │
  │    Input: DOM (≤400KB), markdown,       │
  │           screenshot, history (≤20),    │
  │           target description            │
  │    Output: arrived? / nextAction /      │
  │            expectedOutcome              │
  ├─────────────────────────────────────────┤
  │ 2. EXECUTE (Hands)                      │
  │    Bridge: POST action to extension     │
  │    OR: OS-level (upload_file /          │
  │        computer_action / Enter fallback)│
  │    Wait: afterActionSettleMs for page   │
  │          to stabilize                   │
  ├─────────────────────────────────────────┤
  │ 3. VERIFY (Eyes)                        │
  │    WS: runner.cli.navigator.verify      │
  │    Input: before/after screenshots,     │
  │           action description,           │
  │           expectedOutcome               │
  │    Output: verified? / failureReason    │
  │                                         │
  │    If page_unchanged + retries left:    │
  │       → retry EXECUTE from step 2      │
  │    If other failure:                    │
  │       → increment consecutiveReplans   │
  │       → re-enter PLAN at step 1        │
  └─────────────────────────────────────────┘
```

### 13.4 Caching and replay

Successful routes are cached to `navigation-route-cache/` and synced to the server:

- **Exact cache hit**: replay all steps directly; filter steps are re-planned against current page state
- **Prefix cache hit**: replay the shared prefix (with per-step validation), then resume live PEV from the divergence point. Prefix matching uses **similarity-first ranking** — higher target similarity is preferred over longer prefix length, with prefix length as a tiebreaker. Minimum target similarity threshold is 0.3 (Jaccard on keyword intersection).
- **Cache miss**: full PEV from scratch

Prefix replay validates each step by checking `actionResult.ok` from the bridge and comparing before/after URL, HTML, and title. If an action fails or has no observable effect, the prefix is aborted and PEV resumes from the last valid state (reusing `prefixBeforeState` without a redundant `goto`).

Filter step re-planning follows a tiered strategy:

1. `tryDirectFilterAction` — extract filter values via `extractFilterValues` (quoted strings, then natural language patterns like "name is X") and attempt a direct bridge action
2. `tryNoVisionFilterPlan` — lightweight planner call without screenshot; rejects `goto`/`navigate` responses
3. Full `replanFilterStep` — complete vision-enabled replan; also rejects `goto`/`navigate` responses (filter steps must be in-page actions)

### 13.5 Artifacts and observability

Every step produces artifacts under `automation/<taskSessionId>/navigation/`:

```text
navigation/
  steps/
    step-001/
      before-screenshot.png
      after-screenshot.png
      dom.html
      compiled-markdown.md
      planner-payload.json
      planner-response.json
      verifier-payload.json
      verifier-response.json
      metadata.json
    step-002/
      ...
  pages/
    <url-hash>/
      page.html
      compiled.md
```

Real-time progress is emitted via `emitNavigatorProgress` → screenshot upload to Technical Center → `recordSubInteraction` to the memory journal.

### 13.6 Cleanup and error handling

- `**finally` block**: stops the crawl-html session, cancels the bridge task, drains pending pages via `runCrawlHtmlWorkflow`
- **Stuck detection**: `MAX_CONSECUTIVE_REPLANS` (3) → `navigator_stuck` exit
- **Enter OS fallback**: after 2 consecutive DOM Enter failures → OS-level Enter via pyautogui
- **Max steps**: `DEFAULT_MAX_STEPS` (30), overridable up to 50
- **Per-action retries**: up to `MAX_RETRIES_PER_ACTION` (2, meaning up to 3 attempts) on `page_unchanged` failures
- **Prefix abort**: prefix replay is aborted immediately when `actionResult.ok === false` or when no URL/HTML/title change is detected after a step

### 13.7 Adaptive browser loop variant

For extraction-oriented tasks (routed via `hasAdaptiveBrowserIntent`), the adaptive browser loop (`adaptiveBrowserLoop.js`) runs a similar cycle but adds:

- **Pagination detection** from DOM or compiled markdown
- **Extraction interrupts** — after browsing to the right page, invokes the extractor pipeline or code-agent for structured data
- **Quality gate** — validates extracted table coverage before accepting results
- **Code-agent memory** — persists successful extraction scripts for reuse via `writeCodeAgentExtractorMemoryHint`

