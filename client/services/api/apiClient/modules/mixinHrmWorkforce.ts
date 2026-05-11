 
import {
  Customer,
  Project,
  Todo,
  RDProject
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
import { getAuthHeaders } from '../../../../utils/auth.js';
export function mixinHrmWorkforce<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // HRM - Organizations
    async getHRMOrganizations(params?: { status?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.status) query.set('status', params.status);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hrm/organizations${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRMOrganization(payload: any): Promise<any> {
      return this.request('/hrm/organizations', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRMOrganization(id: string, payload: any): Promise<any> {
      return this.request(`/hrm/organizations/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    // HRM - Employee Profiles
    async getHRMEmployees(params?: { orgId?: string; employmentStatus?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.orgId) query.set('orgId', params.orgId);
      if (params?.employmentStatus) query.set('employmentStatus', params.employmentStatus);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hrm/employees${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRMEmployee(payload: any): Promise<any> {
      return this.request('/hrm/employees', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRMEmployee(id: string, payload: any): Promise<any> {
      return this.request(`/hrm/employees/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async importHRMEmployees(body: { employees: unknown[] }): Promise<{
      total: number;
      success: number;
      failed: number;
      results: Array<{
        success: boolean;
        employeeNo?: string;
        userName?: string;
        errors?: string[];
        message?: string;
        createdUser?: boolean;
      }>;
    }> {
      return this.request('/hrm/employees/import', { method: 'POST', body: JSON.stringify(body) });
    }

    /** XLSX binary — use blob; not JSON. */
    async exportHRMEmployeeProfiles(params?: {
      orgId?: string;
      employmentStatus?: string;
      includeSensitive?: boolean;
    }): Promise<Blob> {
      const query = new URLSearchParams();
      if (params?.orgId) query.set('orgId', params.orgId);
      if (params?.employmentStatus) query.set('employmentStatus', params.employmentStatus);
      if (params?.includeSensitive === true) query.set('includeSensitive', 'true');
      const qs = query.toString();
      const response = await apiFetch(`${API_BASE_URL}/hrm/employees/export${qs ? `?${qs}` : ''}`, {
        method: 'GET',
        headers: {
          ...getAuthHeaders()
        }
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const message =
          typeof (errorData as { error?: string })?.error === 'string'
            ? (errorData as { error: string }).error
            : `API Error: ${response.statusText}`;
        throw new Error(message);
      }
      return response.blob();
    }

    async getHRMEmployeeLifecycleHistory(id: string): Promise<any[]> {
      return this.request(`/hrm/employees/${id}/lifecycle-history`);
    }

    // HRM - Attendance
    async getHRMAttendance(params?: { teamMemberId?: string; fromDate?: string; toDate?: string; status?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.teamMemberId) query.set('teamMemberId', params.teamMemberId);
      if (params?.fromDate) query.set('fromDate', params.fromDate);
      if (params?.toDate) query.set('toDate', params.toDate);
      if (params?.status) query.set('status', params.status);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hrm/attendance${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async upsertHRMAttendance(payload: any): Promise<any> {
      return this.request('/hrm/attendance', { method: 'POST', body: JSON.stringify(payload) });
    }

    async getMyProfileScope(): Promise<{ customers: Customer[]; salesProjects: Project[]; rdProjects: RDProject[]; tasks: Todo[] }> {
      return this.request('/auth/profile-scope');
    }

    // HRM - Onboarding/Offboarding Checklists
    async getHRMChecklistTemplates(params?: { category?: string; status?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.category) query.set('category', params.category);
      if (params?.status) query.set('status', params.status);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hrm/checklists/templates${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRMChecklistTemplate(payload: any): Promise<any> {
      return this.request('/hrm/checklists/templates', { method: 'POST', body: JSON.stringify(payload) });
    }

    async getHRMChecklistInstances(params?: { teamMemberId?: string; status?: string; instanceType?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.teamMemberId) query.set('teamMemberId', params.teamMemberId);
      if (params?.status) query.set('status', params.status);
      if (params?.instanceType) query.set('instanceType', params.instanceType);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hrm/checklists/instances${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRMChecklistInstance(payload: any): Promise<any> {
      return this.request('/hrm/checklists/instances', { method: 'POST', body: JSON.stringify(payload) });
    }

    async getHRMChecklistTasksByInstanceId(id: string): Promise<any[]> {
      return this.request(`/hrm/checklists/instances/${id}/tasks`);
    }

    async updateHRMChecklistTask(id: string, payload: any): Promise<any> {
      return this.request(`/hrm/checklists/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    // HRM - Performance
    async getHRMPerformanceCycles(params?: { status?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.status) query.set('status', params.status);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hrm/performance/cycles${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRMPerformanceCycle(payload: any): Promise<any> {
      return this.request('/hrm/performance/cycles', { method: 'POST', body: JSON.stringify(payload) });
    }

    async createHRMPerformanceReview(payload: any): Promise<any> {
      return this.request('/hrm/performance/reviews', { method: 'POST', body: JSON.stringify(payload) });
    }

    // HRM - Compensation / Payroll Input
    async getHRMCompensationChanges(params?: { teamMemberId?: string; status?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.teamMemberId) query.set('teamMemberId', params.teamMemberId);
      if (params?.status) query.set('status', params.status);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hrm/compensation/changes${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRMCompensationChange(payload: any): Promise<any> {
      return this.request('/hrm/compensation/changes', { method: 'POST', body: JSON.stringify(payload) });
    }

    async approveHRMCompensationChange(id: string): Promise<any> {
      return this.request(`/hrm/compensation/changes/${id}/approve`, { method: 'POST' });
    }

    async rejectHRMCompensationChange(id: string): Promise<any> {
      return this.request(`/hrm/compensation/changes/${id}/reject`, { method: 'POST' });
    }

    async getHRMPayrollInputBatches(params?: { page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hrm/payroll-input/batches${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRMPayrollInputBatch(payload: { periodMonth: string; name?: string }): Promise<any> {
      return this.request('/hrm/payroll-input/batches', { method: 'POST', body: JSON.stringify(payload) });
    }

    // HR - KPI
    async getHRKpiMe(params?: { page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/kpi/me${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async getHRKpiAssignments(params?: { employeeId?: number; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.employeeId) query.set('employeeId', String(params.employeeId));
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/kpi/assignments${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRKpiTemplate(payload: any): Promise<any> {
      return this.request('/hr/kpi/templates', { method: 'POST', body: JSON.stringify(payload) });
    }

    async getHRKpiTemplates(): Promise<any> {
      return this.request('/hr/kpi/templates');
    }

    async createHRKpiCycle(payload: any): Promise<any> {
      return this.request('/hr/kpi/cycles', { method: 'POST', body: JSON.stringify(payload) });
    }

    async createHRKpiAssignment(payload: any): Promise<any> {
      return this.request('/hr/kpi/assignments', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRKpiSelf(id: string, payload: { selfNote: string }): Promise<any> {
      return this.request(`/hr/kpi/assignments/${id}/self-update`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async updateHRKpiManagerScore(id: string, payload: { managerScore: number; finalScore?: number; status?: string }): Promise<any> {
      return this.request(`/hr/kpi/assignments/${id}/manager-score`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

  };
}
