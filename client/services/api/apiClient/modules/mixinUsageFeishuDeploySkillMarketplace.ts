 
import {
  Customer,
  Order,
  SalesMember,
  Quote,
  ProductFeature
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
export function mixinUsageFeishuDeploySkillMarketplace<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {

    // ==================== Usage (module/function statistics) ====================

    async postUsageEvents(payload: { module: string; function: string; session_id?: string } | { events: Array<{ module: string; function: string; session_id?: string }> }): Promise<{ ok: boolean; written: number }> {
      const body = Array.isArray((payload as any).events) ? (payload as any) : { module: (payload as any).module, function: (payload as any).function, session_id: (payload as any).session_id };
      return this.request('/usage/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    }

    async getUsageDailyByModule(from: string, to: string, module?: string): Promise<{ data: Array<{ date: string; module: string; function: string; count: number }> }> {
      const params = new URLSearchParams({ from, to });
      if (module) params.set('module', module);
      return this.request(`/usage/daily-by-module?${params}`);
    }

    async getUsageDailyByUser(from: string, to: string, userId?: string, module?: string): Promise<{ data: Array<{ date: string; userId: string; userName: string | null; module: string; function: string; count: number }> }> {
      const params = new URLSearchParams({ from, to });
      if (userId) params.set('userId', userId);
      if (module) params.set('module', module);
      return this.request(`/usage/daily-by-user?${params}`);
    }

    async postUsageAggregate(from: string, to: string): Promise<{ ok: boolean; from: string; to: string }> {
      return this.request('/usage/aggregate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to }) });
    }

    // ==================== Feishu API ====================

    // 飞书配置
    async getFeishuSettings(): Promise<any> {
      return this.request('/feishu/settings');
    }

    async updateFeishuSettings(settings: Record<string, string>): Promise<any> {
      return this.request('/feishu/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
    }

    async testFeishuConnection(): Promise<any> {
      return this.request('/feishu/settings/test', { method: 'POST' });
    }

    /** 工单提醒测试：仅对近 5 分钟内创建且符合条件的工单群发送一次提醒，仅 Admin 可调用 */
    async testFeishuReminder(): Promise<{ success: boolean; sent?: number; message?: string; error?: string }> {
      return this.request('/feishu/settings/reminder-test', { method: 'POST' });
    }

    // 飞书自动回复规则
    async getFeishuReplyRules(enabledOnly?: boolean): Promise<any> {
      const query = enabledOnly ? '?enabledOnly=true' : '';
      return this.request(`/feishu/reply-rules${query}`);
    }

    async getFeishuReplyRule(id: number): Promise<any> {
      return this.request(`/feishu/reply-rules/${id}`);
    }

    async createFeishuReplyRule(data: any): Promise<any> {
      return this.request('/feishu/reply-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    }

    async updateFeishuReplyRule(id: number, data: any): Promise<any> {
      return this.request(`/feishu/reply-rules/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    }

    async deleteFeishuReplyRule(id: number): Promise<any> {
      return this.request(`/feishu/reply-rules/${id}`, { method: 'DELETE' });
    }

    async toggleFeishuReplyRule(id: number, enabled: boolean): Promise<any> {
      return this.request(`/feishu/reply-rules/${id}/toggle`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled })
      });
    }

    // --- Service Images (Delivery Assets) ---

    async getServiceImages(params?: { service_name?: string; search?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.service_name) query.set('service_name', params.service_name);
      if (params?.search) query.set('search', params.search);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      const qs = query.toString();
      return this.request(`/service-images${qs ? `?${qs}` : ''}`);
    }

    async getServiceImageById(id: number): Promise<any> {
      return this.request(`/service-images/${id}`);
    }

    async createServiceImage(data: any): Promise<any> {
      return this.request('/service-images', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }

    async updateServiceImage(id: number, data: any): Promise<any> {
      return this.request(`/service-images/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    }

    async deleteServiceImage(id: number): Promise<void> {
      return this.request(`/service-images/${id}`, { method: 'DELETE' });
    }

    // --- Client Packages (Delivery Assets) ---

    async getClientPackages(params?: { asset_type?: string; search?: string; status?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.asset_type) query.set('asset_type', params.asset_type);
      if (params?.search) query.set('search', params.search);
      if (params?.status) query.set('status', params.status);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      const qs = query.toString();
      return this.request(`/client-packages${qs ? `?${qs}` : ''}`);
    }

    async getClientPackageById(id: number): Promise<any> {
      return this.request(`/client-packages/${id}`);
    }

    async createClientPackage(data: any): Promise<any> {
      return this.request('/client-packages', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }

    async updateClientPackage(id: number, data: any): Promise<any> {
      return this.request(`/client-packages/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    }

    async deleteClientPackage(id: number): Promise<void> {
      return this.request(`/client-packages/${id}`, { method: 'DELETE' });
    }

    // --- Code Branches (Delivery Assets) ---

    async getCodeBranches(params?: { repo_type?: string; search?: string; status?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.repo_type) query.set('repo_type', params.repo_type);
      if (params?.search) query.set('search', params.search);
      if (params?.status) query.set('status', params.status);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      const qs = query.toString();
      return this.request(`/code-branches${qs ? `?${qs}` : ''}`);
    }

    async getActiveCodeBranches(repoType?: string): Promise<any> {
      const query = repoType ? `?repo_type=${encodeURIComponent(repoType)}` : '';
      return this.request(`/code-branches/active${query}`);
    }

    async getCodeBranchById(id: number): Promise<any> {
      return this.request(`/code-branches/${id}`);
    }

    async createCodeBranch(data: any): Promise<any> {
      return this.request('/code-branches', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }

    async updateCodeBranch(id: number, data: any): Promise<any> {
      return this.request(`/code-branches/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    }

    async deleteCodeBranch(id: number): Promise<void> {
      return this.request(`/code-branches/${id}`, { method: 'DELETE' });
    }

    // --- Deployment Configs (Delivery Assets) ---

    async getDeploymentConfigs(params?: { config_type?: string; environment?: string; search?: string; status?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.config_type) query.set('config_type', params.config_type);
      if (params?.environment) query.set('environment', params.environment);
      if (params?.search) query.set('search', params.search);
      if (params?.status) query.set('status', params.status);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      const qs = query.toString();
      return this.request(`/deployment-configs${qs ? `?${qs}` : ''}`);
    }

    async getActiveDeploymentConfigs(params?: { config_type?: string; environment?: string }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.config_type) query.set('config_type', params.config_type);
      if (params?.environment) query.set('environment', params.environment);
      const qs = query.toString();
      return this.request(`/deployment-configs/active${qs ? `?${qs}` : ''}`);
    }

    async getDeploymentConfigById(id: number): Promise<any> {
      return this.request(`/deployment-configs/${id}`);
    }

    async createDeploymentConfig(data: any): Promise<any> {
      return this.request('/deployment-configs', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }

    async updateDeploymentConfig(id: number, data: any): Promise<any> {
      return this.request(`/deployment-configs/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    }

    async deleteDeploymentConfig(id: number): Promise<void> {
      return this.request(`/deployment-configs/${id}`, { method: 'DELETE' });
    }

    // Deploy integration
    async getDeployEnvironments(options?: { includePre?: boolean }): Promise<any> {
      const query = new URLSearchParams();
      if (options?.includePre) query.set('includePre', 'true');
      const qs = query.toString();
      return this.request(`/deploy/environments${qs ? `?${qs}` : ''}`);
    }

    async getDeployApplications(environment?: string): Promise<any> {
      const query = new URLSearchParams();
      if (environment) query.set('environment', environment);
      const qs = query.toString();
      return this.request(`/deploy/applications${qs ? `?${qs}` : ''}`);
    }

    async getDeployApprovers(): Promise<any> {
      return this.request('/deploy/approvers');
    }

    async triggerDeploy(data: {
      iterationId: string;
      environment: string;
      application?: string;
      deployMethod?: string;
      branch?: string;
      approverId?: string;
      applyReason?: string;
      applications?: Array<{ application: string; deployMethod?: string; branch?: string }>;
    }): Promise<any> {
      return this.request('/deploy/trigger', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }

    async getDeployStatus(deploymentId: string): Promise<any> {
      return this.request(`/deploy/${deploymentId}/status`);
    }

    async confirmDeployComplete(deploymentId: string): Promise<any> {
      return this.request(`/deploy/${deploymentId}/confirm-complete`, {
        method: 'POST',
      });
    }

    async getLatestDeployment(iterationId: string): Promise<any> {
      return this.request(`/deploy/iteration/${iterationId}/latest`);
    }

    async getIterationDeployments(iterationId: string): Promise<{
      iterationId: string;
      monitorUrl: string;
      deployments: Array<{ id: string; application: string; environment: string; externalJobId?: string; status: string; triggeredAt?: string; completedAt?: string }>;
    }> {
      return this.request(`/deploy/iteration/${iterationId}/deployments`);
    }

    // --- Skill Marketplace ---
    async getSkillMarketplaceSkills(params?: { search?: string }): Promise<{ data: any[]; total: number }> {
      const query = new URLSearchParams();
      if (params?.search) query.set('search', params.search);
      const qs = query.toString();
      return this.request(`/skill-marketplace/skills${qs ? `?${qs}` : ''}`);
    }

    async getSkillMarketplaceSkillById(id: string): Promise<any> {
      return this.request(`/skill-marketplace/skills/${encodeURIComponent(id)}`);
    }

    async createSkillMarketplaceSkillRequest(payload: { name: string; description: string }): Promise<{ requestId: string; status: string }> {
      return this.request('/skill-marketplace/skills/create-request', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async getSkillMarketplaceCreateRequestStatus(requestId: string): Promise<any> {
      return this.request(`/skill-marketplace/skills/create-request/${encodeURIComponent(requestId)}`);
    }

    async importSkillMarketplaceFromUrl(payload: { skillUrl: string }): Promise<any> {
      return this.request('/skill-marketplace/skills/import-url', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async getSkillMarketplaceSkillDownload(id: string): Promise<{ downloadUrl: string; fileName: string; skillId: string }> {
      return this.request(`/skill-marketplace/skills/${encodeURIComponent(id)}/download`);
    }

    async uploadSkillMarketplacePackage(payload: {
      file: File;
      name?: string;
      description?: string;
      tags?: string;
    }): Promise<any> {
      const form = new FormData();
      form.append('file', payload.file);
      if (payload.name) form.append('name', payload.name);
      if (payload.description) form.append('description', payload.description);
      if (payload.tags) form.append('tags', payload.tags);
      const headers = this.getHeaders();
      delete headers['Content-Type'];
      const response = await apiFetch(`${API_BASE_URL}/skill-marketplace/skills/upload`, {
        method: 'POST',
        headers,
        body: form,
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData?.error || 'Failed to upload skill package');
      }
      return response.json();
    }

    async updateSkillMarketplaceSkill(id: string, data: {
      name?: string;
      description?: string;
      version?: string;
      tags?: string[];
    }): Promise<any> {
      return this.request(`/skill-marketplace/skills/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    }

    async deleteSkillMarketplaceSkill(id: string): Promise<void> {
      return this.request(`/skill-marketplace/skills/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }

    async getMyInstalledMarketplaceSkills(): Promise<{ data: any[]; total: number }> {
      return this.request('/skill-marketplace/my-installs');
    }

    async installSkillMarketplaceSkill(id: string): Promise<any> {
      return this.request(`/skill-marketplace/install/${encodeURIComponent(id)}`, { method: 'POST' });
    }

    async uninstallSkillMarketplaceSkill(id: string): Promise<any> {
      return this.request(`/skill-marketplace/uninstall/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  };
}
