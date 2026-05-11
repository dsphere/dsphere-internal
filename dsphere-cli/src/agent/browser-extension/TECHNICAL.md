# DSphere Browser Extension — Technical Reference

This document describes how the **DSphere Automation Helper** Chrome extension (Manifest V3) fits into the DSphere stack: authentication, extension-bridge task execution, WebSocket-driven AI planning, optional workflow recording, and supporting modules under `src/`.

For user-facing setup and CLI flags, see [README.md](./README.md).

---

## 1. System Context

The extension is a **headless worker** from the server’s perspective: it polls for typed tasks, runs them inside the user’s browser using `tabs` + `scripting`, and reports results over HTTPS. The **AI planner** runs on the server; the extension supplies **page context** (DOM, optional screenshot, history) and **executes** returned actions locally.

For deferred extractor flows, the extension can hand off `extractor_script` generation to the CLI-side code-agent relay path: the extension marks pending extractor context on task result, and the CLI executes Node/jsdom extraction and fallback logic.

```mermaid
flowchart LR
    subgraph UserBrowser["User Browser (Chrome)"]
        SW["Service Worker\nbackground.js"]
        POP["Popup / Options"]
        CS["recorderContent.js\n(content script)"]
        TAB["Target pages\n(http/https)"]
        SW <--> POP
        SW --> TAB
        CS --> TAB
    end
    subgraph DSphere["DSphere Backend"]
        API["REST: auth, bridge,\nmemory, recordings"]
        WS["WebSocket\n/ws/dsphere-cli"]
        PLAN["Planner service\nplan_extension_automation_step"]
    end
    CLI["dsphere CLI"] --> API
    CLI --> WS
    SW --> API
    SW --> WS
    WS --> PLAN
```

---

## 2. Runtime Architecture (Manifest V3)

| Piece | Role |
| --- | --- |
| **`src/background.js`** | Service worker: OAuth, storage, bridge polling, WebSocket client, dispatches tasks to handlers, badges, cancel flag. |
| **`src/taskRunner.js`** | **Registry only**: maps `taskType` → async handler; re-exports `setExtensionWorkflowRecorderApi`. |
| **`src/taskRunner*.js`** | Implementations: AI web task, DOM/CSV extract, HTML snapshot, probes, tab/wait/screenshot/DOM budget helpers. |
| **`src/workflowRecorder.js`** | Optional recording: content-script messages, memory ingest batches, browser recording API, session timeline. |
| **`src/recorderContent.js`** | Injected on `http(s)` pages; captures user interactions and posts to the service worker. |
| **`src/popup.js` / `src/options.js`** | Sign-in, permissions, workspace ID, recording controls. |
| **`manifest.json`** | MV3: `storage`, `identity`, `alarms`, `tabs`, `scripting`, `activeTab`; optional `webNavigation`; `host_permissions: <all_urls>`. |

Build output is a straight copy into `dist/` via `scripts/build.js` (see README).

---

## 3. Configuration & Session Storage

Keys in `chrome.storage.local` (conceptual):

| Key | Purpose |
| --- | --- |
| `dsphere.extension.config` | `serverUrl`, `workspaceId` (planner memory / priorContext alignment). |
| `dsphere.extension.session` | OAuth session: `user`, `serverUrl`, `signedInAt`. |
| `dsphere.extension.bridge.worker` | Registered `workerId` from bridge API. |
| Recording keys | Managed by `workflowRecorder.js` (queue, session log, active recording state). |

Profile is sent to the API as headers (`x-user-id`, `x-user-name`, roles, etc.) via `buildProfileHeaders` in `background.js`.

---

## 4. Authentication (OAuth + PKCE)

High-level flow:

```mermaid
sequenceDiagram
    participant POP as Popup
    participant BG as background.js
    participant API as DSphere REST
    participant IDP as OAuth / IdP

    POP->>BG: signInWithOauth()
    BG->>BG: ensureRequiredPermissions()
    BG->>API: POST /api/auth/oauth/cli/start (PKCE challenge)
    API-->>BG: authorizeUrl
    BG->>IDP: chrome.identity.launchWebAuthFlow
    IDP-->>BG: redirect with code
    BG->>API: POST /api/auth/oauth/cli/token
    API-->>BG: user profile
    BG->>BG: saveSession + enable bridge polling
```

Redirect uses `chrome.identity.getRedirectURL('oauth-callback')` (Chromium extension callback host).

The API builds the authorize link in `POST /api/auth/oauth/cli/start` using **`resolveCliOauthServerBaseUrl`** (`server/modules/auth/resolveCliOauthServerBaseUrl.js`): **`DSPHERE_PUBLIC_BASE_URL`** when set, else optional trusted **`X-Forwarded-Proto` / `X-Forwarded-Host`** when **`DSPHERE_TRUST_FORWARDED_ORIGIN`** is enabled, else **`req.protocol` + `Host`**. If that link uses the wrong scheme or host (common behind TLS termination), OAuth appears to fail in the extension until the public base URL is configured.

---

## 5. Extension Bridge — Task Lifecycle

After sign-in, `background.js` starts a **Chrome alarm** (~3s) that calls `pollBridgeOnce`.

```mermaid
stateDiagram-v2
    [*] --> Idle: no session
    Idle --> Registered: worker register / cache workerId
    Registered --> Claiming: POST .../tasks/claim
    Claiming --> Idle: no task
    Claiming --> Running: task returned
    Running --> Complete: handler resolves → POST .../complete
    Running --> Failed: handler throws → POST .../fail
    Complete --> Registered
    Failed --> Registered
```

**HTTP endpoints** (relative to configured server URL):

1. `POST /api/dspherecli/extension-bridge/workers/register` — body includes `extensionId`, `extensionVersion`, **capabilities** = `Object.keys(getTaskHandlerMap())`.
2. `POST /api/dspherecli/extension-bridge/tasks/claim` — returns a `task` or empty.
3. `POST /api/dspherecli/extension-bridge/tasks/:taskSessionId/heartbeat` — liveness + optional `progressEvent` (CLI live log).
4. `POST /api/dspherecli/extension-bridge/tasks/:taskSessionId/complete` — final `result`.
5. `POST /api/dspherecli/extension-bridge/tasks/:taskSessionId/fail` — error + optional `partialBridgeResult`.

**`runClaimedTask`** (simplified):

1. Verify required permissions (`activeTab`, `tabs`, `scripting`, `<all_urls>`).
2. Resolve `handler = getTaskHandlerMap()[task.taskType]`.
3. Set badge `RUN`, pass **`context`** into handler: `requestJson`, `wsRequest`, `session`, `reportProgress`, `orchestrationSessionId`, `shouldCancel`.
4. On success → `complete`; on throw → `fail` (preserves `user_cancelled` + partial planner archive when implemented).

**Cancellation:** Popup can set a flag read by `shouldCancel()`; handlers call `throwIfTaskCancelled` from `taskRunnerCancel.js`.

---

## 6. WebSocket Client

`background.js` maintains a single WebSocket to `ws(s)://<server>/ws/dsphere-cli` with request/response correlation (`id` on each message). Default timeout is high (`WS_REQUEST_TIMEOUT_MS`, order of minutes) because `planStep` may include large DOM and model latency.

Handlers receive **`context.wsRequest({ session, action, payload, timeoutMs })`**.

Typical actions from the extension:

| Action | When |
| --- | --- |
| `runner.cli.extension.planStep` | Default AI web task planning. |
| `agent.doorkeeper.ai.invoke` | Same logical route when `orchestrationSessionId` is set; inner `route: 'extension.planStep'`. |

---

## 7. Task Handler Registry

Defined in `taskRunner.js`:

| `taskType` | Module | Purpose |
| --- | --- | --- |
| `bridge.generic.web_task` | `extensionWebTaskRunner.js` | Deterministic `taskPayload.action` executor (goto, click, captureHtml, screenshot, …). Planning lives in CLI/server. |
| `bridge.generic.dom_extract_csv` | `taskRunnerDomExtractCsv.js` | In-page table scrape → CSV/TSV. |
| `customers.export.csv` | `taskRunnerDomExtractCsv.js` | Site-specific export variant. |
| `bridge.generic.html_snapshot` | `taskRunnerHtmlSnapshot.js` | Per-frame HTML caps for CLI Cheerio. |
| `bridge.cli.probe` | `taskRunnerBridgeMisc.js` | Connectivity / sanity check. |
| `bridge.cli.record` | `taskRunnerBridgeMisc.js` | Start/stop workflow recording API hook. |

Adding a task type = implement async `(task, context) => result` and register it in `getTaskHandlerMap()`, then ensure the server assigns that `taskType` only to workers advertising the capability.

---

## 8. Web task — `bridge.generic.web_task`

**`runGenericWebTask`** executes a single `taskPayload.action` per bridge task (tab management, optional HTML/screenshot capture, low-level UI actions). Multi-step flows and URL discovery are orchestrated from the CLI (e.g. `bridgeActionClient`, `multiPageCrawlExecutor`), not inside the extension.

The subsections below describe the **previous** in-extension planner loop for historical context; the shipped extension no longer runs that loop.

### 8.1 Planner loop (conceptual)

```mermaid
flowchart TD
    START([ensureTaskTab + waitForPageContentReady]) --> LOOP{step <= maxSteps?}
    LOOP -->|no| CAP([step cap / error path])
    LOOP -->|yes| CTX[collectPageContext]
    CTX --> DOM{plannerMinimalContext\nor reuse_server?}
    DOM -->|need full DOM| CAPHTML[capturePlannerMainDocumentHtml]
    CAPHTML --> BUDGET[truncateUtf8Bytes / capPlannerDomHtmlSegments]
    DOM -->|skip / reuse| SKIP[omit or reuse server DOM cache]
    BUDGET --> SHOTPOL[shouldCaptureScreenshot +\ncoordinateFallback?]
    SKIP --> SHOTPOL
    SHOTPOL --> SNAP[captureTabScreenshot if needed]
    SNAP --> WS[wsRequest planStep\nor doorkeeper invoke]
    WS --> ENRICH[enrichPlannerResponseFromAiResponse]
    ENRICH --> TERM{plannerTerminalTabular.stored\nand wants CSV/TSV?}
    TERM -->|yes| DONE1([return server-stored artifact ref])
    TERM -->|no| ACT[executePlannedAction /\nexecuteClickXYAction]
    ACT --> HIST[append history + progress]
    HIST --> LOOP
```

### 8.2 Planner request payload (high level)

Built in `extensionWebTaskRunner.js` as `planPayload`:

- **`goal`**, **`workspaceId`** (from `taskRunnerWorkspace.js` / options).
- **`pageContext`**: title, URL, table/header samples, optional `domHtml` / `domHtmlSegments`, snapshot metadata, plus bounded `actionCandidates` (`candidateId`, label, selector hint, confidence, viewport center).
- **`history`**: prior steps, observations, actions (server uses for coherence).
- **`useVision`**, **`imageInput`**: when a viewport PNG is attached (base64 + dimensions).
- **`coordinateFallback`**: after repeated DOM click failures, force screenshot so the model can emit `click_xy` in image space.
- **`modelDomExtraction`**: for CSV/TSV output, prefer model-side `emit_extracted_data` from sanitized DOM.
- **`plannerDomSupply`**: `full` vs `reuse_server` — optional skip of local DOM re-upload when URL unchanged and server cache hits.
- **`bridgeTaskSessionId`**: correlates server-side DOM cache.

### 8.3 Automation intents (one task type, multiple behaviors)

`bridge.generic.web_task` is a **single** bridge `taskType`, but it routinely covers different user goals:

| Intent (conceptual) | Typical planner emphasis |
| --- | --- |
| **Navigation** | Reach URL / SPA route / deep link |
| **Form fill** | Input, select, submit |
| **General page operations** | Clicks, scroll, keyboard, dialogs |
| **Data extraction / export** | `emit_extracted_data` when the listing or table is present |

CLI orchestration note: bridge task lifecycle on the CLI side is now wrapped by the shared `JobExecutor` abstraction (`src/automation/executor/jobExecutor.js`), while this extension loop continues to own in-tab step planning/execution.

**Product direction:** distinguish these in **payload and server prompts** (e.g. `taskPayload.automationMode`) so **navigation / forms / general UI** are not forced through the same optimizations as **DOM-ready extraction**. Extraction-specific pipelines (structured blocks, deterministic per-block LLM, strict validation) should apply only when the task is in a **DOM-ready extraction** phase: the dataset is **already** in the live DOM, typically asserted with **`taskPayload.domDatasetReady`** (explicit) plus conservative signals (stable URL vs baseline, repeating structure). Until those fields exist end-to-end, behavior remains the unified `runGenericWebTask` loop below.

### 8.4 DOM hygiene & size limits

- Raw HTML is capped per capture (`HARD_MAX_HTML_BYTES_PER_FRAME` in `taskRunnerDomCaptureConstants.js`).
- **Capture**: `extensionWebTaskDomCapture.js` captures raw main-document HTML for the extension payload and marks `domLlmReadyFromExtension: false`.
- **Budgeting**: `taskRunnerDomBudget.js` applies UTF-8-safe truncation and segment caps so total planner DOM stays near `plannerDomMaxBytes` (default aligned with README / server).
- **LLM-ready conversion**: DOM cleaning and markdown/structured conversion are CLI-owned (`domCleaner` + `domClean/plannerDomCleanCheerio.js`). Once raw HTML reaches the CLI, an interactive **DOM Cleaner Approval Loop** (`runDomCleanerApprovalLoop`) converts HTML into compact Markdown and Structured text. If run in TTY mode, the CLI prompts the user to either approve the Markdown or provide guidance for the model to regenerate it.

### 8.5 Screenshot policy

`taskRunnerScreenshotPolicy.js` decides when to capture even if the user did not enable “always attach screenshot”: forced vision flags, recovery after failures, repeated waits, and **coordinate fallback** after DOM click streaks.

### 8.6 In-tab execution

`taskRunnerInTabActions.js` runs actions in the page **MAIN** world via `chrome.scripting.executeScript`: clicks (now resolving `candidateId` first, then selector, then local text-hint self-heal), scroll, wait, `click_xy` (maps screenshot pixels to viewport using `getViewportLayoutMetrics` from `taskRunnerPageContext.js`).

### 8.7 Model table normalization & recovery

`taskRunnerPlannerModel.js`:

- Caps rows/columns/cell length for `emit_extracted_data`.
- Parses loose JSON from `aiResponse` when structured `nextAction` is weak.
- **`recoverEmitExtractedTableFromPlannerResponse`** / **`enrichPlannerResponseFromAiResponse`** reduce stuck loops when the model embeds valid extraction JSON in prose.

### 8.8 Deferred extractor handoff to CLI code-agent relay

When planner returns `extractor_script`, extension can defer execution to CLI-side Node path:

- Extension persists pending extractor context (`pendingCliExtractor`) into planner slice.
- `relayExtractorViaCodePlanner` task payload gate controls whether relay should be attempted (default enabled unless explicitly false).
- Extension progress includes relay visibility events used by CLI pretty printer:
  - `planner_conversation_request`
  - `planner_next_action`
- CLI (`automation/executor/jobExecutor.js`) runs `applyDeferredModelExtractorToBridgeTaskWithRelay`, which:
  - calls code planner relay (and local code-agent when configured),
  - hard-blocks prose-style relay answers,
  - falls back to seed extractor script when relay script is invalid,
  - writes relay metadata into `result.output.metadata.cliExtractorRelay`.

**Standalone file extraction**: For files already on disk (no browser needed), `dsphere extractor` runs a multi-step AI planner pipeline (`extractorPlannerPipeline.js`) with generic structure detection, deterministic script generation fallbacks, and iterative repair — see [TECHNICAL.md § 17](../../../TECHNICAL.md).

### 8.9 Tab & URL identity

`taskRunnerTab.js`: **`normalizePageUrlForMatch`** (host casing, hash strip, sorted query, trailing slash rules) so “same page” detection is stable for DOM reuse and baseline comparisons.

### 8.10 REST CLI-Planner Fallback (removed)

`taskRunnerCliPlannerRelay.js` and the extension-side CLI planner relay have been removed. Long-running planning uses server/CLI orchestration and one-action-per bridge tasks instead.

---

## 9. Deterministic Bridge Tasks

### 9.1 DOM → CSV (`bridge.generic.dom_extract_csv`)

`taskRunnerDomExtractCsv.js` injects a self-contained scraper: selector config, row limits, header handling, TSV/CSV formatting via `taskRunnerCsv.js`, base64 packaging for bridge transport. **`customers.export.csv`** reuses the same machinery with a preset path.

### 9.2 HTML snapshot (`bridge.generic.html_snapshot`)

`taskRunnerHtmlSnapshot.js` returns capped `document.documentElement.outerHTML` per frame (optional `allFrames`) for CLI-side parsing (e.g. Cheerio pipeline).

### 9.3 Exact Use Case Workflow: Extracting Web Page Data

A typical browser web page data extraction task flows through one of two mechanisms depending on the available bridge task type and payload:

**Scenario A: Deterministic DOM Scrape (`bridge.generic.dom_extract_csv`)**
1. **Task Claim**: Worker claims the task containing `tableSelector`, `rowSelector`, and optional `columns` in the payload.
2. **Tab Injection**: `taskRunnerDomExtractCsv.js` injects a script into all frames to locate the relevant `<table>` or repeating list container.
3. **Cell Mapping**: It evaluates each `column.selector` and `column.attr` (e.g., pulling `href` from `<a>`, or `textContent` natively). If columns aren't provided, it infers headers from `<th>`.
4. **Scoring & Deduplication**: Results from multiple frames are scored based on non-empty row counts; the richest frame wins.
5. **Base64 Packaging**: Rows are serialized into CSV/TSV (`taskRunnerCsv.js`) and returned directly to the bridge as a base64 encoded artifact within `result.output.artifacts`.

**Scenario B: Model-Generated Local Relay Extraction (`bridge.generic.web_task`)**
1. **Goal Submission**: The server provides an extraction goal (e.g., "extract all products and prices").
2. **Planner Strategy**: The AI planner identifies this as an extraction task and, instead of doing pixel-level clicks, chooses to emit an `extractor_script` or trigger deterministic DSL resolution.
3. **No Extension Code-Agent Relay**: The extension no longer invokes Code Agent for extraction. Any extraction/code generation logic, including DSL compilation and schema validation, runs in CLI deferred flows exclusively. The extension is strictly limited to deterministic page manipulation and raw DOM capture.
4. **Local CLI Scrape Hand-off**: The extension reports success with `pendingCliExtractor` set. The CLI (Job Executor mode) detects this state, runs `applyDeferredModelExtractorToBridgeTaskWithRelay`, and executes the returned JS script or constructed deterministic pipeline on the captured HTML via a Node sandbox.
5. **Deterministic Pipeline Routing**: Depending on `deterministicExtractorPipeline` toggles, the CLI either queries the code-agent to write full JS strings, OR it queries `relayDeterministicExtractionPlanViaCodePlanner` to generate a strict JSON Schema, robust CSS selectors, and a custom DSL expression (`executeDeterministicDslWithRepairs`).
6. **Fallback Flow**: If the relayed script or DSL validation fails (e.g., insufficient row counts), the code agent relay loops natively on the CLI (when enabled) to heuristically repair the logic or selectors against the cached DOM snapshot until tabular data passes rigorous validation routines natively in Node.

---

## 10. Workflow Recording (Parallel Concern)

Orthogonal to bridge tasks, recording captures user actions for **memory ingest** and **browser recordings** API:

```mermaid
flowchart LR
    CS[recorderContent.js] -->|runtime messages| SW[background.js]
    SW --> WR[workflowRecorder.js]
    WR --> MEM["POST .../memory/ingest"]
    WR --> REC["POST .../browser-recordings"]
```

`setExtensionWorkflowRecorderApi` (from `taskRunnerExtensionState.js`) is called from `background.js` so `bridge.cli.record` can start/stop sessions without circular imports.

When the user configures **workspace ID**, planner calls can attach **priorContext** from saved workflows (server-side); see README for debug endpoints.

---

## 11. Observability & UX

- **Toolbar badge:** `RUN` during bridge task; `REC` during recording (see `setActionBadge`).
- **Bridge progress events:** Handlers call `context.reportProgress(event)`; `background.js` attaches **`progressEvent`** on `POST .../heartbeat`. The server appends to **`progressEvents`** (sequenced, capped). Examples used in the web-task loop: `planner_step_lease_ping` (phase: `loop_start`, `before_plan_step`, etc.), `planner_conversation_request`, `planner_conversation_row`, `planner_next_action`.
- **CLI live stream:** The CLI polls `GET .../extension-bridge/tasks/:id` and prints new events ([dsphere-cli TECHNICAL.md § 9.2](../../../TECHNICAL.md)). Events only appear after a successful heartbeat that includes them.
- **Long “silent” gaps:** Each planner step **`await`s `context.wsRequest(... planStep ...)`** until the server returns. While that promise is pending, the content script / task runner is blocked on the RPC, so **no additional heartbeats** are sent for that step unless explicitly scheduled. Operators may see no new lines until the model completes — a known limitation; mitigations include throttled “plan step waiting” heartbeats (roadmap) and tuning CLI **`--poll-ms`**.
- **DoorKeeper:** optional `orchestrationSessionId` on the task triggers `agent.doorkeeper.agent.report` after steps (non-fatal if it fails).

---

## 12. Security & Privacy Notes

- Extension requests broad **host permissions** because automation targets arbitrary customer URLs; users must explicitly grant.
- OAuth tokens/profile live in extension storage; not logged by these modules.
- Screenshots and DOM may contain sensitive data; payloads are sent only to the configured DSphere server over TLS (when using `https` / `wss`).
- Content script runs only on `http://*` and `https://*` for recording — not on `chrome-extension://` pages.

---

## 13. Related Code Outside This Folder

- **Server:** `dspherecli` bridge routes, planner service (`plan_extension_automation_step`), WebSocket action registration, AI timeouts — see `server/modules/dsphere_cli/`.
- **CLI:** `dsphere browser-extension` command claims tasks and subscribes to heartbeats; DoorKeeper orchestration may attach `orchestrationSessionId`.
- **Standalone extractor:** `dsphere extractor` (`commands/modules/extractorCommand.js`) runs a 5-step AI planner pipeline (`agent/extractor/extractorPlannerPipeline.js`) with generic field discovery for local file extraction without browser automation — see [TECHNICAL.md § 17](../../../TECHNICAL.md).

---

## 14. Diagram — End-to-End: CLI Creates Task, Extension Executes Web Task

```mermaid
sequenceDiagram
    participant CLI as dsphere CLI
    participant API as REST bridge
    participant EXT as Extension SW
    participant WS as WS /dsphere-cli
    participant PLAN as Planner + model

    CLI->>API: enqueue bridge task\n(bridge.generic.web_task)
    EXT->>API: claim (worker + capabilities)
    API-->>EXT: task + taskPayload.goal
    EXT->>EXT: ensureTaskTab, capture DOM / screenshot
    EXT->>WS: runner.cli.extension.planStep
    WS->>PLAN: build prompt + call model
    PLAN-->>WS: nextAction / done / emit_extracted_data
    WS-->>EXT: plannerResponse
    EXT->>EXT: execute action in tab
    loop Until done or maxSteps
        EXT->>WS: planStep (history updated)
        WS-->>EXT: next action or terminal extract
    end
    EXT->>API: complete(result)
    CLI->>API: poll / receive final state
```

---

## 15. Next Phase Optimization Suggestions

Based on the current architecture and extraction workflows, here are suggestions for next phase improvements:

1. **DOM Cleaning & Chunking Strategy Pipeline**: Extend the `domHtmlSegments` logic to intelligently prioritize semantic chunks (e.g., isolating lists and tables), rather than uniformly truncating the DOM based on string length. Implementing strict tree-shaking for non-visual elements will reduce context window pressure on the CLI DomCleaner models.
2. **Native Extension Execution of AI-Generated Deterministic DSL**: Enhance `bridge.generic.dom_extract_csv` to natively receive and execute the dynamic, AI-generated deterministic DSL *constructed by the CLI code-agent relays*. Moving execution back down directly into the extension's in-tab memory boundary bypasses massive over-the-wire serialization overheads for heavy data-pages.
3. **Throttled "Waiting" Heartbeats**: Implement proactive, empty progress events when blocking on `wsRequest` during slow AI planner responses. This provides CLI users with explicit visibility that the extension is waiting for the server's AI response rather than silently hanging.
4. **Streaming Extracted Data**: For massive tabular exports spanning hundreds of pages, stream chunks of rows out of the extension or via relay individually instead of buffering all structures in memory before large base64 conversions.
5. **Worker-State Resiliency**: Adopt a robust local-storage persistence model for partially completed task workflows inside the background Service Worker, minimizing redundant AI token burns on step recreation when Chrome unexpectedly revokes worker lifetime privileges.

---

*Document version: aligned with extension package `manifest.json` version and `src/` layout. Update this file when adding handlers, changing bridge contracts, or altering the planner loop.*
