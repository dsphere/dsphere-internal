 
import {
  ExpenseClaim,
  ExpenseCategory,
  ExpenseLimit,
  ExpenseReport,
  ExpenseReportInvoice,
  PaginatedResponse,
  ExpenseReportListResponse
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
export function mixinInvoicesExpenseClaims<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Invoices
    async getInvoices(filters?: { is_used?: boolean; category?: string; date_from?: string; date_to?: string }): Promise<any[]> {
      const params = new URLSearchParams();
      if (filters?.is_used !== undefined) params.append('is_used', String(filters.is_used));
      if (filters?.category) params.append('category', filters.category);
      if (filters?.date_from) params.append('date_from', filters.date_from);
      if (filters?.date_to) params.append('date_to', filters.date_to);

      const queryString = params.toString();
      return this.request(`/invoices${queryString ? `?${queryString}` : ''}`);
    }

    async getInvoiceStats(): Promise<any> {
      return this.request('/invoices/stats');
    }

    async getInvoiceById(id: number): Promise<any> {
      return this.request(`/invoices/${id}`);
    }

    async createInvoice(data: any): Promise<any> {
      return this.request('/invoices', { method: 'POST', body: JSON.stringify(data) });
    }

    async updateInvoice(id: number, data: any): Promise<any> {
      return this.request(`/invoices/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async deleteInvoice(id: number): Promise<void> {
      return this.request(`/invoices/${id}`, { method: 'DELETE' });
    }

    async batchDeleteInvoices(ids: number[]): Promise<{ count: number }> {
      return this.request('/invoices/batch-delete', { method: 'POST', body: JSON.stringify({ ids }) });
    }

    // Expense Claims
    async getExpenseClaims(params?: { status?: string; page?: number; limit?: number; search?: string }): Promise<PaginatedResponse<ExpenseClaim>> {
      let url = '/expenses';
      const queryParams = new URLSearchParams();
      if (params?.status) queryParams.append('status', params.status);
      if (params?.page) queryParams.append('page', String(params.page));
      if (params?.limit) queryParams.append('limit', String(params.limit));
      if (params?.search) queryParams.append('search', params.search);

      const queryString = queryParams.toString();
      if (queryString) url += `?${queryString}`;

      return this.request(url);
    }

    async createExpenseClaim(claim: Partial<ExpenseClaim>): Promise<ExpenseClaim> {
      return this.request('/expenses', { method: 'POST', body: JSON.stringify(claim) });
    }

    async updateExpenseClaim(claim: Partial<ExpenseClaim> & { id: string }): Promise<ExpenseClaim> {
      return this.request(`/expenses/${claim.id}`, { method: 'PUT', body: JSON.stringify(claim) });
    }

    async deleteExpenseClaim(id: string): Promise<void> {
      return this.request(`/expenses/${id}`, { method: 'DELETE' });
    }

    async createExpenseReport(data: { title: string, description?: string, claimIds?: string[], invoiceIds?: string[], userId: string, userName?: string }): Promise<ExpenseReport> {
      return this.request('/expense-reports', { method: 'POST', body: JSON.stringify(data) });
    }

    async getExpenseReports(params?: { page?: number; limit?: number; search?: string; tab?: string }): Promise<ExpenseReportListResponse> {
      const query = new URLSearchParams();
      if (params?.page) query.append('page', String(params.page));
      if (params?.limit) query.append('limit', String(params.limit));
      if (params?.search) query.append('search', params.search);
      if (params?.tab) query.append('tab', params.tab);
      const queryString = query.toString();
      return this.request(`/expense-reports${queryString ? `?${queryString}` : ''}`);
    }

    async getExpenseReportInvoices(reportId: string): Promise<ExpenseReportInvoice[]> {
      return this.request(`/expense-reports/${reportId}/invoices`);
    }

    async getExpenseReportApprovalActors(reportId: string): Promise<{
      managerName?: string | null;
      accountantName?: string | null;
      rejectedByName?: string | null;
      currentApproverName?: string | null;
      managerAvatarUrl?: string | null;
      accountantAvatarUrl?: string | null;
      rejectedByAvatarUrl?: string | null;
      currentApproverAvatarUrl?: string | null;
    }> {
      return this.request(`/expense-reports/${reportId}/approval-actors`);
    }

    async getExpenseReportBankAccount(reportId: string): Promise<{ bankCardNumber?: string; bankName?: string }> {
      return this.request(`/expense-reports/${reportId}/bank-account`);
    }

    async withdrawExpenseReport(id: string): Promise<void> {
      return this.request(`/expense-reports/${id}/withdraw`, { method: 'POST' });
    }

    async submitExpenseReport(id: string): Promise<void> {
      return this.request(`/expense-reports/${id}/submit`, { method: 'POST' });
    }

    async approveExpenseReport(id: string): Promise<void> {
      return this.request(`/expense-reports/${id}/approve`, { method: 'POST' });
    }

    async rejectExpenseReport(id: string, reason?: string): Promise<void> {
      return this.request(`/expense-reports/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) });
    }

    async updateExpenseReport(id: string, data: { title: string, description?: string }): Promise<void> {
      return this.request(`/expense-reports/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async deleteExpenseReport(id: string): Promise<void> {
      return this.request(`/expense-reports/${id}`, { method: 'DELETE' });
    }

    async downloadExpenseReportPdf(id: string, lang: 'zh' | 'en' = 'zh'): Promise<void> {
      const response = await apiFetch(`${API_BASE_URL}/expense-reports/${id}/pdf?lang=${lang}`, {
        headers: this.getHeaders()
      });
      if (!response.ok) throw new Error('Failed to download PDF');
      let filename = `Expense_Report_${id}.pdf`;
      const cd = response.headers.get('content-disposition') || '';
      const utf8Match = cd.match(/filename\*=UTF-8''(.+)/i);
      if (utf8Match) {
        try { filename = decodeURIComponent(utf8Match[1]); } catch { /* keep default */ }
      } else {
        const plainMatch = cd.match(/filename="?([^";\n]+)"?/i);
        if (plainMatch) filename = plainMatch[1];
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    }

    // Expense Settings
    async getExpenseCategories(): Promise<ExpenseCategory[]> {
      return this.request('/expenses/categories');
    }

    async createExpenseCategory(payload: { name: string; subcategory?: string }): Promise<ExpenseCategory> {
      return this.request('/expenses/categories', { method: 'POST', body: JSON.stringify(payload) });
    }

    async updateExpenseCategory(id: string, payload: { name?: string; subcategory?: string }): Promise<ExpenseCategory> {
      return this.request(`/expenses/categories/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    }

    async generateExpenseCategoryIcons(id: string, scope: 'both' | 'category' | 'subcategory' = 'both'): Promise<ExpenseCategory> {
      return this.request(`/expenses/categories/${id}/generate-icons`, { method: 'POST', body: JSON.stringify({ scope }) });
    }

    async deleteExpenseCategory(id: string): Promise<void> {
      return this.request(`/expenses/categories/${id}`, { method: 'DELETE' });
    }

    async getExpenseLimits(): Promise<ExpenseLimit[]> {
      return this.request('/expenses/limits');
    }

    async saveExpenseLimit(limit: Partial<ExpenseLimit>): Promise<void> {
      return this.request('/expenses/limits', { method: 'POST', body: JSON.stringify(limit) });
    }
  };
}
