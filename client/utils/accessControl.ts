
import { User } from '../types';
import {
  buildApiPermissionKey,
  normalizePermissionKey,
  type ApiVerb,
  type CustomerDetailTabId,
  PAGE_CUSTOMERS,
  PAGE_CUSTOMERS_TAB_KEY,
  PAGE_SALES_PROJECTS,
  PAGE_PROFILE,
  type ApprovalCenterTabId,
  APPROVAL_CENTER_TAB_KEY,
  UI_SYSTEM_OPS_PAGE_LOGS,
  UI_TICKETS_PAGE_AUTOMATION_SETTINGS,
  UI_SHELL_PAGE_APPROVAL_CENTER,
  UI_SHELL_SECTION_TASKS_DRAWER,
  UI_NAV,
  PAGE_APP_SETTINGS,
  PAGE_TECHNICAL_CENTER,
} from '../constants/permissions';

export type ViewState = 
  | 'HOME' 
  | 'DASHBOARD' 
  | 'LIST' 
  | 'DETAIL' 
  | 'AGENCY' 
  | 'SALES' 
  | 'PROJECTS' 
  | 'PROJECT_DETAIL' 
  | 'COST_CONTROL' 
  | 'ALIYUN_BILLING'
  | 'EXPENSE_CLAIM' 
  | 'AUDIT' 
  | 'TICKETS' 
  | 'RD_PROJECTS' 
  | 'RECRUITMENT' 
  | 'MEMBERS' 
  | 'TASKS' 
  | 'TECHNICAL_CENTER'
  | 'PRODUCT_ROADMAP' 
  | 'QA'
  | 'HR'
  | 'HR_OKR'
  | 'EMAIL' 
  | 'SETTINGS' 
  | 'USAGE'
  | 'APPROVAL_CENTER'
  | 'PROFILE' 
  | 'AI_CHAT'
  | 'LICENSE'
  | 'RESOURCE_VERSION_DETAIL'
  | 'KNOWLEDGE'
  | 'DELIVERY_ASSETS';

/** Merged permission strings from login (pageAccess + permissions + ui + api). */
export const getMergedPermissionKeys = (user: User | null): string[] => {
  if (!user) return [];
  const parts: string[] = [];
  if (Array.isArray(user.pageAccess)) parts.push(...user.pageAccess);
  if (Array.isArray(user.permissions)) parts.push(...user.permissions);
  if (Array.isArray(user.uiPermissions)) parts.push(...user.uiPermissions);
  if (Array.isArray(user.apiPermissions)) parts.push(...user.apiPermissions);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const k = normalizePermissionKey(String(p));
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
  }
  return out;
};

export const hasPermissionKey = (user: User | null, key: string): boolean => {
  const k = normalizePermissionKey(key);
  return getMergedPermissionKeys(user).includes(k);
};

export const hasApiPermission = (user: User | null, module: string, verb: ApiVerb): boolean =>
  hasPermissionKey(user, buildApiPermissionKey(module, verb));

export const hasUiPermission = (user: User | null, key: string): boolean =>
  hasPermissionKey(user, key);

/** Page-scoped keys (`PAGE_*`) stored in the same merged permission arrays as API/UI. */
export const hasPageActionPermission = (user: User | null, key: string): boolean =>
  hasPermissionKey(user, key);

/**
 * Aligns with server `roleNameImpliesMembersApiGovernance` (see `server/config/permissions.js`).
 * Used so Members module tabs (Roles / User Permission) stay visible for system admins when
 * `PAGE_MEMBERS_TAB_*` keys are missing from merged session data (e.g. stale cache) while
 * `UI_NAV_MEMBERS` is present.
 */
export function userHasImplicitMembersGovernanceRole(user: User | null): boolean {
  if (!user) return false;
  const names: string[] = [];
  if (user.role) names.push(String(user.role));
  if (Array.isArray(user.roles)) names.push(...user.roles.map((r) => String(r)));
  for (const raw of names) {
    const s = raw.trim();
    if (!s) continue;
    if (s === '管理员') return true;
    if (normalizePermissionKey(s) === 'ADMIN') return true;
  }
  return false;
}

/** Customer record delete: API delete + page action. */
export const canDeleteCustomerRecord = (user: User | null): boolean =>
  hasApiPermission(user, 'CUSTOMERS', 'DELETE') &&
  hasPageActionPermission(user, PAGE_CUSTOMERS.RECORD_DELETE);

/** Contact delete: page action + customers edit or delete API (matches `/api/contacts` gate). */
export const canDeleteCustomerContact = (user: User | null): boolean =>
  hasPageActionPermission(user, PAGE_CUSTOMERS.CONTACT_DELETE) &&
  (hasApiPermission(user, 'CUSTOMERS', 'EDIT') || hasApiPermission(user, 'CUSTOMERS', 'DELETE'));

/** Marketing doc delete: page action + customers edit API. */
export const canDeleteMarketingDoc = (user: User | null): boolean =>
  hasPageActionPermission(user, PAGE_CUSTOMERS.MARKETING_DOC_DELETE) &&
  hasApiPermission(user, 'CUSTOMERS', 'EDIT');

/** Deploy log delete: page action + customers delete API. */
export const canDeleteCustomerDeployLog = (user: User | null): boolean =>
  hasPageActionPermission(user, PAGE_CUSTOMERS.DEPLOY_LOG_DELETE) &&
  hasApiPermission(user, 'CUSTOMERS', 'DELETE');

export const canViewCustomerTab = (user: User | null, tab: CustomerDetailTabId): boolean =>
  hasPageActionPermission(user, PAGE_CUSTOMERS_TAB_KEY[tab]);

/** Unmasked contact PII in UI (matches server: page key only). */
export const canUnmaskCustomerContacts = (user: User | null): boolean =>
  hasPageActionPermission(user, PAGE_CUSTOMERS.CONTACT_UNMASK);

/** List/open any customer; otherwise scope to following sales = user name (server-enforced). */
export const canViewAllCustomers = (user: User | null): boolean =>
  hasPageActionPermission(user, PAGE_CUSTOMERS.VIEW_ALL);

/** Customer Following Sales field; server also requires Customers API edit. */
export const canEditCustomerFollowingSalesField = (user: User | null): boolean =>
  hasApiPermission(user, 'CUSTOMERS', 'EDIT') &&
  hasPageActionPermission(user, PAGE_CUSTOMERS.FOLLOWING_SALES_EDIT);

/**
 * `/capacity-assessment` user routes: `requireApiPermission(['CAPACITY','QUOTES','PROJECTS'])` maps HTTP verbs to
 * `API_*_READ|EDIT|DELETE`. `GET /templates` needs READ; **`POST /evaluate` needs EDIT** — primary UI action.
 * Gate nav/route on **EDIT or DELETE** on any of the three modules so users are not sent to a page whose main
 * action returns 403 (READ-only can still call `GET /templates` via API if granted).
 */
export function canAccessCapacityAssessmentUserRoutes(user: User | null): boolean {
  if (!user) return false;
  for (const m of ['CAPACITY', 'QUOTES', 'PROJECTS'] as const) {
    if (hasApiPermission(user, m, 'EDIT')) return true;
    if (hasApiPermission(user, m, 'DELETE')) return true;
  }
  return false;
}

/**
 * `DELETE /api/capacity-assessment/saved-snapshots/:id` — `httpMethodToVerb` → `DELETE` on the same module OR as user routes.
 * Align UI delete actions with server `evalPerm` + DELETE.
 */
export function canDeleteCapacityAssessmentEvalRoutes(user: User | null): boolean {
  if (!user) return false;
  for (const m of ['CAPACITY', 'QUOTES', 'PROJECTS'] as const) {
    if (hasApiPermission(user, m, 'DELETE')) return true;
  }
  return false;
}

/**
 * Sidebar / command palette: same entry condition as `App.tsx` `/capacity-assessment` route
 * (user evaluation **or** rules admin — not only the former).
 */
export function canSeeCapacityAssessmentNav(user: User | null): boolean {
  return canAccessCapacityAssessmentUserRoutes(user) || canAccessCapacityAssessmentRulesAdmin(user);
}

/**
 * Capacity rules admin UI (`/capacity-assessment?tab=rules`): `requireApiPermission(['CAPACITY_RULES','SETTINGS'])` (OR).
 * Any verb grants catalog visibility; mutations still require EDIT/DELETE per route method.
 */
export function canAccessCapacityAssessmentRulesAdmin(user: User | null): boolean {
  if (!user) return false;
  for (const m of ['CAPACITY_RULES', 'SETTINGS'] as const) {
    if (hasApiPermission(user, m, 'READ')) return true;
    if (hasApiPermission(user, m, 'EDIT')) return true;
    if (hasApiPermission(user, m, 'DELETE')) return true;
  }
  return false;
}

/** List/open any sales project beyond membership (matches server `hasSalesProjectsFullScopeAccess`). */
export const hasSalesProjectsListFullScope = (user: User | null): boolean =>
  hasPageActionPermission(user, PAGE_SALES_PROJECTS.VIEW_ALL);

/** Approval Center tab visibility (page action permission). */
export const canViewApprovalCenterTab = (user: User | null, tab: ApprovalCenterTabId): boolean =>
  hasPageActionPermission(user, APPROVAL_CENTER_TAB_KEY[tab]);

/** My Profile page visibility (`/profile`). */
export const canAccessProfilePage = (user: User | null): boolean =>
  hasPageActionPermission(user, PAGE_PROFILE.ACCESS);

/** Generic page tab visibility check — works with any tab key map from permissions.ts. */
export const canViewPageTab = <T extends string>(user: User | null, tabKeyMap: Record<T, string>, tab: T): boolean =>
  hasPageActionPermission(user, tabKeyMap[tab]);

/** Technical Center → Knowledge Sources: create / edit / delete (matches server write routes + role editor). */
export const canManageTechnicalKnowledgeSources = (user: User | null): boolean =>
  hasPageActionPermission(user, PAGE_TECHNICAL_CENTER.KNOWLEDGE_SOURCES_MANAGE) ||
  userHasImplicitMembersGovernanceRole(user);

/** AI LLM top-level page: plan/role nav + same page key as former Settings AI Models tab. */
export const canAccessAiLlmPage = (user: User | null, gate: PlanNavGateInput | null): boolean =>
  canAccessMainNav(user, UI_NAV.AI_LLM, gate) && hasPageActionPermission(user, PAGE_APP_SETTINGS.TAB_AI_MODELS);

/** LLM Security page: Security policies and monitoring for LLM Gateway (DLP, prompt injection, etc.). */
export const canAccessLlmSecurityPage = (user: User | null, gate: PlanNavGateInput | null): boolean =>
  canAccessMainNav(user, UI_NAV.LLM_SECURITY, gate) && hasApiPermission(user, 'SETTINGS', 'READ');

/** AI Assistant: Check if user can access the AI chat assistant widget. */
export const canAccessAiAssistant = (user: User | null): boolean =>
  hasApiPermission(user, 'AI_CHAT', 'READ') ||
  hasApiPermission(user, 'AI_CHAT', 'EDIT');

/**
 * Product / route nav visibility: explicit `UI_*` keys only (merged from login `permissions` / `uiPermissions` / `pageAccess` arrays).
 * Does **not** infer access from legacy ViewState strings (e.g. `LIST`, `TICKETS`) unless those strings appear as keys in the merged set.
 * Optional aliases: same feature may use `UI_SHELL_*` or `UI_NAV_*` — both are UI keys.
 */
export const canSeeNavUi = (user: User | null, uiNavKey: string): boolean => {
  if (!user) return false;
  const k = normalizePermissionKey(uiNavKey);
  if (hasUiPermission(user, k)) return true;
  if (k === UI_NAV.APPROVAL_CENTER && hasUiPermission(user, UI_SHELL_PAGE_APPROVAL_CENTER)) return true;
  if (k === UI_NAV.TASKS && hasUiPermission(user, UI_SHELL_SECTION_TASKS_DRAWER)) return true;
  return false;
};

/** Subscription plan product-menu gate (merged with {@link canSeeNavUi}). */
export interface PlanNavGateInput {
  planNavReady: boolean;
  planNavRestricted: boolean;
  planNavAccess: Record<string, boolean>;
}

/**
 * Web tenants: subscription `/api/subscription` has not succeeded yet — sidebar/header should not render
 * the full UI-permission menu yet (avoids icons appearing then disappearing when planNavRestricted applies,
 * and avoids treating a failed fetch as an unrestricted plan). Routes still use {@link canAccessMainNav}
 * without this guard so refresh stays on the current page.
 */
export function isTenantPlanNavPending(
  user: User | null,
  gate: PlanNavGateInput | null,
  isDesktopRunnerShell: boolean,
): boolean {
  return Boolean(user?.tenantId && !isDesktopRunnerShell && gate && !gate.planNavReady);
}

export function canAccessMainNav(
  user: User | null,
  uiNavKey: string,
  gate: PlanNavGateInput | null,
): boolean {
  if (!user) return false;
  // Until plan-nav is known from the server, fall back to role/UI permissions only (same branch as unrestricted plans).
  // Avoids sending users to /home on full page refresh while subscription fetch is in flight.
  if (!gate || !gate.planNavReady || !gate.planNavRestricted) {
    return canSeeNavUi(user, uiNavKey);
  }
  const k = normalizePermissionKey(uiNavKey);
  if (gate.planNavAccess[k] !== true) return false;
  return canSeeNavUi(user, uiNavKey);
}

/** OKR API modules (company / team / personal) — align with `server/config/permissions.js` `API_GATE_MODULES`. */
const OKR_LEVEL_API_MODULE: Record<'COMPANY' | 'TEAM' | 'MEMBER', string> = {
  COMPANY: 'OKR_COMPANY',
  TEAM: 'OKR_TEAM',
  MEMBER: 'OKR_MEMBER',
};

/** Level-scoped OKR API access; `HR` and legacy `OKR` modules still grant umbrella access (server mirrors this). */
export function canAccessOkrLevelApi(
  user: User | null,
  level: 'COMPANY' | 'TEAM' | 'MEMBER',
  verb: ApiVerb,
): boolean {
  if (!user) return false;
  if (hasApiPermission(user, 'HR', verb)) return true;
  if (hasApiPermission(user, 'OKR', verb)) return true;
  return hasApiPermission(user, OKR_LEVEL_API_MODULE[level], verb);
}

export function canAccessAnyOkrLevelRead(user: User | null): boolean {
  if (!user) return false;
  if (hasApiPermission(user, 'HR', 'READ')) return true;
  if (hasApiPermission(user, 'OKR', 'READ')) return true;
  return (['OKR_COMPANY', 'OKR_TEAM', 'OKR_MEMBER'] as const).some((m) => hasApiPermission(user, m, 'READ'));
}

/** Dashboard tab: any OKR-level read, or nav/legacy HR entry to the OKR workspace. */
export function canAccessOkrDashboardTab(user: User | null): boolean {
  if (!user) return false;
  if (canAccessAnyOkrLevelRead(user)) return true;
  if (canSeeNavUi(user, UI_NAV.OKR)) return true;
  const keys = getMergedPermissionKeys(user);
  return keys.includes('HR_OKR') || keys.includes('HR');
}

/** Main nav OKR entry: `UI_NAV_OKR` or legacy HR / HR_OKR page keys. */
export function canAccessOkrNav(user: User | null): boolean {
  if (!user) return false;
  if (canSeeNavUi(user, UI_NAV.OKR)) return true;
  const keys = getMergedPermissionKeys(user);
  return keys.includes('HR_OKR') || keys.includes('HR');
}

/**
 * Per-tab OKR workspace: all OKR-accessible users can view every level; write/delete enforced per-record.
 */
export function canAccessOkrSection(
  user: User | null,
  section: 'COMPANY' | 'TEAM' | 'MEMBER' | 'DASHBOARD',
): boolean {
  if (!user) return false;
  if (section === 'DASHBOARD') return canAccessOkrDashboardTab(user);
  return canAccessAnyOkrLevelRead(user);
}

/** Sidebar / route: customer module when either customers or agencies UI key is granted. */
export const canAccessCustomerModuleNav = (user: User | null): boolean =>
  canSeeNavUi(user, UI_NAV.CUSTOMERS) || canSeeNavUi(user, UI_NAV.AGENCIES);

export const hasAccess = (user: User | null, targetView: ViewState): boolean => {
  if (!user) return false;

  if (targetView === 'PROFILE') return canAccessProfilePage(user);

  const keys = getMergedPermissionKeys(user);
  if (keys.length === 0) return false;

  if (targetView === 'SALES') {
    return canSeeNavUi(user, UI_NAV.SALES);
  }

  if (targetView === 'HR_OKR') {
    return canAccessOkrNav(user);
  }

  if (targetView === 'APPROVAL_CENTER') {
    return canSeeNavUi(user, UI_NAV.APPROVAL_CENTER);
  }

  if (targetView === 'MEMBERS') {
    return hasUiPermission(user, UI_NAV.MEMBERS);
  }

  if (targetView === 'TECHNICAL_CENTER') {
    return hasUiPermission(user, UI_NAV.TECHNICAL_CENTER);
  }

  return keys.includes(targetView);
};

/** System ops logs route (`UI_SYSTEM_OPS_PAGE_LOGS`). */
export const canAccessSystemLogsPage = (user: User | null, _t?: (k: string) => string) =>
  hasUiPermission(user, UI_SYSTEM_OPS_PAGE_LOGS);

export const canAccessTicketAutomationSettingsPage = (user: User | null) =>
  hasUiPermission(user, UI_TICKETS_PAGE_AUTOMATION_SETTINGS);

/** 系统配置 → 自动化设置：需能进「设置」且具备工单自动化设置 UI 权限。访问权限审计见审计日志页 Tab。 */
export const canAccessAutomationSettingsPage = (user: User | null) =>
  hasUiPermission(user, UI_NAV.SETTINGS) && canAccessTicketAutomationSettingsPage(user);
