/**
 * Module/function allowed for usage tracking. Source of truth for docs:
 * document-prd/modules/module-function-usage/api.md
 * Backend validates (module, function) against this map; frontend mirrors in client/constants/usageConstants.ts.
 */

export const ALLOWED_MODULE_FUNCTIONS = {
  HOME: ['view'],
  DASHBOARD: ['view'],
  LIST: ['list_view', 'create', 'detail_open', 'edit', 'export'],
  AGENCY: ['list_view', 'create', 'detail_open', 'edit', 'export'],
  SALES: ['list_view', 'create', 'detail_open', 'edit', 'export'],
  PROJECTS: ['list_view', 'detail_open', 'create', 'edit'],
  RD_PROJECTS: ['list_view', 'detail_open', 'iteration', 'task_create', 'task_edit', 'create', 'edit'],
  PRODUCT_ROADMAP: ['list_view', 'detail_open', 'create', 'edit'],
  QA: ['list_view', 'detail_open', 'create', 'edit'],
  TICKETS: ['list_view', 'detail_open', 'create', 'edit', 'scheduling', 'requirements'],
  TASKS: ['list_view', 'detail_open', 'create', 'edit'],
  HR: ['view', 'list_view', 'detail_open', 'create', 'edit'],
  HR_OKR: ['list_view', 'detail_open', 'create', 'edit'],
  RECRUITMENT: ['list_view', 'detail_open', 'create', 'edit'],
  MEMBERS: ['list_view', 'detail_open', 'create', 'edit'],
  SETTINGS: ['view', 'settings_save', 'feishu_save'],
  AUDIT: ['view', 'export'],
  KNOWLEDGE: ['list_view', 'detail_open', 'create', 'edit'],
  LICENSE: ['view'],
  ALIYUN_BILLING: ['view', 'list_view', 'detail_open', 'create', 'edit'],
  EXPENSE_CLAIM: ['list_view', 'detail_open', 'create', 'edit'],
  EMAIL: ['view', 'list_view'],
  TECHNICAL_CENTER: ['view', 'list_view', 'detail_open'],
  DELIVERY_ASSETS: ['view', 'list_view', 'detail_open', 'create', 'edit'],
  APPROVAL_CENTER: ['view', 'list_view'],
  SKILL_MARKETPLACE: ['list_view'],
};

/**
 * @param {string} module
 * @param {string} fn
 * @returns {boolean}
 */
export function isAllowed(module, fn) {
  const arr = ALLOWED_MODULE_FUNCTIONS[module];
  return Array.isArray(arr) && arr.includes(fn);
}
