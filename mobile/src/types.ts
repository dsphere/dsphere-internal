export type TenantMembership = {
  id: string;
  name: string;
  slug?: string;
  logoUrl?: string | null;
};

export type TenantSelectionChallenge = {
  requiresTenantSelection: true;
  tenantSelectionToken: string;
  tenants: TenantMembership[];
};

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  tenantId: string | null;
  tenantName?: string | null;
  tenantSlug?: string | null;
  role?: string | null;
  roles?: string[];
  pageAccess?: string[];
};

export type MobileAuthTokens = {
  tokenType: 'Bearer';
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresInMs: number;
  refreshTokenExpiresAt: string;
};

export type MobileAuthResponse = {
  user: AuthUser;
  auth: MobileAuthTokens;
};

export type CustomerItem = {
  id: string;
  companyName: string;
  shortName?: string;
  status?: string;
  industry?: string;
  city?: string;
};

export type CustomerUpsertPayload = {
  companyName: string;
  shortName?: string;
  status?: string;
  industry?: string;
  city?: string;
};

export type TicketItem = {
  id: string;
  customerId: string;
  customerName?: string;
  title: string;
  description?: string;
  status?: string;
  priority?: string;
};

export type TicketUpsertPayload = {
  customerId: string;
  title: string;
  description?: string;
  status?: string;
  priority?: string;
};

export type AiSessionItem = {
  session_id: string;
  updated_at?: string;
  created_at?: string;
  message_count?: number;
};

export type AiChatMessage = {
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at?: string;
};

export type AiModelConfig = {
  id: number | string;
  provider: string;
  base_url?: string;
  model_name: string;
  model_alias?: string;
  is_active: number | boolean;
  hasKey: boolean;
  updated_at?: string;
};
