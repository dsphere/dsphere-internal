 
import {
  SalesMember,
  SystemRole,
  RolesSnapshotExport,
  RolesSnapshotImportResult,
  Team,
  OkrDirectoryMember,
  CustomerDirectoryMember,
  MemberSimpleDirectoryMember,
  RolePermissionCatalog,
  PaginatedResponse
} from '../../../../types';

export interface MembersPaginatedParams {
  page?: number;
  pageSize?: number;
  search?: string;
  teamId?: string;
}
export function mixinOrgMembersRolesTeams<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Members
    async getMembers(): Promise<SalesMember[]> {
      return this.request('/members');
    }

    async getMembersPaginated(params: MembersPaginatedParams = {}): Promise<PaginatedResponse<SalesMember>> {
      const searchParams = new URLSearchParams();
      if (params.page) searchParams.set('page', String(params.page));
      if (params.pageSize) searchParams.set('pageSize', String(params.pageSize));
      if (params.search) searchParams.set('search', params.search);
      if (params.teamId) searchParams.set('teamId', params.teamId);
      const queryString = searchParams.toString();
      return this.request(`/members/paginated${queryString ? `?${queryString}` : ''}`);
    }

    async getOkrDirectoryMembers(): Promise<OkrDirectoryMember[]> {
      return this.request('/members/okr-directory');
    }

    async getMemberSimpleDirectory(): Promise<MemberSimpleDirectoryMember[]> {
      return this.request('/members/simple-directory');
    }

    async getCustomerDirectoryMembers(ids?: string[]): Promise<CustomerDirectoryMember[]> {
      const params = new URLSearchParams();
      if (ids && ids.length > 0) params.set('ids', ids.join(','));
      const queryString = params.toString();
      return this.request(`/members/customer-directory${queryString ? `?${queryString}` : ''}`);
    }

    async getCustomerDirectory(ids?: string[]): Promise<Array<{ id: string; companyName: string; shortName?: string; logo?: string }>> {
      const params = new URLSearchParams();
      if (ids && ids.length > 0) params.set('ids', ids.join(','));
      const queryString = params.toString();
      return this.request(`/customers/directory${queryString ? `?${queryString}` : ''}`);
    }

    async createMember(member: Partial<SalesMember>): Promise<SalesMember> {
      return this.request('/members', { method: 'POST', body: JSON.stringify(member) });
    }

    async updateMember(member: Partial<SalesMember>): Promise<SalesMember> {
      return this.request(`/members/${member.id}`, { method: 'PUT', body: JSON.stringify(member) });
    }

    async deleteMember(id: string, payload: { verificationCode: string }): Promise<void> {
      return this.request(`/members/${id}`, {
        method: 'DELETE',
        body: JSON.stringify(payload)
      });
    }

    // Roles
    async getRoles(): Promise<SystemRole[]> {
      return this.request('/roles');
    }

    async getRolesPermissionCatalog(): Promise<RolePermissionCatalog> {
      return this.request('/roles/permission-catalog');
    }

    async createRole(role: Partial<SystemRole>): Promise<SystemRole> {
      return this.request('/roles', { method: 'POST', body: JSON.stringify(role) });
    }

    async updateRole(role: Partial<SystemRole>): Promise<SystemRole> {
      return this.request(`/roles/${role.id}`, { method: 'PUT', body: JSON.stringify(role) });
    }

    async deleteRole(id: string): Promise<void> {
      return this.request(`/roles/${id}`, { method: 'DELETE' });
    }

    async exportRolesSnapshot(): Promise<RolesSnapshotExport> {
      return this.request('/roles/export/snapshot');
    }

    async importRolesSnapshot(payload: RolesSnapshotExport): Promise<RolesSnapshotImportResult> {
      return this.request('/roles/import/snapshot', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    // Teams
    async getTeams(): Promise<Team[]> {
      return this.request('/teams');
    }

    async createTeam(team: Partial<Team>): Promise<Team> {
      return this.request('/teams', { method: 'POST', body: JSON.stringify(team) });
    }

    async updateTeam(team: Partial<Team>): Promise<Team> {
      return this.request(`/teams/${team.id}`, { method: 'PUT', body: JSON.stringify(team) });
    }

    async deleteTeam(id: string): Promise<void> {
      return this.request(`/teams/${id}`, { method: 'DELETE' });
    }
  };
}
