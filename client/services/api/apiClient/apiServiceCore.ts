import { ApiServiceBase } from '../base.js';
import { DsphereOrchestratorApi } from '../dsphereOrchestrator.js';
import { KnowledgeSourcesApi } from '../knowledgeSources.js';
import { LeaveApi } from '../leave.js';
import { SkillMarketplaceExtApi } from '../skillMarketplaceExt.js';

/**
 * Core API surface: HTTP transport (`request` from `ApiServiceBase`), approval center shortcuts, and leave module.
 * Domain routes are composed via named mixins in `apiClient.ts` (see file header comment for order).
 */
export class ApiServiceCore extends ApiServiceBase {
  /**
   * Same shape as `CommonApi` in `api/common.ts`.
   * Exposed here so `api.common.*` works; the app entry is `services/api.ts` → this module.
   */
  common = {
    getApprovalCenterTasks: () => this.request('/approval-center/tasks'),
    getApprovalCenterTasksCount: () => this.request('/approval-center/tasks/count'),
    listApprovalFlowModules: () => this.request('/approval-center/flow-modules'),
    getApprovalCenterHistory: () => this.request('/approval-center/history'),
    getApprovalCenterHandled: () => this.request('/approval-center/handled'),
    getApprovalCenterMyApplications: () => this.request('/approval-center/my-applications'),
    getApprovalCenterRecordDetail: (workflowType: string, workflowId: string) =>
      this.request(`/approval-center/records/${workflowType}/${workflowId}`),
    getApprovalCenterInstanceTimeline: (instanceId: string) =>
      this.request(`/approval-center/instances/${encodeURIComponent(instanceId)}/timeline`),
    postApprovalCenterAction: (taskId: string, actionKey: string, payload: any) =>
      this.request(`/approval-center/tasks/${taskId}/actions/${actionKey}`, {
        method: 'POST',
        body: JSON.stringify(payload ?? {})
      })
  };

  /** Single implementation: `leave.ts` — no duplicated inline routes in this file. */
  readonly leave = new LeaveApi(this);

  /** dsphere V3 Agent Orchestrator REST surface (Task 6 SP1 contract). */
  readonly dsphereOrchestrator = new DsphereOrchestratorApi(this);

  /** Skill marketplace bindings / insights / sync (Task 7). */
  readonly skillMarketplaceExt = new SkillMarketplaceExtApi(this);

  /**
   * dsphere V1 Step 3 — knowledge sources admin CRUD
   * (`/api/dsphere/knowledge/sources`). Consumed by the Technical Center
   * "Knowledge Sources" tab.
   */
  readonly dsphereKnowledgeSources = new KnowledgeSourcesApi(this);
}
