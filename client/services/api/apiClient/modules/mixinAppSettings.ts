import {
  ProductFeature,
  VibeCodingRuleConfig,
  AgenticWorkspace,
  AgenticWorkspaceDetail,
  AgenticWorkspaceTask,
  AgenticWorkspaceExecution,
} from '../../../../types';
import {
  AiChatSession,
  AiChatHistoryMessage,
  AiChatTerminateResponse,
} from '../apiClientTypes';
import { API_BASE_URL, apiFetch, delay } from '../../apiFetch.js';

const sanitizeAiConfigRows = (rows: unknown[]): any[] => {
  if (!Array.isArray(rows)) return [];
  return rows.map((entry) => {
    const row = entry && typeof entry === 'object' ? { ...(entry as Record<string, unknown>) } : {};
    // Never expose key material in client payloads.
    delete (row as Record<string, unknown>).api_key;
    delete (row as Record<string, unknown>).api_key_ciphertext;
    if (String((row as Record<string, unknown>)._aiSource || '').toLowerCase() === 'platform') {
      (row as Record<string, unknown>).apiKey = '';
    } else if (typeof (row as Record<string, unknown>).apiKey !== 'string') {
      (row as Record<string, unknown>).apiKey = '';
    }
    return row;
  });
};

export function mixinAppSettings<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Settings
    async getSettings(): Promise<any> {
      return this.request('/settings');
    }

    async saveSettings(settings: any): Promise<any> {
      return this.request('/settings', { method: 'POST', body: JSON.stringify(settings) });
    }

    async getAiConfigs(): Promise<any[]> {
      try {
        const rows = await this.request('/ai-config');
        return sanitizeAiConfigRows(rows);
      } catch (e: any) {
        if (e?.status === 403) {
          const rows = await this.request('/ai/model-directory');
          return sanitizeAiConfigRows(rows);
        }
        throw e;
      }
    }

    async getSelectableAiModels(agent: 'claude_code' | 'cursor'): Promise<{
      agent: string;
      required_dialect: string;
      items: Array<{
        id: string;
        provider: string;
        model_name: string;
        is_active: boolean;
        endpoints: Array<{ dialect: string; base_url: string; is_default?: boolean }>;
        compatible: boolean;
        incompatible_reason: string | null;
      }>;
    }> {
      return this.request(`/ai-config/selectable?agent=${encodeURIComponent(agent)}`);
    }

    async saveAiConfig(config: any): Promise<any> {
      return this.request('/ai-config', { method: 'POST', body: JSON.stringify(config) });
    }

    async testAiConfigConnectivity(payload: {
      provider?: string;
      modelName?: string;
      baseUrl?: string;
      apiKey?: string;
    }): Promise<{ success: boolean; message: string; statusCode?: number }> {
      return this.request('/ai-config/test-connectivity', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    async setActiveAiConfig(provider: string, isActive: boolean, modelName?: string): Promise<any> {
      return this.request('/ai-config/active', { method: 'POST', body: JSON.stringify({ provider, modelName, isActive }) });
    }

    async deleteAiConfig(provider: string, modelName?: string): Promise<any> {
      const modelQuery = modelName ? `?modelName=${encodeURIComponent(modelName)}` : '';
      return this.request(`/ai-config/${encodeURIComponent(provider)}${modelQuery}`, { method: 'DELETE' });
    }

    async getModuleAssignments(): Promise<{ assignments: Record<string, string | null>; resolution: Record<string, 'assigned' | 'default' | 'unavailable'> }> {
      return this.request('/ai-config/module-assignments');
    }

    async putModuleAssignments(assignments: Record<string, string | null>): Promise<void> {
      const body: Record<string, string> = {};
      Object.entries(assignments).forEach(([k, v]) => {
        body[k] = v ?? '';
      });
      await this.request('/ai-config/module-assignments', { method: 'PUT', body: JSON.stringify(body) });
    }

    async getAssistantComponentAccess(): Promise<{
      catalog: Array<{ componentKey: string; name: string; description: string }>;
      entries: Array<{ componentKey: string; name: string; description: string; canRead: boolean; canUpdate: boolean }>;
    }> {
      return this.request('/ai-config/assistant-component-access');
    }

    async putAssistantComponentAccess(entries: Array<{ componentKey: string; canRead: boolean; canUpdate: boolean }>): Promise<{
      success: boolean;
      entries: Array<{ componentKey: string; name: string; description: string; canRead: boolean; canUpdate: boolean }>;
    }> {
      return this.request('/ai-config/assistant-component-access', {
        method: 'PUT',
        body: JSON.stringify({ entries: Array.isArray(entries) ? entries : [] }),
      });
    }

    async getActiveAiModel(): Promise<any> {
      return this.request('/ai/active');
    }

    async getSystemSettings(): Promise<Record<string, string>> {
      return this.request('/settings');
    }

    /** Code agents (Technical Center → Vibe Coding); server returns `{ agents: [...] }`. */
    async listVibeCodeAgents(): Promise<unknown[]> {
      const res = await this.request('/dspherecli/vibe-code-agents');
      const agents = (res as { agents?: unknown[] })?.agents;
      return Array.isArray(agents) ? agents : [];
    }

    async saveVibeCodeAgent(body: Record<string, unknown>): Promise<unknown> {
      return this.request('/dspherecli/vibe-code-agents', { method: 'POST', body: JSON.stringify(body) });
    }

    async deleteVibeCodeAgent(id: string): Promise<unknown> {
      return this.request(`/dspherecli/vibe-code-agents/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }

    async testVibeCodeAgentConnection(id: string): Promise<{
      ok: boolean;
      clientRequestId: string;
      agentId: string;
      job: { id: string; status: string };
    }> {
      return this.request(`/dspherecli/vibe-code-agents/${encodeURIComponent(id)}/test-connection`, { method: 'POST' });
    }

    async requestVibeCodeAgentsSyncNow(): Promise<{
      ok: boolean;
      clientRequestId: string;
      job: { id: string; status: string };
    }> {
      return this.request('/dspherecli/vibe-code-agents/sync-now', { method: 'POST' });
    }

    async getTechnicalVibeCodingRules(): Promise<VibeCodingRuleConfig[]> {
      const config = await this.request('/dspherecli/vibe-coding-rules');
      const rules = config?.rules;
      const creatorFallback = String(config?.userId || '').trim();
      if (!Array.isArray(rules)) return [];
      return rules.map((rule: VibeCodingRuleConfig) => ({
        ...rule,
        createdBy: String(rule?.createdBy || creatorFallback || '').trim() || undefined,
      }));
    }

    async saveTechnicalVibeCodingRules(rules: VibeCodingRuleConfig[]): Promise<void> {
      await this.request('/dspherecli/vibe-coding-rules', {
        method: 'PUT',
        body: JSON.stringify({ rules: Array.isArray(rules) ? rules : [] }),
      });
    }

    /** Global rule packs (Technical → Vibe Coding → Rules tab); server returns `{ rules: [...] }`. */
    async listVibeCodingGlobalRules(): Promise<VibeCodingRuleConfig[]> {
      const res = await this.request('/dspherecli/vibe-coding-global-rules');
      const rules = (res as { rules?: VibeCodingRuleConfig[] })?.rules;
      return Array.isArray(rules) ? rules : [];
    }

    async createVibeCodingGlobalRule(body: Record<string, unknown>): Promise<VibeCodingRuleConfig> {
      return this.request('/dspherecli/vibe-coding-global-rules', {
        method: 'POST',
        body: JSON.stringify(body),
      }) as Promise<VibeCodingRuleConfig>;
    }

    async updateVibeCodingGlobalRule(ruleId: string, body: Record<string, unknown>): Promise<VibeCodingRuleConfig> {
      return this.request(`/dspherecli/vibe-coding-global-rules/${encodeURIComponent(ruleId)}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }) as Promise<VibeCodingRuleConfig>;
    }

    async deleteVibeCodingGlobalRule(ruleId: string): Promise<{ deleted?: boolean }> {
      return this.request(`/dspherecli/vibe-coding-global-rules/${encodeURIComponent(ruleId)}`, {
        method: 'DELETE',
      });
    }

    async updateSystemSetting(key: string, value: string): Promise<any> {
      // Backend expects settings as an object: { key: value }
      return this.request('/settings', { method: 'POST', body: JSON.stringify({ [key]: value }) });
    }

    async getChatSessions(): Promise<AiChatSession[]> {
      return this.request('/ai/sessions');
    }

    async getWalletSummary(): Promise<any> {
      return this.request('/wallet/summary');
    }

    async getWalletTransactions(limit = 20): Promise<{ rows: any[] }> {
      return this.request(`/wallet/transactions?limit=${encodeURIComponent(String(limit))}`);
    }

    async getWalletAiUsage(page = 1, pageSize = 20): Promise<{ rows: any[]; total: number; page: number; pageSize: number }> {
      return this.request(`/wallet/ai-usage?page=${encodeURIComponent(String(page))}&pageSize=${encodeURIComponent(String(pageSize))}`);
    }

    async createMockWalletTopup(amountCny: number): Promise<any> {
      return this.request('/wallet/topups/mock', {
        method: 'POST',
        body: JSON.stringify({ amountCny }),
      });
    }

    async getChatHistory(sessionId: string): Promise<AiChatHistoryMessage[]> {
      return this.request(`/ai/history?session_id=${encodeURIComponent(sessionId)}`);
    }

    async terminateAiChatSession(sessionId: string): Promise<AiChatTerminateResponse> {
      return this.request(`/ai/sessions/${encodeURIComponent(sessionId)}/terminate`, {
        method: 'POST',
      });
    }

    async sendAiChat(
      provider: string,
      messages: any[],
      sessionId?: string,
      pageContext?: string,
      modelName?: string,
      attachmentIds?: number[],
      requestOptions?: { signal?: AbortSignal }
    ): Promise<any> {
      return this.request('/ai/chat', {
        method: 'POST',
        signal: requestOptions?.signal,
        body: JSON.stringify({
          provider,
          modelName,
          messages,
          sessionId,
          pageContext,
          attachmentIds: Array.isArray(attachmentIds) ? attachmentIds : [],
        }),
      });
    }

    async sendAiChatStream(
      provider: string,
      messages: any[],
      sessionId?: string,
      pageContext?: string,
      modelName?: string,
      attachmentIds?: number[],
      handlers?: {
        onToolProgress?: (evt: {
          text?: string;
          phase?: string;
          toolName?: string;
          round?: number;
          ok?: boolean;
        }) => void;
      },
      requestOptions?: { signal?: AbortSignal }
    ): Promise<any> {
      const response = await fetch(`${API_BASE_URL}/ai/chat`, {
        method: 'POST',
        credentials: 'include',
        signal: requestOptions?.signal,
        headers: {
          ...this.getHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          provider,
          modelName,
          messages,
          sessionId,
          pageContext,
          attachmentIds: Array.isArray(attachmentIds) ? attachmentIds : [],
          stream: true,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const message =
          typeof errorData?.error === 'string' && errorData.error.trim()
            ? errorData.error.trim()
            : `API Error: ${response.statusText}`;
        const error: any = new Error(message);
        error.status = response.status;
        error.data = errorData;
        throw error;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('Stream response is unavailable.');
      }
      const decoder = new TextDecoder();
      let buffer = '';
      let finalPayload: any = null;

      const parseEventBlock = (rawBlock: string): { event: string; data: any } | null => {
        const lines = rawBlock.split('\n');
        let eventName = 'message';
        const dataLines: string[] = [];
        for (const rawLine of lines) {
          const line = String(rawLine || '').trimEnd();
          if (!line) continue;
          if (line.startsWith('event:')) {
            eventName = line.slice('event:'.length).trim() || 'message';
            continue;
          }
          if (line.startsWith('data:')) {
            dataLines.push(line.slice('data:'.length).trim());
          }
        }
        if (dataLines.length === 0) return null;
        const dataText = dataLines.join('\n');
        try {
          return { event: eventName, data: JSON.parse(dataText) };
        } catch {
          return null;
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';
        for (const block of chunks) {
          const parsed = parseEventBlock(block);
          if (!parsed) continue;
          const { event, data } = parsed;
          if (event === 'tool_progress') {
            handlers?.onToolProgress?.(data || {});
            continue;
          }
          if (event === 'error') {
            const err: any = new Error(
              String(data?.details || data?.error || 'Failed to process chat request')
            );
            err.data = data;
            throw err;
          }
          if (event === 'final') {
            finalPayload = data || null;
          }
        }
      }
      buffer += decoder.decode();
      if (!finalPayload) {
        throw new Error('No final assistant response received from stream.');
      }
      return finalPayload;
    }

    /** Same planner as `dsphere message` — suggests terminal commands; run them locally on your machine. */
    async planWebCliAssistant(message: string, pageContext?: string): Promise<{
      ok: boolean;
      answer?: string;
      reasoning?: string;
      planningConversation?: string;
      suggestedCommands?: string[];
      aiWorker?: { provider: string | null; modelName: string | null };
      error?: string;
    }> {
      return this.request('/dspherecli/web-cli-assistant/plan', {
        method: 'POST',
        body: JSON.stringify({
          message,
          pageContext: pageContext != null ? String(pageContext) : '',
        }),
      });
    }

    /** Queue input for local `dsphere start` → `dsphere message` (same user session). */
    async enqueueWebCliRelay(payload: {
      message: string;
      clientRequestId: string;
      pageContext?: string;
    }): Promise<{ ok: boolean; job: { id: string; clientRequestId: string; status: string } }> {
      return this.request('/dspherecli/web-cli-relay/enqueue', {
        method: 'POST',
        body: JSON.stringify({
          message: payload.message,
          clientRequestId: payload.clientRequestId,
          pageContext: payload.pageContext != null ? String(payload.pageContext) : '',
        }),
      });
    }

    async getWebCliRelayStatus(clientRequestId: string): Promise<{
      ok: boolean;
      job: {
        id: string;
        status: string;
        exitCode?: number | null;
        resultStdout?: string | null;
        resultStderr?: string | null;
        errorMessage?: string | null;
        /** Live stream while status is `running` (local runner → server append). */
        runningLog?: string | null;
      };
    }> {
      const q = new URLSearchParams();
      q.set('clientRequestId', clientRequestId);
      return this.request(`/dspherecli/web-cli-relay/status?${q.toString()}`);
    }

    /** Multipart upload for web AI chat (session-bound; stored in DB + OSS/local). */
    async uploadAiChatAttachment(sessionId: string, file: File): Promise<{
      id: number;
      ossObjectKey: string;
      mimeType: string;
      originalFileName: string;
      fileSize: number;
    }> {
      const form = new FormData();
      form.append('file', file);
      form.append('sessionId', sessionId);
      return this.requestWithBase(API_BASE_URL, '/ai/chat/attachments', {
        method: 'POST',
        body: form,
      });
    }


    async updatePrdStatus(requirementId: string, prdStatus: 'generating' | 'generated' | null): Promise<any> {
      return this.request(`/automation/product-requirements/${requirementId}/prd-status`, {
        method: 'POST', body: JSON.stringify({ prdStatus }),
      });
    }

    async getProductFeatures(): Promise<ProductFeature[]> {
      return this.request('/product-features');
    }

    async createProductFeature(feature: Partial<ProductFeature>): Promise<ProductFeature> {
      return this.request('/product-features', { method: 'POST', body: JSON.stringify(feature) });
    }

    async updateProductFeature(feature: ProductFeature): Promise<ProductFeature> {
      return this.request(`/product-features/${feature.id}`, { method: 'PUT', body: JSON.stringify(feature) });
    }

    async deleteProductFeature(id: string): Promise<void> {
      return this.request(`/product-features/${id}`, { method: 'DELETE' });
    }

    async getPriceRules(): Promise<any> {
      return this.request('/price-rules');
    }

    async savePriceRules(rules: any): Promise<any> {
      return this.request('/price-rules', { method: 'POST', body: JSON.stringify(rules) });
    }

    /** Fetch current tenant subscription, plan and feature flags. */
    async getSubscription(): Promise<any> {
      return this.request('/subscription');
    }

    /** Update seat count and/or billing cycle for the active subscription. */
    async billingUpdateSubscription(data: {
      seatCount?: number;
      billingCycle?: string;
      storagePerSeatGb?: number;
    }): Promise<any> {
      return this.request('/billing/subscription', { method: 'PATCH', body: JSON.stringify(data) });
    }

    /** Create Alipay payment order; returns payUrl for PC website payment redirect. */
    async billingSubscriptionAlipayQr(data: {
      planId: number;
      billingCycle?: string;
      seatCount?: number;
      storagePerSeatGb?: number;
      creditRechargeMillions?: number;
    }): Promise<{ orderId: string; totalAmount: number; payUrl: string }> {
      return this.request('/billing/subscription/alipay-qr', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }

    /** Preview what a subscription change would look like (change type, proration, amounts). */
    async billingPreviewChange(data: {
      planId: number;
      billingCycle?: string;
      seatCount?: number;
      storagePerSeatGb?: number;
      creditRechargeMillions?: number;
    }): Promise<{
      changeType: string;
      current: { planId: number; planName: string; seatCount: number; storagePerSeatGb: number; billingCycle: string; periodEnd: string | null; remainingDays: number | null } | null;
      requested: { planId: number; planName: string; seatCount: number; storagePerSeatGb: number; billingCycle: string };
      billing: {
        totalDue: number;
        prorationRatio: number | null;
        remainingDays?: number;
        totalDays?: number;
        seatDelta?: number;
        storageDelta?: number;
        seatProration?: number;
        storageProration?: number;
        seatSubtotal?: number;
        storageSubtotal?: number;
        subscriptionDueBeforeCredit?: number;
        creditRechargeMillions?: number;
        creditTopupCny?: number;
      };
      effectiveImmediately: boolean;
    }> {
      return this.request('/billing/subscription/preview-change', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }

    /** Poll Alipay payment status for a pending order. */
    async billingAlipayStatus(outTradeNo: string): Promise<{
      paid: boolean;
      tradeStatus: string;
      alipayTradeNo?: string | null;
    }> {
      return this.request(`/billing/alipay/status/${encodeURIComponent(outTradeNo)}`);
    }

    /** List invoice requests for the current tenant. */
    async getInvoiceRequests(): Promise<any[]> {
      return this.request('/billing/invoices');
    }

    /** List subscription purchase/payment history for the current tenant. */
    async getPurchaseHistory(): Promise<any[]> {
      return this.request('/billing/purchases');
    }

    /** Submit an invoice request. */
    async createInvoiceRequest(data: {
      invoiceTitle: string;
      taxNumber?: string;
      amountSnapshot: number;
      notes?: string;
      subscriptionId?: string;
      purchaseId?: number;
      walletTopupOrderId?: string;
    }): Promise<any> {
      return this.request('/billing/invoices', { method: 'POST', body: JSON.stringify(data) });
    }

    /** Get download URL for an issued invoice. Returns a fetch URL path. */
    invoiceDownloadUrl(invoiceRequestId: number): string {
      return `/api/billing/invoices/${invoiceRequestId}/download`;
    }

    /* Platform Admin API */
    async platformAdminGetStats(): Promise<any> {
      return this.request('/platform-admin/stats');
    }

    async platformAdminGetTenants(params?: { page?: number; pageSize?: number; search?: string }): Promise<any> {
      const q = new URLSearchParams();
      if (params?.page) q.set('page', String(params.page));
      if (params?.pageSize) q.set('pageSize', String(params.pageSize));
      if (params?.search) q.set('search', params.search);
      const qs = q.toString();
      return this.request(`/platform-admin/tenants${qs ? `?${qs}` : ''}`);
    }

    async platformAdminGetTenant(tenantId: string): Promise<any> {
      return this.request(`/platform-admin/tenants/${tenantId}`);
    }

    async platformAdminCreateTenant(data: {
      name: string;
      slug?: string;
      status?: string;
      adminEmail?: string;
      adminName?: string;
      password?: string;
    }): Promise<any> {
      return this.request('/platform-admin/tenants', { method: 'POST', body: JSON.stringify(data) });
    }

    async platformAdminUpdateTenant(tenantId: string, data: any): Promise<any> {
      return this.request(`/platform-admin/tenants/${tenantId}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async platformAdminDeleteTenant(
      tenantId: string,
      data?: { force?: boolean; confirmationText?: string }
    ): Promise<any> {
      return this.request(`/platform-admin/tenants/${tenantId}`, {
        method: 'DELETE',
        body: JSON.stringify(data || {})
      });
    }

    async platformAdminImpersonate(tenantId: string, userId?: string): Promise<any> {
      return this.request(`/platform-admin/tenants/${tenantId}/impersonate`, { method: 'POST', body: JSON.stringify({ userId }) });
    }

    async platformAdminGetPlans(): Promise<any[]> {
      return this.request('/platform-admin/plans');
    }

    async platformAdminCreatePlan(data: any): Promise<any> {
      return this.request('/platform-admin/plans', { method: 'POST', body: JSON.stringify(data) });
    }

    async platformAdminUpdatePlan(planId: number, data: any): Promise<any> {
      return this.request(`/platform-admin/plans/${planId}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async billingGetPlans(): Promise<any[]> {
      return this.request('/billing/plans');
    }

    async billingChangePlan(data: {
      planId: number;
      billingCycle?: string;
      seatCount?: number;
      storagePerSeatGb?: number;
      trialDays?: number;
    }): Promise<any> {
      return this.request('/billing/plan', { method: 'PUT', body: JSON.stringify(data) });
    }

    // ---------------------------------------------------------------------------
    // Agentic Workspace
    // ---------------------------------------------------------------------------

    async listAgenticWorkspaces(): Promise<AgenticWorkspace[]> {
      return this.request('/agentic-workspaces');
    }

    async createAgenticWorkspace(data: {
      name: string;
      description?: string;
      workspaceType?: 'rdtask' | 'generic';
      productLineId?: string;
      runnerAgentId?: string;
      codeAgentId?: string;
    }): Promise<AgenticWorkspace> {
      return this.request('/agentic-workspaces', { method: 'POST', body: JSON.stringify(data) });
    }

    async updateAgenticWorkspace(id: string, data: {
      name?: string;
      description?: string;
      productLineId?: string | null;
      runnerAgentId?: string | null;
      codeAgentId?: string | null;
    }): Promise<AgenticWorkspace> {
      return this.request(`/agentic-workspaces/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async getAgenticWorkspace(id: string): Promise<AgenticWorkspaceDetail> {
      return this.request(`/agentic-workspaces/${id}`);
    }

    async archiveAgenticWorkspace(id: string): Promise<{ ok: boolean }> {
      return this.request(`/agentic-workspaces/${id}`, { method: 'DELETE' });
    }

    async listAgenticTasks(workspaceId: string): Promise<AgenticWorkspaceTask[]> {
      return this.request(`/agentic-workspaces/${workspaceId}/tasks`);
    }

    async createAgenticTask(workspaceId: string, data: {
      title: string;
      instruction?: string;
    }): Promise<AgenticWorkspaceTask> {
      return this.request(`/agentic-workspaces/${workspaceId}/tasks`, { method: 'POST', body: JSON.stringify(data) });
    }

    async linkAgenticRdTasks(workspaceId: string, rdTaskIds: string[]): Promise<{ linked: number; skipped: number }> {
      return this.request(`/agentic-workspaces/${workspaceId}/tasks/link-rdtasks`, {
        method: 'POST',
        body: JSON.stringify({ rdTaskIds }),
      });
    }

    async deleteAgenticTask(workspaceId: string, taskId: string): Promise<{ ok: boolean }> {
      return this.request(`/agentic-workspaces/${workspaceId}/tasks/${taskId}`, { method: 'DELETE' });
    }

    async updateAgenticTask(workspaceId: string, taskId: string, data: {
      title?: string;
      instruction?: string;
    }): Promise<AgenticWorkspaceTask> {
      return this.request(`/agentic-workspaces/${workspaceId}/tasks/${taskId}`, { method: 'PUT', body: JSON.stringify(data) });
    }

    async startAgenticExecution(workspaceId: string, taskId: string, options?: { selectedSkillIds?: string[] }): Promise<AgenticWorkspaceExecution> {
      return this.request(`/agentic-workspaces/${workspaceId}/tasks/${taskId}/start`, {
        method: 'POST',
        body: options?.selectedSkillIds?.length ? JSON.stringify({ selectedSkillIds: options.selectedSkillIds }) : undefined,
      });
    }

    async listAgenticExecutions(workspaceId: string): Promise<AgenticWorkspaceExecution[]> {
      return this.request(`/agentic-workspaces/${workspaceId}/executions`);
    }

    async getAgenticExecutionStatus(workspaceId: string, executionId: string): Promise<AgenticWorkspaceExecution> {
      return this.request(`/agentic-workspaces/${workspaceId}/executions/${executionId}`);
    }

    async listAgenticExecutionsByTask(workspaceId: string, taskId: string): Promise<AgenticWorkspaceExecution[]> {
      return this.request(`/agentic-workspaces/${workspaceId}/executions/by-task/${taskId}`);
    }

    async cancelAgenticExecution(workspaceId: string, executionId: string): Promise<{ ok: boolean }> {
      return this.request(`/agentic-workspaces/${workspaceId}/executions/${executionId}/cancel`, { method: 'POST' });
    }

    async saveAgenticExecutionNotes(workspaceId: string, executionId: string, notes: string): Promise<{ ok: boolean }> {
      return this.request(`/agentic-workspaces/${workspaceId}/executions/${executionId}/notes`, {
        method: 'PUT',
        body: JSON.stringify({ notes }),
      });
    }

    async submitAgenticConfirmation(workspaceId: string, executionId: string, data: { approved: boolean; response?: string }): Promise<{ ok: boolean; confirmationStatus: string }> {
      return this.request(`/agentic-workspaces/${workspaceId}/executions/${executionId}/confirm`, {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }

    async previewSkillsForTask(workspaceId: string, taskId: string): Promise<{ skills: Array<{ name: string; skillRecordId: string; score: number; reason?: string }>; consideredCount?: number; message?: string }> {
      return this.request(`/agentic-workspaces/${workspaceId}/tasks/${taskId}/preview-skills`, { method: 'POST' });
    }

    // AI Chat Suggestions
    async getAiChatSuggestions(language = 'zh', limit = 10): Promise<{ suggestions: Array<{ id: number; text: string; module: string; language: string; weight: number; click_count: number }> }> {
      return this.request(`/ai/suggestions?lang=${language}&limit=${limit}`);
    }

    async clickAiChatSuggestion(suggestionId: number): Promise<{ ok: boolean }> {
      return this.request(`/ai/suggestions/${suggestionId}/click`, { method: 'POST' });
    }

    // Task 5.3: AI Chat Prompt Autocomplete (Phase 5)
    async getAiPromptAutocompleteHints(
      prefix: string,
      options?: { language?: string; pageContext?: string; limit?: number }
    ): Promise<{
      hints: Array<{
        suggestedText: string;
        score: number;
        source: 'personal_history';
        matchedPrefix: string;
      }>;
      prefix: string;
      language?: string;
      reason?: string;
    }> {
      const params = new URLSearchParams();
      params.set('prefix', prefix);
      if (options?.language) params.set('lang', options.language);
      if (options?.limit) params.set('limit', String(options.limit));
      return this.request(`/ai/autocomplete-hints?${params.toString()}`);
    }

    // DLP Policies
    async getDlpPolicies(): Promise<any[]> {
      return this.request('/llm-gateway/dlp-policies');
    }

    async getLlmGatewayConfig(): Promise<any> {
      return this.request('/llm-gateway/config');
    }

    async updateLlmGatewayConfig(config: any): Promise<any> {
      return this.request('/llm-gateway/config', {
        method: 'PUT',
        body: JSON.stringify(config),
      });
    }

    async getDlpPolicy(id: number): Promise<any> {
      return this.request(`/llm-gateway/dlp-policies/${id}`);
    }

    async createDlpPolicy(data: any): Promise<any> {
      return this.request('/llm-gateway/dlp-policies', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    }

    async updateDlpPolicy(id: number, data: any): Promise<any> {
      return this.request(`/llm-gateway/dlp-policies/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      });
    }

    async deleteDlpPolicy(id: number): Promise<void> {
      return this.request(`/llm-gateway/dlp-policies/${id}`, { method: 'DELETE' });
    }

    async toggleDlpPolicy(id: number, enabled: boolean): Promise<any> {
      return this.request(`/llm-gateway/dlp-policies/${id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
    }

    async testDlpRules(text: string): Promise<any> {
      return this.request('/llm-gateway/dlp-test', {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
    }

    async getDlpLogs(params: { page?: number; pageSize?: number; detectorType?: string; actionTaken?: string }): Promise<any> {
      const searchParams = new URLSearchParams();
      if (params.page) searchParams.set('page', String(params.page));
      if (params.pageSize) searchParams.set('pageSize', String(params.pageSize));
      if (params.detectorType) searchParams.set('detectorType', params.detectorType);
      if (params.actionTaken) searchParams.set('actionTaken', params.actionTaken);
      const qs = searchParams.toString();
      return this.request(`/llm-gateway/dlp-logs${qs ? `?${qs}` : ''}`);
    }

    async getSecurityDashboardStats(period: '7d' | '30d' | '90d' = '7d'): Promise<any> {
      return this.request(`/llm-gateway/security-dashboard?period=${period}`);
    }

    async getSecurityEvents(params: { page?: number; pageSize?: number; eventType?: string; severity?: string; startDate?: string; endDate?: string }): Promise<any> {
      const searchParams = new URLSearchParams();
      if (params.page) searchParams.set('page', String(params.page));
      if (params.pageSize) searchParams.set('pageSize', String(params.pageSize));
      if (params.eventType) searchParams.set('eventType', params.eventType);
      if (params.severity) searchParams.set('severity', params.severity);
      if (params.startDate) searchParams.set('startDate', params.startDate);
      if (params.endDate) searchParams.set('endDate', params.endDate);
      const qs = searchParams.toString();
      return this.request(`/llm-gateway/security-events${qs ? `?${qs}` : ''}`);
    }
  };
}
