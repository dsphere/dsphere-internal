export type ApprovalAction = {
  actionKey: string;
  label: string;
};

export type ApprovalApplicant = {
  name: string;
  avatarUrl: string | null;
};

export type ApprovalTask = {
  id: string;
  taskId: string;
  instanceId: string;
  category: string;
  workflowType: string;
  workflowId: string;
  flowId: string;
  title: string;
  status: string;
  createdAt: string | null;
  dueAt: string | null;
  applicant: ApprovalApplicant;
  actions: ApprovalAction[];
};

export type ApprovalApplication = {
  id: string;
  taskId: null;
  instanceId: string;
  category: string;
  workflowType: string;
  workflowId: string;
  flowId: string;
  title: string;
  status: string;
  createdAt: string | null;
  updatedAt: string | null;
  dueAt: null;
  applicant: ApprovalApplicant;
  actions: [];
};

export type ApprovalListResponse<T> = {
  data: T[];
  facets: {
    status: Record<string, number>;
    category: Record<string, number>;
    flowId: Record<string, number>;
  };
};

export type ApprovalStep = {
  stepIndex: number;
  label: string;
  status: 'pending' | 'current' | 'approved' | 'rejected' | 'skipped';
  approverName?: string;
  approvedAt?: string | null;
};

export type ApprovalRecordDetailBase = {
  workflowId: string;
  createdDate: string | null;
  pendingDate: string | null;
  creator: string;
  creatorAvatarUrl?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'withdraw';
  canPostApprovalActions?: boolean;
  approvalSteps?: ApprovalStep[];
  title?: string;
  description?: string;
  rejectionReason?: string;
};

export type ApprovalExpenseDetail = ApprovalRecordDetailBase & {
  workflowType: 'expense';
  totalAmount?: number;
  currency?: string;
  approvalStage?: string;
};

export type ApprovalLeaveDetail = ApprovalRecordDetailBase & {
  workflowType: 'leave' | 'sick';
  leaveType?: string;
  startDate?: string | null;
  endDate?: string | null;
  days?: number;
  reason?: string;
  reviewComment?: string;
  reviewedByName?: string;
  reviewedAt?: string | null;
};

export type ApprovalPaymentDetail = ApprovalRecordDetailBase & {
  workflowType: 'payment';
  paymentItem?: string;
  quantity?: number;
  amount?: number;
  paymentType?: 'AdvancedPayment' | 'PayLater';
  notes?: string;
  repaymentNote?: string | null;
  counterpartyDisplay?: string | null;
  payeePreviewLine?: string | null;
  submittedMemberName?: string;
  reviewMemberName?: string;
  finalMemberName?: string;
};

export type ApprovalRecordDetail = ApprovalExpenseDetail | ApprovalLeaveDetail | ApprovalPaymentDetail;

export type ApprovalTimelineEvent = {
  eventId: string;
  at: string | null;
  eventType: string | null;
  actor: {
    userId: number | null;
    name: string | null;
    displayName: string | null;
  };
  comment: string | null;
  from: null;
  to: null;
  metadata: Record<string, unknown> | null;
};

export type ApprovalTimeline = {
  instance: {
    instanceId: string;
    flowId: null;
    flowVersion: null;
    title: string;
    status: string;
    createdAt: string | null;
    updatedAt: string | null;
    domainType: string | null;
    domainId: string | null;
    applicant: ApprovalApplicant;
    entity: {
      domainType: string | null;
      domainId: string | null;
      workflowType: string | null;
      workflowId: string | null;
    };
  };
  events: ApprovalTimelineEvent[];
};

export type ApprovalActionResult = {
  ok: boolean;
  task?: { status: string };
  instance?: { status: string };
  idempotent?: boolean;
};

export type ApprovalTabId = 'tasks' | 'myApplications' | 'history';

export const WORKFLOW_TYPE_LABELS: Record<string, string> = {
  expense: 'Expense',
  leave: 'Leave',
  sick: 'Sick Leave',
  payment: 'Payment',
  loan_advance: 'Loan Advance',
  loan_writeoff: 'Loan Writeoff',
};

export const WORKFLOW_TYPE_COLORS: Record<string, { bg: string; text: string }> = {
  expense: { bg: '#dbeafe', text: '#1e40af' },
  leave: { bg: '#dcfce7', text: '#166534' },
  sick: { bg: '#fef3c7', text: '#92400e' },
  payment: { bg: '#f3e8ff', text: '#7c3aed' },
  loan_advance: { bg: '#cffafe', text: '#0e7490' },
  loan_writeoff: { bg: '#fee2e2', text: '#991b1b' },
};

export const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  pending: 'Pending',
  APPROVED: 'Approved',
  approved: 'Approved',
  REJECTED: 'Rejected',
  rejected: 'Rejected',
  RUNNING: 'In Progress',
  CANCELLED: 'Cancelled',
  COMPLETED: 'Completed',
  withdraw: 'Withdrawn',
};

export const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  PENDING: { bg: '#fef3c7', text: '#92400e' },
  pending: { bg: '#fef3c7', text: '#92400e' },
  APPROVED: { bg: '#dcfce7', text: '#166534' },
  approved: { bg: '#dcfce7', text: '#166534' },
  REJECTED: { bg: '#fee2e2', text: '#991b1b' },
  rejected: { bg: '#fee2e2', text: '#991b1b' },
  RUNNING: { bg: '#dbeafe', text: '#1e40af' },
  CANCELLED: { bg: '#f1f5f9', text: '#64748b' },
  COMPLETED: { bg: '#dcfce7', text: '#166534' },
  withdraw: { bg: '#f1f5f9', text: '#64748b' },
};
