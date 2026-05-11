export interface ProdIssueAutomationSettings {
  autoCreateIssue: boolean;
  autoAssignIssue: boolean;
  issueTemplate?: string;
}

export interface ProdIssueSkillItem {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
}

export interface ErrorReportListItem {
  id: string;
  errorTitle: string;
  errorMessage: string;
  occurrenceCount: number;
  firstOccurredAt: string;
  lastOccurredAt: string;
  status: 'open' | 'resolved' | 'ignored';
}

export interface ErrorReportDetail extends ErrorReportListItem {
  raw_message: string | null;
  stack_trace: string | null;
  stack_fingerprint: string;
  method: string | null;
  user_id: string | null;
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

export type MenuTreeRoot = Record<string, { name?: string; uid?: string; children?: MenuTreeNode[] }>;

export interface MenuTreeNode {
  name?: string;
  uid?: string;
  id?: string;
  code?: string;
  children?: MenuTreeNode[];
}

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
