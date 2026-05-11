# DSphere CLI

`dsphere-cli` is an agentic desktop computer use AI agent(AI controlling a computer like a human). The technical path combines perception → reasoning → action → memory → feedback loop.

Computer-use system typically follows this structure:

```
            User
             │
             ▼
       Agent Controller
             │
    ┌────────┴─────────┐
    ▼                  ▼
```

   Task Planner        Memory Engine
        │                  │
        ▼                  ▼
   Perception Layer   Vector Database
        │
        ▼
   Action Generator
        │
        ▼
   Execution Engine
        │
        ▼
   Computer Environment

## Multi-Agent Design

Large systems separate responsibilities:
Controller Agent
     │
     ├── Planner Agent
     │
     ├── Vision Agent
     │
     ├── Executor Agent
     │
     └── Memory Agent

agent/
 ├── core
 │   ├── orchestrator.ts
 │   ├── planner.ts
 │
 ├── perception
 │   ├── screenshot.ts
 │   ├── vision.ts
 │
 ├── actions
 │   ├── click.ts
 │   ├── type.ts
 │   ├── scroll.ts
 │
 ├── executor
 │   ├── mouse.ts
 │   ├── keyboard.ts
 │
 ├── memory
 │   ├── episodic.ts
 │   ├── semantic.ts
 │
 └── tools
     ├── browser.ts
     ├── terminal.ts

Unified AI Agent
      │
      ├── Browser Agent
      ├── Browser Extension Agent
      ├── Computer Agent
      ├── Terminal Agent
      ├── File Agent
      └── API Agent

Current runner capability is fixed to concurrency `1`.

## 1) What this runner does

End-to-end lifecycle for one run:

1. Register/heartbeat runner to backend:
  - `POST /api/dspherecli/heartbeat`
2. Poll and lease queued jobs:
  - `POST /api/dspherecli/jobs/next`
3. Execute job script locally
4. Upload execution log and artifacts:
  - `POST /api/upload`
  - `POST /api/runs/:id/artifacts`
5. Report final result:
  - `POST /api/runs/:id/complete`

Expected run status flow:

- `queued -> running -> passed|failed|timeout|cancelled`

## 2) Prerequisites

- Node.js 20+ recommended (Node 22 is preferred in this repo).
- Backend server is running and reachable from this machine.
- Runner token (if your backend enforces auth).

## 3) Install and start dsphere-cli

### One-line install (recommended)

**Windows (PowerShell):**

```powershell
powershell -c "irm https://dsphere.ai/install.ps1 | iex"
```

**macOS / Linux:**

```bash
curl -fsSL https://dsphere.ai/install.sh | bash
```

These scripts install Node.js if needed, install dsphere-cli via npm, and run `dsphere setup` to configure Python dependencies.

### npm install (if you already have Node.js 20+)

```bash
npm install -g dsphere-cli
dsphere setup
dsphere doctor
```

### Development install (from source)

```powershell
cd dsphere-cli
npm run build
copy .env.example .env
```

`npm run build` performs a full dependency bootstrap:

- Installs Node.js packages (`npm install`)
- Installs Python packages used by computer control (`pyautogui`, `pygetwindow`, `python-dotenv`)

Edit `.env`, then start:

```powershell
npm start
```

Development mode (auto-restart on file changes):

```powershell
npm run dev
```

On successful startup, you should see logs like:

- `[Runner] starting desktop runner...`
- `[Runner] server=... machine=...`
- `[Runner] poll loop started (...)`

## 4) `.env` reference (every parameter)

All values are loaded from `dsphere-cli/.env`.

### Backend connection and identity

- `RUNNER_SERVER_URL`
  - Backend base URL for all runner API calls.
  - Example: `http://localhost:8443`
  - Required for real execution.
- Signed-in user session
  - Runner loads user identity from `.dsphere-session.json` created by `dsphere signin`.
  - The signed user id is used to load backend runner config (`/api/dspherecli/config`).
  - Desktop runner runtime settings are configured in:
    - `Technical Center -> Desktop Runner Configuration`
  - This includes:
    - `jobFolderPath` / `userRole`
    - machine identity and runner version
    - polling/heartbeat/request/exec timeouts
    - workspace and log directories
    - keep workspace / verbose / headless switches

### Computer goal-check tuning

- `DSPHERE_GOAL_CHECK_EVERY_STEPS`
  - Screenshot goal-check cadence for `dsphere computer`.
  - Default: `2` (run screenshot verification every 2 steps).
  - Range: `1` to `8` (lower = stricter/more checks, higher = fewer checks).
- `DSPHERE_GOAL_CHECK_MIN_CONFIDENCE`
  - Minimum screenshot verifier confidence required before accepting screenshot-based completion.
  - Default: `0.75`.
  - Range: `0.1` to `1.0`.
  - If screenshot verification is unavailable or below threshold, runtime falls back to result-signal checks when applicable.

### Computer snapshot-memory aging tuning

- `DSPHERE_COMPUTER_PROFILE_TTL_HOURS`
  - Maximum profile age before snapshot-memory coordinates are excluded from replay.
  - Default: `336` (14 days).
  - Lower values force fresher profiles after app UI updates.
- `DSPHERE_COMPUTER_PROFILE_HALF_LIFE_HOURS`
  - Half-life for profile score decay; older profiles are progressively deprioritized before TTL.
  - Default: `72` (3 days).
  - Lower values make replay favor newer coordinate profiles faster.

### Computer performance tuning + rollout flags

- `DSPHERE_COMPUTER_NON_JSON_FALLBACK_WAIT_CAP`
  - Maximum consecutive non-JSON fallback waits before forcing hard local finish fallback.
  - Default: `4`.
- `DSPHERE_COMPUTER_ENABLE_PROFILE_TAIL_CONTINUATION`
  - Enables bounded local continuation after snapshot-memory profile steps are exhausted.
  - Default: `true` (set `false` for rollback).
- `DSPHERE_COMPUTER_ENABLE_HARD_FALLBACK`
  - Enables hard local fallback path for repeated non-JSON planner behavior.
  - Default: `true` (set `false` for rollback).
- `DSPHERE_COMPUTER_ENABLE_FAST_WINDOW_FOCUS`
  - Enables fast-path foreground check before platform focus operations.
  - Default: `true` (set `false` for rollback).
- `DSPHERE_COMPUTER_WINDOW_WAIT_POLL_MS`, `DSPHERE_COMPUTER_WINDOW_WAIT_TIMEOUT_MS`
  - Control foreground wait polling frequency and timeout tiers.
  - Defaults: `180` and `6500`.
- `DSPHERE_COMPUTER_SNAPSHOT_FOCUS_WAIT_MS`, `DSPHERE_COMPUTER_SNAPSHOT_LAUNCH_WAIT_MS`, `DSPHERE_COMPUTER_SNAPSHOT_SETTLE_MS`
  - Control snapshot focus/launch wait budget and post-launch settle sleep.
  - Defaults: `2200`, `4200`, and `150`.
- `DSPHERE_COMPUTER_VERBOSE_AI_PAYLOAD`
  - `0` by default (CLI truncates prompt/response payloads in progress logs).
  - Set to `1` for full payload logs.

### Computer benchmark command

Run baseline-vs-optimized benchmark (3 canonical goals x 5 runs by default):

```bash
npm run benchmark:computer
```

Custom runs/goals:

```bash
node scripts/computer-benchmark.js --runs 5 --goal "open calculator and calculate 1 + 1" --goal "open notepad and type hello world"
```

## 5) Check job execution and results

### Runner-side checks

Watch terminal output in `dsphere-cli`:

- Idle message: `[Runner] poll ok, no queued jobs.`
- Job leased: `leased job "..."`
- Completion: `completed with passed|failed|timeout`

If `CLI_RUNNER_KEEP_RUN_WORKSPACE=true`, inspect files in:

- `<CLI_RUNNER_WORKSPACE>/<runId>/execution.log`
- `<CLI_RUNNER_WORKSPACE>/<runId>/test-results/...` (trace/video/screenshots)

### UI-side checks

- Open inventory detail `Jobs` tab.
- Verify status/timestamps.
- Open job detail drawer for:
  - `resultSummary`
  - artifact links

### API-side checks

- `GET /api/runs/:id`
- `GET /api/test-cases/:id/runs`

## 8) Troubleshooting

- Runner does not pick jobs:
  - Check `RUNNER_SERVER_URL`, token, and backend availability.
  - Confirm runner heartbeat registration logs.
- Jobs timeout frequently:
  - Increase `CLI_RUNNER_EXEC_TIMEOUT_MS`.
- Need deeper debugging:
  - Set `CLI_RUNNER_KEEP_RUN_WORKSPACE=true`
  - Set `CLI_RUNNER_VERBOSE=true`

## 9) Notes

- Runner expects leased jobs to include `scriptContent`.
- Job scripts are executed as standalone Node.js scripts.
- Only one runner instance can run in the same workspace (lock file based).
- Runner scans local RDTASK queue JSON files only when backend runner config provides `jobFolderPath` (configured from Technical Center), then claims the oldest valid task before polling backend APIs.
- RDTASK required metadata:
  - `sourceProject.name`
  - `sourceProject.filePath`



## 11) Tiny Team Playbook (RDTASK)

Use this when your team wants to dispatch implementation jobs to dsphere-cli and let Cursor pick them up.

### 11.1 Roles and ownership

1. **Task Author (PM/Tech Lead/QA)**
  - Creates one JSON file per job from `dsphere-cli/rdtask.template.json`.
  - Must provide:
    - `sourceProject.name`
    - `sourceProject.filePath`
  - Drops file into: `<jobFolder>/queue/`
2. **Runner Operator (Engineer on dsphere-cli machine)**
  - Sets Runner Config in QA page:
    - `jobFolderPath`
    - `userRole`
  - Starts runner and keeps it online.
3. **Implementer (Cursor user)**
  - Picks claimed RDTASK and implements it in repo.
  - Marks result by moving job to done/blocked convention used by team (if enabled in your process).

### 11.2 One-time setup

1. Open QA -> Environment -> **Runner Config** and set:
  - Job folder path (example: `C:\runner-jobs`)
  - User role (example: `developer`)
2. Ensure local folders exist (runner auto-creates if missing):
  - `<jobFolder>/queue`
  - `<jobFolder>/claimed`
  - `<jobFolder>/invalid`
3. Start runner:

```powershell
cd dsphere-cli
npm start
```

### 11.3 Exact "pick next rdtask" flow

1. **Task Author** creates file:
  - Path: `<jobFolder>/queue/<timestamp>_<slug>.json`
  - Template: `dsphere-cli/rdtask.template.json`
2. **Runner** claims oldest valid file:
  - Moves it to `<jobFolder>/claimed/`
  - Invalid schema goes to `<jobFolder>/invalid/`
3. **Implementer** sends this message to Cursor:
  - `Pick next rdtask from <jobFolder>/claimed and implement it.`
4. Cursor reads the claimed task, implements code, and reports verification.

### 11.4 Required JSON fields (minimum)

```json
{
  "id": "rdt_20260301_001",
  "title": "Implement feature X",
  "status": "queued",
  "sourceProject": {
    "name": "example-project",
    "filePath": "client/components/example/ExampleComponent.tsx"
  }
}
```

## 12) DSphere CLI (`dsphere`)

The `dsphere` command is a unified CLI for authentication, daemon management, RDTASK operations, and project tooling — all from a single terminal command.

### 12.1 Install the CLI

**Quick install (recommended):**

```bash
# Windows (PowerShell)
powershell -c "irm https://dsphere.ai/install.ps1 | iex"

# macOS / Linux
curl -fsSL https://dsphere.ai/install.sh | bash
```

**npm install (requires Node.js 20+):**

```bash
npm install -g dsphere-cli
dsphere setup
```

**Development install (from source):**

```bash
cd dsphere-cli
npm run build
npm link
```

After installation, the `dsphere` command is available globally. Verify with:

```bash
dsphere doctor
dsphere help
```

If you prefer not to link globally, all commands are also available via npm scripts or direct invocation:

```bash
node src/cli.js help
npm run dsphere -- help
```

### 12.2 Authentication

Sign in before using commands that require a user identity. Session credentials are stored locally in `.dsphere-session.json`.

**Sign in with password (interactive):**

```bash
dsphere signin
dsphere signin --email user@example.com
```

You will be prompted for your password interactively (masked input).

**Sign in with password (non-interactive):**

```bash
dsphere signin --email user@example.com --password mysecret
```

**Sign in with email verification code (OTP):**

```bash
dsphere signin --email user@example.com --code
```

This sends a verification code to your email. You will be prompted to enter the code. You can also pass the code directly:

```bash
dsphere signin --email user@example.com --code 123456
```

**Sign in with browser OAuth and preselect tenant (automation-friendly):**

```bash
dsphere signin --oauth --tenant a69439cf-ca4c-40e3-9d87-5b5400615533
```

**Check current session:**

```bash
dsphere whoami
```

**Sign out (clear stored session):**

```bash
dsphere signout
```

### 12.3 Daemon Management

The runner operates as a background daemon by default. Logs are written to `CLI_RUNNER_LOG_DIR`.

**Start the daemon (background):**

```bash
dsphere start
```

**Start in foreground (blocking, for debugging):**

```bash
dsphere start --foreground
```

**Check daemon process ID:**

```bash
dsphere pid
dsphere pid --json
```

**Check daemon status (full details):**

```bash
dsphere status
```

**Stop the daemon:**

```bash
dsphere stop
```

**Show current configuration:**

```bash
dsphere config
dsphere config --json
```

**Show currently active AI models:**

```bash
dsphere ai-models
dsphere ai-models --json
```

### 12.4 RDTASK Commands

Manage RDTASK job queue files from the terminal.


| Command                                                                | Description                                        |
| ---------------------------------------------------------------------- | -------------------------------------------------- |
| `dsphere rdtask:list`                                                  | List all jobs across queue/claimed/invalid buckets |
| `dsphere rdtask:list --bucket claimed`                                 | Filter by bucket                                   |
| `dsphere rdtask:create --title "..." --product-line "..."`             | Create a new job in the queue                      |
| `dsphere rdtask:claim`                                                 | Claim the next queued task                         |
| `dsphere rdtask:move --file ./claimed/task.json --to completed`        | Move a job between buckets                         |
| `dsphere rdtask:delete --file ./claimed/task.json`                     | Delete a job file                                  |
| `dsphere rdtask:update --file ./claimed/task.json --title "New title"` | Update job title or description                    |
| `dsphere rdtask:prompt --file ./claimed/task.json`                     | Build a Cursor prompt for a task                   |
| `dsphere rdtask:cursor --file ./claimed/task.json`                     | Claim + hand off to Cursor agent                   |


### 12.5 Project and Archive Commands

**Scan project rules:**

```bash
dsphere scan-rules --path ../client --project-name dsphere-client
```

**List conversation archives for a task:**

```bash
dsphere archives --task-id rdt_001
```

**Read a specific archive:**

```bash
dsphere archive --path .dsphere/.coding/.conversation/20260301_...
```

### 12.6 Browser Automation

`dsphere browser` routes browser automation tasks to the computer-use runtime by default:

```bash
dsphere browser --goal "find the top 5 twitter accounts that has the most followers in the ai fields"
```

The browser command classifies the goal and reroutes to `dsphere computer browser` for execution.

#### 12.6.1 Upfront Automation Task Typing

Automation commands now classify goals before execution and apply a workflow profile:

- Classification dimensions:
  - `appScope`: `single_app | multi_app`
  - `runtimeScope`: `browser | native | mixed`
  - `interactionMode`: `text_content | click_through | mixed`
- Route decision:
  - `dsphere message` maps automation prompts to `browser` or `computer`.
  - `dsphere browser` / `dsphere computer` can auto-reroute when confidence is high and route mismatch is detected.
- Profile behavior:
  - Browser profiles bias navigation/extraction strategy from classification hints.
  - Computer profiles bias text-first vs click-first planning and app-focus checks.
- Memory print:
  - Automation progress memory now stores normalized `automationProfile` fields (`profileId`, route, app/runtime/interaction dimensions, confidence) for profile-aware hint reuse.

Example:

```bash
dsphere message --dry-run --message "open example.com and extract headline"
```

Checkpoint reset for repeated multi-agent messages:

```bash
dsphere message --reset-checkpoint --message "open browser ... then export csv ... then send file"
```

### 12.7 Standalone Data Extraction (`dsphere extractor`)

Extract structured data from a local file (HTML, markdown, JSON, CSV, plain text) using AI-powered pattern discovery:

```bash
dsphere extractor ./page.html --goal "Extract company names, websites, and phone numbers"
dsphere extractor ./exhibitors.md --goal "extract exhibitor name, stand, email" --strategy planner --verbose
dsphere extractor ./data.json --goal "Extract product entries" --format tsv --output products.tsv
```

The extractor runs a **multi-step planner pipeline** by default (`--strategy auto` or `--strategy planner`):

1. **Explore structure** — detect entity boundaries and discover field patterns (markdown links, key-value lines, heading-then-value pairs) from the content.
2. **Design extraction rules** — synthesize a field-rule plan from discovered patterns and user goal.
3. **Write script** — generate a JavaScript extraction script (AI-generated or deterministic fallback).
4. **Execute and repair** — run the script, diagnose quality issues, and iterate.
5. **Validate output** — verify extraction coverage and data quality.

Alternative strategies: `--strategy deterministic` (regex DSL), `--strategy legacy-relay` (single-shot JS relay).

Artifacts (source copy, compiled markdown, planner step logs, generated scripts, validation reports) are archived under the standard runner workspace:

```
.runner-workspace/automation/<taskSessionId>/
  source.md                  # Input file copy
  planner/
    step1-structure.json     # Discovered entity separator and fields
    step2-rules.json         # Field extraction rules
    step3-script.js          # Generated extractor script
    step4-final-script.js    # Final script after repair iterations
    step5-validation.json    # Quality validation result
```


| Flag               | Description                                                  |
| ------------------ | ------------------------------------------------------------ |
| `--goal`           | Describe what data to extract (required)                     |
| `--strategy`       | `auto` (default), `planner`, `deterministic`, `legacy-relay` |
| `--output` / `-o`  | Output file path (default: `./extracted-data.csv`)           |
| `--format`         | `csv` (default) or `tsv`                                     |
| `--max-retries`    | Max repair iterations (default: 3, range: 1–10)              |
| `--workspace`      | Override runner workspace root                               |
| `--verbose` / `-v` | Show per-step diagnostics                                    |
| `--dry-run`        | Analyze structure without AI calls                           |
| `--json`           | Output final result as JSON                                  |


### 12.8 Memory System and Local Embedding (QMD)

The CLI records interaction history in a local JSONL journal and indexes it for semantic search. Two embedding backends are supported:

- **Server** (default) — embeddings generated server-side via the configured AI model's OpenAI-compatible API.
- **Local QMD** — embeddings generated entirely on-device using [QMD](https://gitee.com/aiwep/qmd) (`@tobilu/qmd`), which runs GGUF models via `node-llama-cpp`. No server or API key required.

#### 12.8.1 Install QMD

```bash
npm install -g @tobilu/qmd
```

Requires Node.js >= 22. On first use QMD automatically downloads three small GGUF models (~2 GB total) to `~/.cache/qmd/models/`.

#### 12.8.2 Configure the Embedding Backend

**Option A — UI (recommended):**

1. Open **System Configuration -> AI Models -> Module Model Assignment**.
2. Find the **CLI Memory Embedding** row.
3. Select **Local - QMD (on-device)** from the dropdown.
4. Save.

The same option is available in **Technical Center -> CLI AI Model Assignments -> Memory Embedding**.

**Option B — Environment variable:**

```bash
# In dsphere-cli/.env
DSPHERE_MEMORY_EMBEDDING_BACKEND=local_qmd
```

#### 12.8.3 Bulk Sync Existing Memory to QMD

After switching to QMD, run a one-time sync to export existing journal entries and generate local embeddings:

```bash
dsphere memory sync-qmd
```

This command:
1. Reads all indexable journal envelopes from the JSONL store.
2. Writes each as a markdown file to `{workspaceDir}/.dsphere/.memory/qmd-docs/`.
3. Registers a QMD collection named `dsphere-memory` (with `--mask "**/*.md"`).
4. Runs `qmd update` to index new/changed files into SQLite + FTS5.
5. Runs `qmd embed` to generate local vector embeddings (~300MB embedding model).

Flags:

| Flag              | Description                                    |
| ----------------- | ---------------------------------------------- |
| `--dry-run`       | Show what would be synced without writing files |
| `--force`         | Force re-embed all documents                   |
| `--workspace-id`  | Override workspace identifier                  |

#### 12.8.4 How It Works

When the QMD backend is active:

- **Indexing**: each new memory envelope is written as a `.md` file to the QMD collection directory. Run `dsphere memory sync-qmd` periodically to index new files (`qmd update`) and generate embeddings (`qmd embed`).
- **Search**: `dsphere` queries QMD via `qmd vsearch --json` for semantic similarity search over the collection. Results are mapped back to interaction IDs for context injection.
- **Hybrid search**: use `qmd query` for QMD's full pipeline (BM25 + vector + LLM re-ranking) for higher-quality results.

#### 12.8.5 Memory Commands

```bash
dsphere memory health              # Show journal/ack/sync health
dsphere memory reindex             # Backfill LanceDB vector store (server backend)
dsphere memory sync-qmd            # Export journal to QMD and run local embedding
dsphere memory sync-qmd --dry-run  # Preview without writing
```

#### 12.8.6 QMD Standalone Usage

QMD can also be used directly for ad-hoc searches over the memory collection:

```bash
# Keyword search
qmd search "customer creation" -c dsphere-memory

# Semantic search
qmd vsearch "how to deploy production" -c dsphere-memory

# Hybrid search with re-ranking (best quality)
qmd query "browser automation for form filling" -c dsphere-memory

# Check collection status
qmd status
```

### 12.9 Global Options


| Flag                 | Description                                                                             |
| -------------------- | --------------------------------------------------------------------------------------- |
| `--json`             | Output as JSON instead of formatted text                                                |
| `--help`             | Show help message                                                                       |
| `--email`            | Email address for signin                                                                |
| `--password`         | Password for signin (omit for interactive prompt)                                       |
| `--code`             | Email verification code for OTP signin                                                  |
| `--tenant`           | Tenant ID for OAuth signin (skip interactive tenant selection)                          |
| `--tenant-id`        | Alias of `--tenant`                                                                     |
| `--file`             | File path (for move/delete/update/prompt)                                               |
| `--to`               | Destination bucket (for move)                                                           |
| `--title`            | Job title (for create/update)                                                           |
| `--description`      | Job description (for create/update)                                                     |
| `--priority`         | Job priority (for create)                                                               |
| `--product-line`     | Product line name (for create)                                                          |
| `--product-line-id`  | Product line id (for create)                                                            |
| `--task-id`          | Task id (for archives lookup)                                                           |
| `--path`             | Path (for scan-rules, archive)                                                          |
| `--project-name`     | Project name (for scan-rules)                                                           |
| `--bucket`           | Filter by bucket (for rdtask:list)                                                      |
| `--goal`             | Natural-language automation goal (for browser/computer)                                 |
| `--cmd`              | Seed command text for terminal command                                                  |
| `--command`          | Structured command binary for terminal command                                          |
| `--args`             | Structured command arguments for terminal command                                       |
| `--script-file`      | Script file path for terminal command                                                   |
| `--fail-fast`        | Stop immediately on first step failure (for browser)                                    |
| `--debug-artifacts`  | Capture debug screenshots and failure context (for browser)                             |
| `--quiet-progress`   | Hide live progress, show final summary only (for browser)                               |
| `--progress-json`    | Stream machine-readable progress JSON events (for browser)                              |
| `--reset-checkpoint` | Reset saved multi-agent `message` checkpoint and restart from stage 1                   |
| `--strategy`         | Extraction strategy: `auto`, `planner`, `deterministic`, `legacy-relay` (for extractor) |
| `--output` / `-o`    | Output file path (for extractor)                                                        |
| `--format`           | Output format: `csv` or `tsv` (for extractor)                                           |
| `--max-retries`      | Max repair iterations (for extractor)                                                   |
| `--workspace`        | Override runner workspace root (for extractor)                                          |
| `--dry-run`          | Analyze structure without AI calls (for extractor)                                      |
| `--verbose` / `-v`   | Show detailed per-step diagnostics (for extractor, browser)                             |


### 12.10 Quick Reference

```bash
# Auth
dsphere signin                          # Interactive sign in
dsphere whoami                          # Show current user
dsphere signout                         # Clear session

# Daemon
dsphere start                           # Start background daemon
dsphere stop                            # Stop daemon
dsphere pid                             # Show daemon PID
dsphere status                          # Full daemon status

# RDTASK workflow
dsphere rdtask:list                     # See all jobs
dsphere rdtask:claim                    # Claim next queued job
dsphere rdtask:cursor --file ./claimed/task.json  # Hand off to Cursor

# Utilities
dsphere config                          # Show config
dsphere ai-models                       # Show active AI models
dsphere browser --goal "..."            # Run browser task via computer-use runtime
dsphere computer browser --goal "..."   # Run browser-like task via computer-use runtime
dsphere terminal --goal "..."           # Run terminal planner-loop task
dsphere browser --goal "..." --progress-json   # JSON progress stream
dsphere extractor ./file.md --goal "extract names, emails"  # Standalone file extraction
dsphere scan-rules --path ../client     # Scan project rules
dsphere memory health                   # Memory journal health check
dsphere memory reindex                  # Backfill LanceDB vector store
dsphere memory sync-qmd                 # Export memory to QMD + local embed
dsphere help                            # Full help
```

## 13) CLI-only Interface

`dsphere-cli` now uses the command-line interface as the only user interface.