export type CapacityAssessmentTemplateRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_default: boolean;
  is_enabled: boolean;
  updated_at: string | null;
};

export type CapacityAssessmentBranchOption = {
  key: string;
  label?: string;
  description?: string;
};

export type CapacityAssessmentConditionBranch = {
  code: string;
  name: string;
  options: CapacityAssessmentBranchOption[];
  is_required: boolean;
  default_option_key: string | null;
};

export type CapacityAssessmentEvaluateResult = {
  configVersion: number;
  resultVersion: number;
  groups: Array<{ id: string; title: string; rows: Array<Record<string, unknown>> }>;
  meta: Record<string, unknown>;
};

/** Row from GET/POST/PATCH /api/capacity-assessment/saved-snapshots */
export type CapacityAssessmentSavedSnapshotRow = {
  id: string;
  customer_id: number;
  remark: string;
  template_code: string;
  evaluate_input: Record<string, unknown>;
  evaluate_result: CapacityAssessmentEvaluateResult;
  created_at: string | null;
  updated_at: string | null;
  /** Creator user id; only this user may delete (with email OTP). */
  created_by?: number | null;
  customer?: { id: number; company_name: string; short_name?: string | null };
};
