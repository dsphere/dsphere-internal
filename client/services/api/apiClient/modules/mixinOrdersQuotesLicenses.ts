 
import {
  Order,
  Quote
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
export function mixinOrdersQuotesLicenses<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Orders
    async getOrders(customerId?: string): Promise<Order[]> {
      if (customerId) {
        return this.request(`/orders/customer/${customerId}`);
      }
      return this.request('/orders');
    }

    async getCustomerOrdersPage(customerId: string, page: number = 1, limit: number = 20): Promise<{ data: Order[]; pagination: any }> {
      return this.request(`/orders/customer/${customerId}?page=${page}&limit=${limit}`);
    }

    async createOrder(order: Partial<Order>): Promise<Order> {
      return this.request('/orders', { method: 'POST', body: JSON.stringify(order) });
    }

    async updateOrder(order: Partial<Order>): Promise<Order> {
      return this.request(`/orders/${order.id}`, { method: 'PUT', body: JSON.stringify(order) });
    }

    async getOrderById(id: string): Promise<Order> {
      return this.request(`/orders/${id}`);
    }

    async deleteOrder(id: string): Promise<void> {
      return this.request(`/orders/${id}`, { method: 'DELETE' });
    }

    // Order Documents
    async getOrderDocuments(orderId: string): Promise<any[]> {
      return this.request(`/orders/${orderId}/documents`);
    }

    async uploadOrderDocument(orderId: string, file: File, data: any): Promise<any> {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('name', data.name);
      formData.append('type', data.type);
      if (data.comments) formData.append('comments', data.comments);
      if (data.encrypted !== undefined) formData.append('encrypted', String(data.encrypted));

      const authHeaders = this.getHeaders();
      delete (authHeaders as Record<string, string>)['Content-Type'];

      const response = await apiFetch(`${API_BASE_URL}/orders/${orderId}/documents/upload`, {
        method: 'POST',
        headers: authHeaders,
        body: formData
      });

      if (!response.ok) {
        throw new Error('Upload failed');
      }

      return response.json();
    }

    async createOrderUrlDocument(orderId: string, data: any): Promise<any> {
      return this.request(`/orders/${orderId}/documents/url`, {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateOrderDocument(id: string, data: any): Promise<any> {
      return this.request(`/orders/documents/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deleteOrderDocument(id: string): Promise<void> {
      return this.request(`/orders/documents/${id}`, {
        method: 'DELETE'
      });
    }

    // Quotes
    async getQuotes(customerId?: string): Promise<Quote[]> {
      if (customerId) {
        return this.request(`/quotes/customer/${customerId}`);
      }
      return this.request('/quotes');
    }

    async getCustomerQuotesPage(customerId: string, page: number = 1, limit: number = 20): Promise<{ data: Quote[]; pagination: any }> {
      return this.request(`/quotes/customer/${customerId}?page=${page}&limit=${limit}`);
    }

    async createQuote(quote: Partial<Quote>): Promise<Quote> {
      return this.request('/quotes', { method: 'POST', body: JSON.stringify(quote) });
    }

    async updateQuote(quote: Partial<Quote>): Promise<Quote> {
      return this.request(`/quotes/${quote.id}`, { method: 'PUT', body: JSON.stringify(quote) });
    }

    async deleteQuote(id: string): Promise<void> {
      return this.request(`/quotes/${id}`, { method: 'DELETE' });
    }

    async downloadQuotePdf(id: string): Promise<void> {
      const lang = localStorage.getItem('dsphere_language') || 'en';
      const response = await apiFetch(`${API_BASE_URL}/quotes/${id}/pdf?lang=${lang}`, {
        headers: this.getHeaders()
      });
      if (!response.ok) throw new Error('Failed to download PDF');

      let filename = `quote-${id}.pdf`;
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

    async downloadLicenseTxt(id: string, filename: string): Promise<void> {
      const response = await apiFetch(`${API_BASE_URL}/license/license/${id}/download`, {
        headers: this.getHeaders(),
      });
      if (!response.ok) throw new Error('Failed to download license file');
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

    async importLicenseFromTxt(txtContent: string, filename?: string): Promise<any> {
      return this.request('/license/license/import-txt', {
        method: 'POST',
        body: JSON.stringify({ txtContent, filename }),
      });
    }

    async deleteLicense(id: string): Promise<void> {
      return this.request(`/license/license/${id}`, { method: 'DELETE' });
    }

    async getLicenses(): Promise<any[]> {
      return this.request('/license/license');
    }

    async createLicense(payload: any): Promise<any> {
      return this.request('/license/license', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    async updateLicense(id: string, payload: any): Promise<any> {
      return this.request(`/license/license/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    }

    async getLicensePresets(): Promise<any[]> {
      return this.request('/license/license/presets');
    }

    async createLicensePreset(payload: any): Promise<any> {
      return this.request('/license/license/presets', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    async deleteLicensePreset(id: string): Promise<void> {
      return this.request(`/license/license/presets/${id}`, {
        method: 'DELETE',
      });
    }

    async updateLicensePreset(id: string, payload: any): Promise<any> {
      return this.request(`/license/license/presets/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    }

    async getLicenseResourceVersions(): Promise<any[]> {
      return this.request('/license/resource/list');
    }

    async getLicenseResourceVersion(id: string): Promise<any> {
      return this.request(`/license/resource/${id}`);
    }

    async updateLicenseResourceVersion(
      id: string,
      payload: { version: string; description?: string; menu_json?: any; strategy_json?: any; feature_json?: any; all_feature_json?: any; feature_group_json?: any; forceOverwrite?: boolean; renameOnly?: boolean }
    ): Promise<any> {
      return this.request(`/license/resource/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
        headers: { 'Content-Type': 'application/json' },
      });
    }

  };
}
