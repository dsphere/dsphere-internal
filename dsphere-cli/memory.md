# DSphere CLI Memory System

The CLI memory system records, persists, syncs, and semantically indexes every command interaction so that future NLP routing and automation planning can leverage past context.

---

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────────────┐
│                        CLI Commands / Agents                         │
└──────────────┬───────────────────────────────────────────────────────┘
               │  recordInteractionStart / recordInteractionFinish
               ▼
┌──────────────────────────┐
│   interactionRecorder    │─── normalize ──► memorySchema
│   (write orchestrator)   │
└──┬──────────┬────────────┘
   │          │
   │          ▼
   │  ┌──────────────────┐     ┌──────────────────────┐
   │  │  localMemoryStore │────►│   memorySyncClient   │
   │  │  (JSONL journal)  │     │  (WS batch upload)   │
   │  └──────────────────┘     └──────────┬───────────┘
   │          │                           │
   │          │ last-ack.json ◄───────────┘
   │          │
   ▼          ▼
┌─────────────────────────────────────────────────────────────────────┐
│                   Semantic Index (two backends)                      │
│                                                                     │
│  ┌─ Server backend ─────────────┐  ┌─ Local QMD backend ─────────┐ │
│  │  embeddingClient             │  │  qmdEmbeddingProvider        │ │
│  │  → WS runner.cli.embedding   │  │  → markdown files            │ │
│  │  → vectorMemoryStore (Lance) │  │  → qmd update + qmd embed   │ │
│  └──────────────────────────────┘  └─────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────┘
               │
               ▼
┌──────────────────────────┐
│  memoryRetrievalClient   │  ← NLP routing queries for "memory hints"
│  (unified hint surface)  │
│                          │
│  Priority:               │
│  1. Server vector hints  │
│  2. Local Lance / QMD    │
│  3. Keyword fallback     │
└──────────────────────────┘
```

---

## Core Concepts

### Memory Envelope

Every interaction produces one or more **envelopes** — structured records that capture what happened. Envelopes are normalized by `memorySchema.js` before persistence.

| Field | Description |
|-------|-------------|
| `interactionId` | UUID v4, unique per interaction |
| `workspaceId` | Derived from the runner workspace directory path |
| `commandName` | CLI command name (max 128 chars) |
| `callerType` | `human_cli`, `runner_job`, `api_trigger`, `internal_agent`, `scheduled_task` |
| `sourceChannel` | `terminal`, `http`, `ws`, `job_queue` |
| `category` | See categories below |
| `status` | `started`, `succeeded`, `failed`, `running` |
| `goalKey` | Natural-language goal description (max 191 chars) |
| `qualityScore` | 0–1 numeric quality rating (nullable) |
| `latencyMs` | Execution time in milliseconds (nullable) |
| `sessionId` | CLI session identifier |
| `userId` | Authenticated user ID (from session, nullable) |
| `localSequence` | Monotonically increasing integer per workspace |
| `timestamp` | ISO 8601 timestamp |
| `payload` | Freeform object (summary, automation profile, etc.) |

### Indexing Filters

Not all envelopes are worth embedding. The indexer applies three filters:

1. **Status filter** — only `succeeded`, `failed`, `running` are indexed (skips `started`)
2. **Category filter** — `system_transport` is always excluded
3. **Command filter** — meta-commands that carry no user intent are excluded:
   `memory`, `memory-health`, `sync-cache`, `help`, `version`, `login`, `logout`, `config`, `status`

These filters are applied consistently in `interactionRecorder` (real-time indexing), `memorySyncQmdCommand` (bulk sync), and `writeEnvelopeAsMarkdown` (markdown generation).

### Categories

Defined in `MEMORY_CATEGORY`:

| Category | When Used |
|----------|-----------|
| `conversational` | Human NLP / chat interactions |
| `automation_execution` | Browser automation, CLI task execution |
| `task_orchestration` | Multi-step task planning and orchestration |
| `configuration_management` | Config changes, settings updates |
| `feedback_quality` | Quality feedback / ratings |
| `system_transport` | Internal transport events (excluded from indexing) |
| `unknown_fallback` | Unclassified interactions |

---

## Storage Layer

### JSONL Journal (`localMemoryStore.js`)

All envelopes are appended to newline-delimited JSON files on disk:

```
{workspaceDir}/.dsphere/.memory/{hash}/
├── journal/
│   └── active.jsonl          # One JSON envelope per line
├── ack/
│   └── last-ack.json         # Server sync watermark
├── meta/
│   └── manifest.json         # Schema version, next sequence, active segment
├── snapshot/                  # Reserved
├── queue/                     # Reserved
└── locks/                     # Reserved
```

- `{hash}` is `sha256(workspaceId)[:16]`.
- `manifest.json` tracks `nextLocalSequence` (monotonic counter) and `activeSegment`.
- `last-ack.json` records the highest `localSequence` acknowledged by the server.

### Key Operations

| Operation | Function |
|-----------|----------|
| Append envelope | `appendLocalMemoryEnvelope({ workspaceId, envelope })` |
| Read unsynced | `readUnsyncedLocalMemoryEnvelopes({ workspaceId, fromSequence, limit })` |
| Update ack | `updateLocalMemoryAck({ workspaceId, lastAckSequence, ... })` |
| Read ack | `readLocalMemoryAck({ workspaceId })` |

---

## Recording Flow (`interactionRecorder.js`)

Commands interact with memory through three exported functions:

1. **`createInteractionContext()`** — generates a UUID `interactionId` and tracks session.
2. **`recordInteractionStart({ workspaceId, envelope })`** — writes `status: started` envelope.
3. **`recordInteractionFinish({ workspaceId, envelope })`** — writes terminal `status` (`succeeded` / `failed`) with `latencyMs` and `qualityScore`.

Sub-interactions (e.g. multi-step automation) use `recordSubInteraction()` with built-in throttle (`DSPHERE_SUB_INTERACTION_THROTTLE_MS`, default 1000ms) to avoid flooding the journal.

### Write Path

```
recordInteraction*()
  → enrichEnvelopeWithSessionUserId()
  → appendLocalMemoryEnvelope()            # persist to JSONL
  → indexMemoryEnvelopeInBackground()       # async, best-effort
  → syncLocalMemoryBatch()                  # batched server upload
```

The indexer branches based on the active embedding backend:

- **Server backend** → embed via `embeddingClient` → upsert into `vectorMemoryStore` (LanceDB)
- **Local QMD backend** → write markdown file via `qmdEmbeddingProvider` (indexing deferred to `sync-qmd`)

---

## Server Sync (`memorySyncClient.js`)

Pending envelopes (where `localSequence > lastAckSequence`) are uploaded in batches via WebSocket RPC:

- **Endpoint:** `runner.cli.memory.syncBatch`
- **Payload:** `{ workspaceId, callerId, userId, syncScope: 'global', items: [...] }`
- **On success:** local ack is updated with the server's `serverWatermark`.

Sync is triggered automatically after each interaction write, throttled to `DSPHERE_MEMORY_SYNC_EVERY_MS` (default 2500ms, range 300–30000ms). Manual drain is available via `dsphere memory health --sync`.

---

## Semantic Indexing

Two mutually exclusive backends provide vector search over memory:

### Backend A: Server + LanceDB

| Component | Role |
|-----------|------|
| `embeddingClient.js` | Sends text to `runner.cli.embedding.generate` via WS |
| `vectorMemoryStore.js` | Stores vectors in LanceDB at `.memory/vector/` |

The server resolves which AI model to use for embeddings via the **CLI Memory Embedding** module assignment (`dsphere_cli_embedding`). Default dimensions: 1536.

**Backfill command:** `dsphere memory reindex` — re-embeds all indexable journal envelopes through the server.

### Backend B: Local QMD

| Component | Role |
|-----------|------|
| `qmdEmbeddingProvider.js` | Writes markdown, calls `qmd` CLI |
| QMD (`@tobilu/qmd`) | On-device GGUF models via `node-llama-cpp` |

QMD runs entirely locally — no server or API key required. It uses three GGUF models (~2 GB total, auto-downloaded on first use):

| Model | Purpose | Size |
|-------|---------|------|
| `embeddinggemma-300M` | Vector embeddings | ~300 MB |
| `qwen3-reranker-0.6B` | Re-ranking | ~640 MB |
| `qmd-query-expansion-1.7B` | Query expansion | ~1.1 GB |

Memory envelopes are exported as markdown files:

```
{workspaceDir}/.dsphere/.memory/qmd-docs/
├── {interactionId-1}.md
├── {interactionId-2}.md
└── ...
```

Each file contains structured content: title (from summary/goal), command, category, status, and goal/summary sections.

**Indexing pipeline:**

1. `qmd collection add <dir> --name dsphere-memory --mask "**/*.md"` — register collection
2. `qmd context add qmd://dsphere-memory "..."` — add descriptive metadata
3. `qmd update` — scan filesystem, index into SQLite + FTS5
4. `qmd embed` — generate vector embeddings for indexed documents

**Bulk sync command:** `dsphere memory sync-qmd` — exports all indexable envelopes and runs the full pipeline.

### Choosing a Backend

The active backend is determined by:

1. **UI:** System Configuration → Module Model Assignment → CLI Memory Embedding → select "Local - QMD (on-device)"
2. **Environment variable:** `DSPHERE_MEMORY_EMBEDDING_BACKEND=local_qmd` in `dsphere-cli/.env`
3. **Server signal:** if the server's `dsphere_cli_embedding` assignment is `local::qmd`, the client auto-detects this at runtime

Default: `server`.

---

## Memory Retrieval (`memoryRetrievalClient.js`)

NLP routing calls `memoryRetrievalClient` to get contextual hints from past interactions. Four retrieval paths are available, tried in priority order:

| Path | Function | When Used |
|------|----------|-----------|
| Server vector | `queryServerMemoryHints()` | Default when server is reachable |
| Local LanceDB | `queryLocalVectorHints()` | Server backend, local vector store initialized |
| Local QMD | `queryQmdHints()` | QMD backend active |
| Keyword fallback | `queryLocalMemoryFallbackHints()` | No vector index available |

All paths return a unified shape:

```js
{
  workspaceId: string,
  goal: string,
  hints: [{
    interactionId: string,
    commandName: string,
    category: string,
    summary: string,
    qualityScore: number,     // 0–1
    status: string,
    createdAt: string | null,
    _vectorDistance?: number,  // lower = more similar
  }]
}
```

### QMD Search Modes

When using the QMD backend, retrieval defaults to `vsearch` (pure semantic search). QMD also supports:

| Mode | Command | Quality | Speed |
|------|---------|---------|-------|
| `search` | `qmd search` | Keyword (BM25) | Fastest |
| `vsearch` | `qmd vsearch` | Semantic vectors | Fast |
| `query` | `qmd query` | Hybrid + reranking | Best quality, slower |

---

## Configuration Reference

All memory-related settings from `config.js`:

| Config Key | Env Variable | Default | Description |
|------------|-------------|---------|-------------|
| `memoryVectorIndexEnabled` | `DSPHERE_MEMORY_VECTOR_INDEX` | `true` | Enable semantic indexing of interactions |
| `memoryVectorEmbeddingDimensions` | `DSPHERE_MEMORY_VECTOR_DIMENSIONS` | `1536` | Vector dimensions (must match model output) |
| `memoryEmbeddingBackend` | `DSPHERE_MEMORY_EMBEDDING_BACKEND` | `server` | `server` or `local_qmd` |

Additional env variables (not in `config.js`):

| Variable | Default | Description |
|----------|---------|-------------|
| `DSPHERE_MEMORY_SYNC_EVERY_MS` | `2500` | Throttle interval for server sync (300–30000ms) |
| `DSPHERE_SUB_INTERACTION_THROTTLE_MS` | `1000` | Minimum interval between sub-interaction writes |
| `DSPHERE_MEMORY_SYNC_PROGRESS` | unset | Set to `1` to show sync progress on stderr |

---

## CLI Commands

### `dsphere memory health`

Display journal statistics, pending sync count, and ack state.

```bash
dsphere memory health              # Human-readable summary
dsphere memory health --json       # JSON output
dsphere memory health --sync       # Drain all pending envelopes to server
```

### `dsphere memory reindex`

Backfill the LanceDB vector store from existing journal data using server-side embeddings. Only works with the server embedding backend.

```bash
dsphere memory reindex                    # Default batch size 50
dsphere memory reindex --batch-size 100   # Larger batches
dsphere memory reindex --dry-run          # Preview without writing
```

If the QMD backend is active, this command prints a redirect message to use `sync-qmd` instead.

### `dsphere memory sync-qmd`

Export all indexable journal envelopes to QMD and generate local embeddings.

```bash
dsphere memory sync-qmd              # Full sync
dsphere memory sync-qmd --dry-run    # Preview what would be synced
dsphere memory sync-qmd --force      # Force re-embed all documents
```

Pipeline: write markdown → `qmd update` (FTS index) → `qmd embed` (vector embeddings).

### `dsphere memory erase`

Permanently delete **all** memory data for the current workspace — both local files and server-side database records. This is a destructive, irreversible operation protected by email verification.

```bash
dsphere memory erase              # Interactive: sends code, prompts, then erases
dsphere memory erase --dry-run    # Show what would be deleted without deleting
```

#### Verification Flow

```
┌─────────┐          ┌──────────┐          ┌───────┐          ┌───────┐
│   CLI   │          │  Server  │          │  SMTP  │          │ User  │
└────┬────┘          └────┬─────┘          └───┬───┘          └───┬───┘
     │  eraseRequest      │                    │                  │
     │───────────────────►│  generate 6-digit  │                  │
     │                    │  code (10min TTL)  │                  │
     │                    │───────────────────►│  verification    │
     │                    │                    │  email           │
     │  { emailHint }     │                    │─────────────────►│
     │◄───────────────────│                    │                  │
     │                    │                    │                  │
     │  prompt code       │                    │                  │
     │◄──────────────────────────────────────────────────────────│
     │                    │                    │                  │
     │  eraseConfirm      │                    │                  │
     │───────────────────►│  validate code     │                  │
     │                    │  DELETE server rows │                  │
     │  { erased, count } │                    │                  │
     │◄───────────────────│                    │                  │
     │                    │                    │                  │
     │  delete local files│                    │                  │
     │  (journal, vectors,│                    │                  │
     │   QMD, caches)     │                    │                  │
     │                    │                    │                  │
     │  print summary     │                    │                  │
     └────────────────────┘                    └──────────────────┘
```

#### What Gets Deleted

**Local data (CLI side):**

| Data | Location |
|------|----------|
| JSONL journal | `{workspaceDir}/.dsphere/.memory/{hash}/` (entire tree) |
| LanceDB vectors | `{workspaceDir}/.dsphere/.memory/vector/` |
| QMD markdown docs | `{workspaceDir}/.dsphere/.memory/qmd-docs/` |
| QMD collection | Unregistered via `qmd collection remove dsphere-memory` |
| Navigation route cache | `{workspaceDir}/.dsphere/.memory/navigation-route-cache/` |
| Extraction script cache | `{workspaceDir}/.dsphere/.memory/extraction-script-cache/` |
| Code agent memory | `{workspaceDir}/.dsphere/.memory/code-agent-memory/` |
| Cache sync state | `{workspaceDir}/.dsphere/.memory/.cache-sync-state.json` |

**Server data (DB side):**

| Table | Scope | Cascade |
|-------|-------|---------|
| `cli_memory_items` | `user_id` + `workspace_id` | `cli_memory_category_details`, `cli_memory_embeddings`, `cli_memory_links` auto-cascade |
| `cli_memory_sync_state` | `workspace_id` | — |
| `cli_memory_cache` | `user_id` + `workspace_id` | — |

#### Security

- Email verification is **mandatory** — there is no `--force` bypass.
- The 6-digit code expires after 10 minutes (standard `login_codes` TTL).
- Server-side deletes are scoped to `user_id + workspace_id` — no cross-user or cross-workspace leakage.
- Local file deletion only runs **after** the server confirms the erase succeeded.
- The CLI prints a warning and the masked email (e.g. `j***@example.com`) before prompting.

#### Server API (WebSocket)

| Action | Payload | Response |
|--------|---------|----------|
| `runner.cli.memory.eraseRequest` | `{ userId, workspaceId }` | `{ codeSent: true, emailHint: "j***@..." }` |
| `runner.cli.memory.eraseConfirm` | `{ userId, workspaceId, code }` | `{ erased: true, deletedCount: N }` |

The server uses the existing `login_codes` table and `getActionVerificationTemplate` email template with action label "Erase CLI Memory".

### `dsphere sync-cache`

Bidirectional cache file sync (separate from the interaction journal). Uses `memoryCacheSync.js`.

```bash
dsphere sync-cache
```

---

## QMD Standalone Usage

Once memory has been synced, the `dsphere-memory` collection can be searched directly with the `qmd` CLI:

```bash
# Keyword search (BM25)
qmd search "customer creation" -c dsphere-memory

# Semantic vector search
qmd vsearch "how to deploy production" -c dsphere-memory

# Hybrid search with re-ranking (best quality)
qmd query "browser automation for form filling" -c dsphere-memory

# Structured output for scripting
qmd vsearch "API integration" --json -n 10 -c dsphere-memory

# Check index health
qmd status
```

### QMD Requirements

- Node.js >= 22
- Install: `npm install -g @tobilu/qmd`
- Models auto-download on first `qmd embed` (~2 GB to `~/.cache/qmd/models/`)

### Windows Note

The npm global shim for `qmd` may be broken on Windows (it references `/bin/sh`). The dsphere-cli provider works around this by resolving the actual `qmd.js` entry point from `%APPDATA%/npm/node_modules/@tobilu/qmd/dist/cli/qmd.js` and invoking it directly via `node`.

---

## File Reference

| File | Lines | Purpose |
|------|-------|---------|
| `memory/memorySchema.js` | 81 | Envelope schema, categories, validation |
| `memory/localMemoryStore.js` | 157 | JSONL journal persistence, manifest, ack |
| `memory/interactionRecorder.js` | 267 | Record interactions, trigger sync + indexing |
| `memory/memorySyncClient.js` | 143 | Batch upload pending envelopes to server |
| `memory/memorySyncProgress.js` | 71 | Optional stderr progress for sync |
| `memory/embeddingClient.js` | 99 | Server vs local embedding routing |
| `memory/vectorMemoryStore.js` | 171 | LanceDB vector store (server backend) |
| `memory/memoryRetrievalClient.js` | 169 | Unified hint retrieval for NLP |
| `memory/qmdEmbeddingProvider.js` | 294 | QMD CLI integration (local backend) |
| `commands/modules/ops/memoryReindexCommand.js` | 142 | LanceDB backfill command |
| `commands/modules/ops/memorySyncQmdCommand.js` | 92 | QMD bulk sync command |
| `commands/modules/ops/memoryEraseCommand.js` | — | Email-verified workspace memory erase |
| `memory/memoryCacheSync.js` | — | Bidirectional cache file sync |
| `memory/browserExtensionTaskArchive.js` | — | Automation task manifests → memory |
| `memory/skillMemoryBridge.js` | — | Skills ↔ memory bridge |
| `memory/automationSessionId.js` | — | Session ID generation |
| `memory/automationScreenshotSync.js` | — | Screenshot enrichment for memory |
| `memory/taskReplay.js` | — | Replay helpers |
