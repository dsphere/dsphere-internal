import { API_BASE_URL } from '../config/env';
import type {
  AiChatMessage,
  AiModelConfig,
  AiSessionItem,
  CustomerItem,
  CustomerUpsertPayload,
  MobileAuthResponse,
  TenantMembership,
  TenantSelectionChallenge,
  TicketItem,
  TicketUpsertPayload
} from '../types';
import type {
  ApprovalActionResult,
  ApprovalApplication,
  ApprovalListResponse,
  ApprovalRecordDetail,
  ApprovalTask,
  ApprovalTimeline
} from '../types/approval';
import type { ActivityFeedResponse } from '../types/activity';
import type {
  RDProject,
  RDProjectUpsertPayload,
  RDTask,
  RDTaskUpsertPayload,
  RDTasksResponse,
  RDProjectsResponse,
} from '../types/rdproject';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type UnknownPayload = Record<string, unknown> | unknown[] | null | undefined;

const parseErrorMessage = (payload: any, fallback: string): string => {
  if (payload && typeof payload.error === 'string' && payload.error.trim()) return payload.error;
  if (payload && typeof payload.message === 'string' && payload.message.trim()) return payload.message;
  return fallback;
};

const normalizeArray = <T>(payload: UnknownPayload): T[] => {
  if (Array.isArray(payload)) return payload as T[];
  const record = (payload && typeof payload === 'object') ? payload as Record<string, unknown> : {};
  if (Array.isArray(record.items)) return record.items as T[];
  if (Array.isArray(record.data)) return record.data as T[];
  if (Array.isArray(record.rows)) return record.rows as T[];
  return [];
};

const normalizeCustomer = (raw: any): CustomerItem => ({
  id: String(raw?.id ?? ''),
  companyName: String(raw?.companyName ?? raw?.company_name ?? ''),
  shortName: raw?.shortName ?? raw?.short_name ?? '',
  status: raw?.status ?? '',
  industry: raw?.industry ?? '',
  city: raw?.city ?? ''
});

const normalizeTicket = (raw: any): TicketItem => ({
  id: String(raw?.id ?? ''),
  customerId: String(raw?.customerId ?? raw?.customer_id ?? ''),
  customerName: raw?.customerName ?? raw?.customer_name ?? '',
  title: String(raw?.title ?? ''),
  description: raw?.description ?? '',
  status: raw?.status ?? '',
  priority: raw?.priority ?? ''
});

async function request<T>(path: string, init: RequestInit = {}, accessToken?: string): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> || {})
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(parseErrorMessage(payload, response.statusText || 'Request failed'), response.status);
  }
  return payload as T;
}

export const mobileAuthApi = {
  login(email: string, password: string) {
    return request<MobileAuthResponse | TenantSelectionChallenge>(
      '/auth/mobile/login',
      { method: 'POST', body: JSON.stringify({ email, password }) }
    );
  },
  selectTenant(tenantSelectionToken: string, tenantId: string) {
    return request<MobileAuthResponse>(
      '/auth/mobile/select-tenant',
      { method: 'POST', body: JSON.stringify({ tenantSelectionToken, tenantId }) }
    );
  },
  refresh(refreshToken: string) {
    return request<MobileAuthResponse>(
      '/auth/mobile/refresh',
      { method: 'POST', body: JSON.stringify({ refreshToken }) }
    );
  },
  logout(refreshToken: string) {
    return request<{ ok: boolean }>(
      '/auth/mobile/logout',
      { method: 'POST', body: JSON.stringify({ refreshToken }) }
    );
  },
  me(accessToken: string) {
    return request('/auth/me', { method: 'GET' }, accessToken);
  }
};

export const mobileModuleApi = {
  async getCustomers(accessToken: string, page = 1, limit = 20) {
    const payload = await request<UnknownPayload>(
      `/customers?page=${page}&limit=${limit}`,
      { method: 'GET' },
      accessToken
    );
    return normalizeArray<any>(payload).map(normalizeCustomer);
  },
  async getCustomerById(accessToken: string, customerId: string) {
    const payload = await request<any>(`/customers/${customerId}`, { method: 'GET' }, accessToken);
    return normalizeCustomer(payload);
  },
  async createCustomer(accessToken: string, body: CustomerUpsertPayload) {
    const payload = await request<any>(
      '/customers',
      { method: 'POST', body: JSON.stringify(body) },
      accessToken
    );
    return normalizeCustomer(payload);
  },
  async updateCustomer(accessToken: string, customerId: string, body: Partial<CustomerUpsertPayload>) {
    const payload = await request<any>(
      `/customers/${customerId}`,
      { method: 'PUT', body: JSON.stringify(body) },
      accessToken
    );
    return normalizeCustomer(payload);
  },
  async getTickets(accessToken: string, page = 1, pageSize = 20) {
    const payload = await request<UnknownPayload>(
      `/tickets/v2?page=${page}&pageSize=${pageSize}`,
      { method: 'GET' },
      accessToken
    );
    return normalizeArray<any>(payload).map(normalizeTicket);
  },
  async getTicketById(accessToken: string, ticketId: string) {
    const payload = await request<any>(`/tickets/${ticketId}`, { method: 'GET' }, accessToken);
    return normalizeTicket(payload);
  },
  async createTicket(accessToken: string, body: TicketUpsertPayload) {
    const payload = await request<any>(
      '/tickets',
      { method: 'POST', body: JSON.stringify(body) },
      accessToken
    );
    return normalizeTicket(payload);
  },
  async updateTicket(accessToken: string, ticketId: string, body: Partial<TicketUpsertPayload>) {
    const payload = await request<any>(
      `/tickets/${ticketId}`,
      { method: 'PUT', body: JSON.stringify(body) },
      accessToken
    );
    return normalizeTicket(payload);
  },
  async listAiSessions(accessToken: string) {
    const payload = await request<UnknownPayload>('/ai/sessions', { method: 'GET' }, accessToken);
    return normalizeArray<AiSessionItem>(payload).filter((item) => Boolean(item?.session_id));
  },
  async getAiHistory(accessToken: string, sessionId: string) {
    const payload = await request<UnknownPayload>(
      `/ai/history?session_id=${encodeURIComponent(sessionId)}`,
      { method: 'GET' },
      accessToken
    );
    return normalizeArray<AiChatMessage>(payload).map((item) => ({
      role: item.role || 'assistant',
      content: String(item.content || ''),
      created_at: item.created_at
    }));
  },
  sendAiMessage(accessToken: string, message: string, sessionId: string, provider?: string, modelName?: string) {
    return request<{ role: 'assistant'; content: string; provider?: string; modelName?: string }>(
      '/ai/chat',
      {
        method: 'POST',
        body: JSON.stringify({
          sessionId,
          messages: [{ role: 'user', content: message }],
          operation: 'mobile_chat',
          useModule: 'mobile_ai_chat',
          ...(provider && { provider }),
          ...(modelName && { modelName }),
        })
      },
      accessToken
    );
  },
  async getAiModelDirectory(accessToken: string): Promise<AiModelConfig[]> {
    const payload = await request<UnknownPayload>('/ai/model-directory', { method: 'GET' }, accessToken);
    return normalizeArray<AiModelConfig>(payload).filter((item) => item?.is_active);
  }
};

export const mobileApprovalApi = {
  async getTasks(accessToken: string): Promise<ApprovalListResponse<ApprovalTask>> {
    const payload = await request<ApprovalListResponse<ApprovalTask>>(
      '/approval-center/tasks',
      { method: 'GET' },
      accessToken
    );
    return {
      data: Array.isArray(payload?.data) ? payload.data : [],
      facets: payload?.facets || { status: {}, category: {}, flowId: {} }
    };
  },

  async getTasksCount(accessToken: string): Promise<number> {
    const payload = await request<{ count: number } | number>(
      '/approval-center/tasks/count',
      { method: 'GET' },
      accessToken
    );
    if (typeof payload === 'number') return payload;
    return payload?.count ?? 0;
  },

  async getMyApplications(accessToken: string): Promise<ApprovalListResponse<ApprovalApplication>> {
    const payload = await request<ApprovalListResponse<ApprovalApplication>>(
      '/approval-center/my-applications',
      { method: 'GET' },
      accessToken
    );
    return {
      data: Array.isArray(payload?.data) ? payload.data : [],
      facets: payload?.facets || { status: {}, category: {}, flowId: {} }
    };
  },

  async getHistory(accessToken: string): Promise<ApprovalListResponse<ApprovalTask>> {
    const payload = await request<ApprovalListResponse<ApprovalTask>>(
      '/approval-center/history',
      { method: 'GET' },
      accessToken
    );
    return {
      data: Array.isArray(payload?.data) ? payload.data : [],
      facets: payload?.facets || { status: {}, category: {}, flowId: {} }
    };
  },

  async getRecordDetail(
    accessToken: string,
    workflowType: string,
    workflowId: string
  ): Promise<ApprovalRecordDetail> {
    return request<ApprovalRecordDetail>(
      `/approval-center/${encodeURIComponent(workflowType)}/${encodeURIComponent(workflowId)}`,
      { method: 'GET' },
      accessToken
    );
  },

  async getTimeline(accessToken: string, instanceId: string): Promise<ApprovalTimeline> {
    return request<ApprovalTimeline>(
      `/approval-center/instances/${encodeURIComponent(instanceId)}/timeline`,
      { method: 'GET' },
      accessToken
    );
  },

  async postAction(
    accessToken: string,
    taskId: string,
    actionKey: string,
    payload: { comment?: string; idempotencyKey?: string } = {}
  ): Promise<ApprovalActionResult> {
    return request<ApprovalActionResult>(
      `/approval-center/tasks/${encodeURIComponent(taskId)}/actions/${encodeURIComponent(actionKey)}`,
      { method: 'POST', body: JSON.stringify(payload) },
      accessToken
    );
  },

  async withdrawExpense(accessToken: string, id: string): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(
      `/expense-reports/${encodeURIComponent(id)}/withdraw`,
      { method: 'POST' },
      accessToken
    );
  },

  async withdrawLoanAdvance(accessToken: string, id: string): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(
      `/finance/employee-loans/advances/${encodeURIComponent(id)}/withdraw`,
      { method: 'POST' },
      accessToken
    );
  },

  async withdrawLoanWriteoff(accessToken: string, id: string): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(
      `/finance/employee-loans/writeoffs/${encodeURIComponent(id)}/withdraw`,
      { method: 'POST' },
      accessToken
    );
  },

  async cancelLeave(accessToken: string, id: string): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(
      `/leave/requests/${encodeURIComponent(id)}/cancel`,
      { method: 'POST' },
      accessToken
    );
  }
};

export const mobilePushApi = {
  async registerToken(
    accessToken: string,
    params: { deviceId: string; pushToken: string; platform: 'ios' | 'android'; appVersion?: string }
  ): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(
      '/push/register',
      { method: 'POST', body: JSON.stringify(params) },
      accessToken
    );
  },

  async unregisterToken(
    accessToken: string,
    params: { deviceId: string }
  ): Promise<{ success: boolean }> {
    return request<{ success: boolean }>(
      '/push/register',
      { method: 'DELETE', body: JSON.stringify(params) },
      accessToken
    );
  }
};

export const mobileActivityApi = {
  async getFeed(accessToken: string, limit = 20): Promise<ActivityFeedResponse> {
    const payload = await request<ActivityFeedResponse>(
      `/mobile/activity-feed?limit=${limit}`,
      { method: 'GET' },
      accessToken
    );
    return {
      items: Array.isArray(payload?.items) ? payload.items : []
    };
  }
};

const normalizeRDProject = (raw: any): RDProject => ({
  id: String(raw?.id ?? ''),
  name: String(raw?.name ?? ''),
  description: raw?.description ?? '',
  status: raw?.status ?? 'Planning',
  priority: raw?.priority ?? 'Medium',
  progress: raw?.progress ?? 0,
  startDate: raw?.startDate ?? raw?.start_date ?? undefined,
  targetDate: raw?.targetDate ?? raw?.target_date ?? undefined,
  teamLeadId: raw?.teamLeadId ?? raw?.team_lead_id ?? undefined,
  teamLeadName: raw?.teamLeadName ?? raw?.users_rd_projects_team_lead_idTousers?.name ?? undefined,
  unfinishedTaskCount: raw?.unfinishedTaskCount ?? undefined,
  createdAt: raw?.createdAt ?? raw?.created_at ?? undefined,
  updatedAt: raw?.updatedAt ?? raw?.updated_at ?? undefined,
});

const normalizeRDTask = (raw: any): RDTask => ({
  id: String(raw?.id ?? ''),
  taskNo: raw?.taskNo ?? raw?.task_no ?? undefined,
  projectId: raw?.projectId ?? raw?.project_id ?? undefined,
  projectName: raw?.projectName ?? raw?.rd_projects?.name ?? undefined,
  title: String(raw?.title ?? ''),
  description: raw?.description ?? '',
  expectation: raw?.expectation ?? '',
  status: raw?.status ?? 'New',
  priority: raw?.priority ?? 'Medium',
  assignedTo: raw?.assignedTo ?? raw?.assigned_to ?? undefined,
  assignedToName: raw?.assignedToName ?? raw?.users_rd_tasks_assigned_toTousers?.name ?? undefined,
  dueDate: raw?.dueDate ?? raw?.due_date ?? undefined,
  completedAt: raw?.completedAt ?? raw?.completed_at ?? undefined,
  createdAt: raw?.createdAt ?? raw?.created_at ?? undefined,
  updatedAt: raw?.updatedAt ?? raw?.updated_at ?? undefined,
  category: raw?.category ?? undefined,
  customerId: raw?.customerId ?? raw?.customer_id ?? undefined,
  customerName: raw?.customerName ?? undefined,
});

export const mobileRDApi = {
  async getProjects(accessToken: string, fields?: string): Promise<RDProject[]> {
    const params = fields ? `?fields=${fields}` : '';
    const payload = await request<RDProjectsResponse | RDProject[]>(
      `/rd-projects${params}`,
      { method: 'GET' },
      accessToken
    );
    const items = Array.isArray(payload) ? payload : (payload?.data || payload?.items || []);
    return items.map(normalizeRDProject);
  },

  async getProjectById(accessToken: string, projectId: string): Promise<RDProject> {
    const payload = await request<any>(
      `/rd-projects/${encodeURIComponent(projectId)}`,
      { method: 'GET' },
      accessToken
    );
    return normalizeRDProject(payload);
  },

  async createProject(accessToken: string, data: RDProjectUpsertPayload): Promise<RDProject> {
    const payload = await request<any>(
      '/rd-projects',
      { method: 'POST', body: JSON.stringify(data) },
      accessToken
    );
    return normalizeRDProject(payload);
  },

  async updateProject(accessToken: string, projectId: string, data: Partial<RDProjectUpsertPayload>): Promise<RDProject> {
    const payload = await request<any>(
      `/rd-projects/${encodeURIComponent(projectId)}`,
      { method: 'PUT', body: JSON.stringify(data) },
      accessToken
    );
    return normalizeRDProject(payload);
  },

  async deleteProject(accessToken: string, projectId: string): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(
      `/rd-projects/${encodeURIComponent(projectId)}`,
      { method: 'DELETE' },
      accessToken
    );
  },

  async getMyTasks(accessToken: string): Promise<RDTask[]> {
    const payload = await request<RDTasksResponse | RDTask[]>(
      '/rd-tasks/my',
      { method: 'GET' },
      accessToken
    );
    const items = Array.isArray(payload) ? payload : (payload?.data || []);
    return items.map(normalizeRDTask);
  },

  async getTasksByProject(accessToken: string, projectId: string, page = 1, limit = 50): Promise<RDTask[]> {
    const payload = await request<RDTasksResponse>(
      `/rd-tasks/project/${encodeURIComponent(projectId)}?page=${page}&limit=${limit}`,
      { method: 'GET' },
      accessToken
    );
    const items = payload?.data || [];
    return items.map(normalizeRDTask);
  },

  async getTaskById(accessToken: string, taskId: string): Promise<RDTask> {
    const payload = await request<any>(
      `/rd-tasks/${encodeURIComponent(taskId)}`,
      { method: 'GET' },
      accessToken
    );
    return normalizeRDTask(payload);
  },

  async createTask(accessToken: string, data: RDTaskUpsertPayload): Promise<RDTask> {
    const payload = await request<any>(
      '/rd-tasks',
      { method: 'POST', body: JSON.stringify(data) },
      accessToken
    );
    return normalizeRDTask(payload);
  },

  async updateTask(accessToken: string, taskId: string, data: Partial<RDTaskUpsertPayload>): Promise<RDTask> {
    const payload = await request<any>(
      `/rd-tasks/${encodeURIComponent(taskId)}`,
      { method: 'PUT', body: JSON.stringify(data) },
      accessToken
    );
    return normalizeRDTask(payload);
  },

  async updateTaskStatus(accessToken: string, taskId: string, status: string): Promise<RDTask> {
    const payload = await request<any>(
      `/rd-tasks/${encodeURIComponent(taskId)}/status`,
      { method: 'PUT', body: JSON.stringify({ status }) },
      accessToken
    );
    return normalizeRDTask(payload);
  },

  async deleteTask(accessToken: string, taskId: string): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(
      `/rd-tasks/${encodeURIComponent(taskId)}`,
      { method: 'DELETE' },
      accessToken
    );
  },
};
