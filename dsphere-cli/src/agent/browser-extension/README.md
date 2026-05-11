# DSphere Browser Extension

Standard Chrome Extension (Manifest V3) scaffold for DSphere-authenticated browser automation workflows.

## Features

- **Workflow recording (CLI memory + Technical Center)**: From the popup, enter a task description, **Start recording**, perform actions in browser tabs (clicks, form input summaries, navigations, SPA history changes). Each step is batched into `POST /api/dspherecli/memory/ingest` under category `automation_execution` with `callerType` / `sourceChannel` `browser_extension`. The background worker also captures a **visible-tab PNG** per step and, on **Stop recording**, saves a full timeline to `POST /api/dspherecli/browser-recordings` (screenshots stored privately on OSS when configured). The **session_stop** memory row then includes **`browserWorkflowRecordingId`** linking to that saved recording. View saved sessions under **Technical Center → Browser Recording**. For **bridge generic web tasks**, each `runner.cli.extension.planStep` call sends your **workspace ID** (from extension options) so the server can attach **`priorContext`**: user-scoped memory hints plus the best-matching saved workflow steps (goal + host scoring). Debug the same bundle via `GET /api/dspherecli/browser-recordings/planner-context?workspaceId=...&goal=...&pageUrl=...` (auth: `x-user-id`). Optional **webNavigation** permission is requested when you start recording so full URL transitions are captured. Configure **CLI memory workspace ID** in extension settings so recordings, memory ingest, and planner context stay aligned. You can also drive the same recorder from the CLI (requires signed-in CLI + extension polling the bridge): `dsphere browser-extension record start --goal "<description>"`, `record stop`, and `record status`.
- OAuth sign-in through DSphere (`/api/auth/oauth/cli/start` + `/api/auth/oauth/cli/token`)
- Uses extension web auth redirect (`https://<extension-id>.chromiumapp.org/...`)
- Stores signed-in user profile in `chrome.storage.local`
- Provides profile refresh and sign-out actions
- Configurable DSphere server URL in extension options
- Polls DSphere extension-bridge tasks and executes typed handlers
- Includes generic DOM table -> CSV extraction runtime plus `customers.export.csv` plugin
- **`bridge.generic.html_snapshot`**: returns capped HTML per frame for **`dsphere web-extract`** (CLI parses with Cheerio; same selector contract as `dom_extract_csv`)

## Directory Layout

- `manifest.json`: extension manifest
- `src/background.js`: auth/session service worker
- `src/taskRunner.js`: handler registry + `setExtensionWorkflowRecorderApi` re-export
- `src/taskRunner*.js`: bridge handler implementations (CSV/DOM, HTML snapshot, AI web task, planner JSON, tab/screenshot helpers, etc.)
- `src/popup.html`: popup UI
- `src/popup.js`: popup interactions
- `src/options.html`: settings page
- `src/options.js`: settings logic
- `scripts/build.js`: build utility for reproducible dist output
- `dist/`: generated build output (created by build script)

## Build

From the `dsphere-cli/src/agent/browser-extension` directory:

```bash
npm run build
```

This will:

- validate required source files
- clean previous `dist/`
- copy `manifest.json` + `src/` into `dist/`
- generate `dist/build-info.json`

To clean build artifacts only:

```bash
npm run clean
```

## Package (ZIP Artifact)

To generate a single uploadable ZIP for Chrome Web Store or internal distribution:

```bash
npm run package
```

This command will:

- **bump** `manifest.json` **version** (and keep `package.json` **version** in sync): default **patch** (`1.2.3` → `1.2.4`)
- `npm run package -- --minor` or `npm run package:minor` → minor bump; `--major` / `package:major` → major bump; or set env `DSPHERE_EXT_PACKAGE_BUMP=minor|major`
- run `npm run build`
- zip the full `dist/` contents
- output artifact under `dsphere-cli/src/agent/browser-extension/artifacts/`

Artifact naming format:

- `dsphere-browser-extension-v<version>.zip`

## Load Unpacked

For development:

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select this directory (`dsphere-cli/src/agent/browser-extension`)

For built output:

1. Run `npm run build` in `dsphere-cli/src/agent/browser-extension`
2. In `chrome://extensions`, click **Load unpacked**
3. Select `dsphere-cli/src/agent/browser-extension/dist`

If Chrome shows **Service worker registration failed. Status code: 3**, the background script failed to load (usually a missing module). Re-run **`npm run build`** so `dist/extensionWebTaskPlanner.js` is present, or load unpacked from the **`browser-extension/`** folder (not `dist`) after a clean clone.

## Usage

1. Click extension icon.
2. (Optional) Open **Extension settings** and set `Server URL`.
3. Click **Sign in (OAuth)**.
4. If prompted, click **Grant browser permissions** to approve required host/tab access.
5. Complete DSphere OAuth portal authorization.
6. Extension popup shows signed-in profile.

## Bridge Runtime

After sign-in, the extension registers a worker capability set with DSphere server and starts polling:

- `customers.export.csv`
- `bridge.generic.dom_extract_csv`

Bridge lifecycle endpoints:

- `POST /api/dspherecli/extension-bridge/workers/register`
- `POST /api/dspherecli/extension-bridge/tasks/claim`
- `POST /api/dspherecli/extension-bridge/tasks/:id/heartbeat`
- `POST /api/dspherecli/extension-bridge/tasks/:id/complete`
- `POST /api/dspherecli/extension-bridge/tasks/:id/fail`

Planner WebSocket action used by extension runtime:

- `runner.cli.extension.planStep`
- By default the extension sends **`pageContext.domHtml`** (main document `outerHTML`, UTF‑8 cap **400000** bytes unless task payload `plannerDomMaxBytes` overrides) and **does not** attach a viewport screenshot unless **`plannerAttachScreenshot: true`** / CLI **`--planner-attach-screenshot`**, **`forceVision`**, recovery after failed actions, back-to-back **`wait`**, or **coordinate fallback** after failed DOM clicks. Task payload **`plannerMinimalContext: true`** or CLI **`--planner-minimal-context`** omits `domHtml`; pair with **`--planner-attach-screenshot`** (or **`forceVision`**) if the planner needs pixels.
- Server AI planner returns next action; extension executes it locally and loops until finish/extract.

## CLI live log

**Deferred extractor review:** with **`--review-cli-extractor`** (TTY only, not with **`--json`**), after the Node `extractor_script` step the CLI prints the extracted table (or error), prompts once per run, and if you describe what is wrong it **re-runs code-agent extractor generation on cached DOM/context** with your feedback appended to the goal. This does **not** start a new bridge task. Limit reruns with **`--review-max-reruns`** (default 5).

When you run `dsphere browser-extension …` from the terminal, the CLI polls the bridge task (default **`--poll-ms 1000`**) and prints a **timestamped live stream**: task status changes, every heartbeat `progressEvent` (including **`planner_plan_step_started`**, **`planner_plan_step_waiting`** while the AI round-trip is in flight, **`planner_plan_step_finished`**), then a short **summary** when the task finishes. Use `--verbose` for full JSON payloads on each event; use `--no-live-conversation` to suppress only the large planner request/response blocks (other progress lines still stream). For faster updates in interactive runs, try **`--poll-ms 500`** (avoid very low values in CI).

## Planner loop (`bridge.generic.web_task`)

- **Default planner input**: **DOM** as **`pageContext.domHtml`** (raw capture, UTF-8-capped) when `plannerMinimalContext` is unset. Extension-side LLM-ready conversion is removed; markdown/structured conversion runs in CLI `domCleaner`. **Screenshots**: off by default; enable with **`plannerAttachScreenshot`** / **`--planner-attach-screenshot`** or **`forceVision`**; otherwise only recovery / coordinate-fallback captures. With **`plannerMinimalContext`** there is no `domHtml` unless you attach screenshots.
- **Model-side extraction (CSV/TSV default)**: For `outputSpec.format` **`csv`** or **`tsv`**, the extension sends **`modelDomExtraction: true`** so the planner returns **`emit_extracted_data`** with **`columns`** and **`rows`** derived from sanitized `domHtml` / structured text (no in-extension `extract_table` scrape). Opt out with task payload **`useLegacyDomExtractTable: true`** or CLI **`--legacy-dom-extract-table`**; or set **`modelDomExtraction: false`** / **`--no-model-dom-extraction`** for non-tabular behavior tuning.
- **Automation modes & deterministic extract (server)**: Set **`automationMode`** (**`auto`** \| **`navigation`** \| **`form_fill`** \| **`general_ui`** \| **`dom_ready_extraction`**), optional **`extractionSchema`**, and optional overrides **`domDatasetReady`** / **`deterministicExtraction`**. CLI: **`--automation-mode`**, **`--dom-dataset-ready`**, **`--deterministic-extraction`**, **`--extraction-schema`**, **`--extraction-schema-json`**. **By default** the extension **does not require** **`--dom-dataset-ready`**: each plan step runs **`computeDomDatasetReadiness`** (shared **`dsphere-cli/src/domExtract/domDatasetReadinessHeuristic.js`**) on captured DOM + structured text + table/body samples and sets **`pageContext.extractionSignals`**, then **`domDatasetReady`** / **`deterministicExtraction`** for that step. Use payload overrides to **force** readiness on or off. When server gates pass and **text-only** planning, **`tryExtensionDeterministicExtract`** runs from **`domLlmStructuredText`** / segments. **`--plan-step-progress-tick-ms`** (or **`planStepProgressTickMs`**, **`0`** to disable) controls **`planner_plan_step_waiting`** heartbeats.
- **Steps**: Default **20** planner/action iterations (max **64**), overridable via task payload `maxSteps` or CLI `--max-steps`.
- **Selectors**: Actions run in the page with `document.querySelector`. Non-standard pseudo-selectors (e.g. `:has-text('…')`) are supplemented by **text/label fallbacks** for clicks (buttons, links, table rows) when `nextAction.text` or the broken selector contains a hint.
- **Vision coordinate fallback**: After **clickFailThreshold** consecutive failed **click** steps (default **3**, payload `clickFailThreshold` or CLI `--click-fail-threshold`), the next planner step **always** includes a tab screenshot. The server sets `coordinateFallback` so the model should return **`click_xy`** with **x,y in screenshot pixel space**; the extension maps to viewport CSS coordinates and dispatches pointer/mouse events at that point.
- **OS computer fallback**: If **`click_xy`** still fails in-page, the extension emits a single bridge progress event **`web_task_computer_fallback`** (payload includes `hint`). From the CLI, pass **`--os-click-fallback`** on `dsphere browser-extension` so after the bridge task finishes it runs **`dsphere computer`** once against the **desktop** screenshot to perform a real mouse click (keep the browser window focused). Set task payload **`emitComputerFallbackEvent: false`** to suppress the progress event.

Use `--tab-url "http://localhost:5173/…"` so the active tab is never another extension’s `chrome-extension://` page.

## Agent DoorKeeper (orchestration)

- CLI: `dsphere browser-extension --doorkeeper --goal "…"` (or set `DSPHERE_DOORKEEPER=1`) opens a server orchestration session, attaches `orchestrationSessionId` to the bridge task, and polls WebSocket directives while waiting. On `RUN_COMPUTER`, the CLI runs local computer automation then **acks** the directive so the next extension `planStep` receives **`doorkeeperContext`** (resume metadata).
- Extension: when `orchestrationSessionId` is present on the claimed task, planner calls use `agent.doorkeeper.ai.invoke` and each step reports via `agent.doorkeeper.agent.report`.
- Optional: with `DSPHERE_DOORKEEPER=1` and `DSPHERE_ORCH_SESSION_ID=<session>`, several CLI modules route planner traffic through `agent.doorkeeper.ai.invoke` (see `dsphere-cli/src/agentDoorkeeper/wsInvoke.js`).

## Related: Standalone File Extraction

For files already on disk (no browser needed), use `dsphere extractor` instead of the bridge extension. It runs a multi-step AI planner pipeline with generic structure detection directly on local HTML, markdown, JSON, or text files:

```bash
dsphere extractor ./exhibitors.md --goal "extract name, email, website"
```

See [dsphere-cli TECHNICAL.md § 17](../../../TECHNICAL.md) for architecture details.

## Notes

- This extension auth flow follows DSphere CLI OAuth endpoints.
- Server redirect validation supports Chromium extension callback domains.
- If sign-in opens the wrong host (for example `http://` behind HTTPS) or session reuse never works, set **`DSPHERE_PUBLIC_BASE_URL`** on the API server to the exact origin you use in **Server URL** (see `server/.env.example`). Optionally **`DSPHERE_TRUST_FORWARDED_ORIGIN=true`** when a trusted reverse proxy sets **`X-Forwarded-Proto`** / **`X-Forwarded-Host`**.
