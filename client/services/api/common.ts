import { ApiServiceBase } from './base';

export class CommonApi {
  constructor(private base: ApiServiceBase) {}

  async getApprovalCenterTasks(): Promise<any> {
    return this.base.request('/approval-center/tasks');
  }

  async getApprovalCenterTasksCount(): Promise<{ count: number }> {
    return this.base.request('/approval-center/tasks/count');
  }

  async listApprovalFlowModules(): Promise<any> {
    return this.base.request('/approval-center/flow-modules');
  }

  async getApprovalCenterHistory(): Promise<any> {
    return this.base.request('/approval-center/history');
  }

  async getApprovalCenterHandled(): Promise<any> {
    return this.base.request('/approval-center/handled');
  }

  async getApprovalCenterMyApplications(): Promise<any> {
    return this.base.request('/approval-center/my-applications');
  }

  async getApprovalCenterRecordDetail(workflowType: string, workflowId: string): Promise<any> {
    return this.base.request(`/approval-center/records/${workflowType}/${workflowId}`);
  }

  async getApprovalCenterInstanceTimeline(instanceId: string): Promise<any> {
    return this.base.request(`/approval-center/instances/${encodeURIComponent(instanceId)}/timeline`);
  }

  async postApprovalCenterAction(taskId: string, actionKey: string, payload: any): Promise<any> {
    return this.base.request(`/approval-center/tasks/${taskId}/actions/${actionKey}`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }
}
