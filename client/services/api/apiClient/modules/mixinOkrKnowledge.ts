 
import {
  OkrObjective,
  OkrKeyResult,
  OkrKrProgressFollowUp
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
export function mixinOkrKnowledge<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // HR - OKR
    async getHROkrObjectives(params?: {
      level?: 'COMPANY' | 'TEAM' | 'MEMBER';
      ownerUserId?: number;
      teamId?: string;
      status?: string | string[];
      periodStart?: string;
      periodEnd?: string;
      progressMin?: number;
      progressMax?: number;
      keyword?: string;
      krStatus?: string | string[];
      krProgressMin?: number;
      krProgressMax?: number;
      page?: number;
      limit?: number;
    }): Promise<{ data: OkrObjective[]; pagination: any }> {
      const query = new URLSearchParams();
      if (params?.level) query.set('level', params.level);
      if (params?.ownerUserId) query.set('ownerUserId', String(params.ownerUserId));
      if (params?.teamId) query.set('teamId', params.teamId);
      if (params?.status != null) {
        const statusArr = Array.isArray(params.status) ? params.status : [params.status];
        statusArr.forEach((s) => query.append('status', String(s)));
      }
      if (params?.periodStart) query.set('periodStart', params.periodStart);
      if (params?.periodEnd) query.set('periodEnd', params.periodEnd);
      if (params?.progressMin != null) query.set('progressMin', String(params.progressMin));
      if (params?.progressMax != null) query.set('progressMax', String(params.progressMax));
      if (params?.keyword) query.set('keyword', params.keyword);
      if (params?.krStatus != null) {
        const krArr = Array.isArray(params.krStatus) ? params.krStatus : [params.krStatus];
        krArr.forEach((s) => query.append('krStatus', String(s)));
      }
      if (params?.krProgressMin != null) query.set('krProgressMin', String(params.krProgressMin));
      if (params?.krProgressMax != null) query.set('krProgressMax', String(params.krProgressMax));
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/okr/objectives${query.toString() ? `?${query.toString()}` : ''}`);
    }

    /** COMPANY/TEAM objectives owned by the current user's supervisor or team leader (MEMBER objective linking). */
    async getHROkrMemberLinkTargets(teamId?: string): Promise<{ data: OkrObjective[]; pagination: unknown }> {
      const q = teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
      return this.request(`/hr/okr/objectives/member-link-targets${q}`);
    }

    async reorderHROkrObjectives(level: string, objectiveIds: string[]): Promise<{ ok: boolean }> {
      return this.request('/hr/okr/objectives/reorder', { method: 'PUT', body: JSON.stringify({ level, objectiveIds }) });
    }

    async reorderHROkrKeyResults(objectiveId: string, keyResultIds: string[]): Promise<{ ok: boolean }> {
      return this.request(`/hr/okr/objectives/${objectiveId}/key-results/reorder`, { method: 'PUT', body: JSON.stringify({ keyResultIds }) });
    }

    async createHROkrObjective(payload: Partial<OkrObjective>): Promise<OkrObjective> {
      return this.request('/hr/okr/objectives', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHROkrObjective(id: string, payload: Partial<OkrObjective>): Promise<OkrObjective> {
      return this.request(`/hr/okr/objectives/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async archiveHROkrObjective(id: string): Promise<OkrObjective> {
      return this.request(`/hr/okr/objectives/${id}/archive`, { method: 'POST' });
    }

    async deleteHROkrObjective(id: string): Promise<{ id: string }> {
      return this.request(`/hr/okr/objectives/${id}`, { method: 'DELETE' });
    }

    async getHROkrKeyResults(objectiveId: string, params?: { teamId?: string }): Promise<OkrKeyResult[]> {
      const q = params?.teamId ? `?teamId=${encodeURIComponent(params.teamId)}` : '';
      const res = await this.request(`/hr/okr/objectives/${objectiveId}/key-results${q}`);
      if (Array.isArray(res)) return res as OkrKeyResult[];
      if (res && typeof res === 'object' && Array.isArray((res as { data?: unknown }).data)) {
        return (res as { data: OkrKeyResult[] }).data;
      }
      return [];
    }

    async createHROkrKeyResult(objectiveId: string, payload: Partial<OkrKeyResult>): Promise<OkrKeyResult> {
      return this.request(`/hr/okr/objectives/${objectiveId}/key-results`, { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHROkrKeyResult(id: string, payload: Partial<OkrKeyResult>): Promise<OkrKeyResult> {
      return this.request(`/hr/okr/key-results/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async deleteHROkrKeyResult(id: string): Promise<{ id: string; objectiveId: string; progress: number }> {
      return this.request(`/hr/okr/key-results/${id}`, { method: 'DELETE' });
    }

    async getHROkrKrProgressFollowUps(keyResultId: string): Promise<OkrKrProgressFollowUp[]> {
      const res = await this.request(`/hr/okr/key-results/${keyResultId}/progress-followups`);
      if (Array.isArray(res)) return res as OkrKrProgressFollowUp[];
      if (res && typeof res === 'object' && Array.isArray((res as { data?: unknown }).data)) {
        return (res as { data: OkrKrProgressFollowUp[] }).data;
      }
      return [];
    }

    async createHROkrKrProgressFollowUp(keyResultId: string, payload: { followUpDate: string; comment: string }): Promise<OkrKrProgressFollowUp> {
      return this.request(`/hr/okr/key-results/${keyResultId}/progress-followups`, { method: 'POST', body: JSON.stringify(payload) });
    }

    async deleteHROkrKrProgressFollowUp(keyResultId: string, followUpId: string): Promise<{ id: string; keyResultId: string }> {
      return this.request(`/hr/okr/key-results/${keyResultId}/progress-followups/${followUpId}`, { method: 'DELETE' });
    }

    // Knowledge Base APIs
    async getKnowledgeEntries(params?: {
      query?: string;
      categoryId?: number;
      tags?: number[];
      status?: string;
      priority?: string;
      authorId?: number;
      customerId?: number;
      page?: number;
      limit?: number;
    }): Promise<any> {
      const searchParams = new URLSearchParams();
      if (params?.query) searchParams.set('query', params.query);
      if (params?.categoryId) searchParams.set('categoryId', String(params.categoryId));
      if (params?.tags?.length) searchParams.set('tags', params.tags.join(','));
      if (params?.status) searchParams.set('status', params.status);
      if (params?.priority) searchParams.set('priority', params.priority);
      if (params?.authorId) searchParams.set('authorId', String(params.authorId));
      if (params?.customerId) searchParams.set('customerId', String(params.customerId));
      if (params?.page) searchParams.set('page', String(params.page));
      if (params?.limit) searchParams.set('limit', String(params.limit));
      const queryString = searchParams.toString();
      return this.request(`/knowledge${queryString ? `?${queryString}` : ''}`);
    }

    async getKnowledgeEntry(id: number): Promise<any> {
      return this.request(`/knowledge/${id}`);
    }

    async createKnowledgeEntry(data: FormData): Promise<any> {
      const headers = this.getHeaders();
      delete headers['Content-Type']; // Let browser set multipart boundary

      const response = await apiFetch(`${API_BASE_URL}/knowledge`, {
        method: 'POST',
        headers,
        body: data
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to create knowledge entry');
      }
      return response.json();
    }

    async updateKnowledgeEntry(id: number, data: FormData): Promise<any> {
      const headers = this.getHeaders();
      delete headers['Content-Type']; // Let browser set multipart boundary

      const response = await apiFetch(`${API_BASE_URL}/knowledge/${id}`, {
        method: 'PUT',
        headers,
        body: data
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to update knowledge entry');
      }
      return response.json();
    }

    async deleteKnowledgeEntry(id: number): Promise<void> {
      return this.request(`/knowledge/${id}`, { method: 'DELETE' });
    }

    async deleteKnowledgeAttachment(attachmentId: number): Promise<void> {
      return this.request(`/knowledge/attachments/${attachmentId}`, { method: 'DELETE' });
    }

    async getKnowledgeCategories(): Promise<any[]> {
      return this.request('/knowledge/categories');
    }

    async createKnowledgeCategory(data: { name: string; description?: string; parentId?: number }): Promise<any> {
      return this.request('/knowledge/categories', { method: 'POST', body: JSON.stringify(data) });
    }

    async updateKnowledgeCategory(id: number, data: { name?: string; description?: string; parentId?: number }): Promise<any> {
      return this.request(`/knowledge/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async submitKnowledgeAIFeedback(data: { question: string; answer: string; wasHelpful: boolean }): Promise<any> {
      return this.request('/knowledge/ai/feedback', { method: 'POST', body: JSON.stringify(data) });
    }

    async deleteKnowledgeCategory(id: number): Promise<void> {
      return this.request(`/knowledge/categories/${id}`, { method: 'DELETE' });
    }

    async getKnowledgeTags(): Promise<any[]> {
      return this.request('/knowledge/tags');
    }

    async createKnowledgeTag(data: { name: string; color?: string }): Promise<any> {
      return this.request('/knowledge/tags', { method: 'POST', body: JSON.stringify(data) });
    }

    async updateKnowledgeTag(id: number, data: { name: string; color?: string }): Promise<any> {
      return this.request(`/knowledge/tags/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async deleteKnowledgeTag(id: number): Promise<void> {
      return this.request(`/knowledge/tags/${id}`, { method: 'DELETE' });
    }

    async getKnowledgeVersions(entryId: number): Promise<any[]> {
      return this.request(`/knowledge/${entryId}/versions`);
    }

    async restoreKnowledgeVersion(entryId: number, versionId: number): Promise<any> {
      return this.request(`/knowledge/${entryId}/versions/${versionId}/restore`, { method: 'POST' });
    }

    async searchKnowledge(query: string, params?: {
      categoryId?: number;
      tags?: number[];
      page?: number;
      limit?: number;
    }): Promise<any> {
      const searchParams = new URLSearchParams();
      searchParams.set('q', query);
      if (params?.categoryId) searchParams.set('categoryId', String(params.categoryId));
      if (params?.tags?.length) searchParams.set('tags', params.tags.join(','));
      if (params?.page) searchParams.set('page', String(params.page));
      if (params?.limit) searchParams.set('limit', String(params.limit));
      return this.request(`/knowledge/search?${searchParams.toString()}`);
    }

  };
}
