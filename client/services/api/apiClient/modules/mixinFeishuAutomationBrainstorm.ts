 
import {
  Customer,
  Order,
  SalesMember,
  Quote,
  ProductFeature
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
export function mixinFeishuAutomationBrainstorm<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // --- Feishu Automation (PRD 055/056/057) ---

    async getFeishuProjectBinding(projectId: number): Promise<any> {
      return this.request(`/feishu/automation/projects/${projectId}/binding`);
    }

    async createFeishuProjectBinding(projectId: number, data: { projectName?: string; memberUserIds?: number[] }): Promise<any> {
      return this.request(`/feishu/automation/projects/${projectId}/binding`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
    }

    async toggleFeishuProjectAutomation(projectId: number, enabled: boolean): Promise<any> {
      return this.request(`/feishu/automation/projects/${projectId}/automation`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
    }

    async removeFeishuProjectBinding(projectId: number): Promise<any> {
      return this.request(`/feishu/automation/projects/${projectId}/binding`, { method: 'DELETE' });
    }

    async pushFeishuProjectProgress(projectId: number): Promise<any> {
      return this.request(`/feishu/automation/projects/${projectId}/push`, { method: 'POST' });
    }

    async sendFeishuProjectStartCard(projectId: number): Promise<any> {
      return this.request(`/feishu/automation/projects/${projectId}/send-start-card`, { method: 'POST' });
    }

    async pushFeishuPersonalDigest(): Promise<any> {
      return this.request('/feishu/automation/personal-digest/push', { method: 'POST' });
    }

    async pushFeishuAiWeekly(): Promise<any> {
      return this.request('/feishu/automation/ai-weekly/push', { method: 'POST' });
    }

    async previewFeishuProjectProgress(projectId: number): Promise<any> {
      return this.request(`/feishu/automation/projects/${projectId}/progress-preview`);
    }

    async getFeishuIterationBinding(iterationId: string): Promise<any> {
      return this.request(`/feishu/automation/iterations/${iterationId}/binding`);
    }

    async createFeishuIterationBinding(iterationId: string, data: { iterationName?: string; memberUserIds?: number[] }): Promise<any> {
      return this.request(`/feishu/automation/iterations/${iterationId}/binding`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
    }

    async toggleFeishuIterationAutomation(iterationId: string, enabled: boolean): Promise<any> {
      return this.request(`/feishu/automation/iterations/${iterationId}/automation`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
    }

    async removeFeishuIterationBinding(iterationId: string): Promise<any> {
      return this.request(`/feishu/automation/iterations/${iterationId}/binding`, { method: 'DELETE' });
    }

    async sendFeishuIterationStartNotice(iterationId: string): Promise<any> {
      return this.request(`/feishu/automation/iterations/${iterationId}/send-start-notice`, {
        method: 'POST',
      });
    }

    async sendFeishuIterationDeadlineAlert(iterationId: string): Promise<any> {
      return this.request(`/feishu/automation/iterations/${iterationId}/send-deadline-alert`, {
        method: 'POST',
      });
    }

    async previewFeishuIterationProgress(iterationId: string): Promise<any> {
      return this.request(`/feishu/automation/iterations/${iterationId}/progress-preview`);
    }

    async getFeishuAutomationConfig(): Promise<any> {
      return this.request('/feishu/automation/config');
    }

    async updateFeishuAutomationConfig(data: Record<string, string>): Promise<any> {
      return this.request('/feishu/automation/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
    }

    async getFeishuHolidayExceptions(from?: string, to?: string): Promise<any> {
      const params = new URLSearchParams();
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const qs = params.toString();
      return this.request(`/feishu/automation/holidays${qs ? `?${qs}` : ''}`);
    }

    async syncFeishuHolidays(months?: number): Promise<any> {
      return this.request('/feishu/automation/holidays/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ months: months || 3 }),
      });
    }

    // --- Service Images (Delivery Assets) ---

    //
    // async uploadReleaseDocument(releaseId: string, file: File, data: any): Promise<any> {
    //   const formData = new FormData();
    //   formData.append('file', file);
    //   formData.append('name', data.name);
    //   formData.append('type', data.type);
    //   if (data.comments) formData.append('comments', data.comments);
    //   if (data.confirmedContactIds) formData.append('confirmedContactIds', JSON.stringify(data.confirmedContactIds));
    //   if (data.confirmedMemberIds) formData.append('confirmedMemberIds', JSON.stringify(data.confirmedMemberIds));
    //
    //   const headers = this.getHeaders();
    //   delete (headers as Record<string, string>)['Content-Type'];
    //   const response = await apiFetch(`${API_BASE_URL}/release-history/${releaseId}/documents/upload`, {
    //     method: 'POST',
    //     headers,
    //     body: formData
    //   });
    //
    //   if (!response.ok) {
    //     throw new Error('Release document upload failed');
    //   }
    //
    //   return response.json();
    // }

    async createReleaseUrlDocument(releaseId: string, data: any): Promise<any> {
      return this.request(`/release-history/${releaseId}/documents/url`, {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateReleaseDocument(id: string, data: any): Promise<any> {
      return this.request(`/release-history/documents/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deleteReleaseDocument(id: string): Promise<void> {
      return this.request(`/release-history/documents/${id}`, {
        method: 'DELETE'
      });
    }

    async sendReleaseNotificationEmail(releaseId: string): Promise<any> {
      return this.request(`/release-history/${releaseId}/send-notification`, {
        method: 'POST'
      });
    }

    // Brainstorm
    async getBrainstormIdeas(search?: string): Promise<any[]> {
      const query = search ? `?search=${encodeURIComponent(search)}` : '';
      return this.request(`/brainstorm${query}`);
    }

    async createBrainstormIdea(data: any): Promise<any> {
      return this.request('/brainstorm', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateBrainstormIdea(id: string, data: any): Promise<any> {
      return this.request(`/brainstorm/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async voteBrainstormIdea(id: string): Promise<any> {
      return this.request(`/brainstorm/${id}/vote`, { method: 'POST' });
    }

    async deleteBrainstormIdea(id: string): Promise<void> {
      return this.request(`/brainstorm/${id}`, { method: 'DELETE' });
    }
  };
}
