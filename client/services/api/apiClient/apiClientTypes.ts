export interface ProdIssueAutomationSettings {
  enabled: boolean;
  defaultCustomerId: string | null;
  defaultAssigneeId: string | null;
  dedupWindowMinutes: number;
  frequencyThreshold: number;
  pollIntervalMinutes: number;
  systemUserId: string | null;
  /** 权限拒绝 403 联动：系统日志 / 飞书 / 建单拉群（工单自动化页「权限审计」Tab） */
  accessDenialAutomationEnabled: boolean;
  accessDenialSystemLogEnabled: boolean;
  accessDenialFeishuChatId: string;
  accessDenialCreateTicketAndGroup: boolean;
  accessDenialCooldownSeconds: number;
  /** Default watchers for automation when a module has no per-module watchers configured */
  globalWatcherIds: number[];
  moduleWatchers: Record<string, number[]>;
  skills: ProdIssueSkillItem[];
}

export interface ProdIssueSkillItem {
  id: number;
  title: string;
  content: string | null;
  sortOrder: number;
}

export interface ErrorReportListItem {
  id: number;
  source: string;
  module_id: string | null;
  raw_message_summary: string;
  status: string;
  ticket_id: number | null;
  created_at: string;
  path_or_url: string | null;
  occurrence_count: number;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  user_avatar_url: string | null;
}

export interface ErrorReportDetail extends ErrorReportListItem {
  raw_message: string | null;
  stack_trace: string | null;
  stack_fingerprint: string;
  method: string | null;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  user_avatar_url: string | null;
  preprocessed_at: string | null;
  request_id: string | null;
  updated_at: string | null;
}

export interface CrewDutyItem {
  id: number;
  date: string;
  memberId: number;
  memberName: string;
  memberAvatar: string | null;
  type: 'duty' | 'day_off';
  createdAt?: string;
  updatedAt?: string;
}

export interface QuotationDeliveryMode {
  id: number;
  code: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  remark: string | null;
}

export interface QuotationDeliveryModeBody {
  code: string;
  name: string;
  sort_order?: number;
  is_active?: boolean;
  remark?: string | null;
}

export interface QuotationFunctionItemResource {
  id?: number;
  resource_type: string;
  resource_id: string;
  sort_order?: number;
}

export interface QuotationFunctionItem {
  id: number;
  delivery_mode_id: number;
  resource_version_id: string;
  product_line_id: string | null;
  name: string;
  description: string | null;
  sort_order: number;
  quotation_function_item_resources?: QuotationFunctionItemResource[];
}

export interface QuotationFunctionItemBody {
  resourceVersionId: string;
  productLineId?: string | null;
  name: string;
  description?: string | null;
  sortOrder?: number;
  resources: Array<{ resourceType: string; resourceId: string }>;
}

export interface ProjectDeliveryFunctionList {
  id: number;
  project_id: number;
  delivery_mode_id: number;
  name: string | null;
  function_item_ids: number[];
  delivery_mode_name?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ProjectDeliveryFunctionListBody {
  delivery_mode_id: number;
  name?: string | null;
  function_item_ids: number[];
}

/** Menu tree: key -> root node { name, uid, children: MenuNode[] }. */
export type MenuTreeRoot = Record<string, { name?: string; uid?: string; children?: MenuTreeNode[] }>;
export interface MenuTreeNode {
  name?: string;
  uid?: string;
  id?: string;
  code?: string;
  children?: MenuTreeNode[];
}
/** Strategy tree: array of groups { name, code, children: { name, code }[] }. */
export interface StrategyGroup {
  name?: string;
  code?: string;
  uid?: string;
  children?: Array<{ name?: string; code?: string; uid?: string }>;
}
export interface DeliveryFunctionListPreview {
  menus: MenuTreeRoot | null;
  strategies: StrategyGroup[] | null;
  features: Array<{ id: string; label: string; code?: string }>;
}

// ==================== AI Chat Session & History Types ====================

/** Chat session summary returned by GET /ai/sessions */
export interface AiChatSession {
  session_id: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  /** First user message as preview title (populated client-side or by future backend enhancement) */
  preview_title?: string | null;
}

/** Single chat message row returned by GET /ai/history */
export interface AiChatHistoryMessage {
  role: 'user' | 'assistant' | 'system';
  content: string | null;
  content_json?: unknown;
  provider: string | null;
  created_at: string;
}

/** Response from POST /ai/sessions/:sessionId/terminate */
export interface AiChatTerminateResponse {
  terminated: boolean;
  sessionId: string;
  deletedHistoryCount: number;
  deletedAttachmentCount: number;
}
