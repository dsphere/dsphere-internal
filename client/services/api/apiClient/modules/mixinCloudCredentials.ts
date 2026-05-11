 
import {
  CloudCredential
} from '../../../../types';
export function mixinCloudCredentials<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Cloud Credentials
    async getCustomersWithCloudCredentials(): Promise<Array<{ id: string; companyName: string; shortName?: string | null }>> {
      return this.request('/costs/customers-with-credentials');
    }

    async getCloudCredentials(customerId: string): Promise<CloudCredential[]> {
      return this.request(`/costs/${customerId}/credentials`);
    }

    async saveCloudCredentials(customerId: string, credentials: Partial<CloudCredential>): Promise<any> {
      return this.request(`/costs/${customerId}/credentials`, { method: 'POST', body: JSON.stringify(credentials) });
    }

    async deleteCloudCredential(customerId: string, credentialId: string): Promise<any> {
      return this.request(`/costs/${customerId}/credentials/${credentialId}`, { method: 'DELETE' });
    }

    async getAliyunBalance(customerId: string, credentialId?: string): Promise<any> {
      const query = new URLSearchParams();
      if (credentialId) query.set('credentialId', credentialId);
      return this.request(`/costs/${customerId}/aliyun/balance${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async getAliyunPackages(customerId: string, filters?: { product?: string; status?: string; credentialId?: string }): Promise<any> {
      const query = new URLSearchParams();
      if (filters?.product) query.set('product', filters.product);
      if (filters?.status) query.set('status', filters.status);
      if (filters?.credentialId) query.set('credentialId', filters.credentialId);
      return this.request(`/costs/${customerId}/aliyun/packages${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async getAliyunPackageStats(customerId: string, filters?: { product?: string; status?: string; credentialId?: string }): Promise<any> {
      const query = new URLSearchParams();
      if (filters?.product) query.set('product', filters.product);
      if (filters?.status) query.set('status', filters.status);
      if (filters?.credentialId) query.set('credentialId', filters.credentialId);
      return this.request(`/costs/${customerId}/aliyun/package-stats${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async getAliyunPackageDetail(customerId: string, instanceId: string, credentialId?: string): Promise<any> {
      const query = new URLSearchParams();
      if (credentialId) query.set('credentialId', credentialId);
      return this.request(`/costs/${customerId}/aliyun/package/${encodeURIComponent(instanceId)}${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async getAliyunPackageUsage(customerId: string, instanceId: string, nextToken?: string, credentialId?: string): Promise<any> {
      const query = new URLSearchParams();
      if (nextToken) query.set('nextToken', nextToken);
      if (credentialId) query.set('credentialId', credentialId);
      return this.request(`/costs/${customerId}/aliyun/package/${encodeURIComponent(instanceId)}/usage${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async getAliyunSavingsPlans(customerId: string, filters?: { status?: string; credentialId?: string }): Promise<any> {
      const query = new URLSearchParams();
      if (filters?.status) query.set('status', filters.status);
      if (filters?.credentialId) query.set('credentialId', filters.credentialId);
      return this.request(`/costs/${customerId}/aliyun/savings${query.toString() ? `?${query.toString()}` : ''}`);
    }

    async getAliyunCommodityList(customerId: string, productCode: string, credentialId?: string): Promise<any> {
      const query = new URLSearchParams();
      if (productCode) query.set('productCode', productCode);
      if (credentialId) query.set('credentialId', credentialId);
      return this.request(`/costs/${customerId}/aliyun/commodities?${query.toString()}`);
    }

    async getAliyunSavingsDeductLog(customerId: string, params: { instanceId: string; pageNum?: number; pageSize?: number; credentialId?: string }): Promise<any> {
      const query = new URLSearchParams();
      query.set('instanceId', params.instanceId);
      if (params.pageNum) query.set('pageNum', String(params.pageNum));
      if (params.pageSize) query.set('pageSize', String(params.pageSize));
      if (params.credentialId) query.set('credentialId', params.credentialId);
      return this.request(`/costs/${customerId}/aliyun/savings/deduct-log?${query.toString()}`);
    }

    async getAliyunSavingsDiscount(customerId: string, params: { instanceId: string; commodityCode: string; payMode: string; spnType: string; cycle: string; region?: string; credentialId?: string }): Promise<any> {
      const query = new URLSearchParams();
      query.set('instanceId', params.instanceId);
      query.set('commodityCode', params.commodityCode);
      query.set('payMode', params.payMode);
      query.set('spnType', params.spnType);
      query.set('cycle', params.cycle);
      if (params.region) query.set('region', params.region);
      if (params.credentialId) query.set('credentialId', params.credentialId);
      return this.request(`/costs/${customerId}/aliyun/savings/discount?${query.toString()}`);
    }

    async getAliyunBalanceAlertConfig(customerId: string, credentialId: string): Promise<any> {
      const query = new URLSearchParams();
      query.set('credentialId', credentialId);
      return this.request(`/costs/${customerId}/aliyun/alerts/config?${query.toString()}`);
    }

    async saveAliyunBalanceAlertConfig(
      customerId: string,
      credentialId: string,
      payload: { recipientUserIds: string[]; rules: Array<{ commodityCode: string; threshold: number }> }
    ): Promise<any> {
      const query = new URLSearchParams();
      query.set('credentialId', credentialId);
      return this.request(`/costs/${customerId}/aliyun/alerts/config?${query.toString()}`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async importCostData(customerId: string, data: any): Promise<any> {
      return this.request(`/costs/${customerId}/import`, { method: 'POST', body: JSON.stringify(data) });
    }
  };
}
