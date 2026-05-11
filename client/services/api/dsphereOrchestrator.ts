/**
 * dsphereOrchestrator — REST client for the V3 Agent Orchestrator.
 *
 * Mirrors server/modules/dsphere_cli/orchestrator/dspherecli.orchestrator.routes.js.
 * Task 8 SP1 added the three read-side + follow-up routes that used to be
 * stubbed: listTasks / getTaskDetail / sendFollowUp now hit the real server
 * (see FU-T6-LIST-01, FU-T6-DETAIL-01, FU-T6-FOLLOWUP-01).
 */

import { ApiServiceBase } from './base';
import type {
  AppendOrchestratorMessageRequest,
  AppendOrchestratorMessageResponse,
  CompleteOrchestratorRunRequest,
  CompleteOrchestratorRunResponse,
  CreateOrchestratorTaskRequest,
  CreateOrchestratorTaskResponse,
  GetOrchestratorTaskDetailResponse,
  LeaseOrchestratorJobRequest,
  LeaseOrchestratorJobResponse,
  ListOrchestratorTasksResponse,
  ListWorkspaceFilesResponse,
  OrchestratorTaskStatus,
  OrchestratorTaskType,
  ReadWorkspaceFileResponse,
  SendOrchestratorFollowUpResponse,
  UpdateOrchestratorTaskRequest,
  UpdateOrchestratorTaskResponse,
  UpdateOrchestratorTaskStatusRequest,
  UpdateOrchestratorTaskStatusResponse,
} from '../../components/agenticorchestrator/types';

export class DsphereOrchestratorApi {
  constructor(private base: ApiServiceBase) {}

  /**
   * POST /dsphere/orchestrator/tasks
   * Server returns { id, status: 'pending' } (service layer minimal shape).
   */
  async createTask(payload: CreateOrchestratorTaskRequest): Promise<CreateOrchestratorTaskResponse> {
    return this.base.request('/dsphere/orchestrator/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /**
   * POST /dsphere/orchestrator/tasks/:taskId
   * Updates editable task metadata (title/spec/runtime/agent/mode/type).
   */
  async updateTask(
    taskId: string,
    payload: UpdateOrchestratorTaskRequest,
  ): Promise<UpdateOrchestratorTaskResponse> {
    return this.base.request(`/dsphere/orchestrator/tasks/${encodeURIComponent(taskId)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /**
   * POST /dsphere/orchestrator/tasks/status
   * Server returns { ok: true, tenantScoped }.
   */
  async updateTaskStatus(
    taskId: string,
    status: OrchestratorTaskStatus,
  ): Promise<UpdateOrchestratorTaskStatusResponse> {
    const payload: UpdateOrchestratorTaskStatusRequest = {
      task_id: taskId,
      status,
    };
    return this.base.request('/dsphere/orchestrator/tasks/status', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /**
   * POST /dsphere/orchestrator/messages — append an agent-stream message.
   * Used by the daemon; surfaced here so tests / dev tools can exercise it.
   */
  async appendMessage(
    payload: AppendOrchestratorMessageRequest,
  ): Promise<AppendOrchestratorMessageResponse> {
    return this.base.request('/dsphere/orchestrator/messages', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /**
   * POST /dsphere/orchestrator/runs/complete
   */
  async completeRun(
    payload: CompleteOrchestratorRunRequest,
  ): Promise<CompleteOrchestratorRunResponse> {
    return this.base.request('/dsphere/orchestrator/runs/complete', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /**
   * POST /dsphere/orchestrator/lease — machine-facing jobPoller endpoint.
   * The Web UI should NEVER call this; exposed only for parity with the
   * server surface and for integration tests. Server returns 204 No Content
   * when no job is available; `base.request` returns `null` for empty
   * bodies, so we widen the signature accordingly.
   */
  async leaseJob(
    payload: LeaseOrchestratorJobRequest,
  ): Promise<LeaseOrchestratorJobResponse | null> {
    return this.base.request('/dsphere/orchestrator/lease', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // -------------------------------------------------------------------------
  // Read-side & follow-up — live against the Task 8 SP1 server routes.
  //
  // Closes FU-T6-LIST-01 / FU-T6-DETAIL-01 / FU-T6-FOLLOWUP-01 (the three
  // SP1 stubs that threw "server route pending"). The server contract is
  // documented under server/modules/dsphere_cli/orchestrator/dspherecli.orchestrator.routes.js
  // (Task 8 SP1 additions):
  //   GET  /dsphere/orchestrator/tasks?status=&task_type=&limit=
  //   GET  /dsphere/orchestrator/tasks/:taskId
  //   POST /dsphere/orchestrator/tasks/:taskId/follow-up   body: { prompt }
  // -------------------------------------------------------------------------

  /**
   * GET /dsphere/orchestrator/tasks — tenant-scoped task list.
   * Query params are all optional; server-side defaults apply.
   */
  async listTasks(params: {
    status?: OrchestratorTaskStatus;
    task_type?: OrchestratorTaskType;
    limit?: number;
  } = {}): Promise<ListOrchestratorTasksResponse> {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', String(params.status));
    if (params.task_type) qs.set('task_type', String(params.task_type));
    if (params.limit != null) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.base.request(`/dsphere/orchestrator/tasks${suffix}`);
  }

  /**
   * GET /dsphere/orchestrator/tasks/:taskId — detail view.
   * Server returns { task, runs, messages, artifacts }; tenant mismatch or
   * missing task → 404 which ApiServiceBase surfaces as a thrown Error.
   */
  async getTaskDetail(taskId: string): Promise<GetOrchestratorTaskDetailResponse> {
    return this.base.request(
      `/dsphere/orchestrator/tasks/${encodeURIComponent(taskId)}`,
    );
  }

  /**
   * POST /dsphere/orchestrator/tasks/:taskId/follow-up — append a user prompt
   * to the task conversation. Server creates a fresh ao_runs row, flips the
   * task back into 'pending', and returns { ok: true, run_id }.
   */
  async sendFollowUp(
    taskId: string,
    prompt: string,
  ): Promise<SendOrchestratorFollowUpResponse> {
    return this.base.request(
      `/dsphere/orchestrator/tasks/${encodeURIComponent(taskId)}/follow-up`,
      {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      },
    );
  }

  /**
   * GET /dsphere/orchestrator/tasks/:taskId/files?dir=<rel>
   * Lists entries under the task's workspace directory. Hides .git /
   * node_modules / .claude / .dsphere-run on the server side. dir='' lists
   * the workspace root.
   */
  async listWorkspaceFiles(
    taskId: string,
    dir: string = '',
  ): Promise<ListWorkspaceFilesResponse> {
    const qs = new URLSearchParams();
    if (dir) qs.set('dir', dir);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.base.request(
      `/dsphere/orchestrator/tasks/${encodeURIComponent(taskId)}/files${suffix}`,
    );
  }

  /**
   * GET /dsphere/orchestrator/tasks/:taskId/files/content?path=<rel>
   * Returns inline text for small text files; `binary` or `truncated`
   * metadata otherwise. Callers should render a placeholder when `text` is
   * null.
   */
  async readWorkspaceFile(
    taskId: string,
    path: string,
  ): Promise<ReadWorkspaceFileResponse> {
    const qs = new URLSearchParams({ path });
    return this.base.request(
      `/dsphere/orchestrator/tasks/${encodeURIComponent(taskId)}/files/content?${qs.toString()}`,
    );
  }
}
