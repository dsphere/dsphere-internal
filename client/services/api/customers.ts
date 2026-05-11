import { ApiServiceBase } from './base';
import type { Customer, Agency, Contact, BankAccount, Interaction, CustomerFollowUp } from '../../types';

export class CustomersApi {
  constructor(private base: ApiServiceBase) {}

  async getCustomers(params?: { page?: number; limit?: number; search?: string; status?: string; sortBy?: string; sortDir?: 'asc' | 'desc' }): Promise<any> {
    if (!params) {
      return this.base.request('/customers');
    }
    const queryParams = new URLSearchParams();
    if (params.page) queryParams.append('page', String(params.page));
    if (params.limit) queryParams.append('limit', String(params.limit));
    if (params.search) queryParams.append('search', params.search);
    if (params.status && params.status !== 'All') queryParams.append('status', params.status);
    if (params.sortBy) queryParams.append('sortBy', params.sortBy);
    if (params.sortDir) queryParams.append('sortDir', params.sortDir);
    const queryString = queryParams.toString();
    return this.base.request(`/customers${queryString ? `?${queryString}` : ''}`);
  }

  async getCustomerById(id: string, options?: { view?: 'sales_project_detail' }): Promise<Customer> {
    const query = new URLSearchParams();
    if (options?.view) query.set('view', options.view);
    const queryString = query.toString();
    return this.base.request(`/customers/${id}${queryString ? `?${queryString}` : ''}`);
  }

  async createCustomer(customer: Partial<Customer>): Promise<Customer> {
    return this.base.request('/customers', { method: 'POST', body: JSON.stringify(customer) });
  }

  async updateCustomer(customer: Partial<Customer>): Promise<Customer> {
    return this.base.request(`/customers/${customer.id}`, { method: 'PUT', body: JSON.stringify(customer) });
  }

  async deleteCustomer(id: string): Promise<void> {
    return this.base.request(`/customers/${id}`, { method: 'DELETE' });
  }

  async batchCreateCustomers(customers: any[]): Promise<any> {
    return this.base.request('/customers/batch', { method: 'POST', body: JSON.stringify(customers) });
  }

  async getCustomerFollowUps(customerId: string): Promise<CustomerFollowUp[]> {
    return this.base.request(`/customers/${customerId}/follow-ups`);
  }

  async addCustomerFollowUp(customerId: string, payload: Pick<CustomerFollowUp, 'type' | 'description'>): Promise<CustomerFollowUp> {
    return this.base.request(`/customers/${customerId}/follow-ups`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  async updateCustomerFollowUp(customerId: string, followUpId: string, payload: Pick<CustomerFollowUp, 'type' | 'description'>): Promise<CustomerFollowUp> {
    return this.base.request(`/customers/${customerId}/follow-ups/${followUpId}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  }

  async deleteCustomerFollowUp(customerId: string, followUpId: string): Promise<{ message: string }> {
    return this.base.request(`/customers/${customerId}/follow-ups/${followUpId}`, {
      method: 'DELETE'
    });
  }

  async getAgencies(): Promise<Agency[]> {
    return this.base.request('/agencies');
  }

  async createAgency(agency: Partial<Agency>): Promise<Agency> {
    return this.base.request('/agencies', { method: 'POST', body: JSON.stringify(agency) });
  }

  async updateAgency(agency: Partial<Agency>): Promise<Agency> {
    return this.base.request(`/agencies/${agency.id}`, { method: 'PUT', body: JSON.stringify(agency) });
  }

  async deleteAgency(id: string): Promise<void> {
    return this.base.request(`/agencies/${id}`, { method: 'DELETE' });
  }

  async addContact(customerId: string, contact: Partial<Contact>): Promise<Contact> {
    return this.base.request(`/customers/${customerId}/contacts`, { method: 'POST', body: JSON.stringify(contact) });
  }

  async updateContact(contact: Contact): Promise<Contact> {
    return this.base.request(`/contacts/${contact.id}`, { method: 'PUT', body: JSON.stringify(contact) });
  }

  async deleteContact(id: string): Promise<void> {
    return this.base.request(`/contacts/${id}`, { method: 'DELETE' });
  }

  async batchCreateContacts(contacts: any[]): Promise<any> {
    return this.base.request('/contacts/batch', { method: 'POST', body: JSON.stringify(contacts) });
  }

  async addAgencyContact(agencyId: string, contact: Partial<Contact>): Promise<Contact> {
    return this.base.request(`/agencies/${agencyId}/contacts`, { method: 'POST', body: JSON.stringify(contact) });
  }

  async updateAgencyContact(contact: Contact): Promise<Contact> {
    return this.base.request(`/agency-contacts/${contact.id}`, { method: 'PUT', body: JSON.stringify(contact) });
  }

  async deleteAgencyContact(id: string): Promise<void> {
    return this.base.request(`/agency-contacts/${id}`, { method: 'DELETE' });
  }

  async addBankAccount(customerId: string, account: Partial<BankAccount>): Promise<BankAccount> {
    return this.base.request(`/customers/${customerId}/bank-accounts`, { method: 'POST', body: JSON.stringify(account) });
  }

  async addInteraction(customerId: string, interaction: Partial<Interaction>): Promise<Interaction> {
    return this.base.request(`/customers/${customerId}/interactions`, { method: 'POST', body: JSON.stringify(interaction) });
  }
}
