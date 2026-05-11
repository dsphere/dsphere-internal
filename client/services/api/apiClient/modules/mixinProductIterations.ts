 
import {
  ProductIteration
} from '../../../../types';
export function mixinProductIterations<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Product Iterations
    async getAllIterations(): Promise<ProductIteration[]> {
      return this.request('/product-iterations');
    }

    async getProductIterationsPage(params?: {
      page?: number;
      limit?: number;
      q?: string;
      statuses?: string[];
      productLineIds?: string[];
      versions?: string[];
      ownerKeys?: string[];
      customerIds?: string[];
      sortField?: string;
      sortDir?: 'asc' | 'desc';
    }): Promise<{
      data: ProductIteration[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }> {
      const sp = new URLSearchParams();
      if (params?.page != null) sp.set('page', String(params.page));
      if (params?.limit != null) sp.set('limit', String(params.limit));
      if (params?.q) sp.set('q', params.q);
      if (params?.statuses?.length) sp.set('statuses', params.statuses.join(','));
      if (params?.productLineIds?.length) sp.set('productLineIds', params.productLineIds.join(','));
      if (params?.versions?.length) sp.set('versions', params.versions.join(','));
      if (params?.ownerKeys?.length) sp.set('ownerKeys', params.ownerKeys.join(','));
      if (params?.customerIds?.length) sp.set('customerIds', params.customerIds.join(','));
      if (params?.sortField) sp.set('sortField', params.sortField);
      if (params?.sortDir) sp.set('sortDir', params.sortDir);
      const qs = sp.toString();
      return this.request(`/product-iterations${qs ? `?${qs}` : ''}`);
    }

    async getProductIterationFilterMeta(): Promise<{
      versions: string[];
      ownerNames: string[];
      customerIds: string[];
      hasUnassignedOwner: boolean;
      hasEmptyVersion: boolean;
    }> {
      return this.request('/product-iterations/filter-meta');
    }

    /**
     * Lightweight iteration list for pickers (not full `GET /product-iterations` rows).
     * Optional `projectId` scopes to one R&D project; optional `ids` loads a subset (server-capped);
     * optional `productLineId` filters iterations that include that product line.
     */
    async getProductIterationsDirectory(params?: { projectId?: string; ids?: string[]; productLineId?: string }): Promise<ProductIteration[]> {
      const searchParams = new URLSearchParams();
      if (params?.projectId) searchParams.set('projectId', String(params.projectId));
      if (params?.ids?.length) searchParams.set('ids', params.ids.join(','));
      if (params?.productLineId) searchParams.set('productLineId', String(params.productLineId));
      const qs = searchParams.toString();
      return this.request(`/product-iterations/directory${qs ? `?${qs}` : ''}`);
    }

    async getProjectIterations(projectId: string): Promise<ProductIteration[]> {
      return this.request(`/rd-projects/${projectId}/iterations`);
    }

    async getIterationById(id: string): Promise<ProductIteration> {
      return this.request(`/product-iterations/${id}`);
    }

    async createIteration(iteration: Partial<ProductIteration>): Promise<ProductIteration> {
      return this.request('/product-iterations', {
        method: 'POST',
        body: JSON.stringify(iteration)
      });
    }

    async updateIteration(iteration: Partial<ProductIteration> & { id: string }): Promise<ProductIteration> {
      return this.request(`/product-iterations/${iteration.id}`, {
        method: 'PUT',
        body: JSON.stringify(iteration)
      });
    }

    async sendIterationNotification(id: string): Promise<any> {
      return this.request(`/product-iterations/${id}/send-notification`, {
        method: 'POST'
      });
    }

    async deleteIteration(id: string): Promise<void> {
      return this.request(`/product-iterations/${id}`, {
        method: 'DELETE'
      });
    }

    async suggestIterationVersion(productLineIds: string[], isBugfixOnly: boolean): Promise<{ suggestedVersion: string }> {
      const params = new URLSearchParams();
      params.set('productLineIds', productLineIds.join(','));
      params.set('isBugfixOnly', String(isBugfixOnly));
      return this.request(`/product-iterations/suggest-version?${params}`);
    }

  };
}
