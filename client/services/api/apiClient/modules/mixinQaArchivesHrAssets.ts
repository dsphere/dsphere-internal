 
import {
  Customer,
  Order,
  SalesMember,
  Quote,
  ProductFeature
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
export function mixinQaArchivesHrAssets<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // QA Test Case Archives
    async createQATestCaseArchive(payload: { productLineId: string; iterationId?: string | null; version?: string | null; remark?: string }): Promise<any> {
      return this.request('/qa/test-case-archives', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    async getQATestCaseArchives(productLineId?: string): Promise<any[]> {
      const query = productLineId ? `?productLineId=${encodeURIComponent(productLineId)}` : '';
      return this.request(`/qa/test-case-archives${query}`);
    }

    async getQATestCaseArchiveDetail(id: string): Promise<any> {
      return this.request(`/qa/test-case-archives/${encodeURIComponent(id)}`);
    }

    // HR - Sick Leave
    async getHRSickLeave(params?: { employeeId?: number; status?: string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.employeeId) query.set('employeeId', String(params.employeeId));
      if (params?.status) query.set('status', params.status);
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/sick-leave${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRSickLeave(payload: any): Promise<any> {
      return this.request('/hr/sick-leave', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRSickLeave(id: string, payload: any): Promise<any> {
      return this.request(`/hr/sick-leave/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    /** Per-user consumed vs fair-share quota (tenant subscription) for HR Employee Directory. */
    async getHrMemberStorageStats(): Promise<{
      byUserId: Record<string, string>;
      perUserQuotaBytes: string | null;
      seatCount: number;
      unlimited: boolean;
    }> {
      return this.request('/hr/member-storage-stats');
    }

    async approveHRSickLeave(id: string, reviewComment?: string): Promise<any> {
      return this.request(`/hr/sick-leave/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ reviewComment })
      });
    }

    async rejectHRSickLeave(id: string, reviewComment?: string): Promise<any> {
      return this.request(`/hr/sick-leave/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reviewComment })
      });
    }

    // HR - Salary
    async getHRMySalary(): Promise<any> {
      return this.request('/hr/salary/me');
    }

    async getHRMySalaryHistory(params?: { page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/salary/me/history${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async getHREmployeeSalary(employeeId: number | string): Promise<any> {
      return this.request(`/hr/salary/${employeeId}`);
    }

    async getHREmployeeSalaryHistory(employeeId: number | string, params?: { page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/salary/${employeeId}/history${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async downloadHRSalaryPdf(id: string): Promise<Blob> {
      const response = await apiFetch(`${API_BASE_URL}/hr/salary/${id}/pdf`, {
        method: 'GET',
        headers: {
          ...this.getHeaders()
        }
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Download failed: ${response.statusText}`);
      }
      return response.blob();
    }

    async getHRSalary(params?: { employeeId?: number | string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.employeeId !== undefined && params?.employeeId !== null && String(params.employeeId).trim() !== '') {
        query.set('employeeId', String(params.employeeId));
      }
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/salary${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRSalary(payload: any): Promise<any> {
      return this.request('/hr/salary', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRSalary(id: string, payload: any): Promise<any> {
      return this.request(`/hr/salary/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async deleteHRSalary(id: string): Promise<any> {
      return this.request(`/hr/salary/${id}`, { method: 'DELETE' });
    }

    async getHRSalaryBase(params?: { employeeId?: number | string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.employeeId !== undefined && params?.employeeId !== null && String(params.employeeId).trim() !== '') {
        query.set('employeeId', String(params.employeeId));
      }
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/salary-base${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRSalaryBase(payload: any): Promise<any> {
      return this.request('/hr/salary-base', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRSalaryBase(id: string, payload: any): Promise<any> {
      return this.request(`/hr/salary-base/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async getHREmployeeAssurance(params?: { employeeId?: number | string; page?: number; limit?: number }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.employeeId !== undefined && params?.employeeId !== null && String(params.employeeId).trim() !== '') {
        query.set('employeeId', String(params.employeeId));
      }
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/employee-assurance${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHREmployeeAssurance(payload: any): Promise<any> {
      return this.request('/hr/employee-assurance', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHREmployeeAssurance(id: string, payload: any): Promise<any> {
      return this.request(`/hr/employee-assurance/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async getHRAssetHardware(params?: {
      status?: string;
      category?: string;
      assetType?: string;
      owner?: string;
      page?: number;
      limit?: number;
    }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.status) query.set('status', String(params.status));
      if (params?.category) query.set('category', String(params.category));
      if (params?.assetType) query.set('assetType', String(params.assetType));
      if (params?.owner) query.set('owner', String(params.owner));
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/asset-hardware${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRAssetHardware(payload: any): Promise<any> {
      return this.request('/hr/asset-hardware', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRAssetHardware(id: string, payload: any): Promise<any> {
      return this.request(`/hr/asset-hardware/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async getHRAssetSoftware(params?: {
      type?: string;
      owner?: string;
      page?: number;
      limit?: number;
    }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.type) query.set('type', String(params.type));
      if (params?.owner) query.set('owner', String(params.owner));
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/asset-software${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRAssetSoftware(payload: any): Promise<any> {
      return this.request('/hr/asset-software', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRAssetSoftware(id: string, payload: any): Promise<any> {
      return this.request(`/hr/asset-software/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async getHRAssetCertificate(params?: {
      type?: string;
      ownerEntity?: string;
      name?: string;
      page?: number;
      limit?: number;
    }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.type) query.set('type', String(params.type));
      if (params?.ownerEntity) query.set('ownerEntity', String(params.ownerEntity));
      if (params?.name) query.set('name', String(params.name));
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/asset-certificate${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRAssetCertificate(payload: any): Promise<any> {
      return this.request('/hr/asset-certificate', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRAssetCertificate(id: string, payload: any): Promise<any> {
      return this.request(`/hr/asset-certificate/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async parseHRSoftwareCopyrightCertificateFile(file: File, type: 'SOFTWARE_COPYRIGHT' | 'PATENT' = 'SOFTWARE_COPYRIGHT'): Promise<any> {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('type', type);

      const headers = this.getHeaders();
      delete headers['Content-Type'];

      const response = await apiFetch(`${API_BASE_URL}/hr/asset-certificate/parse-software-copyright`, {
        method: 'POST',
        headers,
        body: formData
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData?.error || 'Failed to parse software copyright certificate file');
      }

      return response.json();
    }

    async getHRAssetPurchaseContract(params?: {
      type?: string;
      followingMember?: string;
      requirementFulfilled?: boolean;
      page?: number;
      limit?: number;
    }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.type) query.set('type', String(params.type));
      if (params?.followingMember) query.set('followingMember', String(params.followingMember));
      if (params?.requirementFulfilled !== undefined) query.set('requirementFulfilled', String(params.requirementFulfilled));
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/asset-purchase-contract${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRAssetPurchaseContract(payload: any): Promise<any> {
      return this.request('/hr/asset-purchase-contract', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRAssetPurchaseContract(id: string, payload: any): Promise<any> {
      return this.request(`/hr/asset-purchase-contract/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

    async getHRAssetReport(params?: {
      type?: string;
      followingMember?: string;
      page?: number;
      limit?: number;
    }): Promise<any> {
      const query = new URLSearchParams();
      if (params?.type) query.set('type', String(params.type));
      if (params?.followingMember) query.set('followingMember', String(params.followingMember));
      if (params?.page) query.set('page', String(params.page));
      if (params?.limit) query.set('limit', String(params.limit));
      return this.request(`/hr/asset-report${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async createHRAssetReport(payload: any): Promise<any> {
      return this.request('/hr/asset-report', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateHRAssetReport(id: string, payload: any): Promise<any> {
      return this.request(`/hr/asset-report/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    }

  };
}
