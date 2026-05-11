 
import {
  Customer,
  Project,
  Ticket,
  JobPosting,
  Candidate,
  AsyncJob,
  PRDDocument
} from '../../../../types';
export function mixinRequirementsRecruitment<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Project Requirements (Aggregated from all sales projects)
    async getAllProjectRequirements(): Promise<any[]> {
      return this.request('/projects/requirements/all');
    }

    // Recruitment
    async getJobs(): Promise<JobPosting[]> {
      return this.request('/recruitment/jobs');
    }

    async getCandidates(params?: any): Promise<{ data: Candidate[], pagination: any }> {
      const queryParams = new URLSearchParams();
      if (params) {
        Object.keys(params).forEach(key => {
          if (params[key] !== undefined && params[key] !== '') {
            queryParams.append(key, String(params[key]));
          }
        });
      }
      const queryString = queryParams.toString();
      const result = await this.request(`/recruitment/candidates${queryString ? `?${queryString}` : ''}`);
      // Handle both array (legacy) and paginated response
      if (Array.isArray(result)) {
        return { data: result, pagination: { total: result.length, page: 1, limit: result.length, totalPages: 1 } };
      }
      return result;
    }

    async deleteCandidate(id: string): Promise<void> {
      return this.request(`/recruitment/candidates/${id}`, { method: 'DELETE' });
    }

    async evaluateCandidate(id: string): Promise<any> {
      return this.request(`/recruitment/candidates/${id}/evaluate`, { method: 'POST' });
    }

    async getMyInterviews(): Promise<any[]> {
      return this.request('/recruitment/my-interviews');
    }

    // Product Requirements
    async getProductRequirements(filters?: {
      source?: string;
      status?: string;
      statuses?: string;
      priority?: string;
      search?: string;
      customerId?: string;
      view?: 'sales_project_detail';
      ids?: string[];
      page?: number;
      limit?: number;
      productLineId?: string;
      productManagerId?: string;
      productManagerName?: string;
      featureNames?: string;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    }): Promise<any[] | { data: any[]; pagination: { page: number; limit: number; total: number; totalPages: number } }> {
      const params = new URLSearchParams();
      if (filters?.source) params.append('source', filters.source);
      if (filters?.status) params.append('status', filters.status);
      if (filters?.statuses) params.append('statuses', filters.statuses);
      if (filters?.priority) params.append('priority', filters.priority);
      if (filters?.search) params.append('search', filters.search);
      if (filters?.customerId) params.append('customerId', filters.customerId);
      if (filters?.view) params.append('view', filters.view);
      if (filters?.ids && filters.ids.length > 0) params.append('ids', filters.ids.join(','));
      if (filters?.page != null) params.append('page', String(filters.page));
      if (filters?.limit != null) params.append('limit', String(filters.limit));
      if (filters?.productLineId) params.append('productLineId', filters.productLineId);
      if (filters?.productManagerId) params.append('productManagerId', filters.productManagerId);
      if (filters?.productManagerName) params.append('productManagerName', filters.productManagerName);
      if (filters?.featureNames) params.append('featureNames', filters.featureNames);
      if (filters?.sortBy) params.append('sortBy', filters.sortBy);
      if (filters?.sortOrder) params.append('sortOrder', filters.sortOrder);

      const queryString = params.toString();
      if (
        filters?.customerId &&
        !filters?.source &&
        !filters?.status &&
        !filters?.statuses &&
        !filters?.priority &&
        !filters?.search &&
        !filters?.view &&
        (!filters?.ids || filters.ids.length === 0) &&
        filters?.page == null &&
        filters?.limit == null &&
        !filters?.productLineId &&
        !filters?.productManagerId &&
        !filters?.productManagerName &&
        !filters?.featureNames &&
        !filters?.sortBy
      ) {
        return this.request(`/product-requirements/customer/${filters.customerId}`);
      }
      return this.request(`/product-requirements${queryString ? `?${queryString}` : ''}`);
    }

    async getCustomerProductRequirementsPage(customerId: string, page: number = 1, limit: number = 20): Promise<{ data: any[]; pagination: any }> {
      return this.request(`/product-requirements/customer/${customerId}?page=${page}&limit=${limit}`);
    }

    async getProductRequirement(id: string): Promise<any> {
      return this.request(`/product-requirements/${id}`);
    }

    async createProductRequirement(data: any): Promise<any> {
      return this.request('/product-requirements', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateProductRequirement(id: string, data: any): Promise<any> {
      return this.request(`/product-requirements/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deleteProductRequirement(id: string): Promise<void> {
      return this.request(`/product-requirements/${id}`, { method: 'DELETE' });
    }

    // PRD Documents
    async getPRDDocuments(): Promise<PRDDocument[]> {
      return this.request('/prd-documents');
    }

    async getPRDDocumentsPage(params: { page: number; limit: number; q?: string }): Promise<{
      data: PRDDocument[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }> {
      const sp = new URLSearchParams();
      sp.set('page', String(params.page));
      sp.set('limit', String(params.limit));
      if (params.q) sp.set('q', params.q);
      return this.request(`/prd-documents?${sp.toString()}`);
    }

    async getPRDDocument(id: string): Promise<PRDDocument> {
      return this.request(`/prd-documents/${id}`);
    }

    async createPRDDocument(data: any): Promise<any> {
      return this.request('/prd-documents', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updatePRDDocument(id: string, data: any): Promise<any> {
      return this.request(`/prd-documents/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deletePRDDocument(id: string): Promise<void> {
      return this.request(`/prd-documents/${id}`, { method: 'DELETE' });
    }

    async evaluatePRDRisk(id: string): Promise<any> {
      return this.request(`/prd-documents/${id}/evaluate`, {
        method: 'POST'
      });
    }

    async evaluatePRDRiskAsync(id: string): Promise<AsyncJob<{ resultId: string }>> {
      return this.request(`/prd-documents/${id}/evaluate-async`, {
        method: 'POST'
      });
    }

    async getAsyncJobStatus(jobId: string): Promise<AsyncJob<any>> {
      return this.request(`/prd-documents/jobs/${jobId}`);
    }

    async submitPRDEvaluationFeedback(id: string, payload: { verdict: 'accepted' | 'rejected'; comment?: string }): Promise<any> {
      return this.request(`/prd-documents/${id}/evaluation-feedback`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    // Ticket Requirements
    async getTicketRequirements(ticketId: string): Promise<any[]> {
      return this.request(`/ticket-requirements/ticket/${ticketId}`);
    }

    async createTicketRequirement(data: any): Promise<any> {
      return this.request('/ticket-requirements', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateTicketRequirement(id: string, data: any): Promise<any> {
      return this.request(`/ticket-requirements/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deleteTicketRequirement(id: string): Promise<void> {
      return this.request(`/ticket-requirements/${id}`, { method: 'DELETE' });
    }

    // Customer Requirements (standalone, not tied to tickets)
    async getAllCustomerRequirements(): Promise<any[]> {
      return this.request('/customer-requirements');
    }

    async getCustomerRequirement(id: string): Promise<any> {
      return this.request(`/customer-requirements/${id}`);
    }

    async createCustomerRequirement(data: any): Promise<any> {
      return this.request('/customer-requirements', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateCustomerRequirement(id: string, data: any): Promise<any> {
      return this.request(`/customer-requirements/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deleteCustomerRequirement(id: string): Promise<void> {
      return this.request(`/customer-requirements/${id}`, { method: 'DELETE' });
    }
  };
}
