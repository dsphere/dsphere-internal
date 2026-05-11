
export enum CustomerStatus {
  New = 'New',
  Active = 'Active',
  Prospect = 'Prospect',
  Churned = 'Churned',
  InActive = 'InActive',
  Competitor = 'Competitor',
  Misleads = 'Misleads'
}

export enum InteractionType {
  Email = 'Email',
  Call = 'Call',
  Meeting = 'Meeting',
  Note = 'Note'
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  roles?: string[];
  title?: string;
  phone?: string;
  location?: string;
  avatarUrl?: string;
  signature?: string;
  pageAccess?: string[];
  /** Merged role + LoggedInUser baseline; includes legacy keys and future UI_* / API_* tokens */
  permissions?: string[];
  uiPermissions?: string[];
  apiPermissions?: string[];
  managerId?: string;
  managerName?: string;
  preferences?: any;
  /** Multi-tenant: the tenant this session is scoped to. Null in single-tenant / pre-migration mode. */
  tenantId?: string | null;
  tenantSlug?: string | null;
  tenantName?: string | null;
}

/** One entry in the tenant chooser when a user belongs to multiple tenants. */
export interface TenantMembership {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
}

/**
 * Login response returned when the user belongs to multiple tenants.
 * The client must display a TenantSelector and call POST /api/auth/select-tenant.
 */
export interface TenantSelectionRequired {
  requiresTenantSelection: true;
  tenantSelectionToken: string;
  tenants: TenantMembership[];
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: string;
  ipAddress?: string;
  createdAt: string;
}

export interface AiCallAuditLog {
  id: string;
  requestId?: string | null;
  skillName: string;
  userId?: string | null;
  userName?: string | null;
  source?: string | null;
  sessionOrTraceId?: string | null;
  durationMs?: number | null;
  resultStatus?: string | null;
  userInput?: string | null;
  aiOutput?: string | null;
  requestParams?: string | null;
  responseSummary?: string | null;
  createdAt: string;
}

export interface AiCallAuditLogsResponse {
  data: AiCallAuditLog[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

/** Row from GET /api/audit/access-permission-denials */
export interface AccessPermissionDenialLog {
  id: string;
  userId?: string | null;
  userName?: string | null;
  denialKind: string;
  requiredPermission?: string | null;
  moduleCode?: string | null;
  httpMethod: string;
  path: string;
  /** Client-reported SPA path when the denial was recorded (pathname + query + hash). */
  pageUri?: string | null;
  ipAddress?: string | null;
  createdAt: string;
}

export interface AccessPermissionDenialsResponse {
  data: AccessPermissionDenialLog[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface Contact {
  id: string;
  name: string;
  gender?: 'Male' | 'Female';
  role: string;
  email: string;
  phone: string;
  followingMember?: string;
  communicationChannel?: string;
}

export interface CustomerAddress {
  id: string;
  type: string;
  address: string;
}

export interface BankAccount {
  id: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  routingNumber?: string;
  swiftCode?: string;
  currency: string;
}

export interface Interaction {
  id: string;
  type: InteractionType;
  date: string;
  summary: string;
  details: string; // Now contains HTML
  sentiment?: 'Positive' | 'Neutral' | 'Negative';
  createdBy?: string;
  contactId?: string;
  contactName?: string;
}

export interface Customer {
  id: string;
  companyName: string;
  shortName?: string;
  industry: string;
  region?: string;
  country?: string;
  city?: string;
  status: CustomerStatus;
  salesChannel?: 'Direct Selling' | 'Agency Factor';
  agencyId?: string; // Linked Agency ID
  annualRevenue?: number;
  employeeCount?: number;
  phoneNumber?: string;
  taxId?: string;
  location?: string;
  addresses: CustomerAddress[];
  website: string;
  supplierPlatform?: string;
  logo?: string;
  contacts: Contact[];
  bankAccounts?: BankAccount[];
  interactions: Interaction[];
  orders?: Order[];
  followingSalesMember?: string | null;
  productLineId?: string | null;
  tags: string[];
  salesModuleIds?: string[];
  importBackground?: string;
  createdAt?: string;
  updatedAt?: string;
  lastInteractionDate?: string;
  lastInteractionSummary?: string;

  // Agency specific fields (optional on Customer type to allow shared usage in Drawer)
  agencyName?: string; // This can be the name of the linked agency OR the name of the agency itself if this object IS an agency
  type?: 'Personal' | 'Organization';
  partnershipStatus?: 'Active' | 'Negotiating' | 'Denied';
  agentLevel?: 'Diamond' | 'Gold' | 'Silver' | 'Personal';
}

export interface CustomerRegistrationMailConfig {
  id: string;
  name: string;
  imapHost: string;
  imapPort: string;
  imapUser: string;
  imapPass: string;
  mailFolder: string;
  subjectFilter: string;
  contentKeywords: string;
  productLineId?: string | null;
  enabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Agency extends Customer {
  agencyName: string;
  type: 'Personal' | 'Organization';
  partnershipStatus: 'Active' | 'Negotiating' | 'Denied';
  agentLevel: 'Diamond' | 'Gold' | 'Silver' | 'Personal';
  accountManager?: string | null;  // agencies.account_manager - valid for Agency only
}

export interface ProductFeature {
  id: string;
  name: string;
  description?: string;
  category: 'Functionality' | 'Service' | 'Storage';
  deploymentTypes?: string[]; // e.g. ['SaaS', 'On-Premises']
  priceDsphere: number;
  minUnitLimit?: number;
  isOptional?: boolean;
  unitCategory?: 'Product User' | 'Storage Capacity' | 'Bandwidth' | 'Concurrency' | 'Instance';
  productLineId?: string | null;
  resourceMenuRef?: QATestCaseResourceMenuRefV1[] | null;
}

export interface PaymentScheduleItem {
  id: string;
  date: string;
  amount: number;
  status?: 'Pending' | 'Paid';
}

export interface Order {
  id: string;
  customerId: string;
  companyName?: string;
  projectName: string;
  startDate: string;
  endDate: string;
  requirement: string;
  deploymentType: 'SaaS' | 'On-Premises' | 'Semi-SaaS';
  payMode: 'Annual' | 'OneTime' | 'Installment';
  orderType: 'New' | 'Renew' | 'Upgrade';
  productFeatures?: string[];
  contractUrl?: string;
  userCount: number;
  totalPrice: number;
  agreedUnitPrice?: number;
  receivedPayment: number;
  invoiceUrl?: string;
  licenseUrl?: string;
  paymentSchedule?: PaymentScheduleItem[];
  accountManager?: string;
  quoteId?: string;
  createdBy?: string;
}

/** 销售阶段：覆盖从商机到合同签署的完整售前+商务流程 */
export type SalesPhase = 'Initiating' | 'Initiated' | 'Quoting' | 'Contracted' | 'Cancelled';

/** 交付状态：描述实际执行进展 */
export type DeliveryStatus = 'Not Started' | 'Delivering' | 'Completed' | 'On Hold';

export const SALES_PHASES: SalesPhase[] = ['Initiating', 'Initiated', 'Quoting', 'Contracted', 'Cancelled'];
export const DELIVERY_STATUSES: DeliveryStatus[] = ['Not Started', 'Delivering', 'Completed', 'On Hold'];

/**
 * 将旧的单一 status 映射到新的双字段模型。
 * 仅用于兼容旧数据迁移/显示，新创建的项目直接使用 salesPhase + deliveryStatus。
 */
export function migrateLegacyStatus(legacyStatus: 'Planning' | 'In Progress' | 'Completed' | 'On Hold'): {
  salesPhase: SalesPhase;
  deliveryStatus: DeliveryStatus;
} {
  const mapping: Record<string, { salesPhase: SalesPhase; deliveryStatus: DeliveryStatus }> = {
    'Planning':     { salesPhase: 'Initiating',  deliveryStatus: 'Not Started' },
    'In Progress':  { salesPhase: 'Contracted',  deliveryStatus: 'Delivering' },
    'Completed':    { salesPhase: 'Contracted',  deliveryStatus: 'Completed' },
    'On Hold':      { salesPhase: 'Contracted',  deliveryStatus: 'On Hold' },
  };
  return mapping[legacyStatus] ?? { salesPhase: 'Initiating', deliveryStatus: 'Not Started' };
}

/** 默认可见性过滤：不展示已取消的项目 */
export function isVisibleProject(project: Pick<Project, 'salesPhase'>): boolean {
  return project.salesPhase !== 'Cancelled';
}

export interface Project {
  id: string;
  customerId: string;
  /** Sales project owner (user id); optional. Use null in forms to clear on save. */
  ownerId?: string | null;
  /** ISO timestamp from server; used for default ordering (e.g. ticket sales project pick). */
  createdAt?: string;
  customerName?: string;
  customerShortName?: string;
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  status: 'Planning' | 'In Progress' | 'Completed' | 'On Hold';
  salesPhase: SalesPhase;
  deliveryStatus: DeliveryStatus;
  members: string[]; // List of involved member IDs
  memberNames?: string[]; // List of involved member Names (for display)
  productLineIds?: string[]; // List of associated product line IDs
  updatedAt?: string;
  unfinishedTaskCount?: number;
  staleDays?: number | null;
  nextActionDate?: string | null;
  nextActionOverdue?: boolean;
  stageChecklistWarning?: boolean;
  stageGateMode?: 'off' | 'warning' | 'hard_stop';
  stageGateThreshold?: number;
  stageGateScore?: number;
  stageGateMissingFields?: string[];
  healthScore?: number;
  healthScoreReasons?: string[];
  winProbability?: number;
  blockerCount?: number;
  blockerAgingBuckets?: {
    medium: number;
    high: number;
    critical: number;
  };
  oldestBlockerDays?: number;
  stakeholderCoveragePct?: number;
  coveredStakeholderRoles?: string[];
  missingStakeholderRoles?: string[];
  forecastSlippageDays?: number;
  forecastRisk?: 'Low' | 'Medium' | 'High';
  linkWarnings?: string[];
}

export interface ProjectEventTag {
  id: number;
  name: string;
  usageCount?: number;
}

export interface ProjectEvent {
  id: string;
  projectId: string;
  type: string;
  description: string;
  createdBy: string;
  createdAt: string;
  tags: ProjectEventTag[];
}

export interface CustomerFollowUp {
  id: string;
  customerId: string;
  type: 'Update' | 'Milestone' | 'Issue' | string;
  description: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CustomerMarketingDoc {
  id: string;
  customerId: string | null;
  name: string;
  type: 'Brochure' | 'Datasheet' | 'Whitepaper' | 'CaseStudy' | 'Presentation' | 'Video' | 'Other';
  sourceType: 'Upload' | 'URL';
  filePath: string | null;
  url: string | null;
  fileType: string | null;
  fileSize: string | null;
  comments: string | null;
  uploadedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDeployLog {
  id: number;
  customerId: number;
  title: string;
  content: string | null;
  environment: string | null;
  version: string | null;
  deployDate: string | null;
  status: 'Planned' | 'In Progress' | 'Completed' | 'Failed' | 'Rolled Back';
  encrypted: boolean;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeploymentHistory {
  id: string;
  customerId: string;
  customerName?: string;
  salesProjectId?: string;
  salesProjectName?: string;
  environment: 'Customer_IDC' | 'Dsphere_Cloud';
  status: 'In Progress' | 'Canceled' | 'Completed';
  productLineId: string;
  productLineName?: string;
  date: string;
  members: (number | string)[];
  memberNames?: string[];
  resourceIds?: string[];
  description?: string;
  resources?: string;
  credentials?: string;
  linkWarnings?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export type DeliveryPhaseStage = 'pre_poc' | 'poc' | 'pre_prod' | 'prod';

export interface DeliveryPhaseChecklistItem {
  id: number;
  stage: string;
  sortOrder: number;
  title: string;
  isRequired: boolean;
  isCompleted: boolean;
  completedAt: string | null;
  note: string | null;
  isSystem: boolean;
  parentId: number | null;
  children?: DeliveryPhaseChecklistItem[];
}

export interface DeliveryPhaseChecklistTemplateItem {
  id: number;
  stage: DeliveryPhaseStage;
  sortOrder: number;
  title: string;
  isRequired: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DeliveryPhaseTransition {
  id: number;
  fromStage: string | null;
  toStage: string;
  userId: number | null;
  userName: string | null;
  createdAt: string;
  note: string | null;
}

export interface DeliveryPhaseAttachment {
  id: number;
  projectId: number;
  stage: string;
  name: string;
  filePath: string;
  fileType: string | null;
  fileSize: number | null;
  note: string | null;
  createdAt: string;
}

export interface DeliveryPhaseOverview {
  projectId: number;
  currentStage: DeliveryPhaseStage;
  phaseCompleted?: boolean;
  phaseCompletedAt?: string | null;
  stageEnteredAt: Record<string, string | null>;
  stageUpdatedAt: Record<string, string | null>;
  outputs: Record<string, Record<string, unknown>>;
  checklist: Record<string, DeliveryPhaseChecklistItem[]>;
  attachments?: Record<string, DeliveryPhaseAttachment[]>;
  transitions: DeliveryPhaseTransition[];
}

export interface DeploymentResource {
  id: string;
  customerId: string;
  customerName?: string;
  productLineId: string;
  productLineName?: string;
  environment: 'Customer_IDC' | 'Dsphere_Cloud';
  resourceCategory: string;
  requiredLevel: 'Required' | 'Optional';
  categoryPurpose?: string;
  itemNo?: number | null;
  resourceType: string;
  database?: string;
  quantity?: string;
  configuration?: string;
  resourceName: string;
  usageDescription?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AsyncJob<T = any> {
  id: string;
  type: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  progress?: number;
  payload?: any;
  result?: T | null;
  error?: string | null;
  traceId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PrdEvaluationMeta {
  model?: string;
  promptVersion?: string;
  confidence?: number | null;
  provider?: string;
  modelName?: string;
  modelVersion?: string | null;
  traceId?: string | null;
}

export interface PRDDocument {
  id: string;
  name: string;
  file_path?: string;
  version?: string;
  owner_id?: number | null;
  ownerName?: string | null;
  ownerAvatarUrl?: string | null;
  status?: 'Draft' | 'Evaluating' | 'Approved' | 'Rejected';
  risk_evaluation?: string;
  aiEvaluationMeta?: PrdEvaluationMeta;
  updated_at?: string;
}

export interface QuoteItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface Quote {
  id: string;
  customerId: string;
  customerName?: string;
  customerShortName?: string;
  projectId?: string;
  projectName?: string;
  quoteNumber: string;
  title: string;
  status: 'Draft' | 'Review' | 'Approved' | 'Sent' | 'Accepted' | 'Rejected';
  recipient: 'Customer' | 'Agent';
  agentLevel?: 'Diamond' | 'Gold' | 'Silver' | 'Personal';
  issueDate: string;
  validUntil: string;
  totalAmount: number;
  notes?: string;
  description?: string;
  items: QuoteItem[];
  createdBy?: string;
  deploymentType?: 'SaaS' | 'On-Premises' | 'Semi-SaaS';
  quoteType?: 'Standard' | 'Customized';
  payMode?: 'Annual' | 'OneTime' | 'Installment';
  unitCategory?: 'User Count' | 'User Concurrency';
  userCount?: number;
  agencyId?: string;
  upgradeUnitPrice?: number;
  productFeatures?: string[];
}

export type ViewState = 'HOME' | 'DASHBOARD' | 'LIST' | 'AGENCY' | 'DETAIL' | 'MEMBERS' | 'SALES' | 'PROJECTS' | 'PROJECT_DETAIL' | 'AUDIT' | 'SETTINGS' | 'PROFILE' | 'AI_CHAT' | 'EXPENSE_CLAIM' | 'TICKETS' | 'RD_PROJECTS' | 'RECRUITMENT' | 'EMAIL' | 'TASKS' | 'TECHNICAL_CENTER' | 'PRODUCT_ROADMAP' | 'LICENSE' | 'RESOURCE_VERSION_DETAIL';

export interface Announcement {
  id: string;
  title: string;
  content: string;
  type: 'info' | 'warning' | 'success' | 'error';
  isActive: boolean;
  startDate?: string;
  endDate?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface JobPosting {
  id: string;
  title: string;
  department?: string;
  location?: string;
  type?: 'Full-time' | 'Part-time' | 'Contract' | 'Internship';
  status: 'Open' | 'Closed' | 'Draft' | 'On Hold';
  description?: string;
  requirements?: string;
  salaryRange?: string; // mapped from salary_range
  postedDate?: string; // mapped from posted_date
  createdAt?: string;
}

export interface EducationRecord {
  institution: string;
  degree: string;
  field?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
}

export interface WorkExperience {
  company: string;
  position: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  keywords?: string[];
}

export interface ProjectExperience {
  name: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  role?: string;
  technologies?: string[];
}

export interface Certificate {
  name: string;
  issuer?: string;
  issueDate?: string;
  expiryDate?: string;
  credentialId?: string;
}

export interface Candidate {
  id: string;
  jobId?: string; // mapped from job_id
  jobTitle?: string;
  ownerId?: string;
  name: string;
  email: string;
  phone?: string;
  age?: number;
  gender?: 'Male' | 'Female' | 'Other' | 'Prefer not to say';
  resumeUrl?: string; // mapped from resume_url
  status: 'New' | 'Screening' | 'Interview' | 'Offer' | 'Hired' | 'Rejected';
  rating?: number;
  stability?: 'High' | 'Medium' | 'Low';
  skills?: string;
  notes?: string;
  parsedData?: any; // mapped from parsed_data
  educationHistory?: EducationRecord[]; // mapped from education_history
  workExperience?: WorkExperience[]; // mapped from work_experience
  projectExperience?: ProjectExperience[]; // mapped from project_experience
  certificates?: Certificate[]; // mapped from certificates
  nextAction?: string;
  nextActionDueAt?: string;
  sourceChannel?: string;
  offerStatus?: 'None' | 'Pending' | 'Accepted' | 'Declined';
  rejectionReason?: string;
  joinedAt?: string;
  daysInStage?: number;
  createdAt?: string;
  evaluation?: {
    id: number;
    overallScore: number;
    recommendation: string;
    summary: string;
    strengths?: string[];
    weaknesses?: string[];
    skillsMatch?: number;
    experienceMatch?: number;
    educationMatch?: number;
  };
}

export interface RDProject {
  id: string;
  name: string;
  description?: string;
  status: 'Planning' | 'In Progress' | 'Testing' | 'Completed' | 'On Hold' | 'Cancelled';
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  startDate?: string;
  endDate?: string;
  targetDate?: string;
  budget?: number;
  actualCost?: number;
  teamLeadId?: string;
  teamLeadName?: string;
  members: string[]; // Array of member IDs
  memberNames?: string[]; // Array of member names for display
  customerIds?: string[]; // Array of customer IDs
  tags?: string[];
  progress?: number; // 0-100 percentage
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
  unfinishedTaskCount?: number;
  productLineId?: string | null;
  productLineName?: string | null;
  productLineLogoUrl?: string | null;
}

export interface RDProjectWeeklyReport {
  id: string;
  projectId: string;
  periodStart?: string;
  periodEnd?: string;
  generatedBy?: string;
  generatedByName?: string;
  content?: string;
  rows?: Array<{
    section: string;
    insight: string;
    action: string;
  }>;
  stats?: {
    byAssignee?: Record<string, number>;
    byPriority?: Record<string, number>;
    byCustomer?: Record<string, number>;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface RDTask {
  id: string;
  taskNo?: number;
  projectId: string;
  title: string;
  description?: string;
  expectation?: string;
  /** Canonical workflow labels plus any custom value (rd_tasks.status is VARCHAR). */
  status: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  assignedTo?: string;
  assignedToName?: string;
  assigneeType?: 'member' | 'agent';
  assigneeAgentType?: VibeCodingIdeType;
  assigneeAgentName?: string;
  followerIds?: string[];
  followerNames?: string[];
  createdBy?: string;
  createdByName?: string;
  dueDate?: string;
  completedAt?: string;
  createdAt?: string;
  attachments?: string[]; // Array of file URLs
  updatedAt?: string;
  customerIds?: string[]; // Array of customer IDs
  customerNames?: string[]; // Array of customer names
  customerShortNames?: string[]; // Array of customer short names
  category?: 'Product Demand' | 'Issue' | 'Dev Task' | 'Test Task' | 'Product Task';
  productModule?: 'Backend' | 'Frontend' | 'Client';
  prdLink?: string;
  ticketIds?: string[]; // Array of linked ticket IDs
  ticketTitles?: string[]; // Array of linked ticket titles
  followUpCount?: number;
  latestFollowUp?: {
    content: string;
    userName: string;
    createdAt: string;
  };
  relatedCustomerIds?: string[];
  projectName?: string;
  productLineId?: string; // Linked product line ID
  productLineName?: string; // Product line name for display
  productLineLogoUrl?: string;
  productRequirementId?: string; // Linked product requirement ID
  productPage?: string; // Product page/menu
  iterationId?: string; // Linked product iteration ID
  iterationName?: string; // Iteration name for display
  envServerAddress?: string;
  envBackendBranch?: string;
  envFrontendBranch?: string;
  envExtensionBaseBranch?: string;
  envExtensionBizBranch?: string;
  envBrowserVersionMac?: string;
  envBrowserVersionWindows?: string;
  envExtensionBaseVersion?: string;
  envExtensionBizVersion?: string;
  envUserAccount?: string;
  envUserPassword?: string;
  cursorBranch?: string;
  /** AI / cursor-agent pipeline progress label (POST /api/automation/v1/rd-tasks/:id/state) */
  aiWorkflowProgress?: string;
  blockedByTaskId?: string;
  blockedByTaskTitle?: string;
  blockerReason?: string;
  parentId?: string;
  parentTaskTitle?: string;
  hasChildren?: boolean;
  qaModuleId?: string;
  qaModuleName?: string;
  qaModulePath?: string;
  qaResourceMenuRef?: QATestCaseResourceMenuRefV1 | null;
  severity?: string | null;
  blockedDays?: number;
  slaCountdownDays?: number | null;
  isAtRisk?: boolean;
  linkWarnings?: string[];
}

export interface RDTaskFollowUp {
  id: string;
  taskId: string;
  userId: string;
  userName?: string;
  userAvatar?: string;
  content: string;
  createdAt: string;
}

export interface RDTaskSavedView {
  id: string;
  name: string;
  filters: Record<string, string>;
}

export interface ApprovalCenterRecord {
  id: string;
  workflowId: string;
  workflowType: 'expense' | 'leave' | 'payment';
  description?: string;
  amountAnnotation?: string | null;
  createdDate: string | null;
  pendingDate: string | null;
  creator: string;
  creatorAvatarUrl?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'withdraw';
}

export type ApprovalCenterStepState = 'done' | 'current' | 'upcoming' | 'rejected';

export interface ApprovalCenterApprovalStep {
  key: string;
  label: string;
  assigneeName?: string | null;
  assigneeAvatarUrl?: string | null;
  state: ApprovalCenterStepState;
}

/** Structured counterparty + account for payment (employee loan) approval detail; includes copy-friendly fields. */
export interface ApprovalCenterCounterpartyDetail {
  entityId?: string | null;
  entityName?: string | null;
  entityType?: string | null;
  entityRemark?: string | null;
  accountId?: string | null;
  accountType?: string | null;
  bankName?: string | null;
  branchName?: string | null;
  /** Full bank account number when loaded from DB (approver view). */
  accountNumber?: string | null;
  alipayLogonId?: string | null;
  accountHolder?: string | null;
  cnapsCode?: string | null;
  bankRegion?: string | null;
  displayPayeeLine?: string | null;
  snapshotFields?: Array<{ key: string; value: string }>;
}

export interface ApprovalCenterRecordDetail {
  workflowType: 'expense' | 'leave' | 'payment' | 'sick';
  workflowId: string;
  createdDate: string | null;
  pendingDate: string | null;
  creator: string;
  creatorAvatarUrl?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'withdraw';
  /**
   * When false, the current user must not see Approve/Reject in the approval-center drawer
   * (not the current step approver). Omitted/undefined keeps legacy behavior (use list row actions).
   */
  canPostApprovalActions?: boolean;
  /** Full approval chain with current step highlighting; optional for older API responses. */
  approvalSteps?: ApprovalCenterApprovalStep[];
  title?: string;
  description?: string;
  totalAmount?: number;
  currency?: string;
  approvalStage?: string;
  rejectionReason?: string;
  leaveType?: string;
  startDate?: string | null;
  endDate?: string | null;
  days?: number;
  reason?: string;
  reviewComment?: string;
  reviewedByName?: string;
  reviewedAt?: string | null;
  submittedMemberName?: string;
  reviewMemberName?: string;
  finalMemberName?: string;
  paymentItem?: string;
  quantity?: number;
  amount?: number;
  paymentType?: 'AdvancedPayment' | 'PayLater';
  notes?: string;
  /** Employee loan: 还款说明 (may duplicate `notes` for backward compatibility). */
  repaymentNote?: string | null;
  /** Employee loan: 往来实体展示文案 */
  counterpartyDisplay?: string | null;
  /** Employee loan: 收款预览一行 */
  payeePreviewLine?: string | null;
  /** Employee loan: structured counterparty / account (from DB + payee snapshot). */
  counterpartyDetail?: ApprovalCenterCounterpartyDetail | null;
}

export interface RDCodeReview {
  id: string;
  requirement: string;
  requirementIds?: string[];
  coderId?: string;
  coderName?: string;
  prompt?: string;
  aiSummaryNotes?: string;
  sourceFiles?: string[];
  reviewerId?: string;
  reviewerName?: string;
  status: 'pending' | 'pass' | 'rejected';
  evaluationResult?: string;
  conversationFolder?: string;
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductIteration {
  id: string;
  projectId?: string;
  name: string;
  productLineIds?: string[];
  requirementIds?: string[];
  priority?: 'Low' | 'Medium' | 'High' | 'Critical';
  status?: 'NotStarted' | 'InProgress' | 'Paused' | 'PendingRelease' | 'Deploying' | 'Published' | 'Released' | 'Completed' | 'Closed';
  /** 发布时写入的产品版本号；未发布前为空 */
  version?: string;
  bugfixOnly?: boolean;
  customerRequirements?: string;
  customerIds?: string[];
  customerNames?: string[];
  startDate?: string;
  endDate?: string;
  memberIds?: string[];
  memberNames?: string[];
  /** 负责人（单选） */
  ownerId?: string | null;
  ownerName?: string | null;
  goalDescription?: string;
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
  notificationSentAt?: string | null;
}

export interface RoadmapIterationTaskNode {
  id: string;
  title: string;
  status?: string;
  priority?: string;
  projectId: string;
  iterationId: string;
}

export interface RoadmapIterationNode {
  id: string;
  name: string;
  status?: string;
  priority?: string;
  projectId: string;
  projectName?: string;
  startDate?: string;
  endDate?: string;
  rdTasks: RoadmapIterationTaskNode[];
}

export interface RoadmapIterationsTreeResponse {
  productLineId: string | null;
  iterations: RoadmapIterationNode[];
}

export interface ProductRequirement {
  id: string;
  title: string;
  description?: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Pending' | 'In Progress' | 'Completed' | 'Cancelled';
  source: 'Sales Project' | 'Ticket' | 'Internal' | string;
  expectedDeliveryDate?: string;
  productManagerId?: string | null;
  productManagerName?: string | null;
  productManagerAvatarUrl?: string | null;
  requirementField?: string;
  projectRequirementId?: string;
  projectIds?: string[];
  ticketIds?: string[];
  customerIds?: string[];
  customerNames?: string[];
  productLineIds?: string[];
  productLineNames?: string[];
  iterationIds?: string[];
  createdBy?: string;
  createdByName?: string;
  updatedBy?: string;
  createdAt?: string;
  updatedAt?: string;
  projectName?: string;
}

export interface MentionOption {
  id: string;
  name: string;
  type: 'Member' | 'Contact' | 'Customer';
  avatar?: string;
  subLabel?: string;
}

export interface Ticket {
  id: string;
  customerId: string;
  customerName?: string;
  customerShortName?: string;
  title: string;
  description?: string;
  status: 'Open' | 'In Progress' | 'Pending Customer' | 'Paused' | 'Resolved' | 'Closed';
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  category?: string;
  affectRange?: 'ALL_CUSTOMERS' | string[];
  assignedTo?: string;
  assignedToName?: string;
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
  resolvedAt?: string;
  closedAt?: string;
  attachments?: any[];
  impact?: 'Low' | 'Medium' | 'High';
  urgency?: 'Low' | 'Medium' | 'High';
  environment?: 'Production' | 'Staging' | 'Testing' | 'Other';
  productModule?: string;
  rootCause?: string;
  resolutionSummary?: string;
  pendingCustomerSince?: string;
  firstRespondedAt?: string;
  firstResponseDueAt?: string;
  resolutionDueAt?: string;
  reopenedCount?: number;
  slaBreachState?: 'OnTrack' | 'AtRisk' | 'Breached';
  /** Optional sales project (PRD 055 v1.1); must match customer. */
  projectId?: string;
  projectName?: string;
  watcherIds?: string[];
}

export interface TicketWatcher {
  id: number;
  userId: string;
  userName?: string;
  userAvatar?: string;
  createdAt?: string;
}

export interface TicketComment {
  id: string;
  ticketId: string;
  userId: string;
  userName?: string;
  userAvatar?: string;
  content: string; // HTML content from rich text editor
  createdAt: string;
  updatedAt?: string;
}


export interface SalesMember extends User {
  activeClients: number;
  totalRevenue: number;
  roleTitle?: string;
  teamId?: string;
  teamName?: string;
  orgId?: string;
  employeeNo?: string;
  positionId?: string;
  lineManagerUserId?: string;
  birthDate?: string;
  joinDate?: string;
  probationEndDate?: string;
  lastWorkingDay?: string;
  firstWorkingDate?: string;
  employmentStatus?: string;
  workLocation?: string;
  resumeFileUrl?: string;
  laborContract?: string;
  personalEmail?: string;
  employmentType?: string;
  chineseIdNumber?: string;
  homeAddress?: string;
  registeredResidenceCity?: string;
  registeredResidenceFullAddress?: string;
  nation?: string;
  chineseNationality?: string;
  politicsStatus?: string;
  bankCardNumber?: string;
  bankName?: string;
  socialSecurityPaymentLocation?: string;
  socialSecurityContributionBase?: number | string;
  universityName?: string;
  major?: string;
  educationLevel?: 'ASSOCIATE' | 'BACHELOR' | 'MASTER' | 'DOCTORATE' | string;
  enrollmentDate?: string;
  graduationDate?: string;
  isFullTime?: boolean;
  campusPositionsHonors?: string;
  emergencyContactName?: string;
  emergencyContactRelationship?: 'FATHER' | 'MOTHER' | 'SPOUSE' | 'FRIEND' | string;
  emergencyContactPhone?: string;
  emergencyContactAddress?: string;
  laborContracts?: Array<{
    id: string;
    userId?: number;
    signedDate?: string;
    startDate?: string;
    endDate?: string;
    expirationReminderDays?: number | string;
    description?: string;
    contractFileUrl?: string;
  }>;
  gender?: string;
  oneChild?: boolean;
}

export interface OkrDirectoryMember {
  id: string;
  name: string;
  avatarUrl?: string | null;
  teamId?: string | null;
  managerId?: string | null;
}

export interface MemberSimpleDirectoryMember {
  id: string;
  name: string;
  avatarUrl?: string | null;
  team?: string | null;
  manager?: string | null;
}

export interface CustomerDirectoryMember {
  id: string;
  name: string;
  avatarUrl?: string | null;
  title?: string | null;
  teamName?: string | null;
}

export interface Team {
  id: string;
  name: string;
  parentId?: string;
  parentName?: string;
  children?: Team[];
  managerId?: string;
  managerName?: string;
}

export type OkrLevel = 'COMPANY' | 'TEAM' | 'MEMBER';
export type OkrObjectiveStatus = 'Draft' | 'Active' | 'At Risk' | 'Completed' | 'Archived';
export type OkrKeyResultStatus = 'Not Started' | 'On Track' | 'At Risk' | 'Completed';

export interface OkrObjective {
  id: string;
  title: string;
  description?: string;
  level: OkrLevel;
  parentObjectiveId?: string | null;
  parentObjectiveTitle?: string | null;
  linkedKeyResultId?: string | null;
  linkedKeyResultTitle?: string | null;
  linkedKeyResultIds?: string[];
  linkedKeyResultTitles?: string[];
  linkedKeyResultOwnerIds?: string[];
  linkedKeyResultOwnerNames?: string[];
  ownerUserId: number;
  ownerName?: string;
  teamId?: string | null;
  periodStart: string;
  periodEnd: string;
  status: OkrObjectiveStatus;
  progress: number;
  sortOrder?: number;
  createdBy?: number | null;
  createdByName?: string | null;
  archivedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface OkrKeyResult {
  id: string;
  objectiveId: string;
  title: string;
  description?: string;
  unit: string;
  startValue: number;
  currentValue: number;
  targetValue: number;
  weight: number;
  status: OkrKeyResultStatus;
  confidence?: number | null;
  sortOrder?: number;
  createdBy?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface OkrKrProgressFollowUp {
  id: string;
  keyResultId: string;
  followUpDate: string;
  comment: string;
  createdBy?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CloudCredential {
  id: string;
  customerId: string;
  provider: 'Aliyun' | 'AWS' | 'Azure' | 'Tencent';
  accessKeyId: string;
  accessKeySecret?: string;
  region: string;
  remark?: string;
  createdAt?: string;
}


export interface TodoLatestFollowUp {
  userName?: string;
  content: string;
  createdAt?: string;
}

export interface TodoFollowUp {
  id: string;
  todoId: string;
  userId: string;
  userName?: string;
  userAvatar?: string;
  content: string;
  createdAt?: string;
}

export interface Todo {
  id: string;
  projectId?: string;
  title: string;
  description?: string;
  status: 'Pending' | 'Completed';
  isImportant: boolean; // mapped from is_important
  dueDate?: string; // mapped from due_date
  createdAt?: string;
  assignedTo?: string;
  followerIds?: string[];
  assignedToName?: string;
  assignedToAvatar?: string;
  customerIds?: string[];
  linkedRDTaskId?: string;
  linkedRDTaskTitle?: string;
  linkedRDTaskCategory?: string;
  linkedRDProjectId?: string;
  linkedRDProjectName?: string;
  followUpCount?: number;
  latestFollowUp?: TodoLatestFollowUp;
}

export interface TodoFollowUp {
  id: string;
  todoId: string;
  content: string;
  createdBy?: string;
  createdByName?: string;
  createdByAvatar?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Attachment {
  name: string;
  url?: string;  // Full OSS URL (https://bucket.region.aliyuncs.com/filename)
  filePath?: string;  // Relative path for /api/files/ serving (legacy)
  md5?: string;  // MD5 hash for file integrity checking
  size?: number;
  type?: string;
  // Invoice Parsing Data
  invoiceAmount?: number;
  invoiceDate?: string;
  invoiceSeller?: string;
  invoiceNumber?: string;
  invoiceType?: string;
  invoiceCity?: string;
  parseFailed?: boolean;  // True if invoice parsing failed
}

export interface ExpenseClaim {
  id: string;
  userId: string;
  userName?: string;
  amount: number;
  currency: string;
  category: string;
  subcategory?: string;
  city?: string;
  date: string;
  description?: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Paid';
  attachments?: Attachment[];
  reportId?: string;
  daysInStage?: number;
  createdAt?: string;
}

export interface PaginationInfo {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: PaginationInfo;
}

export interface ExpenseReport {
  id: string;
  userId: string;
  userName?: string;
  userAvatarUrl?: string | null;
  title: string;
  description?: string;
  totalAmount: number;
  currency: string;
  status: 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Paid';
  createdAt: string;
  daysInStage?: number;
  claimCount?: number;
  approvalStage?: string;
  currentApproverId?: string;
  rejectionReason?: string;
}

export interface ExpenseReportInvoice {
  id: string;
  reportId: string;
  invoiceId?: number | null;
  name?: string;
  url?: string | null;
  filePath?: string;
  type?: string;
  invoiceAmount?: number;
  invoiceDate?: string | null;
  invoiceSeller?: string | null;
  invoiceNumber?: string | null;
  invoiceType?: string | null;
  invoiceCity?: string | null;
  category?: string | null;
  subcategory?: string | null;
  parseFailed?: boolean;
}

export interface ExpenseReportListResponse extends PaginatedResponse<ExpenseReport> {
  counts: {
    my: number;
    approval: number;
  };
}

export interface ExpenseCategory {
  id: string;
  name: string;
  subcategory?: string | null;
  icon_svg?: string | null;
  subcategory_icon_svg?: string | null;
  is_active: boolean;
}

export interface ExpenseLimit {
  id: string;
  role: string;
  categoryId: string;
  categoryName?: string;
  amount: number;
  currency: string;
}

export interface Invoice {
  id: number;
  user_id: number;
  file_name: string;
  file_path: string;
  file_url?: string;
  file_type?: string;
  file_size?: number;
  md5?: string;
  amount?: number;
  invoice_date?: string;
  invoice_number?: string;
  seller?: string;
  invoice_type?: string;
  city?: string;
  category?: string;
  subcategory?: string;
  parse_failed?: boolean;
  notes?: string;
  expense_claim_id?: number;
  is_used?: boolean;
  /** Employee loan payment order (writeoff) usage: in_flow | posted */
  employee_loan_writeoff_id?: number | null;
  employee_loan_writeoff_invoice_status?: string | null;
  employee_loan_advance_id?: number | null;
  employee_loan_advance_status?: string | null;
  employee_loan_advance_need_writeoff?: boolean | null;
  expense_report_id?: number | null;
  expense_report_status?: string | null;
  approval_completed?: boolean;
  created_at?: string;
  updated_at?: string;
}


export interface SystemRole {
  id: string;
  name: string;
  /** Optional label for lists and member UI; `name` remains the system key. */
  display_name?: string | null;
  description?: string;
  permissions: string[];
  page_access?: string[];
}

/** GET /api/roles/permission-catalog — aligns with server/config/permissions.js */
export interface RolePermissionCatalog {
  verbs: string[];
  apiByModule: Array<{
    module: string;
    label: string;
    /** Representative `/api/...` route prefixes (see server/config/permissions.js). */
    routeHint: string;
    items: Array<{ key: string; label: string }>;
  }>;
  uiItems: Array<{ key: string; group: 'nav' | 'shell'; label: string; description: string }>;
  /** Page-scoped actions (e.g. customer detail tabs, delete, masking); see server/config/permissions.js */
  pageActionsByModule?: Array<{
    module: string;
    label: string;
    routeHint: string;
    items: Array<{ key: string; label: string; description: string }>;
  }>;
  /** Legacy page keys still stored on roles (see document-prd/modules/access-control/prd.md); excluded from orphan "other keys" in role list preview. */
  legacyPageKeys?: string[];
}

/** GET /api/roles/export/snapshot — no database ids; import via POST /api/roles/import/snapshot */
export interface RolesSnapshotExport {
  version: 1;
  exportedAt: string;
  roles: Array<{
    name: string;
    display_name?: string | null;
    description: string;
    permissions: string[];
    page_access: string[];
  }>;
}

export interface RolesSnapshotImportResult {
  applied: number;
  message: string;
}

// Ticket Attachments
export interface TicketAttachment {
  id: string | number;
  ticketId: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  fileType: string;
  uploadedBy?: string;
  uploaderName?: string;
  createdAt: string;
}

export interface TicketEvent {
  id: string;
  ticketId: string;
  type:
  | 'Created'
  | 'Updated'
  | 'StatusChanged'
  | 'PriorityChanged'
  | 'AssignmentChanged'
  | 'CommentAdded'
  | 'AttachmentAdded'
  | 'SlaBreached'
  | 'Reopened';
  actorId?: string;
  actorName?: string;
  at: string;
  payload?: Record<string, any>;
}

export interface QAEnvironment {
  id: string;
  name: string;
  type: 'dsphere workspace' | 'database';
  address: string;
  status: 'usable' | 'abandon' | 'frozen' | 'invalid';
  description?: string;
  createdBy?: string | null;
  createdByName?: string | null;
  createdByAvatarUrl?: string | null;
  updatedBy?: string | null;
  updatedByName?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface QAEnvironmentAccount {
  id: string;
  environmentId: string;
  environmentName?: string;
  accountName: string;
  accountPassword: string;
  description?: string;
  createdBy?: string | null;
  createdByName?: string | null;
  createdByAvatarUrl?: string | null;
  updatedBy?: string | null;
  updatedByName?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface QARunnerUserConfig {
  id: string;
  userId?: string | null;
  userName?: string | null;
  /** Server profile: windows | macOS | Linux runner-workspace paths */
  hostOs?: 'windows' | 'macos' | 'linux' | string;
  jobFolderPath: string;
  userRole: 'developer' | 'reviewer' | 'operator' | 'admin' | string;
  settings?: {
    runnerVersion?: string;
    pollIntervalMs?: number;
    heartbeatIntervalMs?: number;
    requestTimeoutMs?: number;
    execTimeoutMs?: number;
    agentRuntimeEnabled?: boolean;
    keepRunWorkspace?: boolean;
    verbose?: boolean;
    headless?: boolean;
    schedulerMaxConcurrentGlobal?: number;
    schedulerMaxConcurrentManual?: number;
    schedulerMaxConcurrentRuleScan?: number;
    schedulerMaxConcurrentRdtask?: number;
    schedulerMaxConcurrentSkillInstall?: number;
    schedulerMaxConcurrentQaRun?: number;
    schedulerMaxConcurrentWebCliRelay?: number;
    schedulerDynamicConcurrencyEnabled?: boolean;
    schedulerPrioritySchedulingEnabled?: boolean;
    schedulerCreditPolicyEnabled?: boolean;
    schedulerTaskTypeLimitBrowser?: number;
    schedulerTaskTypeLimitApiFile?: number;
    schedulerTaskTypeLimitLightweight?: number;
    schedulerWorkerPoolSize?: number;
    schedulerWeightWebCliRelay?: number;
    schedulerWeightManual?: number;
    schedulerWeightRuleScan?: number;
    schedulerWeightRdtask?: number;
    schedulerWeightSkillInstall?: number;
    schedulerWeightQaRun?: number;
    relayWorkerTimeoutMs?: number;
    relayInProcess?: boolean;
    relayLiveOutput?: boolean;
    navigatorAdaptiveSettleEnabled?: boolean;
    navigatorTieredVerifyEnabled?: boolean;
    navigatorParallelCaptureEnabled?: boolean;
    navigatorMergedPlanVerifyEnabled?: boolean;
    navigatorIncrementalDomEnabled?: boolean;
    navigatorPlanCacheEnabled?: boolean;
    navigatorPersistentBridgeEnabled?: boolean;
    navigatorSmartDomPruningEnabled?: boolean;
    navigatorActionLookaheadEnabled?: boolean;
    navigatorExtensionQueueEnabled?: boolean;
    navigatorRoutePrefetchEnabled?: boolean;
    navigatorSpeculativePlanEnabled?: boolean;
    navigatorModelRoutingEnabled?: boolean;
    navigatorStreamingPlanEnabled?: boolean;
    navigatorExtensionReadinessGateEnabled?: boolean;
    navigatorExtensionReadinessGateTimeoutMs?: number;
    navigatorNetworkVerificationEnabled?: boolean;
    navigatorNetworkVerificationWindowMs?: number;
    navigatorNetworkVerificationMaxEvents?: number;
    browserNavigateFastPathEnabled?: boolean;
    inProcessCommandChainEnabled?: boolean;
    commandChainCheckpointEnabled?: boolean;
    isolatedExtractorEnabled?: boolean;
    printAiConversation?: boolean;
    automationTimeoutMs?: number;
    otelEnabled?: boolean;
    otelExporter?: string;
    otelOtlpEndpoint?: string;
    uploadChunkSizeBytes?: number;
    maxArtifactUploadBytes?: number;
    memoryVectorIndexEnabled?: boolean;
    memoryVectorEmbeddingDimensions?: number;
    memoryEmbeddingBackend?: string;
    codePlannerTimeoutMs?: number;
    minFieldCoverage?: number;
    workspaceRootDir?: string;
    knowledgeRootDir?: string;
    skillCacheRootDir?: string;
    skillMarketRepo?: string;
    larkSpaceId?: string;
    larkDefaultFolder?: string;
    automationRouting?: Record<string, unknown>;
    claudeCustomEnv?: Record<string, string>;
  };
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface QARunnerAgent {
  id: string;
  userId?: string | null;
  userName?: string | null;
  machineName: string;
  deviceName?: string | null;
  macAddress?: string | null;
  osType?: string | null;
  osVersion?: string | null;
  runnerVersion?: string | null;
  status?: string | null;
  capabilities?: Record<string, unknown> | null;
  lastHeartbeatAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface QARunnerLocalProject {
  id: string;
  userId?: string | null;
  productLine?: string;
  projectName: string;
  projectPath: string;
  cursorCliPath?: string | null;
  runnerAgentId?: string | null;
  runtimeName?: string | null;
  gitRepo?: string | null;
  systemType: 'windows' | 'macos' | 'linux' | string;
  userName: string;
  createdBy?: string | null;
  updatedBy?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface QARunnerClientConfig {
  id: string;
  userId?: string | null;
  systemType: 'WINDOWS_INTEL_X64' | 'WINDOWS_ARM_X64' | 'MACOSX_INTEL' | 'MACOSX_M' | string;
  runnerFileName: string;
  runnerFilePath: string;
  runnerFileUrl?: string | null;
  fileSizeBytes?: number | null;
  updatedBy?: string | null;
  updatedByName?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface DSphereBrowserExtensionConfig {
  id: string;
  userId?: string | null;
  browser: 'chrome' | 'firefox' | 'microsoft_edge' | string;
  version: string;
  fileName: string;
  filePath: string;
  fileUrl?: string | null;
  fileSizeBytes?: number | null;
  updatedBy?: string | null;
  updatedByName?: string | null;
  updatedByAvatarUrl?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface BrowserWorkflowRecordingSummary {
  id: string;
  taskDescription: string;
  createdAt?: string | null;
  workspaceId?: string | null;
  createdByUserId?: number | null;
  createdByName?: string | null;
  /** First step page URL (recording start context). */
  websiteUrl?: string | null;
}

export interface BrowserWorkflowRecordingStep {
  id: string;
  stepOrder: number;
  pageUrl: string;
  stepDescription: string;
  screenshotOssKey?: string | null;
  payload?: Record<string, unknown> | null;
  recordedAt?: string | null;
}

export interface BrowserWorkflowRecordingDetail {
  id: string;
  taskDescription: string;
  createdAt?: string | null;
  workspaceId?: string | null;
  extensionSessionId?: string | null;
  createdByUserId?: number | null;
  createdByName?: string | null;
  steps: BrowserWorkflowRecordingStep[];
}

/** Grouped CLI automation run (Technical Center — Automation Tasks). */
export interface CliAutomationRunSummary {
  sessionId: string;
  startedAt?: string | null;
  lastEventAt?: string | null;
  commandName?: string | null;
  goalKey?: string | null;
  workspaceId?: string | null;
  userId?: number | null;
  userName?: string | null;
  eventCount: number;
  status: string;
}

export interface CliAutomationRunStep {
  interactionId: string;
  createdAt?: string | null;
  eventType: string;
  summary: string;
  step?: number | string | null;
  stage?: string | null;
  modelProvider?: string | null;
  modelName?: string | null;
  modelLabel?: string | null;
  screenshotPath?: string | null;
  screenshotFilePath?: string | null;
  screenshotFileUrl?: string | null;
}

export interface CliAutomationRunDetail {
  sessionId: string;
  commandName?: string | null;
  goalKey?: string | null;
  workspaceId?: string | null;
  startedAt?: string | null;
  lastEventAt?: string | null;
  status: string;
  eventCount: number;
  steps: CliAutomationRunStep[];
}

export interface CliMemoryCacheEntry {
  id: number;
  userId: number | null;
  userName?: string | null;
  workspaceId: string;
  cacheType: string;
  cacheKey: string;
  payloadJson: Record<string, unknown>;
  successCount: number;
  failCount: number;
  sourceUrl: string | null;
  targetLabel: string | null;
  version: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ProductManualDocument {
  id: string;
  productLineId: string;
  productLineName: string;
  title: string;
  manualMarkdown?: string;
  manualContextJson?: Record<string, any> | null;
  manualMarkdownFilePath?: string | null;
  manualMarkdownFileUrl?: string | null;
  manualContextFilePath?: string | null;
  manualContextFileUrl?: string | null;
  status: string;
  version: number;
  sourceProjectName?: string;
  sourceProjectPath?: string;
  generatedBy?: string | null;
  generatedByName?: string | null;
  generatedAt?: string | null;
  approvedAt?: string | null;
  approvedBy?: string | null;
  approvedByName?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface ProductManualJob {
  id: string;
  productLineId: string;
  productLineName: string;
  projectName?: string;
  projectPath?: string;
  status: string;
  mode: 'queue' | 'direct' | string;
  triggeredBy?: string | null;
  triggeredByName?: string | null;
  runnerAgentId?: string | null;
  runnerMachineName?: string | null;
  progressPercent: number;
  message?: string;
  manualId?: string | null;
  resultMarkdownPath?: string | null;
  resultContextPath?: string | null;
  cursorPid?: number | null;
  cursorCommand?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type VibeCodingIdeType =
  | 'cursor'
  | 'qoder'
  | 'claude_code'
  | 'trae'
  | 'antigravity'
  | 'codex'
  | 'openclaw'
  | 'opencode'
  | 'hermes'
  | 'gemini'
  | 'pi';

export type VibeCodePlatform = 'windows' | 'mac' | 'linux';

export interface VibeCodeAgentConfig {
  id: string;
  userId?: string | null;
  userName?: string | null;
  agentType: VibeCodingIdeType;
  agentName: string;
  platform: VibeCodePlatform;
  agentPath: string;
  agentCliPath: string;
  runtimeMode?: string | null;
  status?: string | null;
  lastSeenAt?: number | null;
  deviceName?: string | null;
  deviceVersion?: string | null;
  daemonId?: string | null;
  cliVersion?: string | null;
  cliVersionLatest?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt?: number | null;
  updatedAt?: number | null;
}

export interface VibeCodingRuleConfig {
  id: string;
  type: VibeCodingIdeType;
  ruleName: string;
  createdBy?: string;
  createdByUserId?: string | null;
  ruleDescription?: string;
  ruleFileName: string;
  ruleFilePath: string;
  ruleFileUrl?: string;
  ruleFileLocalPath: string;
  version?: string;
  tags?: string[];
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/** Stored in qa_test_cases.qa_resource_menu_ref (v1). */
export type QATestCaseResourceMenuRefV1 = {
  v: 1;
  resourceVersionId: string;
  domain: 'menu' | 'strategy';
  versionLabel?: string;
  segments: Array<{ uid: string; name: string }>;
};

export interface QATestStepWorkflowRecordingRef {
  recordingId: string;
  taskDescription?: string;
  recordedAt?: string;
  linkedAt?: string;
}

export interface QATestStepWorkflowFilterParamOverride {
  recordingId: string;
  paramId: string;
  value?: string | boolean | number | null;
  updatedAt?: string;
}

export type QATestStepAssertionOperator = 'equals' | 'includes' | 'regex' | 'gte';
export type QATestStepAssertionType = 'url' | 'title' | 'networkFingerprint' | 'domText' | 'database';
export type QATestStepAssertionStatusClass = '1xx' | '2xx' | '3xx' | '4xx' | '5xx';
export type QATestStepAssertionDbType = 'mysql' | 'postgres' | 'mssql' | 'sqlite';
export type QATestStepAssertionDbResultMode = 'rowCount' | 'scalar' | 'exists';

export interface QATestStepAssertionDbCredential {
  username?: string;
  password?: string;
}

export interface QATestStepAssertionRule {
  id: string;
  type: QATestStepAssertionType;
  operator?: QATestStepAssertionOperator;
  expected?: string | number;
  required?: boolean;
  timeoutMs?: number;
  selector?: string;
  method?: string;
  urlPattern?: string;
  statusClass?: QATestStepAssertionStatusClass;
  minCount?: number;
  dbType?: QATestStepAssertionDbType;
  databaseLink?: string;
  dbCredential?: QATestStepAssertionDbCredential;
  dbCredentialRef?: string;
  query?: string;
  resultMode?: QATestStepAssertionDbResultMode;
  resultPath?: string;
}

export interface QATestStepAssertionBundle {
  assertionsVersion: 1;
  assertions: QATestStepAssertionRule[];
}

export interface QATestStepWorkflowAssertionOverrideByStep {
  recordingId: string;
  stepId?: string;
  stepOrder?: number;
  assertions: QATestStepAssertionBundle;
  updatedAt?: string;
}

export interface QATestStepWorkflowRouteStepOverride {
  recordingId: string;
  stepId?: string;
  stepOrder?: number;
  description?: string;
  deleted?: boolean;
  updatedAt?: string;
}

export interface QATestCase {
  id: string;
  caseNo?: number | null;
  title: string;
  expections?: string;
  priority?: 'Level 1' | 'Level 2' | 'Level 3' | 'Level 4' | 'Level 5';
  caseStatus?: 'PendingReview' | 'Normal' | 'Blocked' | 'Researching' | null;
  productLineId?: string | null;
  productLineName?: string | null;
  productPage?: string | null;
  featureName?: string | null;
  qaModuleId?: string | null;
  qaModuleName?: string | null;
  qaModulePath?: string | null;
  qaResourceMenuRef?: QATestCaseResourceMenuRefV1 | null;
  startDate?: string | null;
  endDate?: string | null;
  iteration?: string | null;
  status?: string | null;
  testCaseType?: 'Unit Testing' | 'Interface Testing' | 'Functional Testing' | 'Performance Testing' | 'Security Testing' | 'Compatibility Testing' | 'Reliability Testing' | 'Others' | null;
  applicablePhase?: Array<'Unit Testing Phase' | 'Functional Testing Phase' | 'Integration Testing Phase' | 'System Testing Phase' | 'Smoke Testing Phase' | 'Version Verification Phase'> | null;
  productRequirementId?: string | null;
  preconditions?: string;
  caseNotes?: string;
  testSteps?: Array<{
    stepNumber: number;
    stepDescription: string;
    expectedResult: string;
    notes?: string;
    targetPageUrl?: string;
    targetHtmlFileName?: string;
    targetHtmlFileUrl?: string;
    targetHtmlFilePath?: string;
    targetHtmlContent?: string;
    automationScriptFileName?: string;
    automationScriptFileUrl?: string;
    automationScriptFilePath?: string;
    automationScriptCode?: string;
    workflowRecordings?: QATestStepWorkflowRecordingRef[];
    activeWorkflowRecordingId?: string;
    workflowFilterParamOverrides?: QATestStepWorkflowFilterParamOverride[];
    workflowAssertionOverrides?: QATestStepAssertionBundle;
    workflowAssertionOverridesByStep?: QATestStepWorkflowAssertionOverrideByStep[];
    workflowRouteStepOverrides?: QATestStepWorkflowRouteStepOverride[];
  }>;
  automationScript?: {
    fileName?: string;
    fileUrl?: string;
    filePath?: string;
    script?: string;
    modelProvider?: string;
    modelName?: string;
    generatedAt?: string;
  };
  tags?: string[];
  linkedProductRequirementIds?: string[];
  linkedRdTaskIds?: string[];
  linkedTicketIds?: string[];
  linkedTestCaseIds?: string[];
  inventoryTestCaseExecutionTimes?: Record<string, string>;
  inventoryTestCaseResults?: Record<string, 'pass' | 'failed' | 'ignore' | 'block'>;
  createdBy?: string | null;
  createdByName?: string | null;
  assignedTo?: string | null;
  assignedToName?: string | null;
  involvedMemberIds?: string[];
  involvedMembers?: string[];
  involvedMemberNames?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface QATestCaseArchive {
  id: string;
  productLineId?: string | null;
  productLineName?: string | null;
  iterationId?: string | null;
  iterationName?: string | null;
  iterationVersion?: string | null;
  version?: string | null;
  remark?: string;
  archivedBy?: string | null;
  archivedByName?: string | null;
  archivedAt?: string;
  caseCount?: number;
  createdAt?: string;
}

export interface QATestCaseArchiveItem {
  id: string;
  archiveId: string;
  originalCaseId?: string | null;
  caseNo?: number | null;
  title: string;
  expections?: string;
  priority?: string;
  caseStatus?: string | null;
  productLineId?: string | null;
  qaModuleId?: string | null;
  qaModuleName?: string | null;
  qaModulePath?: string | null;
  testCaseType?: string | null;
  applicablePhase?: string[] | null;
  preconditions?: string;
  caseNotes?: string;
  testSteps?: QATestCase['testSteps'];
  automationScript?: QATestCase['automationScript'];
  tags?: string[];
  linkedProductRequirementIds?: string[];
  linkedRdTaskIds?: string[];
  linkedTicketIds?: string[];
  createdBy?: string | null;
  createdByName?: string | null;
  assignedTo?: string | null;
  assignedToName?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface QATestCaseArchiveModule {
  moduleKey: string;
  moduleUid?: string | null;
  moduleName: string;
  modulePath: string;
  parentModuleKey?: string | null;
  depth?: number;
  sortOrder?: number;
}

export interface QATestCaseArchiveDetail extends QATestCaseArchive {
  items: QATestCaseArchiveItem[];
  modules?: QATestCaseArchiveModule[];
}

export interface QAInventoryReplayWorkflowEntry {
  id: string;
  title: string;
  subtitle?: string;
  status: 'running' | 'failed' | 'succeeded';
  completedCount?: number;
  totalCount?: number;
  queuedCount?: number;
  runningCount?: number;
  failedCount?: number;
  message?: string;
}

export interface QAInventoryReplayWorkflow {
  id: string;
  mode: 'single' | 'multiple';
  title: string;
  startedAt: string;
  endedAt?: string | null;
  status: 'running' | 'finished' | 'canceled';
  caseCount: number;
  passedCount: number;
  failedCount: number;
  executedByName?: string;
  executedByAvatarUrl?: string;
  relayClientRequestIds?: string[];
  entries?: QAInventoryReplayWorkflowEntry[];
}

export interface QAInventory {
  id: string;
  title: string;
  productLineId?: string | null;
  productLineName?: string | null;
  environmentId?: string | null;
  environmentName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  iteration?: string | null;
  status?: string | null;
  assignedTo?: string | null;
  assignedToName?: string | null;
  involvedMemberIds?: string[];
  involvedMembers?: string[];
  involvedMemberNames?: string[];
  linkedRdTaskIds?: string[];
  linkedTestCaseIds?: string[];
  inventoryTestCaseExecutionTimes?: Record<string, string>;
  inventoryTestCaseResults?: Record<string, 'pass' | 'failed' | 'ignore' | 'block'>;
  replayWorkflows?: QAInventoryReplayWorkflow[];
  createdBy?: string | null;
  createdByName?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface QATestRunArtifact {
  id: string;
  runId: string;
  artifactType: 'log' | 'screenshot' | 'trace' | 'video' | 'report' | string;
  fileName: string;
  filePath?: string | null;
  fileUrl?: string | null;
  sizeBytes?: number | null;
  createdAt?: string | null;
}

export interface QATestRun {
  id: string;
  testCaseId: string;
  testCaseTitle?: string | null;
  inventoryId?: string | null;
  scriptSourceType?: 'case' | 'step' | string;
  scriptStepNumber?: number | null;
  scriptFilePath?: string | null;
  status: 'queued' | 'running' | 'passed' | 'failed' | 'cancelled' | 'timeout' | string;
  resultSummary?: any;
  runnerAgentId?: string | null;
  runnerMachineName?: string | null;
  createdBy?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  artifacts?: QATestRunArtifact[];
}

export interface QADashboard {
  total: number;
  byStatus: Array<{ status: string; count: number }>;
  byPriority: Array<{ priority: string; count: number }>;
}

export interface QAModule {
  id: string;
  productLineId: string;
  parentId: string | null;
  sourceUid: string | null;
  moduleNo: number | null;
  name: string;
  originalName: string | null;
  description: string | null;
  sortOrder: number;
  isLocal: boolean;
  isDeleted: boolean;
  syncedVersionId: string | null;
  createdAt: string;
  updatedAt: string;
  children: QAModule[];
}

export interface QAModulesResponse {
  modules: QAModule[];
  syncedVersionId: string | null;
  latestBaselineVersionId: string | null;
  needsSync: boolean;
}

export interface QAModuleSyncResult {
  synced: boolean;
  reason?: string;
  syncedVersionId?: string;
  created?: number;
  updated?: number;
  orphaned?: number;
}

export interface QAModuleSyncStatus {
  syncedVersionId: string | null;
  latestBaselineVersionId: string | null;
  needsSync: boolean;
}

export interface TicketListQuery {
  customerId?: string;
  /** Multi-customer filter (comma-separated on the wire as `customerIds`). */
  customerIds?: string[];
  /** Filter by sales project id (`tickets.project_id`). */
  projectId?: string;
  /** Filter by numeric ticket ids (comma-separated on the wire as `ids`). */
  ids?: string[];
  statuses?: string[];
  priorities?: string[];
  assigneeIds?: string[];
  createdByIds?: string[];
  q?: string;
  page?: number;
  pageSize?: number;
  sortBy?: 'createdAt' | 'updatedAt' | 'priority' | 'status' | 'sla';
  sortDir?: 'asc' | 'desc';
}

/** Response from GET /tickets/v2/dashboard-stats */
export interface TicketDashboardStats {
  totalTickets: number;
  openTickets: number;
  resolvedTickets: number;
  resolutionRate: number;
  statusCounts: Record<string, number>;
  priorityCounts: Record<string, number>;
  topCustomers: Array<[string, number]>;
  trendEntries: Array<[string, number]>;
  slaCounts: { dueToday: number; atRisk: number; breached: number };
}

export interface PagedResult<T> {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

// Product
export interface ProductRoadmap {
  id: string;
  name: string;
  version?: string;
  productLineId?: string;
  productLineName?: string;
  description?: string;
  status: 'Planning' | 'In Progress' | 'Completed' | 'On Hold' | 'Cancelled';
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  startDate?: string;
  endDate?: string;
  ownerId?: string;
  ownerName?: string;
  engineerOwnerId?: string;
  engineerOwnerName?: string;
  projectOwnerId?: string;
  projectOwnerName?: string;
  tags?: string[];
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
  featureCount?: number;
  linkedTicketIds?: string[];
  linkedRdTaskIds?: string[];
  attachments?: Attachment[];
  knowledgeUrls?: RoadmapKnowledgeUrl[];
  roadmap_knowledge_urls?: RoadmapKnowledgeUrl[]; // Backend format
  meetings?: RoadmapMeeting[];
}

export interface RoadmapMeeting {
  id: string;
  roadmapId: string;
  title: string;
  date: string;
  attendees?: string[]; // Names or IDs
  summary?: string;
  decisions?: string;
  createdAt: string;
}

export interface RoadmapKnowledgeUrl {
  id: string;
  roadmapId: string;
  title: string;
  url: string;
  createdAt: string;
}

export interface RoadmapFeature {
  id: string;
  roadmapId: string;
  requirementId?: string;
  name: string;
  description?: string;
  status: 'Planned' | 'In Progress' | 'Completed' | 'Delayed' | 'Cancelled';
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  targetDate?: string;
  assigneeId?: string;
  assigneeName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductLine {
  id: string;
  name: string;
  git_repo?: string;
  git_repos?: ProductLineGitRepo[];
  ai_coding_property?: {
    version?: string;
    generatedAt?: string;
    source?: string;
    metadata?: Record<string, any>;
    rules?: Array<{ id: string; title: string; instruction: string; scope?: string; severity?: string; confidence?: number; evidence?: string[]; tags?: string[]; source?: string }>;
    generatedRules?: Array<{ id: string; title: string; instruction: string; scope?: string; severity?: string; confidence?: number; evidence?: string[]; tags?: string[]; source?: string }>;
  } | null;
  database_meta?: ProductLineDatabaseMeta | null;
  description?: string;
  logo_url?: string;
  website?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductLineGitRepo {
  id?: number;
  git_repo: string;
  description?: string;
}

export interface ProductLineDatabaseMetaColumn {
  name: string;
  type?: string;
  nullable?: boolean;
  default?: string | null;
  comment?: string;
}

export interface ProductLineDatabaseMetaIndex {
  name?: string;
  columns?: string[];
  unique?: boolean;
}

export interface ProductLineDatabaseMetaForeignKey {
  name?: string;
  column?: string;
  referencesTable?: string;
  referencesColumn?: string;
  onDelete?: string;
  onUpdate?: string;
}

export interface ProductLineDatabaseMetaTable {
  name: string;
  comment?: string;
  columns?: ProductLineDatabaseMetaColumn[];
  indexes?: ProductLineDatabaseMetaIndex[];
  foreignKeys?: ProductLineDatabaseMetaForeignKey[];
}

export interface ProductLineDatabaseMeta {
  version?: string;
  dialect?: string;
  generatedAt?: string;
  tables?: ProductLineDatabaseMetaTable[];
  [key: string]: unknown;
}

export interface ProductLineDatabaseConnectionConfig {
  type: 'mysql';
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface ProductLineDatabaseMetaResponse {
  productLineId: string;
  databaseMeta: ProductLineDatabaseMeta | null;
  databaseConfig?: ProductLineDatabaseConnectionConfig | null;
  updatedAt?: string | null;
}

export type ProductLineApiNodeType = 'collection' | 'folder' | 'request';
export type ProductLineApiProtocol = 'http' | 'websocket';

export interface ProductLineApiNode {
  id: string;
  productLineId?: string;
  parentId?: string | null;
  nodeType: ProductLineApiNodeType;
  name: string;
  sortOrder?: number;
}

export interface ProductLineApiRequest {
  nodeId: string;
  protocol: ProductLineApiProtocol;
  httpMethod?: string | null;
  requestUrl?: string | null;
  sourcePageUrls?: string[] | null;
  description?: string | null;
  queryParams?: unknown;
  headers?: unknown;
  httpBody?: unknown;
  wsConnectPayload?: string | null;
  wsMessageTemplate?: string | null;
}

export interface ProductLineApiListSnapshot {
  productLineId: string;
  nodes: ProductLineApiNode[];
  requests: ProductLineApiRequest[];
  updatedAt?: string | null;
}

export interface ProductLineApiRelayJob {
  id: string;
  clientRequestId: string;
  status: string;
  exitCode?: number | null;
  resultStdout?: string | null;
  resultStderr?: string | null;
  errorMessage?: string | null;
  runningLog?: string | null;
  updatedAt?: string | null;
}

export interface ProductLineFeature {
  id: number;
  product_line_id: string;
  portal_type?: 'WORK_PORTAL' | 'CONSOLE' | 'OPERATION';
  page_menu: string;
  product_page_description?: string;
  sub_menu?: string;
  sub_menu_description?: string;
  feature_name: string;
  feature_description?: string;
  sort_order?: number;
  created_at?: string;
  updated_at?: string;
}

/** Deployment checklist (product-line scoped) */
export interface DeploymentResourceType {
  id: number;
  name: string;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface DeploymentChecklistSummary {
  id: number;
  name: string;
  internal_remark?: string | null;
  updated_at?: string | null;
}

export interface DeploymentChecklistResourceItem {
  id?: number;
  resource_type_id: number;
  sort_order: number;
  content_richtext?: string | null;
  required_type: 'Required' | 'Optional';
  deployment_resource_types?: { id: number; name: string; sort_order: number };
}

export interface DeploymentChecklistDetail {
  id: number;
  name: string;
  internal_remark?: string | null;
  topology_richtext?: string | null;
  topology_image_url?: string | null;
  server_os_richtext?: string | null;
  desktop_os_richtext?: string | null;
  deployment_methods_richtext?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  deployment_checklist_resources: DeploymentChecklistResourceItem[];
}

export interface DeploymentChecklistUpdate {
  name?: string;
  internal_remark?: string | null;
  topology_richtext?: string | null;
  topology_image_url?: string | null;
  server_os_richtext?: string | null;
  desktop_os_richtext?: string | null;
  deployment_methods_richtext?: string | null;
  resources?: DeploymentChecklistResourceItem[];
}

export interface ReleaseHistory {
  id: string;
  release_date: string;
  product_line_id?: string;
  iteration_id?: string | null;
  product_name: string;
  customer_ids?: string[];
  module_name?: string;
  version: string;
  release_notes?: string;
  prd_link?: string;
  prd_ids?: string[];
  manager_id?: number | null;
  manager_name?: string;
  release_environment?: string;
  release_status?: string;
  notification_sent_at?: string | null;
  created_by?: number;
  created_at?: string;
  updated_at?: string;
}

// Knowledge Base Types
export type KnowledgeEntryStatus = 'draft' | 'published' | 'archived';
export type KnowledgeEntryPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface KnowledgeCategory {
  id: number;
  name: string;
  description?: string;
  parentId?: number | null;
  parentName?: string;
  children?: KnowledgeCategory[];
  createdBy?: number;
  createdByName?: string;
  createdByAvatarUrl?: string;
  updatedBy?: number;
  updatedByName?: string;
  updatedByAvatarUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface KnowledgeTag {
  id: number;
  name: string;
  color?: string;
  createdBy?: number;
  createdByName?: string;
  createdByAvatarUrl?: string;
  updatedBy?: number;
  updatedByName?: string;
  updatedByAvatarUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface KnowledgeEntryVersion {
  id: number;
  entryId: number;
  versionNumber: number;
  title: string;
  problemDescription?: string;
  solution?: string;
  changedBy: number;
  changedByName?: string;
  changeSummary?: string;
  createdAt: string;
}

export interface KnowledgeAttachment {
  id: number;
  entryId: number;
  fileName: string;
  filePath: string;
  fileSize?: number;
  fileType?: string;
  uploadedBy?: number;
  uploaderName?: string;
  createdAt?: string;
}

export interface KnowledgeAiFeedback {
  id: number;
  entryId: number;
  question: string;
  answer?: string;
  wasHelpful?: boolean;
  feedback?: string;
  createdBy: number;
  createdByName?: string;
  createdAt?: string;
}

export interface KnowledgeEntry {
  id: number;
  title: string;
  problemDescription?: string;
  solution?: string;
  status: KnowledgeEntryStatus;
  priority: KnowledgeEntryPriority;
  categoryId?: number | null;
  categoryName?: string;
  customers?: {
    id: number;
    companyName: string;
    shortName?: string;
    logo?: string;
  }[];
  authorId: number;
  authorName?: string;
  authorAvatarUrl?: string;
  viewCount: number;
  versionNumber: number;
  tags?: string[];
  tagIds?: number[];
  attachments?: KnowledgeAttachment[];
  versions?: KnowledgeEntryVersion[];
  aiFeedback?: KnowledgeAiFeedback[];
  publishedAt?: string;
  createdBy?: number;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface KnowledgeSearchParams {
  query?: string;
  categoryId?: number;
  tags?: number[];
  status?: KnowledgeEntryStatus;
  priority?: KnowledgeEntryPriority;
  authorId?: number;
  customerId?: number;
  page?: number;
  limit?: number;
}

export interface KnowledgeListResponse {
  data: KnowledgeEntry[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

// ---------------------------------------------------------------------------
// Agentic Workspace
// ---------------------------------------------------------------------------

export type AgenticWorkspaceType = 'rdtask' | 'generic';

export interface AgenticWorkspace {
  id: string;
  userId: number;
  name: string;
  workspaceType: AgenticWorkspaceType;
  productLineId?: string | null;
  productLineName?: string | null;
  productLineLogoUrl?: string | null;
  runnerAgentId?: string | null;
  runnerAgentName?: string | null;
  runnerLastSeen?: string | null;
  runnerStatus?: string | null;
  runnerOsType?: string | null;
  runnerOsVersion?: string | null;
  runnerVersion?: string | null;
  runnerCapabilities?: unknown;
  codeAgentId?: string | null;
  codeAgentName?: string | null;
  codeAgentType?: string | null;
  description?: string | null;
  status: string;
  taskCount: number;
  activeExecutionCount: number;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface AgenticWorkspaceGitRepo {
  git_repo: string;
  description?: string | null;
  sort_order?: number;
}

export interface AgenticWorkspaceDetail {
  workspace: AgenticWorkspace;
  gitRepos: AgenticWorkspaceGitRepo[];
  cliBasicInfo?: {
    hostOs?: string | null;
    userRole?: string | null;
    jobFolderPath?: string | null;
    runnerVersion?: string | null;
    pollIntervalMs?: number | null;
    heartbeatIntervalMs?: number | null;
    requestTimeoutMs?: number | null;
    execTimeoutMs?: number | null;
  } | null;
}

export type AgenticTaskType = 'general' | 'rdtask';

export interface AgenticWorkspaceTask {
  id: string;
  workspaceId: string;
  userId: number;
  taskType: AgenticTaskType;
  rdTaskId?: string | null;
  rdTaskTitle?: string | null;
  rdTaskStatus?: string | null;
  title: string;
  instruction?: string | null;
  status: string;
  lastExecutionStatus?: string | null;
  lastExecutionAt?: string | null;
  executionCount: number;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type AgenticExecutionStatus =
  | 'pending'
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface AgenticExecutionProgressRow {
  type: 'agentic_workflow_step';
  step: number;
  total: number;
  message: string;
  raw: string;
  index: number;
}

export interface AgenticWorkspaceExecution {
  id: string;
  workspaceId: string;
  workspaceName?: string | null;
  taskId?: string | null;
  taskTitle?: string | null;
  taskType?: string | null;
  rdTaskId?: string | null;
  userId: number;
  userName?: string | null;
  relayJobId?: string | null;
  clientRequestId?: string | null;
  status: AgenticExecutionStatus;
  runningLog?: string | null;
  progressRows?: AgenticExecutionProgressRow[];
  errorMessage?: string | null;
  notes?: string | null;
  confirmationStatus?: 'pending' | 'approved' | 'rejected' | null;
  confirmationPrompt?: string | null;
  confirmationContext?: Record<string, unknown> | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}
