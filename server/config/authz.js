import { buildApiPermissionKey, normalizePermissionKey, PAGE_SALES_PROJECTS_VIEW_ALL } from './permissions.js';

/**
 * Authoritative gate using req.auth.pageAccess (see document-prd/modules/access-control/architecture.md §3). Do not use x-user-page-access directly.
 * @param {import('express').Request} req
 * @param {string} moduleName
 * @param {'READ'|'EDIT'|'DELETE'} verb
 */
export function hasApiPermissionFromReq(req, moduleName, verb) {
  const keys = req.auth?.pageAccess;
  if (!Array.isArray(keys) || keys.length === 0) return false;
  return keys.includes(buildApiPermissionKey(moduleName, verb));
}

/**
 * Page-scoped permission key (e.g. `PAGE_CUSTOMERS_VIEW_ALL`) in the merged role permission array.
 * @param {import('express').Request} req
 * @param {string} permissionKey
 */
export function hasPagePermissionFromReq(req, permissionKey) {
  const keys = req.auth?.pageAccess;
  if (!Array.isArray(keys) || keys.length === 0) return false;
  const k = normalizePermissionKey(permissionKey);
  return keys.some((p) => normalizePermissionKey(p) === k);
}

/** Unscoped sales finance lists (orders/quotes ACL) — replaces legacy DB Admin role. */
export function hasUnscopedSalesFinanceAccess(req) {
  return hasApiPermissionFromReq(req, 'SETTINGS', 'READ');
}

/** All R&D projects/tasks scope — replaces legacy DB Admin role. */
export function hasUnscopedRdProjectAccess(req) {
  return hasApiPermissionFromReq(req, 'RD_PROJECTS', 'EDIT');
}

/** All sales projects scope (counts, etc.) — replaces legacy DB Admin role. */
export function hasUnscopedSalesProjectsAccess(req) {
  return hasApiPermissionFromReq(req, 'PROJECTS', 'EDIT');
}

/**
 * List/open any sales project beyond membership: **only** `PAGE_SALES_PROJECTS_VIEW_ALL`.
 * `API_PROJECTS_EDIT` alone does not unlock the full list (so role editor “View all sales projects”
 * matches API behavior). Editors without this key are scoped to `projects.members` for list/detail.
 * @see `hasUnscopedSalesProjectsAccess` — still available if other code needs “Projects edit” semantics.
 */
export function hasSalesProjectsFullScopeAccess(req) {
  return hasPagePermissionFromReq(req, PAGE_SALES_PROJECTS_VIEW_ALL);
}

/** Expense reports: full visibility / override approval constraints — replaces legacy Admin role. */
export function hasExpenseScopeOverride(req) {
  return hasApiPermissionFromReq(req, 'EXPENSE_CLAIM', 'EDIT');
}

/** Skill marketplace catalog admin (upload/edit/delete published skills). */
export function hasSkillMarketplaceCatalogAdmin(req) {
  return (
    hasApiPermissionFromReq(req, 'SKILL_MARKETPLACE', 'EDIT') ||
    hasApiPermissionFromReq(req, 'SKILL_MARKETPLACE', 'DELETE')
  );
}
