 
import {
  ProductRoadmap,
  RoadmapFeature,
  ProductLine,
  ProductLineApiListSnapshot,
  ProductLineApiRelayJob,
  ProductLineDatabaseConnectionConfig,
  ProductLineDatabaseMeta,
  ProductLineDatabaseMetaResponse,
  ProductLineFeature,
  RoadmapIterationsTreeResponse
} from '../../../../types';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';
export function mixinProductRoadmapRelease<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Product
    async getProductRoadmaps(status?: string): Promise<ProductRoadmap[]> {
      let url = '/product-roadmaps';
      if (status) {
        url += `?status=${encodeURIComponent(status)}`;
      }
      return this.request(url);
    }

    async getProductRoadmapById(id: string): Promise<ProductRoadmap> {
      return this.request(`/product-roadmaps/${id}`);
    }

    async createProductRoadmap(roadmap: Partial<ProductRoadmap>): Promise<ProductRoadmap> {
      return this.request('/product-roadmaps', { method: 'POST', body: JSON.stringify(roadmap) });
    }

    async updateProductRoadmap(roadmap: Partial<ProductRoadmap>): Promise<ProductRoadmap> {
      return this.request(`/product-roadmaps/${roadmap.id}`, { method: 'PUT', body: JSON.stringify(roadmap) });
    }

    async deleteProductRoadmap(id: string): Promise<void> {
      return this.request(`/product-roadmaps/${id}`, { method: 'DELETE' });
    }

    // Roadmap Features
    async getRoadmapFeatures(roadmapId: string): Promise<RoadmapFeature[]> {
      return this.request(`/product-roadmaps/${roadmapId}/features`);
    }

    async createRoadmapFeature(feature: Partial<RoadmapFeature>): Promise<RoadmapFeature> {
      return this.request(`/product-roadmaps/${feature.roadmapId}/features`, { method: 'POST', body: JSON.stringify(feature) });
    }

    async bulkLinkRoadmapFeatures(roadmapId: string, requirementIds: string[]): Promise<{ linkedCount: number; features: RoadmapFeature[]; skippedIds: string[] }> {
      return this.request(`/product-roadmaps/${roadmapId}/features/bulk-link`, {
        method: 'POST',
        body: JSON.stringify({ requirementIds })
      });
    }

    async bulkUnlinkRoadmapFeatures(roadmapId: string, requirementIds: string[]): Promise<{ unlinkedCount: number }> {
      return this.request(`/product-roadmaps/${roadmapId}/features/bulk-unlink`, {
        method: 'POST',
        body: JSON.stringify({ requirementIds })
      });
    }

    async updateRoadmapFeature(feature: Partial<RoadmapFeature>): Promise<RoadmapFeature> {
      return this.request(`/product-roadmaps/features/${feature.id}`, { method: 'PUT', body: JSON.stringify(feature) });
    }

    async deleteRoadmapFeature(id: string): Promise<void> {
      return this.request(`/product-roadmaps/features/${id}`, { method: 'DELETE' });
    }

    // Product Lines (directory: no `ai_coding_property`; use `getProductLineById` for full row)
    async getProductLines(): Promise<ProductLine[]> {
      return this.request('/product-lines');
    }

    async getProductLinesDirectory(): Promise<ProductLine[]> {
      return this.request('/product-lines/directory');
    }

    async getProductLineById(id: string): Promise<ProductLine> {
      return this.request(`/product-lines/${encodeURIComponent(id)}`);
    }

    async createProductLine(productLine: Partial<ProductLine>): Promise<ProductLine> {
      return this.request('/product-lines', { method: 'POST', body: JSON.stringify(productLine) });
    }

    async updateProductLine(productLine: Partial<ProductLine>): Promise<ProductLine> {
      return this.request(`/product-lines/${productLine.id}`, { method: 'PUT', body: JSON.stringify(productLine) });
    }

    async updateProductLineAICodingProperty(productLineId: string, aiCodingProperty: any): Promise<ProductLine> {
      return this.request(`/product-lines/${productLineId}/ai-coding-property`, {
        method: 'PUT',
        body: JSON.stringify({ aiCodingProperty })
      });
    }

    async getProductLineDatabaseMeta(productLineId: string): Promise<ProductLineDatabaseMetaResponse> {
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/database-meta`);
    }

    async updateProductLineDatabaseMeta(productLineId: string, databaseMeta: ProductLineDatabaseMeta | null): Promise<ProductLineDatabaseMetaResponse> {
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/database-meta`, {
        method: 'PUT',
        body: JSON.stringify({ databaseMeta })
      });
    }

    async upsertProductLineDatabaseMetaConfig(productLineId: string, databaseConfig: ProductLineDatabaseConnectionConfig): Promise<ProductLineDatabaseMetaResponse> {
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/database-meta/config`, {
        method: 'POST',
        body: JSON.stringify({ databaseConfig })
      });
    }

    async refreshProductLineDatabaseMeta(productLineId: string): Promise<ProductLineDatabaseMetaResponse> {
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/database-meta/refresh`, {
        method: 'POST'
      });
    }

    async getProductLineApiList(productLineId: string): Promise<ProductLineApiListSnapshot> {
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/api-list`);
    }

    async updateProductLineApiList(productLineId: string, apiList: Omit<ProductLineApiListSnapshot, 'productLineId' | 'updatedAt'>): Promise<ProductLineApiListSnapshot> {
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/api-list`, {
        method: 'PUT',
        body: JSON.stringify({ apiList })
      });
    }

    async dispatchProductLineApiRecordStart(productLineId: string, payload?: {
      clientRequestId?: string;
      sourceIdentity?: string;
      userId?: string;
    }): Promise<{
      ok: boolean;
      command: string;
      relayJob: ProductLineApiRelayJob;
      productLine: { id: string; name: string; website: string };
    }> {
      const params = new URLSearchParams();
      if (payload?.userId) params.append('userId', String(payload.userId));
      const query = params.toString();
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/api-list/record-start${query ? `?${query}` : ''}`, {
        method: 'POST',
        body: JSON.stringify({
          clientRequestId: payload?.clientRequestId,
          sourceIdentity: payload?.sourceIdentity
        })
      });
    }

    async getProductLineApiRecordStatus(productLineId: string, clientRequestId: string, userId?: string): Promise<{
      ok: boolean;
      relayJob: ProductLineApiRelayJob | null;
    }> {
      const params = new URLSearchParams();
      params.append('clientRequestId', clientRequestId);
      if (userId) params.append('userId', String(userId));
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/api-list/record-status?${params.toString()}`);
    }

    async mergeProductLineCapturedApiRequests(productLineId: string, capturedRequests: Array<{
      protocol: 'http' | 'websocket';
      httpMethod?: string;
      requestUrl: string;
      sourcePageUrls?: string[];
      queryParams?: unknown;
      headers?: unknown;
      httpBody?: unknown;
    }>, metadata?: { clientRequestId?: string; sourceIdentity?: string }): Promise<ProductLineApiListSnapshot> {
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/api-list/merge-captured`, {
        method: 'POST',
        body: JSON.stringify({
          capturedRequests,
          clientRequestId: metadata?.clientRequestId,
          sourceIdentity: metadata?.sourceIdentity
        })
      });
    }

    async deleteProductLine(id: string): Promise<void> {
      return this.request(`/product-lines/${id}`, { method: 'DELETE' });
    }

    // Product Line Features (deprecated: table removed; stubs return empty / no-op for callers)
    async getProductLineFeatures(_productLineId: string): Promise<ProductLineFeature[]> {
      return Promise.resolve([]);
    }

    async createProductLineFeature(_feature: Partial<ProductLineFeature>): Promise<ProductLineFeature> {
      return Promise.resolve({} as ProductLineFeature);
    }

    async updateProductLineFeature(_id: number, _feature: Partial<ProductLineFeature>): Promise<ProductLineFeature> {
      return Promise.resolve({} as ProductLineFeature);
    }

    async deleteProductLineFeature(_id: number): Promise<void> {
      return Promise.resolve();
    }

    async reorderProductLineFeatures(_updates: { id: number; sortOrder: number }[]): Promise<void> {
      return Promise.resolve();
    }

    async getRoadmapIterationsTree(roadmapId: string): Promise<RoadmapIterationsTreeResponse> {
      return this.request(`/product-roadmaps/${roadmapId}/iterations-tree`);
    }

    // Roadmap Meetings
    async getRoadmapMeetings(roadmapId: string): Promise<any[]> {
      return this.request(`/product-roadmaps/${roadmapId}/meetings`);
    }

    async createRoadmapMeeting(meeting: any): Promise<any> {
      return this.request(`/product-roadmaps/${meeting.roadmapId}/meetings`, { method: 'POST', body: JSON.stringify(meeting) });
    }

    async updateRoadmapMeeting(meeting: any): Promise<any> {
      return this.request(`/product-roadmaps/meetings/${meeting.id}`, { method: 'PUT', body: JSON.stringify(meeting) });
    }

    async deleteRoadmapMeeting(id: string): Promise<void> {
      return this.request(`/product-roadmaps/meetings/${id}`, { method: 'DELETE' });
    }


    // Roadmap Attachments
    async uploadRoadmapAttachment(roadmapId: string, formData: FormData): Promise<any> {
      const headers = this.getHeaders();
      delete (headers as Record<string, string>)['Content-Type'];

      const response = await apiFetch(`${API_BASE_URL}/product-roadmaps/${roadmapId}/attachments`, {
        method: 'POST',
        headers,
        body: formData
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Upload failed: ${response.statusText}`);
      }

      return response.json();
    }

    async deleteRoadmapAttachment(attachmentId: string): Promise<void> {
      return this.request(`/product-roadmaps/attachments/${attachmentId}`, { method: 'DELETE' });
    }

    // Roadmap Knowledge URLs
    async createRoadmapKnowledge(roadmapId: string, data: { title: string; url: string }): Promise<any> {
      return this.request(`/product-roadmaps/${roadmapId}/knowledge`, {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async deleteRoadmapKnowledge(knowledgeId: string): Promise<void> {
      return this.request(`/product-roadmaps/knowledge/${knowledgeId}`, { method: 'DELETE' });
    }

    // Release History
    async getReleaseHistory(): Promise<any[]> {
      return this.request('/release-history');
    }

    async getReleaseHistoryById(id: string): Promise<any> {
      return this.request(`/release-history/${id}`);
    }

    async createReleaseHistory(data: any): Promise<any> {
      return this.request('/release-history', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }

    async updateReleaseHistory(id: string, data: any): Promise<any> {
      return this.request(`/release-history/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
    }

    async deleteReleaseHistory(id: string): Promise<void> {
      return this.request(`/release-history/${id}`, { method: 'DELETE' });
    }

    async searchReleaseHistory(searchTerm: string): Promise<any[]> {
      return this.request(`/release-history/search?q=${encodeURIComponent(searchTerm)}`);
    }

    async getReleaseDocuments(releaseId: string): Promise<any[]> {
      return this.request(`/release-history/${releaseId}/documents`);
    }
    async uploadReleaseDocument(releaseId: string, file: File, data: any): Promise<any> {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('name', data.name);
      formData.append('type', data.type);
      if (data.softwareSubtype) formData.append('softwareSubtype', data.softwareSubtype);
      if (data.comments) formData.append('comments', data.comments);
      if (data.confirmedContactIds) formData.append('confirmedContactIds', JSON.stringify(data.confirmedContactIds));
      if (data.confirmedMemberIds) formData.append('confirmedMemberIds', JSON.stringify(data.confirmedMemberIds));

      const headers = this.getHeaders();
      delete (headers as Record<string, string>)['Content-Type'];
      const response = await apiFetch(`${API_BASE_URL}/release-history/${releaseId}/documents/upload`, {
        method: 'POST',
        headers,
        body: formData
      });

      if (!response.ok) {
        let errorMessage = 'Release document upload failed';
        try {
          const rawBody = await response.text();
          if (rawBody) {
            try {
              const parsed = JSON.parse(rawBody);
              errorMessage = parsed?.error || parsed?.message || rawBody;
            } catch {
              errorMessage = rawBody;
            }
          }
        } catch {
          // ignore body parse failures and fall back to default message
        }
        throw new Error(errorMessage);
      }

      return response.json();
    }
  };
}
