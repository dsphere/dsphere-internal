import { request } from './adminClient';
import type {
  InvoiceRequestItem,
  ImpersonationIssueResult,
  ImpersonationRedeemResult,
  PlanCreatePayload,
  PlanUpdatePayload,
  PlatformStats,
  PlatformTenantWalletBalanceListResponse,
  TenantCreateResult,
  TenantDeletePayload,
  TenantDeleteResult,
  TenantDetail,
  TenantMember,
  TenantCreatePayload,
  TenantListResponse,
  TenantPlan,
  PlanDisplayFeature,
  TenantUpdatePayload,
  ClientNavCatalogItem,
  PlanMenuPolicyPayload,
  PlatformOssBucketAdminRow,
  PlatformAiModelAdminRow,
  PlatformBillingFormulaConfig,
  PlatformNotificationMailSettings,
  PlatformAlipaySettings,
  PlatformAlipayAccount
} from '../types';

export const platformAdminService = {
  getStats() {
    return request<PlatformStats>('/platform-admin/stats');
  },

  getTenants(params?: {
    page?: number;
    pageSize?: number;
    search?: string;
  }) {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.pageSize) query.set('pageSize', String(params.pageSize));
    if (params?.search) query.set('search', params.search);
    const qs = query.toString();
    return request<TenantListResponse>(`/platform-admin/tenants${qs ? `?${qs}` : ''}`);
  },

  getTenant(tenantId: string) {
    return request<TenantDetail>(`/platform-admin/tenants/${encodeURIComponent(tenantId)}`);
  },

  getTenantMembers(tenantId: string) {
    return request<TenantMember[]>(`/platform-admin/tenants/${encodeURIComponent(tenantId)}/members`);
  },

  getWalletBalances(params?: {
    page?: number;
    pageSize?: number;
    search?: string;
  }) {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.pageSize) query.set('pageSize', String(params.pageSize));
    if (params?.search) query.set('search', params.search);
    const qs = query.toString();
    return request<PlatformTenantWalletBalanceListResponse>(`/platform-admin/wallet-balances${qs ? `?${qs}` : ''}`);
  },

  createTenant(payload: TenantCreatePayload) {
    return request<TenantCreateResult>(
      '/platform-admin/tenants',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    );
  },

  updateTenant(tenantId: string, payload: TenantUpdatePayload) {
    return request<{ ok: true }>(`/platform-admin/tenants/${encodeURIComponent(tenantId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  deleteTenant(tenantId: string, payload: TenantDeletePayload | undefined, actionCode: string) {
    return request<TenantDeleteResult>(`/platform-admin/tenants/${encodeURIComponent(tenantId)}`, {
      method: 'DELETE',
      body: JSON.stringify(payload || {}),
      headers: { 'X-OP-Action-Code': actionCode }
    });
  },

  impersonateTenant(tenantId: string, userId?: string) {
    return request<ImpersonationIssueResult>(
      `/platform-admin/tenants/${encodeURIComponent(tenantId)}/impersonate`,
      {
        method: 'POST',
        body: JSON.stringify({ userId })
      }
    );
  },

  redeemImpersonationToken(token: string) {
    return request<ImpersonationRedeemResult>('/platform-admin/impersonate/redeem', {
      method: 'POST',
      body: JSON.stringify({ token })
    });
  },

  getPlans() {
    return request<TenantPlan[]>('/platform-admin/plans');
  },

  createPlan(payload: PlanCreatePayload) {
    return request<{ id: number; name: string }>('/platform-admin/plans', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  updatePlan(planId: number, payload: PlanUpdatePayload) {
    return request<{ ok: true }>(`/platform-admin/plans/${planId}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  updatePlanFeatures(planId: number, payload: { displayFeatures: PlanDisplayFeature[] }) {
    return request<{ ok: true }>(`/platform-admin/plans/${planId}/features`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  getClientNavCatalog() {
    return request<{ keys: ClientNavCatalogItem[] }>('/platform-admin/client-nav-catalog');
  },

  updatePlanMenuPolicy(planId: number, payload: PlanMenuPolicyPayload) {
    return request<{ ok: true }>(`/platform-admin/plans/${planId}/menu-policy`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  getInvoiceRequests() {
    return request<InvoiceRequestItem[]>('/platform-admin/invoices');
  },

  updateInvoiceRequestStatus(
    invoiceId: number,
    payload: { status: 'approved' | 'issued' | 'rejected' | 'void'; rejectedReason?: string; handledBy?: string }
  ) {
    return request<{ ok: true }>(`/platform-admin/invoices/${invoiceId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },

  uploadInvoiceFile(invoiceId: number, file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ ok: true }>(`/platform-admin/invoices/${invoiceId}/upload`, {
      method: 'POST',
      body: formData
    });
  },

  listOssBuckets() {
    return request<PlatformOssBucketAdminRow[]>('/platform-admin/oss-buckets');
  },

  /** Single bucket with decrypted Access Key Id / Secret (for drawer edit). */
  getOssBucket(id: number) {
    return request<PlatformOssBucketAdminRow>(`/platform-admin/oss-buckets/${id}`);
  },

  createOssBucket(body: Record<string, unknown>) {
    return request<PlatformOssBucketAdminRow>('/platform-admin/oss-buckets', {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  updateOssBucket(id: number, body: Record<string, unknown>) {
    return request<PlatformOssBucketAdminRow>(`/platform-admin/oss-buckets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  },

  setOssBucketEnabled(id: number, isEnabled: boolean) {
    return request<PlatformOssBucketAdminRow>(`/platform-admin/oss-buckets/${id}/enabled`, {
      method: 'PATCH',
      body: JSON.stringify({ is_enabled: isEnabled })
    });
  },

  listAiModelConfigs() {
    return request<PlatformAiModelAdminRow[]>('/platform-admin/ai-model-configs');
  },

  getAiModelConfig(id: number) {
    return request<PlatformAiModelAdminRow>(`/platform-admin/ai-model-configs/${id}`);
  },

  createAiModelConfig(body: Record<string, unknown>) {
    return request<PlatformAiModelAdminRow>('/platform-admin/ai-model-configs', {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  updateAiModelConfig(id: number, body: Record<string, unknown>) {
    return request<PlatformAiModelAdminRow>(`/platform-admin/ai-model-configs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  },

  setAiModelConfigEnabled(id: number, isEnabled: boolean) {
    return request<PlatformAiModelAdminRow>(`/platform-admin/ai-model-configs/${id}/enabled`, {
      method: 'PATCH',
      body: JSON.stringify({ is_enabled: isEnabled })
    });
  },

  getBillingFormulaConfig() {
    return request<PlatformBillingFormulaConfig>('/platform-admin/billing-formula-config');
  },

  updateBillingFormulaConfig(body: PlatformBillingFormulaConfig) {
    return request<PlatformBillingFormulaConfig>('/platform-admin/billing-formula-config', {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  },

  getAlipaySettings() {
    return request<PlatformAlipaySettings>('/platform-admin/alipay-settings');
  },

  getNotificationMailSettings() {
    return request<PlatformNotificationMailSettings>('/platform-admin/notification-mail-settings');
  },

  updateNotificationMailSettings(body: PlatformNotificationMailSettings) {
    return request<PlatformNotificationMailSettings>('/platform-admin/notification-mail-settings', {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  },

  getSystemTimezone() {
    return request<{ timezone: string; supported: Array<{ value: string; label: string; offset: string }> }>(
      '/platform-admin/system-timezone'
    );
  },

  updateSystemTimezone(timezone: string) {
    return request<{ timezone: string; supported: Array<{ value: string; label: string; offset: string }> }>(
      '/platform-admin/system-timezone',
      {
        method: 'PUT',
        body: JSON.stringify({ timezone })
      }
    );
  },

  updateAlipaySettings(body: { accounts: PlatformAlipayAccount[] }) {
    return request<PlatformAlipaySettings>('/platform-admin/alipay-settings', {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  },

  sendActionConfirmation(
    body:
      | { action: 'delete'; targetType: 'tenant' | 'op_user'; targetId: string }
      | { action: 'plan_write'; planId: number }
  ) {
    return request<{ ok: true }>('/platform-admin/confirmations/action/send', {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  getAuditLogs(params?: { page?: number; pageSize?: number; opUserId?: string; source?: string }) {
    const q = new URLSearchParams();
    if (params?.page) q.set('page', String(params.page));
    if (params?.pageSize) q.set('pageSize', String(params.pageSize));
    if (params?.opUserId) q.set('opUserId', params.opUserId);
    if (params?.source) q.set('source', params.source);
    const s = q.toString();
    return request<import('../types').PlatformAuditListResponse>(`/platform-admin/audit-logs${s ? `?${s}` : ''}`);
  },

  postAuditActivity(body: { pageKey: string; tenantId?: string; tab?: string }) {
    return request<{ ok: true }>('/platform-admin/audit/activity', {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  /**
   * Detect model capability limits by running actual API calls.
   * Requires platform admin credentials.
   */
  detectModelCapabilities(body: {
    provider: string;
    modelName: string;
    apiKey?: string;
    baseUrl?: string;
  }) {
    return request<{
      code: 0;
      data: {
        provider: string;
        modelName: string;
        maxInput: number | null;
        maxOutput: number | null;
        maxThinking: number | null;
        rpm: number | null;
        tpm: number | null;
        error?: string;
      };
    }>('/platform-admin/model-capabilities/detect', {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  /**
   * Save detected model capability limits to the model_capabilities table.
   */
  saveModelCapabilities(body: {
    provider: string;
    model_name: string;
    context_window_tokens?: number | null;
    max_input_tokens?: number | null;
    max_output_tokens?: number | null;
    max_thinking_tokens?: number | null;
    tpm?: number | null;
    rpm?: number | null;
  }) {
    return request<{ code: 0; message: string }>('/platform-admin/model-capabilities', {
      method: 'POST',
      body: JSON.stringify(body)
    });
  },

  /**
   * Get model capability limits for a specific provider and model.
   */
  async getModelCapabilities(provider: string, modelName: string) {
    const response = await request<{
      code: 0;
      data: Array<{
        provider: string;
        model_name: string;
        context_window_tokens: number | null;
        max_input_tokens: number | null;
        max_output_tokens: number | null;
        max_thinking_tokens: number | null;
        tpm: number | null;
        rpm: number | null;
      }>;
    }>(`/platform-admin/model-capabilities/${encodeURIComponent(provider)}`);
    if (response.code === 0 && Array.isArray(response.data)) {
      const found = response.data.find(
        (item) => item.model_name.toLowerCase() === modelName.toLowerCase()
      );
      return { code: 0, data: found || null };
    }
    return { code: response.code || 1, data: null };
  }
};
