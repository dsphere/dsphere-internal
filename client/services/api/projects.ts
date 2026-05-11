import { ApiServiceBase } from './base';
import type { Project, ProjectEvent } from '../../types';

export class ProjectsApi {
  constructor(private base: ApiServiceBase) {}

  async getProjects(): Promise<Project[]> {
    return this.base.request('/projects');
  }

  async getProjectNames(projectIds: string[]): Promise<Array<{ id: string; name: string }>> {
    const ids = (Array.isArray(projectIds) ? projectIds : [])
      .map((id) => String(id || '').trim())
      .filter(Boolean);
    if (ids.length === 0) return [];
    const params = new URLSearchParams();
    params.set('fields', 'basic');
    params.set('ids', ids.join(','));
    return this.base.request(`/projects?${params.toString()}`);
  }

  async getMyActiveProjectCount(): Promise<number> {
    const result = await this.base.request('/projects/my-active-count');
    return Number(result?.count || 0);
  }

  async getProjectsByCustomer(customerId: string): Promise<Project[]> {
    return this.base.request(`/projects/customer/${customerId}`);
  }

  async getProjectRelatedCustomers(): Promise<any[]> {
    return this.base.request('/projects/related-customers');
  }

  async createProject(project: Partial<Project>): Promise<Project> {
    return this.base.request('/projects', { method: 'POST', body: JSON.stringify(project) });
  }

  async updateProject(project: Partial<Project>): Promise<Project> {
    return this.base.request(`/projects/${project.id}`, { method: 'PUT', body: JSON.stringify(project) });
  }

  async deleteProject(id: string): Promise<void> {
    return this.base.request(`/projects/${id}`, { method: 'DELETE' });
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
    return this.base.request(`/projects/${projectId}/events${qs ? `?${qs}` : ''}`);
  }
}
