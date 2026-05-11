import { UI_NAV, normalizePermissionKey } from '../constants/permissions';

/**
 * Longest-prefix wins: first matching entry defines which main-nav UI keys a route belongs to.
 * Used to show the trial footer only on pages whose nav area is unlocked via `trial_nav_ui:*`.
 */
const ROUTE_NAV_PREFIXES: { prefix: string; keys: readonly string[] }[] = [
  { prefix: '/members/role-permissions', keys: [UI_NAV.MEMBERS] },
  { prefix: '/salesprojects', keys: [UI_NAV.SALES_PROJECTS] },
  { prefix: '/sales', keys: [UI_NAV.SALES] },
  { prefix: '/customers', keys: [UI_NAV.CUSTOMERS, UI_NAV.AGENCIES] },
  { prefix: '/technical-center', keys: [UI_NAV.TECHNICAL_CENTER] },
  { prefix: '/agentic-workspace', keys: [UI_NAV.AGENTIC_WORKSPACE] },
  { prefix: '/skill-marketplace', keys: [UI_NAV.SKILL_MARKETPLACE] },
  { prefix: '/ai-llm', keys: [UI_NAV.AI_LLM] },
  { prefix: '/tickets', keys: [UI_NAV.TICKETS] },
  { prefix: '/rdprojects', keys: [UI_NAV.RD_PROJECTS] },
  { prefix: '/recruitment', keys: [UI_NAV.RECRUITMENT] },
  { prefix: '/expense', keys: [UI_NAV.EXPENSE] },
  { prefix: '/knowledge', keys: [UI_NAV.KNOWLEDGE] },
  { prefix: '/product', keys: [UI_NAV.PRODUCT_ROADMAP] },
  { prefix: '/qa', keys: [UI_NAV.QA] },
  { prefix: '/agenticorchestrator', keys: [UI_NAV.DSPHERE] },
  { prefix: '/dsphere', keys: [UI_NAV.DSPHERE] },
  { prefix: '/tasks', keys: [UI_NAV.TASKS] },
  { prefix: '/hr-okr', keys: [UI_NAV.OKR] },
  { prefix: '/members', keys: [UI_NAV.MEMBERS] },
  { prefix: '/hr', keys: [UI_NAV.HR] },
  { prefix: '/leave', keys: [UI_NAV.HR] },
  { prefix: '/email', keys: [UI_NAV.EMAIL] },
  { prefix: '/dashboard', keys: [UI_NAV.DASHBOARD] },
  { prefix: '/home', keys: [UI_NAV.HOME] },
  { prefix: '/approval-center', keys: [UI_NAV.APPROVAL_CENTER] },
  { prefix: '/profile', keys: [UI_NAV.PROFILE] },
  { prefix: '/audit', keys: [UI_NAV.AUDIT] },
  { prefix: '/license', keys: [UI_NAV.LICENSE] },
  { prefix: '/settings', keys: [UI_NAV.SETTINGS] },
].sort((a, b) => b.prefix.length - a.prefix.length);

export function getUiNavKeysForPathname(pathname: string): string[] {
  const path = (pathname.split('?')[0] || '/').trim() || '/';
  for (const { prefix, keys } of ROUTE_NAV_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return [...keys];
  }
  return [];
}

/** When `activeTrialMenuKeys` is empty, caller should treat every route as in scope (workspace trial, no trial_nav rows). */
export function pathnameMatchesTrialNavKeys(pathname: string, activeTrialMenuKeys: string[]): boolean {
  if (!activeTrialMenuKeys.length) return true;
  const pathKeys = getUiNavKeysForPathname(pathname);
  if (!pathKeys.length) return false;
  const trialSet = new Set(activeTrialMenuKeys.map((k) => normalizePermissionKey(String(k))));
  return pathKeys.some((k) => trialSet.has(normalizePermissionKey(k)));
}
