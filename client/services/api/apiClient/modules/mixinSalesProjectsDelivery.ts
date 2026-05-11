 
import {
  Customer,
  Project,
  ProjectEvent,
  DeploymentHistory,
  DeploymentResource,
  AsyncJob,
  DeliveryPhaseOverview,
  DeliveryPhaseChecklistItem,
  DeliveryPhaseTransition,
  DeliveryPhaseAttachment,
  DeliveryPhaseChecklistTemplateItem
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
import type {
  DeliveryFunctionListPreview,
  ProjectDeliveryFunctionList,
  ProjectDeliveryFunctionListBody
} from '../apiClientTypes.js';
export function mixinSalesProjectsDelivery<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Projects
    async getProjects(): Promise<Project[]> {
      return this.request('/projects');
    }

    async getProjectNames(projectIds: string[]): Promise<Array<{ id: string; name: string }>> {
      const ids = (Array.isArray(projectIds) ? projectIds : [])
        .map((id) => String(id || '').trim())
        .filter(Boolean);
      if (ids.length === 0) return [];
      const params = new URLSearchParams();
      params.set('fields', 'basic');
      params.set('ids', ids.join(','));
      return this.request(`/projects?${params.toString()}`);
    }

    async getMyActiveProjectCount(): Promise<number> {
      const result = await this.request('/projects/my-active-count');
      return Number(result?.count || 0);
    }

    async getProjectsByCustomer(customerId: string): Promise<Project[]> {
      return this.request(`/projects/customer/${customerId}`);
    }

    async getProjectRelatedCustomers(): Promise<any[]> {
      return this.request('/projects/related-customers');
    }

    async createProject(project: Partial<Project>): Promise<Project> {
      return this.request('/projects', { method: 'POST', body: JSON.stringify(project) });
    }

    async updateProject(project: Partial<Project>): Promise<Project> {
      return this.request(`/projects/${project.id}`, { method: 'PUT', body: JSON.stringify(project) });
    }

    async deleteProject(id: string): Promise<void> {
      return this.request(`/projects/${id}`, { method: 'DELETE' });
    }

    async getProjectEvents(projectId: string, filters?: {
      tagIds?: number[];
      createdBy?: string[];
      startDate?: string;
      endDate?: string;
    }): Promise<ProjectEvent[]> {
      const params = new URLSearchParams();
      if (filters?.tagIds?.length) params.set('tagIds', filters.tagIds.join(','));
      if (filters?.createdBy?.length) params.set('createdBy', filters.createdBy.join(','));
      if (filters?.startDate) params.set('startDate', filters.startDate);
      if (filters?.endDate) params.set('endDate', filters.endDate);
      const qs = params.toString();
      return this.request(`/projects/${projectId}/events${qs ? `?${qs}` : ''}`);
    }

    async addProjectEvent(projectId: string, event: Partial<ProjectEvent> & { tagIds?: number[] }): Promise<ProjectEvent> {
      return this.request(`/projects/${projectId}/events`, { method: 'POST', body: JSON.stringify(event) });
    }

    async updateProjectEvent(projectId: string, event: Partial<ProjectEvent> & { tagIds?: number[] }): Promise<ProjectEvent> {
      return this.request(`/projects/${projectId}/events/${event.id}`, { method: 'PUT', body: JSON.stringify(event) });
    }

    async deleteProjectEvent(projectId: string, eventId: string): Promise<void> {
      return this.request(`/projects/${projectId}/events/${eventId}`, { method: 'DELETE' });
    }

    async getProjectEventTags(): Promise<any[]> {
      return this.request('/projects/event-tags');
    }

    async createProjectEventTag(data: { name: string }): Promise<any> {
      return this.request('/projects/event-tags', { method: 'POST', body: JSON.stringify(data) });
    }

    async updateProjectEventTag(id: number, data: { name: string }): Promise<any> {
      return this.request(`/projects/event-tags/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async deleteProjectEventTag(id: number): Promise<void> {
      return this.request(`/projects/event-tags/${id}`, { method: 'DELETE' });
    }

    // Project Requirements
    async getProjectRequirements(projectId: string): Promise<any[]> {
      return this.request(`/projects/${projectId}/requirements`);
    }

    async createProjectRequirement(requirement: any): Promise<any> {
      return this.request(`/projects/${requirement.projectId}/requirements`, { method: 'POST', body: JSON.stringify(requirement) });
    }

    async updateProjectRequirement(requirement: any): Promise<any> {
      return this.request(`/projects/${requirement.projectId}/requirements/${requirement.id}`, { method: 'PUT', body: JSON.stringify(requirement) });
    }

    async deleteProjectRequirement(id: string): Promise<void> {
      return this.request(`/projects/requirements/${id}`, { method: 'DELETE' });
    }

    // POC Trials
    async getPOCTrials(projectId: string): Promise<any[]> {
      return this.request(`/projects/${projectId}/poc-trials`);
    }

    async createPOCTrial(projectId: string, trial: any): Promise<any> {
      return this.request(`/projects/${projectId}/poc-trials`, { method: 'POST', body: JSON.stringify(trial) });
    }

    async updatePOCTrial(id: string, trial: any): Promise<any> {
      return this.request(`/projects/poc-trials/${id}`, { method: 'PUT', body: JSON.stringify(trial) });
    }

    async deletePOCTrial(id: string): Promise<void> {
      return this.request(`/projects/poc-trials/${id}`, { method: 'DELETE' });
    }

    // Business Plan Records
    async getBusinessPlanRecords(projectId: string): Promise<any[]> {
      return this.request(`/projects/${projectId}/business-plan`);
    }

    async createBusinessPlanRecord(projectId: string, record: any): Promise<any> {
      return this.request(`/projects/${projectId}/business-plan`, { method: 'POST', body: JSON.stringify(record) });
    }

    async updateBusinessPlanRecord(id: string, record: any): Promise<any> {
      return this.request(`/projects/business-plan/${id}`, { method: 'PUT', body: JSON.stringify(record) });
    }

    async deleteBusinessPlanRecord(id: string): Promise<void> {
      return this.request(`/projects/business-plan/${id}`, { method: 'DELETE' });
    }

    // Global Deployment Histories (Sales Projects deployment tab)
    async getDeploymentHistories(): Promise<DeploymentHistory[]> {
      return this.request('/projects/deployment-histories');
    }

    async createDeploymentHistory(payload: Partial<DeploymentHistory>): Promise<DeploymentHistory> {
      return this.request('/projects/deployment-histories', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async updateDeploymentHistory(id: string, payload: Partial<DeploymentHistory>): Promise<DeploymentHistory> {
      return this.request(`/projects/deployment-histories/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async deleteDeploymentHistory(id: string): Promise<void> {
      return this.request(`/projects/deployment-histories/${id}`, { method: 'DELETE' });
    }

    // Project delivery function lists (私有化部署 - 交付功能清单)
    async getProjectDeliveryFunctionLists(projectId: string): Promise<ProjectDeliveryFunctionList[]> {
      return this.request(`/projects/${encodeURIComponent(projectId)}/delivery-function-lists`);
    }

    /** Merged menus, strategies, features for a single delivery function list (deduplicated). */
    async getProjectDeliveryFunctionListPreview(projectId: string, listId: number): Promise<DeliveryFunctionListPreview> {
      return this.request(`/projects/${encodeURIComponent(projectId)}/delivery-function-lists/${listId}/preview`);
    }

    async createProjectDeliveryFunctionList(projectId: string, body: ProjectDeliveryFunctionListBody): Promise<ProjectDeliveryFunctionList> {
      return this.request(`/projects/${encodeURIComponent(projectId)}/delivery-function-lists`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async updateProjectDeliveryFunctionList(projectId: string, id: number, body: Partial<ProjectDeliveryFunctionListBody>): Promise<ProjectDeliveryFunctionList> {
      return this.request(`/projects/${encodeURIComponent(projectId)}/delivery-function-lists/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async deleteProjectDeliveryFunctionList(projectId: string, id: number): Promise<{ message: string; id: number }> {
      return this.request(`/projects/${encodeURIComponent(projectId)}/delivery-function-lists/${id}`, { method: 'DELETE' });
    }

    async exportDeploymentHistoryResourcesPdf(id: string): Promise<void> {
      const response = await apiFetch(`${API_BASE_URL}/projects/deployment-histories/${id}/export-resources-pdf`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (!response.ok) {
        throw new Error('Failed to export deployment resources PDF');
      }

      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') || '';
      const fileNameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const fallbackName = `Deployment-Resources-${id}.pdf`;
      const fileName = fileNameMatch?.[1] ? decodeURIComponent(fileNameMatch[1]) : fallbackName;

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    }

    async exportOfficialDeploymentPdf(id: string): Promise<void> {
      const response = await apiFetch(`${API_BASE_URL}/projects/deployment-histories/${id}/export-official-pdf`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (!response.ok) {
        throw new Error('Failed to export official deployment PDF');
      }

      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') || '';
      const fileNameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const fallbackName = `Official-Deployment-${id}.pdf`;
      const fileName = fileNameMatch?.[1] ? decodeURIComponent(fileNameMatch[1]) : fallbackName;

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    }

    async exportDeploymentHistoryResourcesPdfAsync(id: string): Promise<AsyncJob<{ downloadUrl: string }>> {
      return this.request(`/projects/deployment-histories/${id}/export-resources-pdf/async`, {
        method: 'POST'
      });
    }

    async exportOfficialDeploymentPdfAsync(id: string): Promise<AsyncJob<{ downloadUrl: string }>> {
      return this.request(`/projects/deployment-histories/${id}/export-official-pdf/async`, {
        method: 'POST'
      });
    }

    // Global Deployment Resources (Sales Projects deployment resources tab)
    async getDeploymentResources(): Promise<DeploymentResource[]> {
      return this.request('/projects/deployment-resources');
    }

    async createDeploymentResource(payload: Partial<DeploymentResource>): Promise<DeploymentResource> {
      return this.request('/projects/deployment-resources', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async updateDeploymentResource(id: string, payload: Partial<DeploymentResource>): Promise<DeploymentResource> {
      return this.request(`/projects/deployment-resources/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async deleteDeploymentResource(id: string): Promise<void> {
      return this.request(`/projects/deployment-resources/${id}`, { method: 'DELETE' });
    }

    // Schedule Events
    async getScheduleEvents(projectId: string): Promise<any[]> {
      return this.request(`/projects/${projectId}/schedule-events`);
    }

    async createScheduleEvent(projectId: string, event: any): Promise<any> {
      return this.request(`/projects/${projectId}/schedule-events`, { method: 'POST', body: JSON.stringify(event) });
    }

    async updateScheduleEvent(id: string, event: any): Promise<any> {
      return this.request(`/projects/schedule-events/${id}`, { method: 'PUT', body: JSON.stringify(event) });
    }

    async deleteScheduleEvent(id: string): Promise<void> {
      return this.request(`/projects/schedule-events/${id}`, { method: 'DELETE' });
    }

    // Meeting Minutes
    async getMeetingMinutes(projectId: string): Promise<any[]> {
      return this.request(`/projects/${projectId}/meeting-minutes`);
    }

    async getMeetingMinutesById(id: string): Promise<any> {
      return this.request(`/projects/meeting-minutes/${id}`);
    }

    async createMeetingMinutes(projectId: string, payload: any): Promise<any> {
      return this.request(`/projects/${projectId}/meeting-minutes`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async updateMeetingMinutes(id: string, payload: any): Promise<any> {
      return this.request(`/projects/meeting-minutes/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async deleteMeetingMinutes(id: string): Promise<void> {
      return this.request(`/projects/meeting-minutes/${id}`, { method: 'DELETE' });
    }

    // Project checklist
    async getProjectChecklist(projectId: string): Promise<any> {
      return this.request(`/projects/${projectId}/checklist`);
    }

    async saveProjectChecklist(projectId: string, payload: any): Promise<any> {
      return this.request(`/projects/${projectId}/checklist`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async exportProjectChecklistPdf(projectId: string): Promise<void> {
      const response = await apiFetch(`${API_BASE_URL}/projects/${projectId}/checklist/export-pdf`, {
        method: 'GET',
        headers: this.getHeaders(),
      });

      if (!response.ok) {
        throw new Error('Failed to export checklist PDF');
      }

      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') || '';
      const fileNameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const fallbackName = `Customer-Checklist-${projectId}.pdf`;
      const fileName = fileNameMatch?.[1] ? decodeURIComponent(fileNameMatch[1]) : fallbackName;

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    }

    async exportProjectChecklistPdfAsync(projectId: string): Promise<AsyncJob<{ downloadUrl: string }>> {
      return this.request(`/projects/${projectId}/checklist/export-pdf/async`, {
        method: 'POST'
      });
    }

    async getProjectAsyncJobStatus(jobId: string): Promise<AsyncJob<any>> {
      return this.request(`/projects/async-jobs/${jobId}`);
    }

    // Delivery Phase (交付过程)
    async getDeliveryPhaseOverview(projectId: string): Promise<DeliveryPhaseOverview> {
      return this.request(`/projects/${projectId}/delivery-phase`);
    }

    async putDeliveryPhaseOutputs(projectId: string, stage: string, outputs: Record<string, unknown>): Promise<Record<string, unknown>> {
      return this.request(`/projects/${projectId}/delivery-phase/outputs`, {
        method: 'PUT',
        body: JSON.stringify({ stage, outputs })
      });
    }

    async putDeliveryPhaseChecklist(projectId: string, stage: string, items: DeliveryPhaseChecklistItem[]): Promise<DeliveryPhaseChecklistItem[]> {
      return this.request(`/projects/${projectId}/delivery-phase/checklist`, {
        method: 'PUT',
        body: JSON.stringify({ stage, items })
      });
    }

    async getDeliveryPhaseChecklistTemplates(projectId: string): Promise<DeliveryPhaseChecklistTemplateItem[]> {
      return this.request(`/projects/${projectId}/delivery-phase/checklist-templates`);
    }

    async createDeliveryPhaseChecklistTemplate(
      projectId: string,
      payload: Pick<DeliveryPhaseChecklistTemplateItem, 'stage' | 'title' | 'isRequired'> & { sortOrder?: number }
    ): Promise<DeliveryPhaseChecklistTemplateItem> {
      return this.request(`/projects/${projectId}/delivery-phase/checklist-templates`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async updateDeliveryPhaseChecklistTemplate(
      projectId: string,
      templateId: number,
      payload: Partial<Pick<DeliveryPhaseChecklistTemplateItem, 'stage' | 'title' | 'isRequired' | 'sortOrder'>>
    ): Promise<DeliveryPhaseChecklistTemplateItem> {
      return this.request(`/projects/${projectId}/delivery-phase/checklist-templates/${templateId}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async deleteDeliveryPhaseChecklistTemplate(projectId: string, templateId: number): Promise<{ deleted: boolean }> {
      return this.request(`/projects/${projectId}/delivery-phase/checklist-templates/${templateId}`, {
        method: 'DELETE'
      });
    }

    async advanceDeliveryPhase(projectId: string, toStage: string, options?: { note?: string; force?: boolean }): Promise<DeliveryPhaseOverview> {
      return this.request(`/projects/${projectId}/delivery-phase/advance`, {
        method: 'POST',
        body: JSON.stringify({ toStage, ...options })
      });
    }

    async completeDeliveryPhase(projectId: string): Promise<DeliveryPhaseOverview> {
      return this.request(`/projects/${projectId}/delivery-phase/complete`, {
        method: 'POST'
      });
    }

    async getDeliveryPhaseTransitions(projectId: string, params?: { limit?: number; offset?: number }): Promise<{ items: DeliveryPhaseTransition[]; total: number }> {
      const qs = params ? new URLSearchParams(params as Record<string, string>).toString() : '';
      return this.request(`/projects/${projectId}/delivery-phase/transitions${qs ? `?${qs}` : ''}`);
    }

    async addDeliveryPhaseAttachment(
      projectId: string,
      stage: string,
      payload: { name: string; filePath: string; fileType?: string; fileSize?: number; note?: string }
    ): Promise<DeliveryPhaseAttachment> {
      return this.request(`/projects/${projectId}/delivery-phase/attachments`, {
        method: 'POST',
        body: JSON.stringify({ stage, ...payload })
      });
    }

    async deleteDeliveryPhaseAttachment(projectId: string, attachmentId: number): Promise<{ deleted: boolean }> {
      return this.request(`/projects/${projectId}/delivery-phase/attachments/${attachmentId}`, {
        method: 'DELETE'
      });
    }

    async getDeliveryPhaseAttachmentUrl(projectId: string, attachmentId: number): Promise<{ url: string }> {
      return this.request(`/projects/${projectId}/delivery-phase/attachments/${attachmentId}/url`);
    }

    async downloadDeliveryPhaseExport(projectId: string, format: string = 'markdown', stage?: string): Promise<void> {
      const query = new URLSearchParams({ format });
      if (stage) query.set('stage', stage);
      const response = await apiFetch(`${API_BASE_URL}/projects/${projectId}/delivery-phase/export?${query.toString()}`, {
        method: 'GET',
        headers: this.getHeaders()
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error((err as any).error || 'Failed to export');
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `delivery-phase-${projectId}.md`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    }

    // Project Documents
    async getProjectDocuments(projectId: string): Promise<any[]> {
      return this.request(`/projects/${projectId}/documents`);
    }

    async uploadDocument(projectId: string, file: File, data: any): Promise<any> {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('name', data.name);
      formData.append('type', data.type);
      if (data.comments) formData.append('comments', data.comments);
      if (data.confirmedContactIds) formData.append('confirmedContactIds', JSON.stringify(data.confirmedContactIds));
      if (data.confirmedMemberIds) formData.append('confirmedMemberIds', JSON.stringify(data.confirmedMemberIds));

      const authHeaders = this.getHeaders();
      // FormData requests must not force application/json.
      delete (authHeaders as Record<string, string>)['Content-Type'];

      const response = await apiFetch(`${API_BASE_URL}/projects/${projectId}/documents/upload`, {
        method: 'POST',
        headers: authHeaders,
        body: formData
      });

      if (!response.ok) {
        throw new Error('Upload failed');
      }

      return response.json();
    }

    async createUrlDocument(projectId: string, data: any): Promise<any> {
      return this.request(`/projects/${projectId}/documents/url`, {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateDocument(id: string, data: any): Promise<any> {
      return this.request(`/projects/documents/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deleteDocument(id: string): Promise<void> {
      return this.request(`/projects/documents/${id}`, {
        method: 'DELETE'
      });
    }
  };
}
