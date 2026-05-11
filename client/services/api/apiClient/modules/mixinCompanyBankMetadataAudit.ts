 
import {
  AuditLog,
  AiCallAuditLogsResponse,
  AccessPermissionDenialsResponse
} from '../../../../types';
export function mixinCompanyBankMetadataAudit<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Company Bank Accounts
    async getCompanyBankAccounts(): Promise<any[]> {
      return this.request('/settings/bank-accounts');
    }

    async addCompanyBankAccount(account: any): Promise<any> {
      return this.request('/settings/bank-accounts', { method: 'POST', body: JSON.stringify(account) });
    }

    async updateCompanyBankAccount(account: any): Promise<any> {
      return this.request(`/settings/bank-accounts/${account.id}`, { method: 'PUT', body: JSON.stringify(account) });
    }

    async deleteCompanyBankAccount(id: string): Promise<void> {
      return this.request(`/settings/bank-accounts/${id}`, { method: 'DELETE' });
    }

    // Metadata
    async getIndustries(): Promise<string[]> {
      return this.request('/industries');
    }

    async getCommunicationChannels(): Promise<string[]> {
      return this.request('/channels');
    }

    // Audit
    async getAuditLogs(): Promise<AuditLog[]> {
      return this.request('/audit');
    }

    async getAiCallAuditLogs(params?: {
      page?: number;
      pageSize?: number;
      requestId?: string;
      userId?: string;
      skillName?: string;
      source?: string;
      resultStatus?: string;
      from?: string;
      to?: string;
    }): Promise<AiCallAuditLogsResponse> {
      const search = new URLSearchParams();
      if (params?.page != null) search.set('page', String(params.page));
      if (params?.pageSize != null) search.set('pageSize', String(params.pageSize));
      if (params?.requestId) search.set('requestId', params.requestId);
      if (params?.userId) search.set('userId', params.userId);
      if (params?.skillName) search.set('skillName', params.skillName);
      if (params?.source) search.set('source', params.source);
      if (params?.resultStatus) search.set('resultStatus', params.resultStatus);
      if (params?.from) search.set('from', params.from);
      if (params?.to) search.set('to', params.to);
      const q = search.toString();
      return this.request(`/audit/ai-calls${q ? `?${q}` : ''}`);
    }

    async getAccessPermissionDenials(params?: {
      page?: number;
      pageSize?: number;
      userId?: string;
      denialKind?: string;
      from?: string;
      to?: string;
    }): Promise<AccessPermissionDenialsResponse> {
      const search = new URLSearchParams();
      if (params?.page != null) search.set('page', String(params.page));
      if (params?.pageSize != null) search.set('pageSize', String(params.pageSize));
      if (params?.userId) search.set('userId', params.userId);
      if (params?.denialKind) search.set('denialKind', params.denialKind);
      if (params?.from) search.set('from', params.from);
      if (params?.to) search.set('to', params.to);
      const q = search.toString();
      return this.request(`/audit/access-permission-denials${q ? `?${q}` : ''}`);
    }
  };
}
