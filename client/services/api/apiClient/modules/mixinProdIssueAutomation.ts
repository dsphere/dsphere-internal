 
import {
  Customer,
  Order,
  SalesMember,
  Quote,
  ProductFeature
} from '../../../../types';
import type {
  CrewDutyItem,
  ErrorReportDetail,
  ErrorReportListItem,
  ProdIssueAutomationSettings,
  ProdIssueSkillItem,
  QuotationDeliveryMode,
  QuotationDeliveryModeBody,
  QuotationFunctionItem,
  QuotationFunctionItemBody
} from '../apiClientTypes.js';
export function mixinProdIssueAutomation<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Prod issue automation (internal)
    async getProdIssueAutomationSettings(): Promise<ProdIssueAutomationSettings> {
      return this.request('/prod-issue-automation/settings');
    }

    async updateProdIssueAutomationSettings(data: Partial<ProdIssueAutomationSettings>): Promise<ProdIssueAutomationSettings> {
      return this.request('/prod-issue-automation/settings', { method: 'PUT', body: JSON.stringify(data) });
    }

    async reportProdIssue(payload: { source: 'client'; message: string; stack?: string; url?: string; module?: string }): Promise<void> {
      await this.request('/prod-issue-automation/reports', { method: 'POST', body: JSON.stringify(payload) });
    }

    async getErrorReports(params?: {
      source?: string;
      module?: string;
      status?: string;
      from?: string;
      to?: string;
      q?: string;
      page?: number;
      limit?: number;
    }): Promise<{ items: ErrorReportListItem[]; total: number; page: number; limit: number }> {
      const search = new URLSearchParams();
      if (params?.source) search.set('source', params.source);
      if (params?.module) search.set('module', params.module);
      if (params?.status) search.set('status', params.status);
      if (params?.from) search.set('from', params.from);
      if (params?.to) search.set('to', params.to);
      if (params?.q) search.set('q', params.q);
      if (params?.page != null) search.set('page', String(params.page));
      if (params?.limit != null) search.set('limit', String(params.limit));
      const qs = search.toString();
      return this.request(`/prod-issue-automation/reports${qs ? `?${qs}` : ''}`);
    }

    async getErrorReportDetail(id: string | number): Promise<ErrorReportDetail> {
      return this.request(`/prod-issue-automation/reports/${id}`);
    }

    async getProdIssueSkills(): Promise<ProdIssueSkillItem[]> {
      return this.request('/prod-issue-automation/skills');
    }

    async createProdIssueSkill(data: { title: string; content?: string; sortOrder?: number }): Promise<ProdIssueSkillItem> {
      return this.request('/prod-issue-automation/skills', { method: 'POST', body: JSON.stringify(data) });
    }

    async updateProdIssueSkill(id: number, data: { title?: string; content?: string; sortOrder?: number }): Promise<ProdIssueSkillItem> {
      return this.request(`/prod-issue-automation/skills/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async deleteProdIssueSkill(id: number): Promise<void> {
      await this.request(`/prod-issue-automation/skills/${id}`, { method: 'DELETE' });
    }
  };
}
