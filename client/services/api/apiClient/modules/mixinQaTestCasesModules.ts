 
import {
  PaginatedResponse,
  QATestRun,
  QATestCase,
  QATestStepAssertionBundle,
  QADashboard,
  QAInventory,
  QAEnvironment,
  QAEnvironmentAccount,
  QARunnerUserConfig,
  QARunnerAgent,
  QARunnerLocalProject,
  QARunnerClientConfig,
  DSphereBrowserExtensionConfig,
  BrowserWorkflowRecordingDetail,
  BrowserWorkflowRecordingSummary,
  CliAutomationRunDetail,
  CliAutomationRunSummary,
  CliMemoryCacheEntry,
  ProductManualDocument,
  ProductManualJob,
  QAModulesResponse,
  QAModuleSyncResult,
  QAModuleSyncStatus,
  PagedResult
} from '../../../../types';
export function mixinQaTestCasesModules<T extends new (...args: any[]) => any>(Base: T) {
  return class extends Base {
    // Q&A
    async getQATestCases(filters?: {
      search?: string;
      status?: string;
      priority?: string;
      productLineId?: string;
      productPage?: string;
      featureName?: string;
      moduleDomain?: string;
      moduleNodeUid?: string;
      moduleNodePath?: string;
    }): Promise<QATestCase[]> {
      const params = new URLSearchParams();
      if (filters?.search) params.append('search', filters.search);
      if (filters?.status) params.append('status', filters.status);
      if (filters?.priority) params.append('priority', filters.priority);
      if (filters?.productLineId) params.append('productLineId', filters.productLineId);
      if (filters?.productPage) params.append('productPage', filters.productPage);
      if (filters?.featureName) params.append('featureName', filters.featureName);
      if (filters?.moduleDomain) params.append('moduleDomain', filters.moduleDomain);
      if (filters?.moduleNodeUid) params.append('moduleNodeUid', filters.moduleNodeUid);
      if (filters?.moduleNodePath) params.append('moduleNodePath', filters.moduleNodePath);
      const query = params.toString();
      return this.request(`/qa/test-cases${query ? `?${query}` : ''}`);
    }

    async getQATestCasesPaged(
      filters?: {
        search?: string;
        status?: string;
        priority?: string;
        productLineId?: string;
        productPage?: string;
        featureName?: string;
        moduleDomain?: string;
        moduleNodeUid?: string;
        moduleNodePath?: string;
        page?: number;
        limit?: number;
      }
    ): Promise<{ data: QATestCase[]; pagination: { page: number; limit: number; total: number; totalPages: number } }> {
      const params = new URLSearchParams();
      if (filters?.search) params.append('search', filters.search);
      if (filters?.status) params.append('status', filters.status);
      if (filters?.priority) params.append('priority', filters.priority);
      if (filters?.productLineId) params.append('productLineId', filters.productLineId);
      if (filters?.productPage) params.append('productPage', filters.productPage);
      if (filters?.featureName) params.append('featureName', filters.featureName);
      if (filters?.moduleDomain) params.append('moduleDomain', filters.moduleDomain);
      if (filters?.moduleNodeUid) params.append('moduleNodeUid', filters.moduleNodeUid);
      if (filters?.moduleNodePath) params.append('moduleNodePath', filters.moduleNodePath);
      if (filters?.page && filters.page > 0) params.append('page', String(filters.page));
      if (filters?.limit && filters.limit > 0) params.append('limit', String(filters.limit));
      const query = params.toString();
      const response = await this.request(`/qa/test-cases${query ? `?${query}` : ''}`);
      if (Array.isArray(response)) {
        const fallbackLimit = filters?.limit || response.length || 1;
        return {
          data: response,
          pagination: {
            page: filters?.page || 1,
            limit: fallbackLimit,
            total: response.length,
            totalPages: Math.max(1, Math.ceil(response.length / fallbackLimit))
          }
        };
      }
      return {
        data: Array.isArray(response?.data) ? response.data : [],
        pagination: {
          page: Number(response?.pagination?.page || filters?.page || 1),
          limit: Number(response?.pagination?.limit || filters?.limit || 20),
          total: Number(response?.pagination?.total || 0),
          totalPages: Number(response?.pagination?.totalPages || 1)
        }
      };
    }

    async getQATestCaseById(id: string): Promise<QATestCase> {
      return this.request(`/qa/test-cases/${id}`);
    }

    async createQATestCase(payload: Partial<QATestCase>): Promise<QATestCase> {
      return this.request('/qa/test-cases', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async updateQATestCase(id: string, payload: Partial<QATestCase>): Promise<QATestCase> {
      return this.request(`/qa/test-cases/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async deleteQATestCase(id: string): Promise<void> {
      return this.request(`/qa/test-cases/${id}`, { method: 'DELETE' });
    }

    async batchUpdateCaseStatus(ids: string[], caseStatus: string): Promise<{ updated: number }> {
      return this.request('/qa/test-cases/batch-status', {
        method: 'POST',
        body: JSON.stringify({ ids, caseStatus })
      });
    }

    async batchDeleteTestCases(ids: string[]): Promise<{ deleted: number }> {
      return this.request('/qa/test-cases/batch-delete', {
        method: 'POST',
        body: JSON.stringify({ ids })
      });
    }

    async getQADashboard(): Promise<QADashboard> {
      return this.request('/qa/dashboard');
    }

    async getQAInventories(
      filters?: { search?: string; page?: number; limit?: number }
    ): Promise<
      | QAInventory[]
      | { data: QAInventory[]; pagination: { page: number; limit: number; total: number; totalPages: number } }
    > {
      const params = new URLSearchParams();
      if (filters?.search) params.append('search', filters.search);
      if (filters?.page && filters.page > 0) params.append('page', String(filters.page));
      if (filters?.limit && filters.limit > 0) params.append('limit', String(filters.limit));
      const query = params.toString();
      const response = await this.request(`/qa/inventories${query ? `?${query}` : ''}`);
      if (Array.isArray(response)) return response;
      return {
        data: Array.isArray(response?.data) ? response.data : [],
        pagination: {
          page: Number(response?.pagination?.page || filters?.page || 1),
          limit: Number(response?.pagination?.limit || filters?.limit || 20),
          total: Number(response?.pagination?.total || 0),
          totalPages: Number(response?.pagination?.totalPages || 1)
        }
      };
    }

    async getQAInventoryById(id: string): Promise<QAInventory> {
      return this.request(`/qa/inventories/${id}`);
    }

    async createQAInventory(payload: Partial<QAInventory>): Promise<QAInventory> {
      return this.request('/qa/inventories', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async updateQAInventory(id: string, payload: Partial<QAInventory>): Promise<QAInventory> {
      return this.request(`/qa/inventories/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async deleteQAInventory(id: string): Promise<void> {
      return this.request(`/qa/inventories/${id}`, { method: 'DELETE' });
    }

    async getQAEnvironments(
      filters?: { search?: string; page?: number; limit?: number }
    ): Promise<
      | QAEnvironment[]
      | { data: QAEnvironment[]; pagination: { page: number; limit: number; total: number; totalPages: number } }
    > {
      const params = new URLSearchParams();
      if (filters?.search) params.append('search', filters.search);
      if (filters?.page && filters.page > 0) params.append('page', String(filters.page));
      if (filters?.limit && filters.limit > 0) params.append('limit', String(filters.limit));
      const query = params.toString();
      const response = await this.request(`/qa/environments${query ? `?${query}` : ''}`);
      if (Array.isArray(response)) return response;
      return {
        data: Array.isArray(response?.data) ? response.data : [],
        pagination: {
          page: Number(response?.pagination?.page || filters?.page || 1),
          limit: Number(response?.pagination?.limit || filters?.limit || 20),
          total: Number(response?.pagination?.total || 0),
          totalPages: Number(response?.pagination?.totalPages || 1)
        }
      };
    }

    async getQAEnvironmentById(id: string): Promise<QAEnvironment> {
      return this.request(`/qa/environments/${id}`);
    }

    async createQAEnvironment(payload: Partial<QAEnvironment>): Promise<QAEnvironment> {
      return this.request('/qa/environments', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async updateQAEnvironment(id: string, payload: Partial<QAEnvironment>): Promise<QAEnvironment> {
      return this.request(`/qa/environments/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async deleteQAEnvironment(id: string): Promise<void> {
      return this.request(`/qa/environments/${id}`, { method: 'DELETE' });
    }

    async getQAEnvironmentAccounts(
      filters?: { search?: string; page?: number; limit?: number }
    ): Promise<
      | QAEnvironmentAccount[]
      | {
          data: QAEnvironmentAccount[];
          pagination: { page: number; limit: number; total: number; totalPages: number };
        }
    > {
      const params = new URLSearchParams();
      if (filters?.search) params.append('search', filters.search);
      if (filters?.page && filters.page > 0) params.append('page', String(filters.page));
      if (filters?.limit && filters.limit > 0) params.append('limit', String(filters.limit));
      const query = params.toString();
      const response = await this.request(`/qa/environment-accounts${query ? `?${query}` : ''}`);
      if (Array.isArray(response)) return response;
      return {
        data: Array.isArray(response?.data) ? response.data : [],
        pagination: {
          page: Number(response?.pagination?.page || filters?.page || 1),
          limit: Number(response?.pagination?.limit || filters?.limit || 20),
          total: Number(response?.pagination?.total || 0),
          totalPages: Number(response?.pagination?.totalPages || 1)
        }
      };
    }

    async getQAEnvironmentAccountById(id: string): Promise<QAEnvironmentAccount> {
      return this.request(`/qa/environment-accounts/${id}`);
    }

    async createQAEnvironmentAccount(payload: Partial<QAEnvironmentAccount>): Promise<QAEnvironmentAccount> {
      return this.request('/qa/environment-accounts', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async updateQAEnvironmentAccount(id: string, payload: Partial<QAEnvironmentAccount>): Promise<QAEnvironmentAccount> {
      return this.request(`/qa/environment-accounts/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async deleteQAEnvironmentAccount(id: string): Promise<void> {
      return this.request(`/qa/environment-accounts/${id}`, { method: 'DELETE' });
    }

    async getRunnerAgentStatus(): Promise<{ online: boolean; runner: { id: string; userId?: string | null; userName?: string | null; machineName?: string | null; deviceName?: string | null; macAddress?: string | null; osType?: string | null; lastHeartbeatAt?: string | null; heartbeatAgeSec?: number } | null }> {
      return this.request('/dspherecli/runner-status');
    }

    async listRunnerAgents(userId?: string): Promise<QARunnerAgent[]> {
      const params = new URLSearchParams();
      if (userId) params.append('userId', userId);
      const query = params.toString();
      return this.request(`/dspherecli/runner-agents${query ? `?${query}` : ''}`);
    }

    async getQARunnerConfig(userId?: string, hostOs?: 'windows' | 'macos' | 'linux'): Promise<QARunnerUserConfig | null> {
      const params = new URLSearchParams();
      if (userId) params.append('userId', userId);
      if (hostOs) params.append('hostOs', hostOs);
      const query = params.toString();
      return this.request(`/dspherecli/config${query ? `?${query}` : ''}`);
    }

    async listQARunnerUserConfigs(userId?: string): Promise<QARunnerUserConfig[]> {
      const params = new URLSearchParams();
      if (userId) params.append('userId', userId);
      const query = params.toString();
      return this.request(`/dspherecli/config/list${query ? `?${query}` : ''}`);
    }

    async updateQARunnerConfig(payload: Partial<QARunnerUserConfig> & { userId?: string; hostOs?: 'windows' | 'macos' | 'linux' }): Promise<QARunnerUserConfig> {
      const params = new URLSearchParams();
      if (payload?.userId) params.append('userId', String(payload.userId));
      if (payload?.hostOs) params.append('hostOs', String(payload.hostOs));
      const query = params.toString();
      return this.request(`/dspherecli/config${query ? `?${query}` : ''}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async listQARunnerLocalProjects(userId?: string): Promise<QARunnerLocalProject[]> {
      const params = new URLSearchParams();
      if (userId) params.append('userId', userId);
      const query = params.toString();
      return this.request(`/dspherecli/local-projects${query ? `?${query}` : ''}`);
    }

    async upsertQARunnerLocalProject(payload: Partial<QARunnerLocalProject> & {
      id?: string;
      projectName: string;
      projectPath: string;
      cursorCliPath?: string;
      runnerAgentId?: string;
      gitRepo?: string;
      systemType: 'windows' | 'macos' | 'linux';
      userName: string;
      productLine?: string;
      userId?: string;
    }): Promise<QARunnerLocalProject> {
      const params = new URLSearchParams();
      if (payload?.userId) params.append('userId', String(payload.userId));
      const query = params.toString();
      return this.request(`/dspherecli/local-projects${query ? `?${query}` : ''}`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async listQARunnerClientConfigs(userId?: string): Promise<QARunnerClientConfig[]> {
      const params = new URLSearchParams();
      if (userId) params.append('userId', userId);
      const query = params.toString();
      return this.request(`/dspherecli/client-configs${query ? `?${query}` : ''}`);
    }

    async listDSphereBrowserExtensionConfigs(userId?: string): Promise<DSphereBrowserExtensionConfig[]> {
      const params = new URLSearchParams();
      if (userId) params.append('userId', userId);
      const query = params.toString();
      return this.request(`/dspherecli/browser-extension-configs${query ? `?${query}` : ''}`);
    }

    async listCliAutomationRuns(params?: { limit?: number; offset?: number; userId?: string }): Promise<CliAutomationRunSummary[]> {
      const q = new URLSearchParams();
      if (params?.limit != null) q.append('limit', String(params.limit));
      if (params?.offset != null) q.append('offset', String(params.offset));
      if (params?.userId) q.append('userId', params.userId);
      const qs = q.toString();
      return this.request(`/dspherecli/automation-runs${qs ? `?${qs}` : ''}`);
    }

    async listCliAutomationRunsPaged(params?: { page?: number; pageSize?: number; userId?: string }): Promise<PagedResult<CliAutomationRunSummary>> {
      const q = new URLSearchParams();
      q.append('paged', '1');
      if (params?.page != null) q.append('page', String(params.page));
      if (params?.pageSize != null) q.append('pageSize', String(params.pageSize));
      if (params?.userId) q.append('userId', params.userId);
      const qs = q.toString();
      return this.request(`/dspherecli/automation-runs${qs ? `?${qs}` : ''}`);
    }

    async getCliAutomationRunDetail(sessionId: string, userId?: string): Promise<CliAutomationRunDetail> {
      const params = new URLSearchParams();
      if (userId) params.append('userId', userId);
      const query = params.toString();
      return this.request(`/dspherecli/automation-runs/${encodeURIComponent(sessionId)}${query ? `?${query}` : ''}`);
    }

    async listCliMemoryCache(params?: { limit?: number; offset?: number; userId?: string; cacheType?: string }): Promise<CliMemoryCacheEntry[]> {
      const q = new URLSearchParams();
      if (params?.limit != null) q.append('limit', String(params.limit));
      if (params?.offset != null) q.append('offset', String(params.offset));
      if (params?.userId) q.append('userId', params.userId);
      if (params?.cacheType) q.append('cacheType', params.cacheType);
      const qs = q.toString();
      return this.request(`/dspherecli/memory-cache${qs ? `?${qs}` : ''}`);
    }

    async listCliMemoryCachePaged(params?: { page?: number; pageSize?: number; userId?: string; cacheType?: string }): Promise<PagedResult<CliMemoryCacheEntry>> {
      const q = new URLSearchParams();
      q.append('paged', '1');
      if (params?.page != null) q.append('page', String(params.page));
      if (params?.pageSize != null) q.append('pageSize', String(params.pageSize));
      if (params?.userId) q.append('userId', params.userId);
      if (params?.cacheType) q.append('cacheType', params.cacheType);
      const qs = q.toString();
      return this.request(`/dspherecli/memory-cache${qs ? `?${qs}` : ''}`);
    }

    async deleteCliMemoryCacheEntry(id: number, userId?: string): Promise<{ ok: boolean; deleted: boolean }> {
      const q = new URLSearchParams();
      if (userId) q.append('userId', userId);
      const qs = q.toString();
      return this.request(`/dspherecli/memory-cache/${id}${qs ? `?${qs}` : ''}`, { method: 'DELETE' });
    }

    async getCliMemoryCacheSharedUsers(id: number): Promise<{ userId: number; userName: string | null; avatarUrl?: string | null }[]> {
      return this.request(`/dspherecli/memory-cache/${id}/shared-users`);
    }

    async shareCliMemoryCacheEntry(id: number, targetUserIds: (number | string)[]): Promise<{ ok: boolean; shared: number }> {
      return this.request(`/dspherecli/memory-cache/${id}/share`, {
        method: 'POST',
        body: JSON.stringify({ targetUserIds }),
        headers: { 'Content-Type': 'application/json' }
      });
    }

    async listBrowserWorkflowRecordings(params?: { limit?: number; offset?: number; search?: string; sourceIdentity?: string; userId?: string }): Promise<BrowserWorkflowRecordingSummary[]> {
      const q = new URLSearchParams();
      if (params?.limit) q.append('limit', String(params.limit));
      if (params?.offset != null) q.append('offset', String(params.offset));
      if (params?.search) q.append('search', params.search);
      if (params?.sourceIdentity) q.append('sourceIdentity', String(params.sourceIdentity));
      if (params?.userId) q.append('userId', params.userId);
      const qs = q.toString();
      return this.request(`/dspherecli/browser-recordings${qs ? `?${qs}` : ''}`);
    }

    async listBrowserWorkflowRecordingsPaged(params?: { page?: number; pageSize?: number; search?: string; sourceIdentity?: string; userId?: string }): Promise<PagedResult<BrowserWorkflowRecordingSummary>> {
      const q = new URLSearchParams();
      q.append('paged', '1');
      if (params?.page != null) q.append('page', String(params.page));
      if (params?.pageSize != null) q.append('pageSize', String(params.pageSize));
      if (params?.search) q.append('search', params.search);
      if (params?.sourceIdentity) q.append('sourceIdentity', String(params.sourceIdentity));
      if (params?.userId) q.append('userId', params.userId);
      const qs = q.toString();
      return this.request(`/dspherecli/browser-recordings${qs ? `?${qs}` : ''}`);
    }

    async getBrowserWorkflowRecordingById(id: string, userId?: string): Promise<BrowserWorkflowRecordingDetail> {
      const params = new URLSearchParams();
      if (userId) params.append('userId', userId);
      const query = params.toString();
      return this.request(`/dspherecli/browser-recordings/${encodeURIComponent(id)}${query ? `?${query}` : ''}`);
    }

    async deleteBrowserWorkflowRecordingById(id: string, userId?: string): Promise<{ ok: boolean; deleted: boolean; id: string }> {
      const params = new URLSearchParams();
      if (userId) params.append('userId', userId);
      const query = params.toString();
      return this.request(`/dspherecli/browser-recordings/${encodeURIComponent(id)}${query ? `?${query}` : ''}`, {
        method: 'DELETE'
      });
    }

    async dispatchQATestStepWorkflowRecordStart(payload: {
      operationDescription: string;
      expectedResult?: string;
      recordMode?: 'manual' | 'agentic';
      startUrl?: string;
      clientRequestId?: string;
      sourceIdentity?: string;
      userId?: string;
    }): Promise<{
      ok: boolean;
      command: string;
      relayJob: {
        id: string;
        clientRequestId: string;
        status: string;
        exitCode?: number | null;
        resultStdout?: string | null;
        resultStderr?: string | null;
        errorMessage?: string | null;
        runningLog?: string | null;
        updatedAt?: string | null;
      };
    }> {
      const params = new URLSearchParams();
      if (payload?.userId) params.append('userId', String(payload.userId));
      const query = params.toString();
      return this.request(`/qa/test-steps/workflow/record-start${query ? `?${query}` : ''}`, {
        method: 'POST',
        body: JSON.stringify({
          operationDescription: payload.operationDescription,
          expectedResult: payload.expectedResult,
          recordMode: payload.recordMode,
          startUrl: payload.startUrl,
          clientRequestId: payload.clientRequestId,
          sourceIdentity: payload.sourceIdentity
        })
      });
    }

    async dispatchQATestStepWorkflowReplay(payload: {
      recordingId: string;
      clientRequestId?: string;
      environmentAddress?: string;
      filterParamOverrides?: Record<string, string | number | boolean>;
      assertionOverrides?: QATestStepAssertionBundle;
      replayStepOverrides?: Array<{
        stepId?: string;
        stepOrder?: number;
        description?: string;
        deleted?: boolean;
      }>;
      userId?: string;
    }): Promise<{
      ok: boolean;
      command: string;
      recording: { id: string; taskDescription: string; startUrl: string };
      relayJob: {
        id: string;
        clientRequestId: string;
        status: string;
        exitCode?: number | null;
        resultStdout?: string | null;
        resultStderr?: string | null;
        errorMessage?: string | null;
        runningLog?: string | null;
        assertionSummary?: {
          total: number;
          passed: number;
          failed: number;
          skipped: number;
          requiredFailures: number;
        } | null;
        assertionReport?: {
          total: number;
          passed: number;
          failed: number;
          skipped: number;
          requiredFailures: number;
          rules?: Array<{
            id: string;
            status: 'passed' | 'failed' | 'skipped';
            required: boolean;
            message: string;
            observed?: unknown;
          }>;
        } | null;
        updatedAt?: string | null;
      };
    }> {
      const params = new URLSearchParams();
      if (payload?.userId) params.append('userId', String(payload.userId));
      const query = params.toString();
      return this.request(`/qa/test-steps/workflow/replay${query ? `?${query}` : ''}`, {
        method: 'POST',
        body: JSON.stringify({
          recordingId: payload.recordingId,
          clientRequestId: payload.clientRequestId,
          environmentAddress: payload.environmentAddress,
          filterParamOverrides: payload.filterParamOverrides,
          assertionOverrides: payload.assertionOverrides,
          replayStepOverrides: payload.replayStepOverrides
        })
      });
    }

    async getQATestStepWorkflowRelayStatus(clientRequestId: string, userId?: string): Promise<{
      ok: boolean;
      relayJob: {
        id: string;
        clientRequestId: string;
        status: string;
        exitCode?: number | null;
        resultStdout?: string | null;
        resultStderr?: string | null;
        errorMessage?: string | null;
        runningLog?: string | null;
        assertionSummary?: {
          total: number;
          passed: number;
          failed: number;
          skipped: number;
          requiredFailures: number;
        } | null;
        assertionReport?: {
          total: number;
          passed: number;
          failed: number;
          skipped: number;
          requiredFailures: number;
          rules?: Array<{
            id: string;
            status: 'passed' | 'failed' | 'skipped';
            required: boolean;
            message: string;
            observed?: unknown;
          }>;
        } | null;
        updatedAt?: string | null;
      };
    }> {
      const params = new URLSearchParams();
      params.append('clientRequestId', clientRequestId);
      if (userId) params.append('userId', userId);
      return this.request(`/qa/test-steps/workflow/relay-status?${params.toString()}`);
    }

    async cancelQATestStepWorkflowRelay(clientRequestId: string, reason?: string): Promise<{
      ok: boolean;
      job: {
        id: string;
        clientRequestId: string;
        status: string;
        exitCode?: number | null;
        resultStdout?: string | null;
        resultStderr?: string | null;
        errorMessage?: string | null;
        runningLog?: string | null;
        updatedAt?: string | null;
      };
    }> {
      return this.request('/dspherecli/web-cli-relay/cancel', {
        method: 'POST',
        body: JSON.stringify({
          clientRequestId,
          reason: String(reason || '').trim() || 'Cancelled by user',
        }),
      });
    }

    async upsertQARunnerClientConfig(payload: Partial<QARunnerClientConfig> & {
      id?: string;
      systemType: 'WINDOWS_INTEL_X64' | 'WINDOWS_ARM_X64' | 'MACOSX_INTEL' | 'MACOSX_M';
      runnerFileName: string;
      runnerFilePath: string;
      runnerFileUrl?: string;
      fileSizeBytes?: number | null;
      userId?: string;
    }): Promise<QARunnerClientConfig> {
      const params = new URLSearchParams();
      if (payload?.userId) params.append('userId', String(payload.userId));
      const query = params.toString();
      return this.request(`/dspherecli/client-configs${query ? `?${query}` : ''}`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async upsertDSphereBrowserExtensionConfig(payload: Partial<DSphereBrowserExtensionConfig> & {
      id?: string;
      browser: 'chrome' | 'firefox' | 'microsoft_edge';
      version: string;
      fileName: string;
      filePath: string;
      fileUrl?: string;
      fileSizeBytes?: number | null;
      userId?: string;
    }): Promise<DSphereBrowserExtensionConfig> {
      const params = new URLSearchParams();
      if (payload?.userId) params.append('userId', String(payload.userId));
      const query = params.toString();
      return this.request(`/dspherecli/browser-extension-configs${query ? `?${query}` : ''}`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async dispatchQARdtaskJob(payload: {
      id: string;
      title: string;
      description?: string;
      expectation?: string;
      taskCategory?: string;
      rdtaskStatus?: string;
      priority?: string;
      createdAt?: string;
      productLine?: { id?: string; name?: string };
      requirements?: string[];
      acceptanceCriteria?: string[];
      constraints?: string[];
      vibeAgentType?: string;
      vibeAgentName?: string;
      userId?: string;
    }): Promise<{ fileName: string; filePath: string; bucket: string; task: any }> {
      const params = new URLSearchParams();
      if (payload?.userId) params.append('userId', String(payload.userId));
      const query = params.toString();
      return this.request(`/dspherecli/rdtask-jobs${query ? `?${query}` : ''}`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async dispatchProductRuleScanJob(payload: {
      id?: string;
      productLineId?: string;
      productLineName?: string;
      sourceProjectName?: string;
      sourceProjectPath?: string;
      mode?: 'queue' | 'direct' | string;
      message?: string;
      userId?: string;
    }): Promise<{ fileName: string; filePath: string; bucket: string; task: any }> {
      const params = new URLSearchParams();
      if (payload?.userId) params.append('userId', String(payload.userId));
      const query = params.toString();
      return this.request(`/dspherecli/rule-scan-jobs${query ? `?${query}` : ''}`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async getRunnerChannelsHealth(userId?: string): Promise<any> {
      const params = new URLSearchParams();
      if (userId) params.append('userId', String(userId));
      const query = params.toString();
      return this.request(`/dspherecli/channels/health${query ? `?${query}` : ''}`);
    }

    async convertQARunnerRequirementToInstruction(payload: {
      productLineId?: string;
      productLineName?: string;
      requirementText: string;
      aiProvider?: string;
    }): Promise<{
      productLineId: string | null;
      productLineName: string | null;
      aiCodingInstruction: string;
      usedProvider?: string | null;
      usedModelName?: string | null;
    }> {
      return this.request('/dspherecli/coding-instruction', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async listProductManualDocuments(filters?: { productLineId?: string; status?: string; limit?: number }): Promise<ProductManualDocument[]> {
      const params = new URLSearchParams();
      if (filters?.productLineId) params.append('productLineId', filters.productLineId);
      if (filters?.status) params.append('status', filters.status);
      if (typeof filters?.limit === 'number') params.append('limit', String(filters.limit));
      const query = params.toString();
      return this.request(`/product-manuals/manuals${query ? `?${query}` : ''}`);
    }

    async getProductManualDocumentById(id: string): Promise<ProductManualDocument> {
      return this.request(`/product-manuals/manuals/${id}`);
    }

    async getLatestApprovedProductManual(filters: { productLineId?: string; productLineName?: string }): Promise<ProductManualDocument> {
      const params = new URLSearchParams();
      if (filters?.productLineId) params.append('productLineId', filters.productLineId);
      if (filters?.productLineName) params.append('productLineName', filters.productLineName);
      const query = params.toString();
      return this.request(`/product-manuals/manuals/latest${query ? `?${query}` : ''}`);
    }

    async listProductManualJobs(filters?: { productLineId?: string; status?: string; limit?: number }): Promise<ProductManualJob[]> {
      const params = new URLSearchParams();
      if (filters?.productLineId) params.append('productLineId', filters.productLineId);
      if (filters?.status) params.append('status', filters.status);
      if (typeof filters?.limit === 'number') params.append('limit', String(filters.limit));
      const query = params.toString();
      return this.request(`/product-manuals/jobs${query ? `?${query}` : ''}`);
    }

    async createProductManualJob(payload: {
      productLineId?: string;
      productLineName?: string;
      projectName?: string;
      projectPath?: string;
      mode?: 'queue' | 'direct' | string;
      message?: string;
    }): Promise<ProductManualJob> {
      return this.request('/product-manuals/jobs', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async getProductManualJobById(id: string): Promise<ProductManualJob> {
      return this.request(`/product-manuals/jobs/${id}`);
    }

    async updateProductManualJobStatus(id: string, payload: {
      status: string;
      progressPercent?: number;
      message?: string;
    }): Promise<ProductManualJob> {
      return this.request(`/product-manuals/jobs/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    }

    async createQATestRun(payload: {
      testCaseId: string;
      inventoryId?: string;
      source?: 'case' | 'step';
      stepNumber?: number;
    }): Promise<QATestRun> {
      return this.request('/runs', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    async getQATestRunById(id: string): Promise<QATestRun> {
      return this.request(`/runs/${id}`);
    }

    async getQATestRunsByTestCaseId(testCaseId: string): Promise<QATestRun[]> {
      return this.request(`/test-cases/${testCaseId}/runs`);
    }

    async getQATestRuns(filters?: {
      page?: number;
      limit?: number;
      status?: string;
      inventoryId?: string;
      testCaseId?: string;
    }): Promise<PaginatedResponse<QATestRun>> {
      const params = new URLSearchParams();
      if (filters?.page) params.append('page', String(filters.page));
      if (filters?.limit) params.append('limit', String(filters.limit));
      if (filters?.status) params.append('status', String(filters.status));
      if (filters?.inventoryId) params.append('inventoryId', String(filters.inventoryId));
      if (filters?.testCaseId) params.append('testCaseId', String(filters.testCaseId));
      const query = params.toString();
      const response = await this.request(`/runs${query ? `?${query}` : ''}`);
      if (Array.isArray(response)) {
        const fallbackLimit = filters?.limit || response.length || 1;
        return {
          data: response,
          pagination: {
            page: filters?.page || 1,
            limit: fallbackLimit,
            total: response.length,
            totalPages: Math.max(1, Math.ceil(response.length / fallbackLimit))
          }
        };
      }
      return {
        data: Array.isArray(response?.data) ? response.data : [],
        pagination: {
          page: Number(response?.pagination?.page || filters?.page || 1),
          limit: Number(response?.pagination?.limit || filters?.limit || 20),
          total: Number(response?.pagination?.total || 0),
          totalPages: Number(response?.pagination?.totalPages || 1)
        }
      };
    }

    async deleteQATestRun(id: string): Promise<void> {
      return this.request(`/runs/${id}`, { method: 'DELETE' });
    }

    async getQAModules(productLineId: string): Promise<QAModulesResponse> {
      return this.request(`/qa/modules?productLineId=${encodeURIComponent(productLineId)}`);
    }

    async createQAModule(payload: { productLineId: string; parentId?: string | null; name: string; description?: string; sortOrder?: number }): Promise<QAModulesResponse> {
      return this.request('/qa/modules', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    async updateQAModule(id: string, payload: { name?: string; description?: string; sortOrder?: number; parentId?: string | null }): Promise<QAModulesResponse> {
      return this.request(`/qa/modules/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    }

    async deleteQAModule(id: string): Promise<QAModulesResponse> {
      return this.request(`/qa/modules/${id}`, { method: 'DELETE' });
    }

    async syncQAModules(productLineId: string): Promise<QAModuleSyncResult> {
      return this.request('/qa/modules/sync', {
        method: 'POST',
        body: JSON.stringify({ productLineId }),
      });
    }

    async getQAModuleSyncStatus(productLineId: string): Promise<QAModuleSyncStatus> {
      return this.request(`/qa/modules/sync-status?productLineId=${encodeURIComponent(productLineId)}`);
    }
  };
}
