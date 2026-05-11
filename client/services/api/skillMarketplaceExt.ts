/**
 * skillMarketplaceExt — Task 7 V3 REST client extension for the
 * marketplace: task bindings, usage insights, manual sync trigger.
 *
 * Lives outside the mixin chain (mixinUsageFeishuDeploySkillMarketplace)
 * so the existing composer order stays untouched. Consumed via
 * `api.skillMarketplaceExt.<method>(...)` through apiServiceCore.
 */

import { ApiServiceBase } from './base';

export interface SkillMarketplaceBinding {
  id: number;
  tenant_id: string | null;
  task_type: string;
  skill_id: string;
  binding_kind: 'required' | 'optional';
  scope: 'skill' | 'plugin';
  priority: number;
  is_active: number;
  created_by: number | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
  skill_name?: string | null;
  skill_description?: string | null;
}

export interface SkillMarketplaceInsightRow {
  skill_id: string;
  skill_name: string | null;
  total_uses: number;
  distinct_tasks: number;
  last_used_at: string | null;
}

export interface SkillMarketplaceSyncLogRow {
  id: number;
  tenant_id: string | null;
  synced_at: string;
  repo_url: string;
  repo_commit_sha: string;
  skills_added: number;
  skills_updated: number;
  skills_removed: number;
  errors_json: unknown;
  triggered_by: 'cron' | 'user' | 'startup';
  triggered_by_user_id: number | null;
  duration_ms: number | null;
}

export interface SkillMarketplaceSyncJobStatus {
  id: string;
  status: 'queued' | 'running' | 'cancel_requested' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  stage: string;
  message: string;
  result?: { ok: boolean; skillName?: string; added?: number; updated?: number } | null;
  error?: { message?: string } | null;
}

export interface UpsertBindingRequest {
  task_type: string;
  skill_id: string;
  binding_kind?: 'required' | 'optional';
  scope?: 'skill' | 'plugin';
  priority?: number;
}

export class SkillMarketplaceExtApi {
  constructor(private base: ApiServiceBase) {}

  async listBindings(): Promise<{ data: SkillMarketplaceBinding[]; total: number }> {
    return this.base.request('/skill-marketplace/skills/bindings');
  }

  async upsertBinding(payload: UpsertBindingRequest): Promise<{ id: number | null }> {
    return this.base.request('/skill-marketplace/skills/bindings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async deleteBinding(taskType: string, skillId: string): Promise<{ ok: boolean }> {
    return this.base.request(
      `/skill-marketplace/skills/bindings/${encodeURIComponent(taskType)}/${encodeURIComponent(skillId)}`,
      { method: 'DELETE' },
    );
  }

  async getInsights(
    params: { from?: string; to?: string } = {},
  ): Promise<{ data: SkillMarketplaceInsightRow[]; total: number }> {
    const q = new URLSearchParams();
    if (params.from) q.set('from', params.from);
    if (params.to) q.set('to', params.to);
    const qs = q.toString();
    return this.base.request(`/skill-marketplace/skills/insights${qs ? `?${qs}` : ''}`);
  }

  async syncSkill(skillUrl: string): Promise<{ ok: boolean; skillName?: string; added?: number; updated?: number }> {
    return this.base.request('/skill-marketplace/skills/sync', {
      method: 'POST',
      body: JSON.stringify({ skill_url: skillUrl, mode: 'sync' }),
    });
  }

  async startSyncJob(skillUrl: string): Promise<{ jobId: string; status: 'queued' }> {
    return this.base.request('/skill-marketplace/skills/sync', {
      method: 'POST',
      body: JSON.stringify({ skill_url: skillUrl, mode: 'async' }),
    });
  }

  async getSyncJobStatus(jobId: string): Promise<SkillMarketplaceSyncJobStatus> {
    return this.base.request(`/skill-marketplace/skills/sync/jobs/${encodeURIComponent(jobId)}`);
  }

  async cancelSyncJob(jobId: string): Promise<{ ok: boolean; jobId: string; status: string }> {
    return this.base.request(`/skill-marketplace/skills/sync/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    });
  }

  async listSyncLogs(limit = 20): Promise<{ data: SkillMarketplaceSyncLogRow[]; total: number }> {
    return this.base.request(`/skill-marketplace/skills/sync/logs?limit=${encodeURIComponent(String(limit))}`);
  }

  async listMyInstalls(): Promise<{ data: Array<{ id: string; installed_at: string; skill: any }>; total: number }> {
    return this.base.request('/skill-marketplace/my-installs');
  }

  async uninstallSkill(skillId: string): Promise<{ ok: boolean; skillId: string }> {
    return this.base.request(`/skill-marketplace/uninstall/${encodeURIComponent(skillId)}`, {
      method: 'DELETE',
    });
  }

  async getRecommendations(limit = 5): Promise<{ data: Array<{ id: string; name: string; description: string; reason: string }> }> {
    return this.base.request(`/skill-marketplace/recommendations?limit=${encodeURIComponent(String(limit))}`);
  }
}
