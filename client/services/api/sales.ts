import { ApiServiceBase } from './base';
import type { Order, Quote } from '../../types';

export class SalesApi {
  constructor(private base: ApiServiceBase) {}

  async getOrders(customerId?: string): Promise<Order[]> {
    if (customerId) {
      return this.base.request(`/orders/customer/${customerId}`);
    }
    return this.base.request('/orders');
  }

  async getCustomerOrdersPage(customerId: string, page: number = 1, limit: number = 20): Promise<{ data: Order[]; pagination: any }> {
    return this.base.request(`/orders/customer/${customerId}?page=${page}&limit=${limit}`);
  }

  async createOrder(order: Partial<Order>): Promise<Order> {
    return this.base.request('/orders', { method: 'POST', body: JSON.stringify(order) });
  }

  async updateOrder(order: Partial<Order>): Promise<Order> {
    return this.base.request(`/orders/${order.id}`, { method: 'PUT', body: JSON.stringify(order) });
  }

  async deleteOrder(id: string): Promise<void> {
    return this.base.request(`/orders/${id}`, { method: 'DELETE' });
  }

  async getQuotes(customerId?: string): Promise<Quote[]> {
    if (customerId) {
      return this.base.request(`/quotes/customer/${customerId}`);
    }
    return this.base.request('/quotes');
  }

  async getCustomerQuotesPage(customerId: string, page: number = 1, limit: number = 20): Promise<{ data: Quote[]; pagination: any }> {
    return this.base.request(`/quotes/customer/${customerId}?page=${page}&limit=${limit}`);
  }

  async createQuote(quote: Partial<Quote>): Promise<Quote> {
    return this.base.request('/quotes', { method: 'POST', body: JSON.stringify(quote) });
  }

  async updateQuote(quote: Partial<Quote>): Promise<Quote> {
    return this.base.request(`/quotes/${quote.id}`, { method: 'PUT', body: JSON.stringify(quote) });
  }

  async deleteQuote(id: string): Promise<void> {
    return this.base.request(`/quotes/${id}`, { method: 'DELETE' });
  }
}
