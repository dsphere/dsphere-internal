 
import {
  Customer,
  Order,
  SalesMember,
  Quote,
  ProductFeature
} from '../../../../types';
import type {
  CrewDutyItem,
  ErrorReportDetail,
  ErrorReportListItem,
  ProdIssueAutomationSettings,
  ProdIssueSkillItem,
  QuotationDeliveryMode,
  QuotationDeliveryModeBody,
  QuotationFunctionItem,
  QuotationFunctionItemBody
} from '../apiClientTypes.js';
export function mixinCrewQuotation<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Crew Duty (Scheduling)
    async getCrewDuty(startDate: string, endDate: string): Promise<{ items: CrewDutyItem[] }> {
      return this.request(`/crew-duty?startDate=${startDate}&endDate=${endDate}`);
    }

    async createCrewDuty(payload: { date: string; memberId: number; type: 'duty' | 'day_off' }): Promise<CrewDutyItem> {
      return this.request('/crew-duty', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    async deleteCrewDuty(id: number): Promise<void> {
      return this.request(`/crew-duty/${id}`, { method: 'DELETE' });
    }

    async batchCreateCrewDuty(payload: {
      memberIds: number[];
      startDate: string;
      endDate: string;
      type: 'duty' | 'day_off';
    }): Promise<{ created: CrewDutyItem[]; skippedDates: string[] }> {
      return this.request('/crew-duty/batch', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    // Quotation config (delivery modes, function items, resource versions)
    async getQuotationDeliveryModes(params?: { is_active?: boolean }): Promise<Array<{ id: number; code: string; name: string; sort_order: number; is_active: boolean; remark: string | null }>> {
      const q = params?.is_active !== undefined ? `?is_active=${params.is_active ? '1' : '0'}` : '';
      return this.request(`/quotation-config/delivery-modes${q}`);
    }

    async createQuotationDeliveryMode(body: QuotationDeliveryModeBody): Promise<QuotationDeliveryMode> {
      return this.request('/quotation-config/delivery-modes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async updateQuotationDeliveryMode(id: number, body: Partial<QuotationDeliveryModeBody>): Promise<QuotationDeliveryMode> {
      return this.request(`/quotation-config/delivery-modes/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async deleteQuotationDeliveryMode(id: number): Promise<{ message?: string }> {
      return this.request(`/quotation-config/delivery-modes/${id}`, { method: 'DELETE' });
    }

    async getQuotationFunctionItems(deliveryModeId: number, productLineId?: string): Promise<QuotationFunctionItem[]> {
      const q = productLineId ? `?productLineId=${encodeURIComponent(productLineId)}` : '';
      return this.request(`/quotation-config/delivery-modes/${deliveryModeId}/function-items${q}`);
    }

    /** Function items for a product line (for requirement "involved features" picker). */
    async getQuotationFunctionItemsByProductLine(productLineId: string): Promise<Array<{ id: number; product_line_id: string; feature_name: string; page_menu: string; description?: string | null }>> {
      return this.request(`/quotation-config/function-items-by-product-line/${encodeURIComponent(productLineId)}`);
    }

    async createQuotationFunctionItem(deliveryModeId: number, body: QuotationFunctionItemBody): Promise<QuotationFunctionItem> {
      return this.request(`/quotation-config/delivery-modes/${deliveryModeId}/function-items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async updateQuotationFunctionItem(id: number, body: Partial<QuotationFunctionItemBody>): Promise<QuotationFunctionItem> {
      return this.request(`/quotation-config/function-items/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async deleteQuotationFunctionItem(id: number): Promise<void> {
      return this.request(`/quotation-config/function-items/${id}`, { method: 'DELETE' });
    }

    async getQuotationResourceVersions(): Promise<Array<{ id: string; version: string; description: string | null; created_at: string | null }>> {
      return this.request('/quotation-config/resource-versions');
    }

    /** Resource versions for a product line (product line detail tab). */
    async getProductLineResourceVersions(
      productLineId: string,
      options?: { iterationId?: string },
    ): Promise<
      Array<{
        id: string;
        version: string;
        description: string | null;
        created_at: string | null;
        created_by?: string | null;
        iteration_id?: string | null;
        is_active?: boolean;
        synced_to_baseline?: boolean | null;
      }>
    > {
      const params = new URLSearchParams();
      if (options?.iterationId) params.set('iterationId', options.iterationId);
      const qs = params.toString();
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/resource-versions${qs ? `?${qs}` : ''}`);
    }

    async activateProductLineResourceVersion(
      productLineId: string,
      versionId: string,
    ): Promise<{ id: string; is_active: boolean }> {
      return this.request(
        `/product-lines/${encodeURIComponent(productLineId)}/resource-versions/${encodeURIComponent(versionId)}/activate`,
        { method: 'PUT' },
      );
    }

    async importProductLineResourceVersion(productLineId: string, body: { version: string; description?: string; menu_json?: unknown; strategy_json?: unknown; feature_json?: unknown; all_feature_json?: unknown; feature_group_json?: unknown; iteration_id?: string }): Promise<{ id: string; version: string }> {
      return this.request(`/product-lines/${encodeURIComponent(productLineId)}/resource-versions/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async getQuotationResourceVersionResources(versionId: string, params?: { type?: 'menu' | 'strategy' | 'feature' }): Promise<{ menus?: unknown; strategies?: unknown; features?: unknown }> {
      const q = params?.type ? `?type=${params.type}` : '';
      return this.request(`/quotation-config/resource-versions/${encodeURIComponent(versionId)}/resources${q}`);
    }

    /** 容量评估 — POST /api/capacity-assessment/evaluate */
    async capacityAssessmentEvaluate(body: {
      templateCode?: string;
      templateId?: string;
      input: { isPoc?: boolean; userCount?: number; choices?: Record<string, string> };
    }): Promise<{
      configVersion: number;
      resultVersion: number;
      groups: Array<{ id: string; title: string; rows: Array<Record<string, unknown>> }>;
      meta: Record<string, unknown>;
    }> {
      return this.request('/capacity-assessment/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async getCapacityAssessmentTemplates(): Promise<{
      templates: Array<{
        id: string;
        code: string;
        name: string;
        description: string | null;
        is_default: boolean;
        is_enabled: boolean;
        updated_at: string | null;
      }>;
      /** Max template `updated_at` ms among enabled templates; aligns with `X-Capacity-Config-Version` response header. */
      configVersion: number;
    }> {
      return this.request('/capacity-assessment/templates');
    }

    async getCapacityAssessmentTemplate(id: string): Promise<{
      id: string;
      code: string;
      name: string;
      description: string | null;
      condition_order: unknown;
      is_default: boolean;
      is_enabled: boolean;
      /** Same semantics as evaluate `configVersion` for this row. */
      configVersion: number;
      /** Enabled branches referenced by `condition_order`, in template order (for evaluate `choices`). */
      conditionBranches: Array<{
        code: string;
        name: string;
        options: Array<{ key: string; label?: string; description?: string }>;
        is_required: boolean;
        default_option_key: string | null;
      }>;
    }> {
      return this.request(`/capacity-assessment/templates/${encodeURIComponent(id)}`);
    }

    /** GET /api/capacity-assessment/saved-snapshots */
    async listCapacityAssessmentSavedSnapshots(params?: {
      page?: number;
      pageSize?: number;
      customerId?: string;
    }): Promise<{
      total: number;
      page: number;
      pageSize: number;
      items: Array<Record<string, unknown>>;
    }> {
      const q = new URLSearchParams();
      if (params?.page != null) q.set('page', String(params.page));
      if (params?.pageSize != null) q.set('pageSize', String(params.pageSize));
      if (params?.customerId != null && params.customerId !== '') q.set('customerId', String(params.customerId));
      const qs = q.toString();
      return this.request(`/capacity-assessment/saved-snapshots${qs ? `?${qs}` : ''}`);
    }

    /** GET /api/capacity-assessment/saved-snapshots/:id */
    async getCapacityAssessmentSavedSnapshot(id: string): Promise<Record<string, unknown>> {
      return this.request(`/capacity-assessment/saved-snapshots/${encodeURIComponent(id)}`);
    }

    /** POST /api/capacity-assessment/saved-snapshots */
    async postCapacityAssessmentSavedSnapshot(body: {
      customerId: number;
      remark: string;
      templateCode: string;
      input: { isPoc?: boolean; userCount?: number; choices?: Record<string, string> };
    }): Promise<Record<string, unknown>> {
      return this.request('/capacity-assessment/saved-snapshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    /** PATCH /api/capacity-assessment/saved-snapshots/:id */
    async patchCapacityAssessmentSavedSnapshot(
      id: string,
      body: {
        remark?: string;
        customerId?: number;
        reevaluate?: boolean;
        templateCode?: string;
        input?: { isPoc?: boolean; userCount?: number; choices?: Record<string, string> };
      },
    ): Promise<Record<string, unknown>> {
      return this.request(`/capacity-assessment/saved-snapshots/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    /** DELETE /api/capacity-assessment/saved-snapshots/:id — body: { code } (email OTP for current user). */
    async deleteCapacityAssessmentSavedSnapshot(id: string, body: { code: string }): Promise<void> {
      await this.request(`/capacity-assessment/saved-snapshots/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    /** CAPACITY_RULES or SETTINGS — GET /api/capacity-assessment/admin/versions */
    async getCapacityAssessmentAdminVersions(params?: { page?: number; pageSize?: number }): Promise<{
      total: number;
      page: number;
      pageSize: number;
      versions: Array<Record<string, unknown>>;
    }> {
      const q = new URLSearchParams();
      if (params?.page != null) q.set('page', String(params.page));
      if (params?.pageSize != null) q.set('pageSize', String(params.pageSize));
      const qs = q.toString();
      return this.request(`/capacity-assessment/admin/versions${qs ? `?${qs}` : ''}`);
    }

    /** CAPACITY_RULES or SETTINGS — POST /api/capacity-assessment/admin/versions/publish */
    async postCapacityAssessmentAdminPublish(body: { summary?: string }): Promise<Record<string, unknown>> {
      return this.request('/capacity-assessment/admin/versions/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
    }

    /** CAPACITY_RULES or SETTINGS — POST /api/capacity-assessment/admin/versions/:id/rollback */
    async postCapacityAssessmentAdminRollback(versionId: string): Promise<Record<string, unknown>> {
      return this.request(`/capacity-assessment/admin/versions/${encodeURIComponent(versionId)}/rollback`, {
        method: 'POST',
      });
    }

    /** CAPACITY_RULES or SETTINGS — GET /api/capacity-assessment/admin/readiness */
    async getCapacityAssessmentAdminReadiness(): Promise<{
      resource_specs: number;
      app_services: number;
      component_types: number;
      condition_branches: number;
      calculation_rules: number;
      evaluation_templates: number;
    }> {
      return this.request('/capacity-assessment/admin/readiness');
    }

    /** CAPACITY_RULES or SETTINGS — GET /api/capacity-assessment/admin/config-export */
    async getCapacityAssessmentAdminConfigExport(): Promise<Record<string, unknown>> {
      return this.request('/capacity-assessment/admin/config-export');
    }

    /** CAPACITY_RULES or SETTINGS — POST /api/capacity-assessment/admin/config-import */
    async postCapacityAssessmentAdminConfigImport(body: Record<string, unknown>): Promise<Record<string, unknown>> {
      return this.request('/capacity-assessment/admin/config-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    /** CAPACITY_RULES or SETTINGS — same engine as POST /evaluate; admin preview (`/admin/evaluate-preview`). */
    async postCapacityAssessmentAdminEvaluatePreview(body: {
      templateCode?: string;
      templateId?: string;
      input: { isPoc?: boolean; userCount?: number; choices?: Record<string, string> };
    }): Promise<Record<string, unknown>> {
      return this.request('/capacity-assessment/admin/evaluate-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    /** CAPACITY_RULES or SETTINGS — POST /api/capacity-assessment/admin/duplicate */
    async postCapacityAssessmentAdminDuplicate(body: {
      entity:
        | 'resource-specs'
        | 'app-services'
        | 'component-types'
        | 'condition-branches'
        | 'calculation-rules'
        | 'templates';
      id: string;
    }): Promise<Record<string, unknown>> {
      return this.request('/capacity-assessment/admin/duplicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    /** CAPACITY_RULES or SETTINGS — list CRUD collections under /admin/:entity */
    async getCapacityAssessmentAdminCollection(
      entity:
        | 'resource-specs'
        | 'app-services'
        | 'component-types'
        | 'condition-branches'
        | 'calculation-rules'
    ): Promise<{ items: Array<Record<string, unknown>> }> {
      return this.request(`/capacity-assessment/admin/${entity}`);
    }

    async getCapacityAssessmentAdminTemplatesFull(): Promise<{ templates: Array<Record<string, unknown>> }> {
      return this.request('/capacity-assessment/admin/templates');
    }

    async postCapacityAssessmentAdminRecord(
      entity:
        | 'resource-specs'
        | 'app-services'
        | 'component-types'
        | 'condition-branches'
        | 'calculation-rules'
        | 'templates',
      body: Record<string, unknown>
    ): Promise<Record<string, unknown>> {
      return this.request(`/capacity-assessment/admin/${entity}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async putCapacityAssessmentAdminRecord(
      entity:
        | 'resource-specs'
        | 'app-services'
        | 'component-types'
        | 'condition-branches'
        | 'calculation-rules'
        | 'templates',
      id: string,
      body: Record<string, unknown>
    ): Promise<Record<string, unknown>> {
      return this.request(`/capacity-assessment/admin/${entity}/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async deleteCapacityAssessmentAdminRecord(
      entity:
        | 'resource-specs'
        | 'app-services'
        | 'component-types'
        | 'condition-branches'
        | 'calculation-rules'
        | 'templates',
      id: string
    ): Promise<void> {
      await this.request(`/capacity-assessment/admin/${entity}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  };
}
