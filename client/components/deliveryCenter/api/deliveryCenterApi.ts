import { api } from '@/services/api';
import { getAuthHeaders } from '@/utils/auth';

function buildUrl(endpoint: string, params?: Record<string, any>): string {
  if (!params) return endpoint;
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.append(key, String(value));
    }
  }
  const qs = searchParams.toString();
  return qs ? `${endpoint}?${qs}` : endpoint;
}

// Helper to unwrap standard response format { code: 0, data: ... }
function unwrap<T>(response: any): T {
  if (response && response.code === 0 && 'data' in response) {
    return response.data;
  }
  return response;
}

// Convert snake_case keys to camelCase
function snakeToCamel(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(snakeToCamel);
  if (typeof obj !== 'object') return obj;
  const result: Record<string, any> = {};
  for (const key of Object.keys(obj)) {
    const camelKey = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    result[camelKey] = snakeToCamel(obj[key]);
  }
  return result;
}

// Build URL with product line filter
function buildUrlWithProductLine(endpoint: string, productLineId: string | null, extraParams?: Record<string, any>): string {
  const params: Record<string, any> = extraParams || {};
  if (productLineId) {
    params.product_line_id = productLineId;
  }
  return buildUrl(endpoint, Object.keys(params).length > 0 ? params : undefined);
}

export const deliveryCenterApi = {
  getDashboard: (productLineId: string | null) =>
    api.request(buildUrlWithProductLine('/delivery-center/dashboard', productLineId)).then(unwrap<any>),
  syncStats: (productLineId: string | null) =>
    api.request(buildUrlWithProductLine('/delivery-center/dashboard/sync', productLineId), { method: 'POST' }).then(unwrap<any>),
  getPendingItems: (productLineId: string | null) =>
    api.request(buildUrlWithProductLine('/delivery-center/pending-items', productLineId)).then(unwrap<any>),
  getProjectList: (productLineId: string | null) =>
    api.request(buildUrlWithProductLine('/delivery-center/projects', productLineId)).then(unwrap<any[]>),
  updateDeliveryStage: (projectId: number, stage: string, productLineId: string | null) =>
    api.request(buildUrlWithProductLine(`/delivery-center/projects/${projectId}/stage`, productLineId), { method: 'PUT', body: JSON.stringify({ stage }) }).then(unwrap<any>),
  getLicenses: (projectId?: number, productLineId?: string | null, params?: { customerName?: string; type?: string }) =>
    api.request(buildUrlWithProductLine('/delivery-center/licenses', productLineId || null, { project_id: projectId, customer_name: params?.customerName, type: params?.type }))
      .then(unwrap<any[]>)
      .then((data: any) => {
        const items = Array.isArray(data) ? data : [];
        return items.map((item: any) => snakeToCamel(item));
      }),
  // Licenses - Certificates
  getLicense: (id: string) =>
    api.request(`/delivery-center/licenses/${id}`).then(unwrap<any>),
  createLicense: (data: any, productLineId: string | null) =>
    api.request(buildUrlWithProductLine('/delivery-center/licenses', productLineId), { method: 'POST', body: JSON.stringify(data) }).then(unwrap<any>),
  updateLicense: (id: string, data: any, productLineId: string | null) =>
    api.request(buildUrlWithProductLine(`/delivery-center/licenses/${id}`, productLineId), { method: 'PUT', body: JSON.stringify(data) }).then(unwrap<any>),
  deleteLicense: (id: string, productLineId: string | null) =>
    api.request(buildUrlWithProductLine(`/delivery-center/licenses/${id}`, productLineId), { method: 'DELETE' }).then(unwrap<any>),
  extendLicense: (id: string, valid_until: string, productLineId: string | null) =>
    api.request(buildUrlWithProductLine(`/delivery-center/licenses/${id}/extend`, productLineId), { method: 'POST', body: JSON.stringify({ valid_until }) }).then(unwrap<any>),
  downloadLicense: async (id: string, productLineId: string | null): Promise<{ filename: string; content: string }> => {
    const url = buildUrlWithProductLine(`/delivery-center/licenses/${id}/download`, productLineId);
    const response = await fetch(url, {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    });
    if (!response.ok) {
      throw new Error(`Download failed: ${response.status}`);
    }
    const content = await response.text();
    // Extract filename from Content-Disposition header
    const disposition = response.headers.get('content-disposition') || '';
    const filenameMatch = disposition.match(/filename[^;=\n]*=(?:(\\?['"])(.*?)\1|[^;\n]*)(?:\\s*$|;\\s*)/i);
    const filename = filenameMatch?.[2] || `license-${id}.txt`;
    return { filename, content };
  },
  importLicenseTxt: (content: string, productLineId: string | null) =>
    api.request(buildUrlWithProductLine('/delivery-center/licenses/import-txt', productLineId), { method: 'POST', body: JSON.stringify({ content }) }).then(unwrap<any>),

  // Licenses - Resources
  getLicenseResources: (productLineId: string) =>
    api.request(`/delivery-center/licenses/resources?product_line_id=${productLineId}`).then(unwrap<any[]>),
  getLicenseResourceVersion: (versionId: string, productLineId: string | null) =>
    api.request(buildUrlWithProductLine(`/delivery-center/licenses/resources/${versionId}`, productLineId)).then(unwrap<any>),
  importLicenseResource: (productLineId: string, data: any) =>
    api.request(`/delivery-center/licenses/resources?product_line_id=${productLineId}`, { method: 'POST', body: JSON.stringify(data) }).then(unwrap<any>),

  // Licenses - Presets
  getLicensePresets: (productLineId: string | null) =>
    api.request(buildUrlWithProductLine('/delivery-center/licenses/presets', productLineId)).then(unwrap<any[]>),
  createLicensePreset: (data: any, productLineId: string | null) =>
    api.request(buildUrlWithProductLine('/delivery-center/licenses/presets', productLineId), { method: 'POST', body: JSON.stringify(data) }).then(unwrap<any>),
  updateLicensePreset: (id: string, data: any, productLineId: string | null) =>
    api.request(buildUrlWithProductLine(`/delivery-center/licenses/presets/${id}`, productLineId), { method: 'PUT', body: JSON.stringify(data) }).then(unwrap<any>),
  deleteLicensePreset: (id: string, productLineId: string | null) =>
    api.request(buildUrlWithProductLine(`/delivery-center/licenses/presets/${id}`, productLineId), { method: 'DELETE' }).then(unwrap<any>),
  getAcceptanceRecords: (projectId: number, productLineId: string | null) =>
    api.request(buildUrlWithProductLine(`/delivery-center/projects/${projectId}/acceptance-records`, productLineId)).then(unwrap<any[]>),

  // Resource Types
  getResourceTypes: () =>
    api.request('/delivery-center/resource-types').then(unwrap<any[]>).then((data: any) => {
      const items = Array.isArray(data) ? data : [];
      return items.map((item: any) => snakeToCamel(item));
    }),
  createResourceType: (data: { name: string; description?: string; fields: any[] }) =>
    api.request('/delivery-center/resource-types', { method: 'POST', body: JSON.stringify(data) }).then(unwrap<any>),
  updateResourceType: (id: string, data: { name?: string; description?: string; fields?: any[] }) =>
    api.request(`/delivery-center/resource-types/${id}`, { method: 'PUT', body: JSON.stringify(data) }).then(unwrap<any>),
  deleteResourceType: (id: string) =>
    api.request(`/delivery-center/resource-types/${id}`, { method: 'DELETE' }).then(unwrap<any>),
  createAcceptanceRecord: (data: any, productLineId: string | null) =>
    api.request(buildUrlWithProductLine('/delivery-center/acceptance-records', productLineId), { method: 'POST', body: JSON.stringify(data) }).then(unwrap<any>),
  deleteAcceptanceRecord: (id: number, productLineId: string | null) =>
    api.request(buildUrlWithProductLine(`/delivery-center/acceptance-records/${id}`, productLineId), { method: 'DELETE' }).then(unwrap<any>),
  // Deployment Templates
  getDeploymentTemplates: (productLineId: string | null, params?: { environment?: string; user_range?: string }) =>
    api.request(buildUrlWithProductLine('/delivery-center/deployment-templates', productLineId, params))
      .then(unwrap<any[]>)
      .then((data: any) => {
        const items = Array.isArray(data) ? data : [];
        return items.map((item: any) => snakeToCamel(item));
      }),
  createDeploymentTemplate: (data: any) =>
    api.request('/delivery-center/deployment-templates', { method: 'POST', body: JSON.stringify(data) }).then(unwrap<any>),
  updateDeploymentTemplate: (id: number, data: any) =>
    api.request(`/delivery-center/deployment-templates/${id}`, { method: 'PUT', body: JSON.stringify(data) }).then(unwrap<any>),
  duplicateDeploymentTemplate: (id: number) =>
    api.request(`/delivery-center/deployment-templates/${id}/duplicate`, { method: 'POST' }).then(unwrap<any>),
  deleteDeploymentTemplate: (id: number) =>
    api.request(`/delivery-center/deployment-templates/${id}`, { method: 'DELETE' }).then(unwrap<any>),
  applyCapacityToDeployment: (snapshotId: number, projectId: number, productLineId: string | null) =>
    api.request(buildUrlWithProductLine('/delivery-center/capacity/apply-to-deployment', productLineId, {
      snapshot_id: snapshotId, target_project_id: projectId
    }), { method: 'POST', body: JSON.stringify({ snapshot_id: snapshotId, target_project_id: projectId }) }).then(unwrap<any>),

  // Capacity Evaluation
  getCapacityTemplates: () =>
    api.request('/delivery-center/capacity/templates').then(unwrap<any[]>),
  evaluateCapacity: (templateCode: string, input: { isPoc?: boolean; userCount?: number; choices?: Record<string, string> }) =>
    api.request('/delivery-center/capacity/evaluate', { method: 'POST', body: JSON.stringify({ templateCode, input }) }).then(unwrap<any>),

  // Capacity Admin - Templates (admin API returns { templates: rows } format)
  getCapacityAdminTemplates: () =>
    api.request('/capacity-assessment/admin/templates').then((res: any) => res?.templates || []),
  getCapacityAdminTemplate: (id: string) =>
    api.request(`/capacity-assessment/admin/templates/${id}`),
  createCapacityAdminTemplate: (data: any) =>
    api.request('/capacity-assessment/admin/templates', { method: 'POST', body: JSON.stringify(data) }),
  updateCapacityAdminTemplate: (id: string, data: any) =>
    api.request(`/capacity-assessment/admin/templates/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCapacityAdminTemplate: (id: string) =>
    api.request(`/capacity-assessment/admin/templates/${id}`, { method: 'DELETE' }),

  // Capacity Admin - Condition Branches (admin API returns { items: rows } format)
  getCapacityAdminBranches: () =>
    api.request('/capacity-assessment/admin/condition-branches').then((res: any) => res?.items || []),
  createCapacityAdminBranch: (data: any) =>
    api.request('/capacity-assessment/admin/condition-branches', { method: 'POST', body: JSON.stringify(data) }),
  updateCapacityAdminBranch: (id: string, data: any) =>
    api.request(`/capacity-assessment/admin/condition-branches/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCapacityAdminBranch: (id: string) =>
    api.request(`/capacity-assessment/admin/condition-branches/${id}`, { method: 'DELETE' }),

  // Delivery Phase Checklist Templates (tenant-scoped, uses any projectId for routing)
  getDeliveryPhaseChecklistTemplates: (projectId: string) =>
    api.request(`/projects/${projectId}/delivery-phase/checklist-templates`).then(unwrap<any[]>),
  createDeliveryPhaseChecklistTemplate: (projectId: string, payload: any) =>
    api.request(`/projects/${projectId}/delivery-phase/checklist-templates`, { method: 'POST', body: JSON.stringify(payload) }).then(unwrap<any>),
  updateDeliveryPhaseChecklistTemplate: (projectId: string, templateId: number, payload: any) =>
    api.request(`/projects/${projectId}/delivery-phase/checklist-templates/${templateId}`, { method: 'PUT', body: JSON.stringify(payload) }).then(unwrap<any>),
  deleteDeliveryPhaseChecklistTemplate: (projectId: string, templateId: number) =>
    api.request(`/projects/${projectId}/delivery-phase/checklist-templates/${templateId}`, { method: 'DELETE' }).then(unwrap<any>),
};
