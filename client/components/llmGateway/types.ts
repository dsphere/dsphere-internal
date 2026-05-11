export interface DlpPolicy {
  id: number;
  tenant_id: string;
  name: string;
  type: string;
  config: DlpPolicyConfig;
  priority: number;
  enabled: boolean;
  created_by?: string | null;
  created_by_name?: string | null;
  created_by_avatar_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DlpPolicyConfig {
  action?: 'log' | 'mask' | 'block';
  pattern?: string;
  flags?: string;
  replacement?: string;
}

export interface DlpPolicyInput {
  name: string;
  type: string;
  config: DlpPolicyConfig;
  priority?: number;
  enabled?: boolean;
}

export interface DlpFinding {
  type: string;
  detector: string;
  match: string;
  start: number;
  end: number;
  action: string;
}

export interface DlpTestResult {
  hasSensitiveData: boolean;
  findings: DlpFinding[];
  action: string | null;
  masked: string | null;
}

export interface DlpLog {
  id: number | string;
  tenant_id: string;
  request_id: string;
  user_id: string;
  policy_id: number | null;
  detector_type: string;
  action_taken: string;
  findings_count: number;
  sample_masked: string | null;
  created_at: string;
  user_name?: string;
  user_avatar_url?: string | null;
  policy?: {
    id: number;
    name: string;
    type: string;
  };
}

export interface DlpLogParams {
  page?: number;
  pageSize?: number;
  detectorType?: string;
  actionTaken?: string;
  startDate?: string;
  endDate?: string;
  userId?: string;
  requestId?: string;
}

export interface PaginatedResult<T> {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export const DLP_POLICY_TYPES = [
  { value: 'email', label: 'Email Addresses' },
  { value: 'phone', label: 'Phone Numbers' },
  { value: 'credit_card', label: 'Credit Card Numbers' },
  { value: 'ssn', label: 'SSN / ID Numbers' },
  { value: 'api_key', label: 'API Keys / Secrets' },
  { value: 'custom_regex', label: 'Custom Regex' },
] as const;

export const DLP_ACTIONS = [
  { value: 'log', label: 'Log Only' },
  { value: 'mask', label: 'Mask & Allow' },
  { value: 'block', label: 'Block Request' },
] as const;

export const getTypeLabel = (type: string): string => {
  const found = DLP_POLICY_TYPES.find(t => t.value === type);
  return found?.label || type;
};

export const getActionLabel = (action: string): string => {
  const found = DLP_ACTIONS.find(a => a.value === action);
  return found?.label || action;
};

export interface SecurityEvent {
  id: number;
  tenant_id: string;
  request_id: string | null;
  user_id: string | null;
  event_type: SecurityEventType;
  severity: SecuritySeverity;
  action_taken: SecurityAction;
  pattern_matched: string | null;
  sample_text: string | null;
  threat_score: number | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  user_name?: string;
  user_avatar_url?: string | null;
}

export type SecurityEventType = 
  | 'PROMPT_INJECTION'
  | 'JAILBREAK'
  | 'SPECIAL_TOKEN'
  | 'UNICODE_ATTACK'
  | 'ENCODING_ATTACK'
  | 'OUTPUT_LEAKAGE'
  | 'UNUSUAL_ACCESS_PATTERN'
  | 'BULK_DATA_EXPORT'
  | 'ACCESS_PROBING'
  | 'AI_ABUSE_PATTERN'
  | 'AFTER_HOURS_ACTIVITY'
  | 'SESSION_ANOMALY'
  | 'PRIVILEGE_ESCALATION'
  | 'DATA_EXFILTRATION_RISK'
  | 'COST_ANOMALY';

export type SecuritySeverity = 'HIGH' | 'MEDIUM' | 'LOW';

export type SecurityAction = 'blocked' | 'logged' | 'sanitized' | 'masked';

export const SECURITY_EVENT_TYPES = [
  { value: 'PROMPT_INJECTION', label: 'Prompt Injection', color: 'red', source: 'realtime' },
  { value: 'JAILBREAK', label: 'Jailbreak Attempt', color: 'orange', source: 'realtime' },
  { value: 'SPECIAL_TOKEN', label: 'Special Token', color: 'red', source: 'realtime' },
  { value: 'UNICODE_ATTACK', label: 'Unicode Attack', color: 'yellow', source: 'realtime' },
  { value: 'ENCODING_ATTACK', label: 'Encoding Attack', color: 'yellow', source: 'realtime' },
  { value: 'OUTPUT_LEAKAGE', label: 'Output Leakage', color: 'red', source: 'realtime' },
  { value: 'UNUSUAL_ACCESS_PATTERN', label: 'Unusual Access Pattern', color: 'purple', source: 'ueba' },
  { value: 'BULK_DATA_EXPORT', label: 'Bulk Data Export', color: 'red', source: 'ueba' },
  { value: 'ACCESS_PROBING', label: 'Access Probing', color: 'red', source: 'ueba' },
  { value: 'AI_ABUSE_PATTERN', label: 'AI Abuse Pattern', color: 'orange', source: 'ueba' },
  { value: 'AFTER_HOURS_ACTIVITY', label: 'After Hours Activity', color: 'yellow', source: 'ueba' },
  { value: 'SESSION_ANOMALY', label: 'Session Anomaly', color: 'orange', source: 'ueba' },
  { value: 'PRIVILEGE_ESCALATION', label: 'Privilege Escalation', color: 'red', source: 'ueba' },
  { value: 'DATA_EXFILTRATION_RISK', label: 'Data Exfiltration Risk', color: 'red', source: 'ueba' },
  { value: 'COST_ANOMALY', label: 'Cost Anomaly', color: 'orange', source: 'ueba' },
] as const;

export const SECURITY_SEVERITIES = [
  { value: 'HIGH', label: 'High', color: 'red' },
  { value: 'MEDIUM', label: 'Medium', color: 'orange' },
  { value: 'LOW', label: 'Low', color: 'yellow' },
] as const;

export interface SecurityEventParams {
  page?: number;
  pageSize?: number;
  eventType?: string;
  severity?: string;
  startDate?: string;
  endDate?: string;
};
