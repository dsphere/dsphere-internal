# DSphere Extension Bridge Contract

This document defines the generic task-session protocol between CLI, server bridge, and browser extension worker.

## Authentication

- All endpoints require user identity from existing DSphere auth headers/cookie path (`x-user-id` via session middleware or explicit header).
- Task sessions are strictly user-scoped: only the same `createdByUserId` can query, claim, heartbeat, complete, or fail.

## Task Session Schema

- `taskSessionId`: bridge task id (UUID)
- `taskType`: extension task handler key, e.g. `customers.export.csv`
- `taskPayload`: task-specific JSON payload
- `tabUrl`: optional target tab URL for browser context
- `outputSpec`: generic output request contract (format, file hints, metadata)
- `correlationId`: caller correlation id for logs/tracing
- `createdByUserId`: owning user id
- `status`: `pending` | `claimed` | `running` | `completed` | `failed` | `expired`
- `createdAt`, `updatedAt`, `expiresAt`, `leaseExpiresAt`
- `claimedByWorkerId`, `claimedAt`, `startedAt`, `finishedAt`
- `result`: structured output (primarily for **completed** tasks; may also be set on **failed** tasks when the extension includes a partial payload on `POST .../fail`, e.g. `planner.cleanedPlannerDom` for CLI archiving after cooperative cancel)
- `error`: structured failure (`code`, `message`, `details`)

### Planner payload (`runner.cli.extension.planStep`)

- `history`: recent executed steps (action + observation). When the last **three** steps share the same action fingerprint, the server adds **`stuckHint`** to the JSON sent to the model so it must change strategy (emit tabular data, pagination, different scroll, `click_xy`, etc.).
- The MV3 worker may also **replace** a duplicated third planner proposal with a **break scroll** (down 1800px / alternating up 720px) so the DOM updates instead of looping.

### In-memory bridge TTL (dev / default store)

- Task session `expiresAt`: default **10m** after create (`DSPHERE_EXTENSION_BRIDGE_TASK_TTL_MS`).
- Claim/worker **lease** `leaseExpiresAt`: default **10m** from last successful heartbeat (`DSPHERE_EXTENSION_BRIDGE_CLAIM_TTL_MS`). Extensions send heartbeats on task start and during long `bridge.generic.web_task` steps (`planner_step_lease_ping`) so slow DOM + AI `planStep` calls do not lose the lease.

## Generic AI-planned web task

`taskType: bridge.generic.web_task`

- CLI sends goal-focused payload:
  - `taskPayload.goal` (required)
  - optional `taskPayload.tabUrl`, `taskPayload.outputSpec`, `taskPayload.maxSteps` (extension default **20**, hard cap **64**, overridable via CLI `--max-steps`)
- Extension worker gathers in-page context and calls the server WebSocket planner (`runner.cli.extension.planStep`) with DOM + optional screenshot. For **`modelDomExtraction`** / `extractor_script`, the planner uses a higher **`max_tokens`** default (**8192**, cap **32000**, override with env `DSPHERE_EXTENSION_PLAN_MAX_TOKENS`) so larger script payloads are not truncated mid-JSON.
- Planner returns JSON `nextAction` steps (`click`, `scroll`, `extractor_script`, `extract_table` when legacy mode, `finish`, etc.).
- Extension executes actions in tab context and posts completion/failure back through task session lifecycle.

### `taskPayload` fields (automation mode, extraction, live progress)

| Field | Type | Description |
| ----- | ---- | ----------- |
| `automationMode` | string (optional) | **`auto`** (default) or **`navigation`**, **`form_fill`**, **`general_ui`**, **`dom_ready_extraction`**. Drives planner rule preamble on the server. |
| `plannerAutomationMode` | string (optional) | Alias for `automationMode`. |
| `domDatasetReady` | boolean / string | Per plan step: **true** when the extension believes the current DOM already holds an extractable listing (see **`pageContext.extractionSignals`**). Set explicitly via task payload to **force true/false**; otherwise computed by **`computeDomDatasetReadiness`** (goal must look CSV/listing-related; signals include multi-segment / bracket blocks / many `li` / `tr` / Algolia-style markers / table headers / long body text sample). **`dom_ready_extraction`** adds a small score boost. |
| `deterministicExtraction` | boolean / string | When **true**, server may run **`tryExtensionDeterministicExtract`** when gates pass. Env **`DSPHERE_EXTENSION_DETERMINISTIC_EXTRACT=1`** forces on. Otherwise the extension sets it **true** when **`modelDomExtraction`** and computed **`domDatasetReady`** for the step, unless explicitly **`false`**. |
| `extractionSchema` | object (optional) | Optional **`{ "columns": [ "col1", … ] }`** to steer deterministic block extract; otherwise columns are inferred from `goal`. |
| `planStepProgressTickMs` | number (optional) | Extension: interval in ms for **`planner_plan_step_waiting`** heartbeats while `planStep` WS request is in flight; **0** / **false** disables. Default ~**12000** ms in the extension. |

**Deterministic extract gates (server):** `deterministicExtraction` (or env), **`modelDomExtraction`**, **`domDatasetReady === true`** (from client heuristic or explicit), and **text-only** planning (**`useVision` false** / no vision-forcing screenshot). **`pageContext.extractionSignals`** documents score, reasons, and threshold for debugging. On success the response includes **`deterministicExtract: true`**, **`emit_extracted_data`**, and **`plannerTerminalTabular`** when applicable. On failure the server falls back to the full planner.

**Bridge `progressEvents` (heartbeat append):** The server keeps the last **200** events per task session (`extensionBridge.service.js`). Extension may emit **`planner_plan_step_started`**, **`planner_plan_step_waiting`** (throttled while AI pending), **`planner_plan_step_finished`**, plus existing types such as **`planner_step_lease_ping`** and **`planner_conversation_row`**. When the user taps **Stop running task** in the extension popup, the background worker sets the cooperative cancel flag and immediately **`POST`s a heartbeat** with **`user_cancel_requested`** so pollers (CLI live view) see cancel intent in real time; the task still completes cooperatively via **`.../fail`** after the next **`throwIfTaskCancelled`** checkpoint (or when the in-flight `planStep` returns).

### CLI polling hints

- While the CLI waits on `GET .../extension-bridge/tasks/:id`, if `status` remains **`pending`** for **30s** / **90s**, it prints warnings to check extension sign-in, site permissions, options **server URL** vs CLI session, and reload after updates — typically no worker has **claimed** the task yet.

## HTML snapshot for CLI-side parsing (`web-extract`)

`taskType: bridge.generic.html_snapshot`

Deterministic path: the extension captures **live DOM HTML** (per frame), returns it in the bridge `complete` payload, and the CLI parses with **Cheerio** (no Cheerio in the MV3 service worker).

### `taskPayload` (create task)

| Field | Type | Description |
| ----- | ---- | ----------- |
| `tabUrl` | string (optional) | When set, worker resolves/focuses a tab whose URL contains this substring (same semantics as other bridge tasks). |
| `maxBytesPerFrame` | number (optional) | Soft cap on UTF-16 / serialized HTML length per frame before truncation. Extension clamps to **4096–5_000_000**; default **1_500_000** if omitted (CLI `web-extract` default; overridable with `--max-html-bytes` or env `DSPHERE_WEB_EXTRACT_MAX_HTML_BYTES_PER_FRAME`). |
| `allFrames` | boolean (optional) | When true (default), snapshot **subframes** as well as the top frame. |

### `result.output` (complete)

```json
{
  "format": "html_snapshot",
  "frames": [
    {
      "html": "<!DOCTYPE html>...",
      "frameHref": "https://example.com/page",
      "title": "Page title",
      "truncated": false,
      "originalByteLength": 120000
    }
  ],
  "metadata": {
    "tabUrl": "https://example.com/page",
    "anyTruncated": false,
    "maxBytesPerFrame": 1500000,
    "allFrames": true,
    "frameCount": 1
  }
}
```

- **`truncated`**: true when the frame HTML was cut to `maxBytesPerFrame`; extraction may be incomplete — callers should raise `--max-html-bytes` or narrow scope.
- **`originalByteLength`**: pre-truncation serialized length (for diagnostics).

### Payload size / limits

- Bridge `POST .../complete` bodies are parsed as JSON. The DSphere app uses **`express.json({ limit: '50mb' })`** (`server/index.js`); the full task `result` must stay under that limit including JSON overhead.
- Worst case scales with **number of frames × per-frame cap**; very large multi-frame pages may still hit the HTTP limit even below 50mb string content — prefer lower `maxBytesPerFrame`, `allFrames: false`, or (future) artifact upload if a page cannot be captured safely.
- **`bridge.generic.dom_extract_csv`** remains unchanged for callers that want CSV built inside the extension.

## WebSocket planner action (extension direct)

The extension can plan each next browser step directly via DSphere WebSocket API:

- Action: `runner.cli.extension.planStep`
- Payload fields:
  - `goal`
  - `taskType`
  - `bridgeTaskSessionId` (optional): bridge **`taskSessionId`**; enables server-side **DOM snapshot cache** for `planStep` when combined with `plannerDomSupply`.
  - `plannerDomSupply` (optional): `full` (default) — extension sends `pageContext.domHtml`; `reuse_server` — omit `domHtml` and reuse the last cached snapshot for this **`bridgeTaskSessionId`** when the normalized URL matches (extension uses this only after a **`wait`** on the same URL; on cache miss the server returns `domCache.status: miss` and the extension retries with `full`).
  - `plannerDomServerCache` (optional): set **`false`** to disable server DOM reuse (extension always uses `full`).
  - `plannerDomSegments` (optional): default **on** — after sanitize, split **`body`** into **`pageContext.domHtmlSegments`** (string array) at each **top-level `h1`–`h4`**; blocks before the first heading are one chunk (listing cards without headings stay together). **`pageContext.domHtml`** remains the UTF‑8–capped join. Set **`false`** to send a single `domHtml` blob only.
  - `plannerDomLlmStructuredText` (optional): default **on** — extension sends **`pageContext.domLlmStructuredText`**: plain-text **bracket sections** (`[Entity]` or `[heading]`), **`Key: value`** lines, **`Items:`** bullet lists, **`Table:`** rows; same `plannerDomMaxBytes` cap. Set **`false`** to omit.
  - `pageContext` (title/url/samples; by default includes **`domHtml`** — captured up to a hard cap, **always sanitized** with DOM Cleaner (`plannerDomCleanProfile`: `minimal` / `balanced` / `aggressive`): removes listed subtrees (**`script`/`style`/`svg`/iframes, `nav`/`footer`/`header`/`aside`**, …), keeps only **`a[href]`** and **`img[alt]`** (non-empty alt), strips **all other attributes**, clears **`javascript:`** / **`data:image`** on **`href`**, **flattens** to semantic elements (**`h1`–`h4`**, **`p`**, **`ul`/`ol`/`li`**, **`table`/`tr`/`td`/`th`**, **`a`**, **`img`**, **`br`**) — **`div`/`span`** and other disallowed non-void tags **unwrapped**, disallowed voids dropped (**`flattenedTags`**); **structure pass** ensures **`ul`/`ol`** children are **`li`** only and wraps loose / inline runs in **`body`/`td`/`th`** in **`p`** (**`structureNormalizations`**); **text nodes** trimmed via **`cleanPlannerAggressiveText`** (`\s+` → space, `\n+`, **`trim`**); **duplicate text nodes** removed in document order (**`dedupedTextNodes`**, first occurrence kept) then **empty-wrapper prune** again; **segmentation**: optional **`domHtmlSegments`** (2+ chunks) plus joined **`domHtml`**; **`domLlmStructuredText`** compact plain-text view for the model; **serialized `body` fragment** (no `<html>` shell) with **newlines before block tags**; prunes empty wrappers; **`aggressive`** also removes **`button`** / `role="button"` / modal-class hooks; then UTF‑8 capped to `plannerDomMaxBytes` — unless task payload `plannerMinimalContext`, which skips full DOM capture)
  - `history` (prior actions + observations)
  - `plannerAttachScreenshot` (optional boolean): when **true**, extension attaches a **viewport screenshot** on **every** `planStep`. Default is **no** routine screenshots: omit `imageInput` unless **`forceVision`**, **`plannerAttachScreenshot`**, recovery after failed actions / back-to-back **`wait`**, or **coordinate fallback** after repeated failed DOM clicks.
  - `forceVision` (optional boolean): when **true**, extension always attaches a screenshot each step (same effect as always-on vision for the planner).
- `modelDomExtraction` (optional boolean): when **true**, planner uses **`extractor_script`** (model returns `nextAction.extractorScript` JavaScript function body). The extension **does not** run that script in the page: it returns **`result.planner.pendingCliExtractor`** (script + full cleaned DOM **`context`**) and **`result.output.metadata.cliExtractorPending: true`** with empty **`columns`/`rows`**. The **DSphere CLI** runs the extractor in **Node** (**jsdom** + **`vm`**) after the bridge task completes, populates **`columns`/`rows`**, builds **`artifacts`**, then writes **`--output`**. The bridge **`/complete`** handler still adds UTF‑8 BOM CSV/TSV **`artifacts[].contentBase64`** when **`rows`** are already non-empty on submit. When **false** or omitted with legacy **`useLegacyDomExtractTable`**, planner may use **`extract_table`** + in-tab DOM extract.
  - **Deferred CLI run**: the DSphere CLI writes **`planner-dom-cleaned.html`** (and **`planner-dom-clean-meta.json`**) under **`<workspaceDir>/browser-extension/deferred-extract/<taskSessionId>/`**, then runs the script in Node (**jsdom** + **`vm`**) with HTML loaded **from that file** (bridge payload still carries DOM for the write; execution does not depend on re-parsing an enormous in-memory string when workspace is configured). Globals: **`document`**, **`window`** (jsdom), **`context`**, **`DOMParser`**, **`URL`**, **`console`**. **`require('context')`** is aliased to **`context`** only (do not use **`require`** for npm modules). Script body must be **synchronous** (return **`{ columns, rows }`**, not a Promise). **`result.output.metadata`** may include **`cliExtractorDomHtmlFile`** / **`cliExtractorDomMetaFile`** (paths relative to workspace).
  - `imageInput` (`mimeType`, `dataBase64`) viewport screenshot: present only when the extension captured one for this step (see **`plannerAttachScreenshot`**, **`forceVision`**, recovery, coordinate fallback). **`plannerMinimalContext`** skips **`domHtml`**; combine with **`plannerAttachScreenshot`** or **`forceVision`** if the planner needs pixels. Server sets `useVision` when base64 present.
- Planner DOM cache (in-memory, per server process): **`store`** on each successful `full` `planStep` that includes non-empty `domHtml` (plus optional **`domHtmlSegments`**, **`domLlmStructuredText`**); **`invalidate`** when the bridge task **`/complete`** or **`/fail`** runs. Restart or multi-instance deployments have no shared cache.
- **Terminal tabular store** (in-memory, per bridge `taskSessionId`): retained for compatibility paths (e.g., deterministic extraction / legacy row payloads). Script-first `extractor_script` mode does not require planner row transfer.
- Response:
  - `done`
  - `reason`
  - `expectedResult`
  - `domCache` (optional): `{ "status": "stored" | "hit" | "miss" }` — miss means the client must retry with `plannerDomSupply: full`.
  - `plannerTerminalTabular` (optional): `{ "stored": true, "rowCount": number, "columnCount": number }` — server retained rows for this bridge task; see above.
- `nextAction` (`click|type|press|scroll|wait|extractor_script|extract_table|finish` + action params; `extractor_script` includes **`extractorScript`** function body)
  - `aiWorker` model metadata

## Worker Registration

`POST /api/dspherecli/extension-bridge/workers/register`

Request:

```json
{
  "workerId": "optional-existing-worker-id",
  "extensionId": "chrome-extension-id",
  "extensionVersion": "0.1.0",
  "capabilities": ["customers.export.csv", "bridge.generic.dom_extract_csv", "bridge.generic.html_snapshot"]
}
```

Response:

```json
{
  "workerId": "uuid",
  "capabilities": ["..."],
  "expiresAt": 1742155950286
}
```

## Task Lifecycle Endpoints

1) Create task  
`POST /api/dspherecli/extension-bridge/tasks`

2) Claim next task (extension polling loop)  
`POST /api/dspherecli/extension-bridge/tasks/claim`

3) Heartbeat running task (lease refresh)  
`POST /api/dspherecli/extension-bridge/tasks/:id/heartbeat`

4) Complete task with structured output  
`POST /api/dspherecli/extension-bridge/tasks/:id/complete`

5) Fail task with deterministic error payload  
`POST /api/dspherecli/extension-bridge/tasks/:id/fail`

Body: `workerId`, `error` (`code`, `message`, optional `details`), and optional **`result`**. When **`error.code`** is **`user_cancelled`**, the MV3 worker may attach **`result: { "planner": { "cleanedPlannerDom": { ... }, "conversation": [ ... ], ... } }`** so the last sanitized DOM snapshot is still available to the CLI for **`automation-tasks/.../artifacts/planner-dom-cleaned.html`** even though **`status`** becomes **`failed`**.

6) Read task session status/result (CLI wait loop)  
`GET /api/dspherecli/extension-bridge/tasks/:id`

7) **CLI-driven `extension.planStep` relay** (default for `bridge.generic.web_task` when **`taskPayload.cliDrivenPlanner`** is not **`false`**):  
   - **`POST /api/dspherecli/extension-bridge/tasks/:id/cli-planner-step-request`** — body: **`workerId`**, **`step`**, **`domAttempt`**, **`planPayload`** (same JSON the extension used to send on WebSocket). Server sets **`cliPlannerPending`** and clears **`cliPlannerResponse`**. Returns **`{ seq }`**. Second request while a step is pending → **`409`** `cli_planner_request_conflict`.  
   - **`POST /api/dspherecli/extension-bridge/tasks/:id/cli-planner-step-response`** — body: **`seq`**, **`plannerResponse`** (success) or **`error`** `{ code, message }`. Clears **`cliPlannerPending`**; sets **`cliPlannerResponse`** so the worker’s **`GET`** can unblock.  
   - **`GET .../tasks/:id`** includes **`cliPlannerPending`** and **`cliPlannerResponse`** for the owning user. The **DSphere CLI** `browser-extension` wait loop runs **`TopAiPlanner.extensionPlanStepRpc`** when it sees a pending step and posts the response; the **MV3 worker** only captures DOM / executes **`nextAction`** (no direct `planStep` WebSocket in this mode).  
   - Opt out: **`taskPayload.cliDrivenPlanner: false`** or CLI **`--extension-local-planner`** (extension calls **`runner.cli.extension.planStep`** in-process again).

## Planner model DOM budget (`modelDomExtraction`)

For `extension.planStep` / `runner.cli.extension.planStep` with **`modelDomExtraction: true`**, the server builds the LLM user JSON’s **`pageContext`** with a **UTF-8 byte cap** (default **10000**; override with env **`DSPHERE_EXTENSION_PLANNER_MODEL_DOM_MAX_UTF8_BYTES`**, min **8192**, max **2000000**). **`domHtml` / `domHtmlSegments` in that JSON may be shortened**; the prompt adds **`plannerDomModelSupplyNote`**, **`plannerDomModelTruncated`**, and byte counters so the model knows the sample is **incomplete but structurally authentic**. **Full sanitized HTML** is still used client-side for **`extractor_script`** (**`context.domHtml`** in the tab) and for **server DOM cache** / **`storeExtensionPlannerDom`** (unchanged full **`pageContext`** from the client).

**Listing / directory `extractor_script`:** planner rules warn against broad `section` / grid fallbacks that match only page-level wrappers (often one to two nodes) and prevent link-based extraction. For sites with many detail/profile anchors (for example `a[href*="exhibitor-details"]`), scripts should **dedupe by normalized href**, not only by long or duplicate link text.

## Generic Output Contract

`result` payload supports:

For **`modelDomExtraction`** / `extractor_script`, the extension may **`POST /complete`** with **empty** tabular slots and **`cliExtractorPending`**; the CLI applies the deferred script and **may mark the task failed** locally if the Node run errors or yields no data. Progress may include **`cli_extractor_deferred`** (and **`terminal_agent_script_*`** for the captured script). Server **`complete`** enriches **`artifacts`** only when **`rows`** are already present at submit time. **`terminal_agent_script`** records use **`outcome: deferred_cli`** until the CLI run succeeds (**`success`** with counts) or the command fails.

For **`bridge.generic.web_task`**, **`result.planner`** may include **`cleanedPlannerDom`** on both **completed** and **cooperatively cancelled** runs: the **last** step’s **sanitized** snapshot the extension had locally (**`domHtml`** and/or **`domHtmlSegments`**, optional **`domLlmStructuredText`**, **`domSnapshotMeta`**, URL/title, `plannerDomSupply`). On cancel, this travels on the **`/fail`** body’s optional **`result`**. Steps that use **`reuse_server`** without resending HTML **do not** refresh this field (previous full capture is kept). The CLI **`browser-extension`** command copies this into **`automation-tasks/<taskSessionId>/artifacts/planner-dom-cleaned.html`**. It also writes **`planner-dom-structured.txt`** when the payload includes **`domLlmStructuredText`**, or **derives** that file from the saved HTML (Cheerio, aligned with the in-extension cleaner) when the extension omitted structured text. Paths and a boolean **`structuredTextDerived`** are recorded in **`manifest.json`** under **`plannerDomArchive`**.

The same **`result.planner`** may include **`terminalAgentExtractorScripts`**: an array of **`{ step, capturedAt, outcome, errorMessage?, columnCount?, rowCount?, script }`** entries for each model **`extractor_script`** body (extension captures the script; CLI executes it). The CLI archive writes one **`artifacts/terminal-agent-extractor-step-<step>-<ordinal>-<outcome>.js`** file per non-empty **`script`**, for **completed**, **failed**, and **user-cancelled** tasks (whenever this array is present on the bridge result).

```json
{
  "output": {
    "format": "csv",
    "columns": ["Customer", "Owner", "Stage"],
    "rows": [["Acme", "Alice", "Active"]],
    "metadata": { "tabUrl": "https://..." },
    "artifacts": [
      {
        "kind": "csv",
        "fileName": "customers-export.csv",
        "mimeType": "text/csv",
        "contentBase64": "...."
      }
    ]
  }
}
```

## Extension popup ↔ service worker (MV3)

These are `chrome.runtime.sendMessage` actions used by the extension UI (not HTTP). Documented here so CLI/server operators know how running tasks are surfaced and stopped from the popup.

- **`bridge.status`** — Worker snapshot: `signedIn`, `workerId`, `capabilities`, `running: { active, taskSessionId, taskType }` ( **`active` may come from storage** if the MV3 service worker restarted mid-task ), `workflowRecording: { active, sessionId, taskDescription }`.
- **`bridge.cancelRunningTask`** — When a bridge task is **active** (memory or **persisted snapshot**), sets a cooperative cancel flag and **immediately `POST`s heartbeat `user_cancel_requested`** so pollers see cancel intent. Handlers check between planner steps (e.g. `bridge.generic.web_task` loop). The extension snapshots **`cleanedPlannerDom` immediately before each `planStep` RPC** so cancel during a long model call still includes the latest captured DOM on **`.../fail`**. The task then fails via **`.../fail`** with **Task cancelled by user** / **`user_cancelled`**. If nothing is running, returns `{ cancelled: false, reason: 'no_active_task' }`.

## Idempotent completion / failure (same worker)

- **`POST .../complete`**: If the task is already **`completed`** and `workerId` matches the claim, the server returns **200** with the existing task (duplicate complete is ignored; result is not overwritten).
- **`POST .../fail`**: If the task is already **`completed`**, **`failed`**, or **`expired`** and `workerId` matches, the server returns **200** with the current task (no `bridge_task_not_runnable`). This avoids log noise when the extension finishes successfully then a secondary error path (e.g. `finally`) still calls `fail`.

## Deterministic Error Codes

- `user_cancelled` (extension-reported task failure from popup stop)
- `bridge_auth_required`
- `bridge_task_type_required`
- `bridge_worker_id_required`
- `bridge_worker_capabilities_required`
- `bridge_task_not_found`
- `bridge_task_forbidden`
- `bridge_task_not_claimed`
- `bridge_task_not_runnable`
- `bridge_worker_mismatch`
- `bridge_task_expired`
