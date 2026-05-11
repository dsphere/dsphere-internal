 
import {
  Customer,
  Order,
  SalesMember,
  Quote,
  ProductFeature
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
export function mixinEmployeeLoans<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Employee loan advances + writeoffs (052) — `/api/finance/employee-loans`
    async getEmployeeLoanAdvances(filters?: { status?: string; userId?: number }): Promise<any[]> {
      const params = new URLSearchParams();
      if (filters?.status) params.append('status', filters.status);
      if (filters?.userId != null) params.append('userId', String(filters.userId));
      const queryString = params.toString();
      return this.request(`/finance/employee-loans/advances${queryString ? `?${queryString}` : ''}`);
    }

    async getEmployeeLoanAdvanceById(id: string): Promise<any> {
      return this.request(`/finance/employee-loans/advances/${id}`);
    }

    async downloadEmployeeLoanAdvancePdf(id: string, lang: 'zh' | 'en' = 'zh'): Promise<void> {
      const response = await apiFetch(`${API_BASE_URL}/finance/employee-loans/advances/${id}/pdf?lang=${lang}`, {
        headers: this.getHeaders()
      });
      if (!response.ok) throw new Error('Failed to download employee loan advance PDF');

      let filename = `Employee_Loan_Advance_${id}.pdf`;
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

    async createEmployeeLoanAdvance(data: any): Promise<any> {
      return this.request('/finance/employee-loans/advances', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateEmployeeLoanAdvance(id: string, data: any): Promise<any> {
      return this.request(`/finance/employee-loans/advances/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deleteEmployeeLoanAdvance(id: string): Promise<void> {
      return this.request(`/finance/employee-loans/advances/${id}`, { method: 'DELETE' });
    }

    async approveEmployeeLoanAdvance(id: string): Promise<any> {
      return this.request(`/finance/employee-loans/advances/${id}/approve`, { method: 'POST', body: '{}' });
    }

    async rejectEmployeeLoanAdvance(id: string, reason: string): Promise<any> {
      return this.request(`/finance/employee-loans/advances/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      });
    }

    async confirmEmployeeLoanAdvancePaid(id: string): Promise<any> {
      return this.request(`/finance/employee-loans/advances/${id}/confirm-paid`, { method: 'POST', body: '{}' });
    }

    async submitEmployeeLoanAdvance(id: string): Promise<any> {
      return this.request(`/finance/employee-loans/advances/${id}/submit`, { method: 'POST' });
    }

    async withdrawEmployeeLoanAdvance(id: string): Promise<any> {
      return this.request(`/finance/employee-loans/advances/${id}/withdraw`, { method: 'POST', body: '{}' });
    }

    /** Counterparty entities (053) — `/api/counterparty-entities` */
    async getCounterpartyEntities(): Promise<any[]> {
      return this.request('/counterparty-entities');
    }

    async getCounterpartyEntityById(id: string): Promise<any> {
      return this.request(`/counterparty-entities/${id}`);
    }

    async updateCounterpartyEntity(id: string, data: Record<string, unknown>): Promise<any> {
      return this.request(`/counterparty-entities/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deleteCounterpartyEntity(id: string): Promise<void> {
      return this.request(`/counterparty-entities/${id}`, {
        method: 'DELETE'
      });
    }

    async getCounterpartyEntitiesForExpense(): Promise<any[]> {
      return this.request('/counterparty-entities/for-expense');
    }

    async getCounterpartyEntityAccounts(entityId: string): Promise<any[]> {
      return this.request(`/counterparty-entities/${entityId}/accounts`);
    }

    async createCounterpartyEntity(data: {
      entityType: string;
      name: string;
      remark: string;
    }): Promise<any> {
      return this.request('/counterparty-entities', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async createCounterpartyAccount(entityId: string, data: Record<string, unknown>): Promise<any> {
      return this.request(`/counterparty-entities/${entityId}/accounts`, {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateCounterpartyAccount(accountId: string, data: Record<string, unknown>): Promise<any> {
      return this.request(`/counterparty-entities/accounts/${accountId}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    /** Download JSON export (browser file save). */
    async exportCounterpartyEntitiesToFile(): Promise<void> {
      const response = await fetch(`${API_BASE_URL}/counterparty-entities/export`, {
        credentials: 'include',
        headers: {
          ...this.getHeaders()
        }
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const message =
          typeof errorData?.error === 'string'
            ? errorData.error
            : `API Error: ${response.statusText}`;
        const error: any = new Error(message);
        error.status = response.status;
        throw error;
      }
      const blob = await response.blob();
      let filename = `counterparty-export-${new Date().toISOString().slice(0, 10)}.json`;
      const disposition = response.headers.get('Content-Disposition');
      const m = disposition?.match(/filename="([^"]+)"/);
      if (m?.[1]) filename = m[1];
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }

    async importCounterpartyEntities(body: unknown): Promise<{
      entitiesCreated: number;
      accountsCreated: number;
      errors: Array<{ index: number; message: string }>;
    }> {
      return this.request('/counterparty-entities/import', {
        method: 'POST',
        body: JSON.stringify(body)
      });
    }

    async getEmployeeLoanWriteoffs(filters?: { status?: string }): Promise<any[]> {
      const params = new URLSearchParams();
      if (filters?.status) params.append('status', filters.status);
      const queryString = params.toString();
      return this.request(`/finance/employee-loans/writeoffs${queryString ? `?${queryString}` : ''}`);
    }

    async getEmployeeLoanWriteoffById(id: string): Promise<any> {
      return this.request(`/finance/employee-loans/writeoffs/${id}`);
    }

    async downloadEmployeeLoanWriteoffPdf(id: string, lang: 'zh' | 'en' = 'zh'): Promise<void> {
      const response = await apiFetch(`${API_BASE_URL}/finance/employee-loans/writeoffs/${id}/pdf?lang=${lang}`, {
        headers: this.getHeaders()
      });
      if (!response.ok) throw new Error('Failed to download employee loan writeoff PDF');

      let filename = `Employee_Loan_Writeoff_${id}.pdf`;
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

    async createEmployeeLoanWriteoff(data: any): Promise<any> {
      return this.request('/finance/employee-loans/writeoffs', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateEmployeeLoanWriteoff(id: string, data: any): Promise<any> {
      return this.request(`/finance/employee-loans/writeoffs/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async submitEmployeeLoanWriteoff(id: string): Promise<any> {
      return this.request(`/finance/employee-loans/writeoffs/${id}/submit`, { method: 'POST' });
    }

    async withdrawEmployeeLoanWriteoff(id: string): Promise<any> {
      return this.request(`/finance/employee-loans/writeoffs/${id}/withdraw`, { method: 'POST', body: '{}' });
    }

    async approveEmployeeLoanWriteoff(id: string): Promise<any> {
      return this.request(`/finance/employee-loans/writeoffs/${id}/approve`, { method: 'POST', body: '{}' });
    }

    async rejectEmployeeLoanWriteoff(id: string, reason: string): Promise<any> {
      return this.request(`/finance/employee-loans/writeoffs/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      });
    }

    async getEmployeeLoanAdvancesEligibleForWriteoff(): Promise<any[]> {
      return this.request('/finance/employee-loans/advances/eligible-for-writeoff');
    }

  };
}
