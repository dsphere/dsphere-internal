 
import {
  RDProject,
  RDProjectWeeklyReport,
  RDTask,
  RDTaskFollowUp,
  RDTaskSavedView,
  ApprovalCenterRecord,
  ApprovalCenterRecordDetail,
  RDCodeReview,
  ProductRequirement
} from '../../../../types';
export function mixinRdProjectsTasksFollowups<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // R&D Projects
    async getRDProjects(): Promise<RDProject[]> {
      return this.request('/rd-projects');
    }

    async getRDProjectNames(projectIds: string[]): Promise<Array<{ id: string; name: string }>> {
      const ids = (Array.isArray(projectIds) ? projectIds : [])
        .map((id) => String(id || '').trim())
        .filter(Boolean);
      if (ids.length === 0) return [];
      const params = new URLSearchParams();
      params.set('fields', 'basic');
      params.set('ids', ids.join(','));
      return this.request(`/rd-projects?${params.toString()}`);
    }

    async getMyActiveRDProjectCount(): Promise<number> {
      const result = await this.request('/rd-projects/my-active-count');
      return Number(result?.count || 0);
    }

    async getCustomerRDProjects(customerId: string): Promise<RDProject[]> {
      return this.request(`/rd-projects/customer/${customerId}`);
    }

    async createRDProject(project: Partial<RDProject>): Promise<RDProject> {
      return this.request('/rd-projects', { method: 'POST', body: JSON.stringify(project) });
    }

    async updateRDProject(project: Partial<RDProject> & { id: string }): Promise<RDProject> {
      return this.request(`/rd-projects/${project.id}`, { method: 'PUT', body: JSON.stringify(project) });
    }

    async deleteRDProject(id: string): Promise<void> {
      return this.request(`/rd-projects/${id}`, { method: 'DELETE' });
    }

    async getRDProjectWeeklyReports(projectId: string): Promise<RDProjectWeeklyReport[]> {
      return this.request(`/rd-projects/${projectId}/weekly-reports`);
    }

    async getRDProjectRequirements(projectId: string): Promise<Array<{
      id: string;
      title: string;
      priority: string;
      status: string;
      productManagerName?: string | null;
      expectedDeliveryDate?: string | null;
    }>> {
      return this.request(`/rd-projects/${projectId}/requirements`);
    }

    async createRDProjectWeeklyReport(projectId: string, payload: Partial<RDProjectWeeklyReport>): Promise<RDProjectWeeklyReport> {
      return this.request(`/rd-projects/${projectId}/weekly-reports`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    // R&D Tasks
    async getRDProjectTasks(
      projectId: string,
      search?: string,
      page: number = 1,
      limit: number = 50,
      filters?: { status?: string | string[], priority?: string | string[], category?: string, assignee?: string | string[], sort?: 'asc' | 'desc', sortBy?: string, sortOrder?: 'asc' | 'desc', iterationId?: string, productLineIds?: string[], customerIds?: string[], createdBy?: string[], excludeIncompleteTerminal?: boolean }
    ): Promise<{ data: RDTask[], pagination: any }> {
      let url = `/rd-tasks/project/${projectId}?page=${page}&limit=${limit}`;
      if (search) url += `&search=${encodeURIComponent(search)}`;

      if (filters?.iterationId) url += `&iterationId=${encodeURIComponent(filters.iterationId)}`;

      if (filters?.status) {
        if (Array.isArray(filters.status)) {
          filters.status.forEach(s => url += `&status=${encodeURIComponent(s)}`);
        } else if (filters.status !== 'all') {
          url += `&status=${encodeURIComponent(filters.status)}`;
        }
      }

      if (filters?.priority) {
        if (Array.isArray(filters.priority)) {
          filters.priority.forEach(p => url += `&priority=${encodeURIComponent(p)}`);
        } else if (filters.priority !== 'all') {
          url += `&priority=${encodeURIComponent(filters.priority)}`;
        }
      }

      if (filters?.category) url += `&category=${encodeURIComponent(filters.category)}`;
      if (filters?.assignee) {
        if (Array.isArray(filters.assignee)) {
          filters.assignee.forEach(a => url += `&assignee=${encodeURIComponent(a)}`);
        } else if (filters.assignee !== 'all') {
          url += `&assignee=${encodeURIComponent(filters.assignee)}`;
        }
      }
      if (filters?.sort) {
        url += `&sort=${encodeURIComponent(filters.sort)}`;
      }
      if (filters?.sortBy) url += `&sortBy=${encodeURIComponent(filters.sortBy)}`;
      if (filters?.sortOrder) url += `&sortOrder=${encodeURIComponent(filters.sortOrder)}`;
      if (filters?.productLineIds?.length) filters.productLineIds.forEach(id => url += `&productLineIds=${encodeURIComponent(id)}`);
      if (filters?.customerIds?.length) filters.customerIds.forEach(id => url += `&customerIds=${encodeURIComponent(id)}`);
      if (filters?.createdBy?.length) filters.createdBy.forEach(id => url += `&createdBy=${encodeURIComponent(id)}`);
      if (filters?.excludeIncompleteTerminal) url += '&excludeIncompleteTerminal=true';
      return this.request(url);
    }

    async getRDTasksList(
      search?: string,
      page: number = 1,
      limit: number = 50,
      filters?: { status?: string | string[], priority?: string | string[], category?: string, assignee?: string | string[], sort?: 'asc' | 'desc', sortBy?: string, sortOrder?: 'asc' | 'desc', iterationId?: string | string[], productLineIds?: string[], customerIds?: string[], createdBy?: string[], qaModuleId?: string | string[], severity?: string | string[], productModule?: string | string[], createdAtStart?: string, createdAtEnd?: string, excludeIncompleteTerminal?: boolean, compact?: boolean }
    ): Promise<{ data: RDTask[], pagination: any }> {
      let url = `/rd-tasks/list?page=${page}&limit=${limit}`;
      if (search) url += `&search=${encodeURIComponent(search)}`;

      const appendFilter = (key: string, val: string | string[] | undefined) => {
        if (!val) return;
        const vals = Array.isArray(val) ? val : [val];
        vals.forEach(v => { if (v && v !== 'all') url += `&${key}=${encodeURIComponent(v)}`; });
      };

      appendFilter('iterationId', filters?.iterationId);
      appendFilter('status', filters?.status);
      appendFilter('priority', filters?.priority);
      if (filters?.category) url += `&category=${encodeURIComponent(filters.category)}`;
      appendFilter('assignee', filters?.assignee);
      if (filters?.sort) url += `&sort=${encodeURIComponent(filters.sort)}`;
      if (filters?.sortBy) url += `&sortBy=${encodeURIComponent(filters.sortBy)}`;
      if (filters?.sortOrder) url += `&sortOrder=${encodeURIComponent(filters.sortOrder)}`;
      if (filters?.productLineIds?.length) filters.productLineIds.forEach(id => url += `&productLineIds=${encodeURIComponent(id)}`);
      if (filters?.customerIds?.length) filters.customerIds.forEach(id => url += `&customerIds=${encodeURIComponent(id)}`);
      appendFilter('createdBy', filters?.createdBy);
      appendFilter('qaModuleId', filters?.qaModuleId);
      appendFilter('severity', filters?.severity);
      appendFilter('productModule', filters?.productModule);
      if (filters?.createdAtStart) url += `&createdAtStart=${encodeURIComponent(filters.createdAtStart)}`;
      if (filters?.createdAtEnd) url += `&createdAtEnd=${encodeURIComponent(filters.createdAtEnd)}`;
      if (filters?.excludeIncompleteTerminal) url += '&excludeIncompleteTerminal=true';
      if (filters?.compact) url += '&compact=1';
      return this.request(url);
    }

    async getCustomerRDTasks(customerId: string, page: number = 1, limit: number = 50): Promise<{ data: RDTask[], pagination: any }> {
      return this.request(`/rd-tasks/customer/${customerId}?page=${page}&limit=${limit}`);
    }

    async getMyRDTasks(): Promise<RDTask[]> {
      return this.request('/rd-tasks/my');
    }

    async getMyRDTaskProjectStats(): Promise<{ total: number; projects: Array<{ projectId: string; projectName: string; count: number }> }> {
      return this.request('/rd-tasks/my?fields=summary');
    }

    async getStarredRDTaskIds(): Promise<string[]> {
      const result = await this.request('/rd-tasks/starred');
      const rows = Array.isArray(result?.taskIds) ? result.taskIds : [];
      return rows.map((id) => String(id || '').trim()).filter(Boolean);
    }

    async getRDTaskSavedViews(projectId: string): Promise<RDTaskSavedView[]> {
      const result = await this.request(`/rd-projects/${projectId}/task-views`);
      return Array.isArray(result?.views) ? result.views : [];
    }

    async putRDTaskSavedViews(projectId: string, views: RDTaskSavedView[]): Promise<RDTaskSavedView[]> {
      const result = await this.request(`/rd-projects/${projectId}/task-views`, {
        method: 'PUT',
        body: JSON.stringify({ views })
      });
      return Array.isArray(result?.views) ? result.views : [];
    }

    async getApprovalCenterRecords(): Promise<ApprovalCenterRecord[]> {
      const rows = await this.request('/approval-center');
      return Array.isArray(rows) ? rows : [];
    }

    async getApprovalCenterRecordDetail(workflowType: 'expense' | 'leave' | 'payment' | 'sick', workflowId: string): Promise<ApprovalCenterRecordDetail> {
      return this.request(`/approval-center/${workflowType}/${workflowId}`);
    }

    async setRDTaskStarred(id: string, starred: boolean): Promise<{ taskId: string; starred: boolean }> {
      return this.request(`/rd-tasks/${id}/star`, {
        method: 'PUT',
        body: JSON.stringify({ starred })
      });
    }

    async getRDCodeReviews(params?: { q?: string; status?: 'pending' | 'pass' | 'rejected' | '' }): Promise<RDCodeReview[]> {
      const query = new URLSearchParams();
      if (params?.q) query.set('q', params.q);
      if (params?.status) query.set('status', params.status);
      const queryString = query.toString();
      return this.request(`/rd-code-reviews${queryString ? `?${queryString}` : ''}`);
    }

    async getRDCodeReviewOptions(): Promise<{
      members: Array<{ id: string; name: string; avatarUrl?: string; title?: string; teamName?: string }>;
      requirements: ProductRequirement[];
    }> {
      return this.request('/rd-code-reviews/options');
    }

    async createRDCodeReview(payload: Partial<RDCodeReview>): Promise<RDCodeReview> {
      return this.request('/rd-code-reviews', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async updateRDCodeReview(id: string, payload: Partial<RDCodeReview>): Promise<RDCodeReview> {
      return this.request(`/rd-code-reviews/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async getRDTaskById(id: string): Promise<RDTask> {
      return this.request(`/rd-tasks/${id}`);
    }

    async getRDTaskChildren(taskId: string): Promise<RDTask[]> {
      return this.request(`/rd-tasks/${taskId}/children`);
    }

    async getRDTaskUrgentCount(customerId: string): Promise<number> {
      const res: { count: number } = await this.request(`/rd-tasks/urgent-count?customerId=${encodeURIComponent(customerId)}`);
      return res.count;
    }

    async getRDTasks(filters?: { view?: 'sales_project_detail'; customerId?: string; iterationIds?: string[] }): Promise<RDTask[]> {
      const params = new URLSearchParams();
      if (filters?.view) params.append('view', filters.view);
      if (filters?.customerId) params.append('customerId', filters.customerId);
      if (filters?.iterationIds && filters.iterationIds.length > 0) params.append('iterationIds', filters.iterationIds.join(','));
      const queryString = params.toString();
      return this.request(`/rd-tasks${queryString ? `?${queryString}` : ''}`);
    }

    async createRDTask(task: Partial<RDTask>): Promise<RDTask> {
      return this.request('/rd-tasks', { method: 'POST', body: JSON.stringify(task) });
    }

    async updateRDTask(task: Partial<RDTask> & { id: string; autosave?: boolean }): Promise<RDTask> {
      return this.request(`/rd-tasks/${task.id}`, { method: 'PUT', body: JSON.stringify(task) });
    }

    /** Commit buffered description/expectation autosaves into one follow-up (close/reopen/leave page). */
    async flushRDTaskActivityBuffer(taskId: string): Promise<{ ok: boolean }> {
      return this.request(`/rd-tasks/${taskId}/flush-activity-buffer`, { method: 'POST', body: '{}' });
    }

    /** Batch assign tasks; backend sends one summarized email (subject: 你有多个任务需要处理) to the assignee. */
    async batchAssignRDTasks(projectId: string | undefined, taskIds: string[], assignedTo: string): Promise<{ updated: number }> {
      return this.request('/rd-tasks/batch-assign', {
        method: 'POST',
        body: JSON.stringify({ projectId, taskIds, assignedTo })
      });
    }

    async updateRDTaskStatus(id: string, status: string): Promise<RDTask> {
      return this.request(`/rd-tasks/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
    }

    async deleteRDTask(id: string): Promise<void> {
      return this.request(`/rd-tasks/${id}`, { method: 'DELETE' });
    }

    // R&D Follow-ups
    // R&D Task Design Docs
    async getRDTaskDesignDocs(taskId: string): Promise<{ id: number; taskId: string; docType: string; docUrl: string }[]> {
      return this.request(`/rd-tasks/${taskId}/design-docs`);
    }

    async upsertRDTaskDesignDoc(taskId: string, docType: string, docUrl: string): Promise<{ id: number; taskId: string; docType: string; docUrl: string }> {
      return this.request(`/rd-tasks/${taskId}/design-docs`, {
        method: 'PUT',
        body: JSON.stringify({ docType, docUrl }),
      });
    }

    async getRDTaskFollowUps(taskId: string): Promise<RDTaskFollowUp[]> {
      return this.request(`/rd-tasks/${taskId}/follow-ups`);
    }

    async createRDTaskFollowUp(taskId: string, content: string): Promise<RDTaskFollowUp> {
      return this.request(`/rd-tasks/${taskId}/follow-ups`, {
        method: 'POST',
        body: JSON.stringify({ content })
      });
    }

    async updateRDTaskFollowUp(id: string, content: string): Promise<RDTaskFollowUp> {
      return this.request(`/rd-tasks/follow-ups/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ content })
      });
    }

    async deleteRDTaskFollowUp(id: string): Promise<void> {
      return this.request(`/rd-tasks/follow-ups/${id}`, {
        method: 'DELETE'
      });
    }

  };
}
