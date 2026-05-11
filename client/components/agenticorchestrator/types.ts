/**
 * dsphere orchestrator Web UI — shared TypeScript types.
 *
 * Source of truth:
 *   - DB schema:     server/migrations/2026041814000{1..4}_create_ao_*.js
 *   - Controller:    server/modules/dsphere_cli/orchestrator/dspherecli.orchestrator.controller.js
 *   - Service:       server/modules/dsphere_cli/orchestrator/dspherecli.orchestrator.service.js
 *   - WS broadcast:  server/modules/dsphere_cli/orchestrator/dspherecli.orchestrator.ws.js
 *
 * Casing contract (verified 2026-04-18):
 *   - Request bodies and URL params to server routes use snake_case
 *     (controller reads `req.body.task_id`, `req.body.task_type`, ...).
 *   - Response shapes today are minimal: createTask returns { id, status }.
 *     Task 7 will add list/detail endpoints — their shape will follow DB
 *     column names (snake_case), so the DB-row types below are also used as
 *     the predicted REST response types. When Task 7 lands a camelCase
 *     boundary, update here rather than shimming in callers.
 *   - WebSocket payloads mix cases: broadcast wraps each event with
 *     camelCase envelope fields (taskId, timestamp), but the inner payload
 *     for `task.agent.message` uses camelCase (seq, msgType, contentJson) —
 *     see ws.js:367–372. Keep both cases exact here.
 */

// ---------------------------------------------------------------------------
// DB row-ish entity types (match ao_* tables 1:1)
// ---------------------------------------------------------------------------

/** ao_tasks.status enum (server/migrations/..._create_ao_tasks.js:12–15). */
export type OrchestratorTaskStatus =
  | 'pending'
  | 'preparing'
  | 'agent_running'
  | 'agent_exited'
  | 'archived'
  | 'cancelled'
  | 'failed';

/**
 * Known task_type values; the column is VARCHAR(64) so additional types are
 * allowed — the string union keeps autocomplete for the two V1 workflows and
 * the fallback `string` accepts future types without code changes.
 */
export type OrchestratorTaskType = 'prd.refine' | 'arch.design' | (string & {});

/** ao_tasks.interaction_mode enum. */
export type OrchestratorInteractionMode = 'web' | 'terminal';

/** ao_tasks.runner_location enum. */
export type OrchestratorRunnerLocation = 'local' | 'remote_ssh' | 'managed_container';

/**
 * Orchestrator agent backend selector. V1 dispatches to either claude_code or
 * cursor; the string fallback preserves forward-compat for rows written by a
 * future V2 daemon without a client-side migration.
 */
export type OrchestratorAgentType = 'claude_code' | 'cursor' | (string & {});

/**
 * Canonical `content_json.kind` union. The UI routes on this first; older rows
 * that lack `kind` fall through to a legacy `msg_type`-based renderer.
 */
export type CanonicalMessageKind =
  | 'assistant_text'
  | 'tool_call'
  | 'tool_result'
  | 'system_info'
  | 'final_answer'
  | 'raw';

/** ao_tasks row (column names snake_case, server/migrations/..._create_ao_tasks.js). */
export interface OrchestratorTask {
  id: string;                                    // UUID (t.string 36)
  tenant_id: string | null;                      // V3.1 multi-tenant scope
  workflow_instance_id: string | null;
  parent_task_id: string | null;
  user_id: number;                               // bigInteger unsigned
  task_type: OrchestratorTaskType;
  title: string;
  spec_json: Record<string, unknown>;
  status: OrchestratorTaskStatus;
  current_run_id: string | null;
  workspace_path: string | null;
  interaction_mode: OrchestratorInteractionMode;
  runner_location: OrchestratorRunnerLocation;
  runner_ref: string;
  cli_runtime_id?: string | null;
  workspace_spec_json: Record<string, unknown> | null;
  environment_ref: string | null;
  agent_type: OrchestratorAgentType | null;
  created_at: string;                            // ISO string after JSON round-trip
  updated_at: string;
}

/** ao_runs.status enum. */
export type OrchestratorRunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

/** ao_runs row. */
export interface OrchestratorRun {
  id: string;
  tenant_id: string | null;
  user_id: number | string;
  task_id: string;
  agent_id: string;
  daemon_id: string | null;
  session_id: string | null;
  pid: number | null;
  status: OrchestratorRunStatus;
  started_at: string | null;
  finished_at: string | null;
  skills_snapshot_json: Record<string, unknown> | null;
  plugin_snapshot_json: Record<string, unknown> | null;
  rules_snapshot_json: Record<string, unknown> | null;
  cost_tokens_in: number | null;
  cost_tokens_out: number | null;
  cost_usd: number | null;
  created_at: string;
}

/**
 * ao_task_messages.msg_type enum (migration lines 10–13). The stream-json
 * producer from Task 4 writes the raw `type` field from Claude Code JSONL;
 * the known-type union below covers current outputs while allowing
 * forward-compat strings for new stream-json event types.
 */
export type OrchestratorMessageType =
  | 'assistant'
  | 'user'
  | 'system'
  | 'result'
  | 'tool_use'
  | 'tool_result'
  | 'progress'
  | (string & {});

/**
 * Shape of the inner `content_json` column. Post-iteration 01 the daemon
 * writes CanonicalMessage shape (`kind`, `agentType`, optional text/name/
 * input/subtype/metrics/raw). Pre-iteration rows carry the raw SDK frame and
 * lack `kind`; the UI detects that and falls through to msg_type routing.
 */
export interface OrchestratorMessageMetrics {
  durationMs?: number;
  costUsd?: number;
  isError?: boolean;
}

export interface OrchestratorMessageContent {
  type?: OrchestratorMessageType;
  kind?: CanonicalMessageKind;
  agentType?: OrchestratorAgentType;
  text?: string;
  name?: string;
  input?: unknown;
  subtype?: string;
  metrics?: OrchestratorMessageMetrics;
  raw?: unknown;
  [key: string]: unknown;
}

/** ao_task_messages row. */
export interface OrchestratorTaskMessage {
  id: number;                                    // bigIncrements
  tenant_id: string | null;
  user_id: number | string;
  task_id: string;
  run_id: string;
  seq: number;
  msg_type: OrchestratorMessageType;
  content_json: OrchestratorMessageContent;
  created_at: string;
}

/** ao_artifacts.artifact_type enum. */
export type OrchestratorArtifactType =
  | 'prd_md'
  | 'arch_md'
  | 'summary'
  | 'raw_log'
  | 'other'
  | (string & {});

/** ao_artifacts row. */
export interface OrchestratorArtifact {
  id: string;
  tenant_id: string | null;
  user_id: number | string;
  run_id: string;
  task_id: string;
  artifact_type: OrchestratorArtifactType;
  uri: string | null;
  inline_text: string | null;
  meta_json: Record<string, unknown> | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// WebSocket envelope
// ---------------------------------------------------------------------------

/** Event type enum emitted by DsphereWsHub.broadcast* helpers. */
export type WsEventType =
  | 'task.status_changed'
  | 'task.agent.message'
  | 'task.preparing.progress';

/** Payload for `task.status_changed` (ws.js:355–360). */
export interface WsStatusChangedPayload {
  status: OrchestratorTaskStatus;
}

/**
 * Payload for `task.agent.message` (ws.js:367–372). Casing matches the
 * camelCase the hub literally sends — NOT the snake_case DB row.
 */
export interface WsAgentMessagePayload {
  seq: number;
  msgType: OrchestratorMessageType;
  contentJson: OrchestratorMessageContent;
}

/** Payload for `task.preparing.progress` (ws.js:379–384). */
export interface WsPreparingProgressPayload {
  step: string;
}

/**
 * Frame produced by DsphereWsHub.broadcast (ws.js:296–301). The hub spreads
 * `...event` (which must contain `type` + `payload`) over the wrapper then
 * stamps `taskId` + `timestamp`.
 */
export interface WsTaskEventEnvelope<
  TType extends WsEventType = WsEventType,
  TPayload = unknown,
> {
  taskId: string;
  type: TType;
  payload: TPayload;
  timestamp: string;                             // ISO, set by hub
}

/** Discriminated union of all server-sourced task events. */
export type WsTaskEvent =
  | WsTaskEventEnvelope<'task.status_changed', WsStatusChangedPayload>
  | WsTaskEventEnvelope<'task.agent.message', WsAgentMessagePayload>
  | WsTaskEventEnvelope<'task.preparing.progress', WsPreparingProgressPayload>;

/**
 * Error frame from the hub (ws.js:241 — sent via raw ws.send, NOT broadcast).
 * Note: no `taskId`, no `timestamp`. Known codes today:
 *   - `subscription_cap_exceeded`
 * Future codes are accepted as `string`.
 */
export interface WsErrorFrame {
  type: 'error';
  code: 'subscription_cap_exceeded' | (string & {});
}

/** Anything the hook can observe off the wire. */
export type WsInboundFrame = WsTaskEvent | WsErrorFrame;

/** Messages the client sends to the hub (ws.js handleClientMessage). */
export type WsClientMessage =
  | { type: 'subscribe'; taskId: string }
  | { type: 'unsubscribe'; taskId: string }
  | { type: 'subscribe_all'; tenantId?: string };

// ---------------------------------------------------------------------------
// REST request / response payloads
// ---------------------------------------------------------------------------

/**
 * POST /api/dsphere/orchestrator/tasks — request body
 * (controller line 20: destructures user_id, task_type, title, spec_json,
 * interaction_mode, parent_task_id). Server enforces user_id, task_type,
 * title required.
 */
export interface CreateOrchestratorTaskRequest {
  user_id: number | string;
  task_type: OrchestratorTaskType;
  title: string;
  spec_json?: Record<string, unknown>;
  interaction_mode?: OrchestratorInteractionMode;
  parent_task_id?: string | null;
  /** DSphere CLI runtime row id — paths derive from Technical Center runner-workspace for this OS. */
  cli_runtime_id: string;
  /** vibe_code_agents id — server sets ao_tasks.agent_type from this row. */
  vibe_code_agent_id: string;
}

/** POST /api/dsphere/orchestrator/tasks/:taskId — request body for editing existing task metadata. */
export interface UpdateOrchestratorTaskRequest {
  task_type: OrchestratorTaskType;
  title: string;
  spec_json?: Record<string, unknown>;
  interaction_mode?: OrchestratorInteractionMode;
  cli_runtime_id: string;
  vibe_code_agent_id: string;
}

/** POST /api/dsphere/orchestrator/tasks/:taskId — response. */
export interface UpdateOrchestratorTaskResponse {
  ok: true;
  id: string;
}

/**
 * POST /api/dsphere/orchestrator/tasks — response.
 * Today the service returns only `{ id, status: 'pending' }`
 * (service line 74). Task 7 may expand this; keep the minimal shape now.
 */
export interface CreateOrchestratorTaskResponse {
  id: string;
  status: 'pending';
}

/** POST /api/dsphere/orchestrator/tasks/status — request body. */
export interface UpdateOrchestratorTaskStatusRequest {
  task_id: string;
  status: OrchestratorTaskStatus;
}

/** POST /api/dsphere/orchestrator/tasks/status — response. */
export interface UpdateOrchestratorTaskStatusResponse {
  ok: true;
  /** Controller reports whether the caller had a resolved tenant. */
  tenantScoped: boolean;
}

/**
 * POST /api/dsphere/orchestrator/lease — request body. Machine-facing
 * (jobPoller), typed here for completeness; the Web UI does NOT call this.
 */
export interface LeaseOrchestratorJobRequest {
  daemon_id: string;
  agent_id: string;
  capabilities?: Record<string, unknown>;
}

/**
 * POST /api/dsphere/orchestrator/lease — response. Server returns 204 when
 * no job is available; the apiClient translates that to `null`.
 */
/** Per-lease path roots derived from runner-workspace (Technical Center) + task CLI runtime. */
export interface OrchestratorEnvironmentSettings {
  workspaceRootDir: string | null;
  knowledgeRootDir: string | null;
  skillCacheRootDir: string | null;
  skillMarketRepo: string | null;
}

export interface LeaseOrchestratorJobResponse {
  taskId: string;
  runId: string;
  taskType: OrchestratorTaskType;
  title: string;
  specJson: Record<string, unknown>;
  interactionMode: OrchestratorInteractionMode;
  orchestratorEnvironment?: OrchestratorEnvironmentSettings;
}

/** POST /api/dsphere/orchestrator/messages — request body. */
export interface AppendOrchestratorMessageRequest {
  task_id: string;
  run_id: string;
  msg_type: OrchestratorMessageType;
  content_json?: OrchestratorMessageContent;
}

/** POST /api/dsphere/orchestrator/messages — response (service line 267). */
export interface AppendOrchestratorMessageResponse {
  seq: number;
}

/** POST /api/dsphere/orchestrator/runs/complete — request body. */
export interface CompleteOrchestratorRunRequest {
  run_id: string;
  status: OrchestratorRunStatus;
  cost_tokens_in?: number | null;
  cost_tokens_out?: number | null;
  cost_usd?: number | null;
}

/** POST /api/dsphere/orchestrator/runs/complete — response. */
export interface CompleteOrchestratorRunResponse {
  ok: true;
  tenantScoped: boolean;
}

// ---------------------------------------------------------------------------
// Predicted Task 7 read-side response shapes (placeholders — see TODOs in
// dsphereOrchestrator.ts). Exported so SP2 can start writing query hooks
// against a stable contract even before the server routes land.
// ---------------------------------------------------------------------------

/** TODO Task 7: GET /api/dsphere/orchestrator/tasks — list. */
export interface ListOrchestratorTasksResponse {
  tasks: OrchestratorTask[];
}

/** TODO Task 7: GET /api/dsphere/orchestrator/tasks/:id — detail. */
export interface GetOrchestratorTaskDetailResponse {
  task: OrchestratorTask;
  runs: OrchestratorRun[];
  messages: OrchestratorTaskMessage[];
  artifacts: OrchestratorArtifact[];
}

/** TODO Task 8: POST /api/dsphere/orchestrator/tasks/:id/follow-up. */
export interface SendOrchestratorFollowUpRequest {
  prompt: string;
}

/** TODO Task 8: follow-up response. */
export interface SendOrchestratorFollowUpResponse {
  ok: true;
  /** Null when follow-up is buffered before the first lease creates a run. */
  run_id: string | null;
  /** Present when the follow-up was appended as a concrete task message. */
  seq?: number | null;
}

// ---------------------------------------------------------------------------
// Workspace file browser (read-only)
// ---------------------------------------------------------------------------

export interface WorkspaceFileEntry {
  name: string;
  type: 'file' | 'dir';
  size: number | null;
}

/** GET /api/dsphere/orchestrator/tasks/:id/files?dir= */
export interface ListWorkspaceFilesResponse {
  dir: string;
  entries: WorkspaceFileEntry[];
  /**
   * When false, the API host has no workspace directory for this task
   * (e.g. files live only on the CLI runner). Omitted or true when listing succeeded.
   */
  workspaceReady?: boolean;
}

/** GET /api/dsphere/orchestrator/tasks/:id/files/content?path= */
export interface ReadWorkspaceFileResponse {
  path: string;
  size: number;
  binary: boolean;
  truncated: boolean;
  text: string | null;
}
