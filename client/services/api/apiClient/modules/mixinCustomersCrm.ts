 
import {
  Customer,
  Agency,
  Contact,
  BankAccount,
  Interaction,
  CustomerFollowUp,
  CustomerMarketingDoc,
  CustomerDeployLog,
  CustomerRegistrationMailConfig
} from '../../../../types';
import { API_BASE_URL, apiFetch } from '../../apiFetch.js';
export function mixinCustomersCrm<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Customers
    async getCustomers(params?: { page?: number; limit?: number; search?: string; status?: string; sortBy?: string; sortDir?: 'asc' | 'desc' }): Promise<any> {
      if (!params) {
        return this.request('/customers');
      }
      const queryParams = new URLSearchParams();
      if (params.page) queryParams.append('page', String(params.page));
      if (params.limit) queryParams.append('limit', String(params.limit));
      if (params.search) queryParams.append('search', params.search);
      if (params.status && params.status !== 'All') queryParams.append('status', params.status);
      if (params.sortBy) queryParams.append('sortBy', params.sortBy);
      if (params.sortDir) queryParams.append('sortDir', params.sortDir);
      const queryString = queryParams.toString();
      return this.request(`/customers${queryString ? `?${queryString}` : ''}`);
    }

    async getCustomerById(id: string, options?: { view?: 'sales_project_detail' }): Promise<Customer> {
      const query = new URLSearchParams();
      if (options?.view) query.set('view', options.view);
      const queryString = query.toString();
      return this.request(`/customers/${id}${queryString ? `?${queryString}` : ''}`);
    }

    async createCustomer(customer: Partial<Customer>): Promise<Customer> {
      return this.request('/customers', { method: 'POST', body: JSON.stringify(customer) });
    }

    async updateCustomer(customer: Partial<Customer>): Promise<Customer> {
      return this.request(`/customers/${customer.id}`, { method: 'PUT', body: JSON.stringify(customer) });
    }

    async deleteCustomer(id: string): Promise<void> {
      return this.request(`/customers/${id}`, { method: 'DELETE' });
    }

    async batchCreateCustomers(customers: any[]): Promise<any> {
      return this.request('/customers/batch', { method: 'POST', body: JSON.stringify(customers) });
    }

    async getCustomerFollowUps(customerId: string): Promise<CustomerFollowUp[]> {
      return this.request(`/customers/${customerId}/follow-ups`);
    }

    async addCustomerFollowUp(customerId: string, payload: Pick<CustomerFollowUp, 'type' | 'description'>): Promise<CustomerFollowUp> {
      return this.request(`/customers/${customerId}/follow-ups`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async updateCustomerFollowUp(customerId: string, followUpId: string, payload: Pick<CustomerFollowUp, 'type' | 'description'>): Promise<CustomerFollowUp> {
      return this.request(`/customers/${customerId}/follow-ups/${followUpId}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async deleteCustomerFollowUp(customerId: string, followUpId: string): Promise<{ message: string }> {
      return this.request(`/customers/${customerId}/follow-ups/${followUpId}`, {
        method: 'DELETE'
      });
    }

    // Deploy Logs
    async getCustomerDeployLogs(customerId: string): Promise<CustomerDeployLog[]> {
      return this.request(`/customers/${customerId}/deploy-logs`);
    }

    async createCustomerDeployLog(customerId: string, payload: Partial<CustomerDeployLog>): Promise<CustomerDeployLog> {
      return this.request(`/customers/${customerId}/deploy-logs`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    async updateCustomerDeployLog(customerId: string, logId: number, payload: Partial<CustomerDeployLog>): Promise<CustomerDeployLog> {
      return this.request(`/customers/${customerId}/deploy-logs/${logId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    }

    async deleteCustomerDeployLog(customerId: string, logId: number): Promise<{ message: string }> {
      return this.request(`/customers/${customerId}/deploy-logs/${logId}`, {
        method: 'DELETE',
      });
    }

    // Agencies
    async getAgencies(): Promise<Agency[]> {
      return this.request('/agencies');
    }

    async createAgency(agency: Partial<Agency>): Promise<Agency> {
      return this.request('/agencies', { method: 'POST', body: JSON.stringify(agency) });
    }

    async updateAgency(agency: Partial<Agency>): Promise<Agency> {
      return this.request(`/agencies/${agency.id}`, { method: 'PUT', body: JSON.stringify(agency) });
    }

    async deleteAgency(id: string): Promise<void> {
      return this.request(`/agencies/${id}`, { method: 'DELETE' });
    }

    // Contacts
    async addContact(customerId: string, contact: Partial<Contact>): Promise<Contact> {
      return this.request(`/customers/${customerId}/contacts`, { method: 'POST', body: JSON.stringify(contact) });
    }

    async updateContact(contact: Contact): Promise<Contact> {
      return this.request(`/contacts/${contact.id}`, { method: 'PUT', body: JSON.stringify(contact) });
    }

    async deleteContact(id: string): Promise<void> {
      return this.request(`/contacts/${id}`, { method: 'DELETE' });
    }

    async batchCreateContacts(contacts: any[]): Promise<any> {
      return this.request('/contacts/batch', { method: 'POST', body: JSON.stringify(contacts) });
    }

    // Agency Contacts
    async addAgencyContact(agencyId: string, contact: Partial<Contact>): Promise<Contact> {
      return this.request(`/agencies/${agencyId}/contacts`, { method: 'POST', body: JSON.stringify(contact) });
    }

    async updateAgencyContact(contact: Contact): Promise<Contact> {
      return this.request(`/agency-contacts/${contact.id}`, { method: 'PUT', body: JSON.stringify(contact) });
    }

    async deleteAgencyContact(id: string): Promise<void> {
      return this.request(`/agency-contacts/${id}`, { method: 'DELETE' });
    }

    // Bank Accounts
    async addBankAccount(customerId: string, account: Partial<BankAccount>): Promise<BankAccount> {
      return this.request(`/customers/${customerId}/bank-accounts`, { method: 'POST', body: JSON.stringify(account) });
    }

    // Interactions
    async addInteraction(customerId: string, interaction: Partial<Interaction>): Promise<Interaction> {
      return this.request(`/customers/${customerId}/interactions`, { method: 'POST', body: JSON.stringify(interaction) });
    }

    // Marketing Docs
    async getCustomerMarketingDocs(customerId?: string): Promise<CustomerMarketingDoc[]> {
      const query = customerId ? `?customerId=${encodeURIComponent(customerId)}` : '';
      return this.request(`/customers/marketing-docs${query}`);
    }

    async uploadCustomerMarketingDoc(file: File, data: any): Promise<CustomerMarketingDoc> {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('name', data.name);
      formData.append('type', data.type);
      if (data.comments) formData.append('comments', data.comments);
      if (data.customerId) formData.append('customerId', data.customerId);

      const authHeaders = this.getHeaders();
      delete (authHeaders as Record<string, string>)['Content-Type'];

      const response = await apiFetch(`${API_BASE_URL}/customers/marketing-docs/upload`, {
        method: 'POST',
        headers: authHeaders,
        body: formData,
      });

      if (!response.ok) throw new Error('Upload failed');
      return response.json();
    }

    async createCustomerMarketingDocUrl(data: any): Promise<CustomerMarketingDoc> {
      return this.request('/customers/marketing-docs/url', { method: 'POST', body: JSON.stringify(data) });
    }

    async updateCustomerMarketingDoc(id: string, data: any): Promise<CustomerMarketingDoc> {
      return this.request(`/customers/marketing-docs/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async deleteCustomerMarketingDoc(id: string): Promise<void> {
      return this.request(`/customers/marketing-docs/${id}`, { method: 'DELETE' });
    }

    async getCustomerRegistrationMailConfigs(): Promise<CustomerRegistrationMailConfig[]> {
      return this.request('/customers/registration-mail-configs');
    }

    async createCustomerRegistrationMailConfig(
      payload: Partial<CustomerRegistrationMailConfig>
    ): Promise<CustomerRegistrationMailConfig[]> {
      return this.request('/customers/registration-mail-configs', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    async updateCustomerRegistrationMailConfig(
      id: string,
      payload: Partial<CustomerRegistrationMailConfig>
    ): Promise<CustomerRegistrationMailConfig[]> {
      return this.request(`/customers/registration-mail-configs/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    }

    async deleteCustomerRegistrationMailConfig(id: string): Promise<CustomerRegistrationMailConfig[]> {
      return this.request(`/customers/registration-mail-configs/${id}`, {
        method: 'DELETE',
      });
    }
  };
}
