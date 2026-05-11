export type AdminTab =
  | 'overview'
  | 'tenants'
  | 'plans'
  | 'notification-mail'
  | 'storage'
  | 'alipay'
  | 'wallet-consumption'
  | 'ai-models'
  | 'invoice-requests'
  | 'admin-users'
  | 'audit'
  | 'system';

export interface SystemTimezoneSetting {
  timezone: string;
  supported: Array<{
    value: string;
    label: string;
    offset: string;
  }>;
}

export interface PlatformAdminAuditLogRow {
  id: number;
  op_user_id: number | null;
  actor_display_name: string | null;
  source: string;
  action_label: string | null;
  summary: string | null;
  http_method: string | null;
  path: string;
  query_string: string | null;
  status_code: number | null;
  duration_ms: number | null;
  ip: string | null;
  user_agent: string | null;
  request_id: string | null;
  details_json: string | null;
  created_at: string;
}

export interface PlatformAuditListResponse {
  rows: PlatformAdminAuditLogRow[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * Platform admin OSS catalog row.
 * List responses mask secrets as ******; GET `/platform-admin/oss-buckets/:id` returns plaintext keys.
 */
export interface PlatformOssBucketAdminRow {
  id: number;
  display_name: string;
  region: string;
  endpoint: string | null;
  bucket: string;
  is_enabled: boolean;
  sort_order: number;
  access_key_id: string;
  access_key_secret: string;
}

/**
 * Platform AI model catalog. List responses mask the API key; GET `/platform-admin/ai-model-configs/:id` returns the decrypted key.
 */
export interface PlatformAiModelAdminRow {
  id: number;
  display_name: string;
  provider: string;
  model_name: string;
  base_url: string | null;
  billing_input_credits_per_1m: number;
  billing_output_credits_per_1m: number;
  is_enabled: boolean;
  sort_order: number;
  api_key: string;
  has_key?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PlatformBillingFormulaConfig {
  markup_multiplier: number;
  minimum_charge_credits: number;
  rounding_strategy: 'ceil' | 'round' | 'floor';
}

export interface PlatformAlipayAccount {
  id: string;
  name: string;
  app_id: string;
  private_key: string;
  public_key: string;
  gateway: string;
  notify_url: string;
  is_active: boolean;
}

export interface PlatformAlipaySettings {
  accounts: PlatformAlipayAccount[];
  active_account_id: string | null;
}

export interface PlatformNotificationMailSettings {
  from_name: string;
  email_from: string;
  smtp_host: string;
  smtp_port: string;
  smtp_user: string;
  smtp_pass: string;
}

export interface PlatformAlipayActiveSettings {
  app_id: string;
  private_key: string;
  public_key: string;
  gateway: string;
  notify_url: string;
}

export interface PlatformStats {
  total_tenants: number;
  active_tenants: number;
  trial_tenants: number;
  total_users: number;
}

export interface TenantListItem {
  id: string;
  name: string;
  slug: string;
  status: string;
  plan_name: string | null;
  sub_status: string | null;
  /** Purchased seats from active (non-cancelled) subscription, when present */
  seat_count: number | null;
  member_count: number;
  created_at: string;
}

export interface TenantListResponse {
  rows: TenantListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PlatformTenantWalletBalanceRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  balance_credits: number;
  wallet_status: string;
  last_topup_at: string | null;
  spent_credits_last_30d: number;
}

export interface PlatformTenantWalletBalanceListResponse {
  rows: PlatformTenantWalletBalanceRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface TenantDetail {
  id: string;
  name: string;
  slug: string;
  status: string;
  plan_id: number | null;
  plan_name: string | null;
  unit_price_monthly: number | null;
  unit_price_yearly: number | null;
  sub_status: string | null;
  billing_cycle: string | null;
  trial_ends_at: string | null;
  current_period_end: string | null;
  /** Purchased seats on active subscription row joined for this tenant */
  seat_count: number | null;
  member_count: number;
  created_at: string;
  updated_at: string;
}

export interface TenantMember {
  id: string;
  name: string;
  email: string;
  roleNames: string[];
  roleName: string | null;
  status: string | null;
  createdAt: string | null;
}

export interface NavMenuPolicySummary {
  planNavRestricted: boolean;
  includedNavKeysEnabled: string[];
  includedNavKeysDisabled: string[];
  trialNavKeysEnabled: string[];
  trialNavKeysDisabled: string[];
}

export interface TenantPlan {
  id: number;
  name: string;
  price_monthly: number;
  price_yearly: number;
  max_members: number | null;
  unit_price_monthly: number;
  unit_price_yearly: number;
  storage_unit_price_monthly?: number;
  storage_unit_price_yearly?: number;
  yearly_discount_rate: number;
  is_public: boolean;
  description: string | null;
  trial_period_days?: number | null;
  trial_features_description?: string | null;
  /** GB bundled with the plan; total tenant quota adds purchased pool (seats × storage_per_seat_gb). */
  included_storage_gb?: number;
  display_features?: PlanDisplayFeature[];
  nav_menu_policy?: NavMenuPolicySummary;
  created_at?: string;
  updated_at?: string;
}

export interface PlanDisplayFeature {
  feature_key: string;
  label: string;
  enabled: boolean;
}

export interface TenantUpdatePayload {
  name?: string;
  status?: string;
  planId?: number;
  /** Updates `tenant_subscriptions.seat_count` for the tenant's active subscription */
  seatCount?: number;
}

export interface TenantCreatePayload {
  name: string;
  slug?: string;
  status?: string;
  adminEmail?: string;
  adminName?: string;
  password?: string;
}

export interface TenantCreateResult {
  ok: true;
  tenant: {
    id: string;
    name: string;
    slug: string;
    status: string;
  };
  adminUserId: string | null;
}

export interface TenantDeletePayload {
  force?: boolean;
  confirmationText?: string;
}

export interface TenantDeleteResult {
  ok: true;
  force: boolean;
  deletedTenantId: string;
  deletedUsers: number;
  deletedTenantRows: number;
  cleanup: {
    byTable: Record<string, number>;
    orphanCredentialsDeleted: number;
  };
}

export interface PlanCreatePayload {
  name: string;
  price_monthly?: number;
  price_yearly?: number;
  max_members?: number | null;
  unit_price_monthly?: number;
  unit_price_yearly?: number;
  storage_unit_price_monthly?: number;
  storage_unit_price_yearly?: number;
  yearly_discount_rate?: number;
  description?: string | null;
  is_public?: boolean;
  included_storage_gb?: number;
}

export interface PlanUpdatePayload extends Partial<PlanCreatePayload> {}

export interface ClientNavCatalogItem {
  key: string;
  label: string;
}

export interface PlanMenuPolicyPayload {
  restricted: boolean;
  includedNavKeys: string[];
  trialNavKeys: string[];
  trialPeriodDays: number | null;
  trialFeaturesDescription: string | null;
}

export interface ImpersonationIssueResult {
  token: string;
  targetUser: {
    id: string;
    email: string;
    name: string;
  };
  expiresAt: string;
}

export interface ImpersonationRedeemResult {
  userId: string;
  email: string;
  name: string;
  tenantId: string;
  issuedBy: string;
}

export interface InvoiceRequestItem {
  id: number;
  tenant_id: string;
  tenant_name: string | null;
  subscription_id: string | null;
  invoice_title: string;
  tax_number: string | null;
  amount_snapshot: number;
  notes: string | null;
  status: 'requested' | 'approved' | 'issued' | 'rejected' | 'void' | string;
  invoice_file_name: string | null;
  rejected_reason: string | null;
  handled_by: string | null;
  handled_at: string | null;
  created_at: string;
  updated_at: string;
}
