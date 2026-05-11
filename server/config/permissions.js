/**
 * Permission key helpers — see document-prd/modules/access-control/api.md
 * Legacy page keys (TICKETS, DASHBOARD, …) coexist with UI_* / API_* prefixes.
 */

import { requireTenantId } from '../utils/tenantScope.js';

/** Align with pageAccess header normalization (upper snake). */
export function normalizePermissionKey(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
}

/**
 * Map HTTP method to API gate verb (see document-prd/modules/access-control/api.md §1–2).
 * @param {string} [method]
 * @returns {'READ'|'EDIT'|'DELETE'}
 */
export function httpMethodToVerb(method) {
  const m = String(method || 'GET').toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return 'READ';
  if (m === 'DELETE') return 'DELETE';
  return 'EDIT';
}

/**
 * @param {string} moduleName
 * @param {'READ'|'EDIT'|'DELETE'} verb
 */
export function buildApiPermissionKey(moduleName, verb) {
  const mod = normalizePermissionKey(moduleName);
  const v = String(verb || 'READ').toUpperCase();
  return `API_${mod}_${v}`;
}

/**
 * Merged first in `resolveRolesForUser` so authenticated users never get an empty `pageAccess` when
 * the `LoggedInUser` role row is `[]` and `users.role_ids` assigns no other role (avoids 403
 * `MISSING_PAGE_ACCESS` on basic `/api` routes such as `/api/product-iterations/directory`).
 */
export const MINIMAL_AUTHENTICATED_API_KEYS = [
  buildApiPermissionKey('PROFILE', 'READ'),
  buildApiPermissionKey('RD_PROJECTS', 'READ'),
];

/** Modules used by requireApiPermission + controller-level API checks (migration: Admin role). */
export const API_GATE_MODULES = [
  'AUTH',
  'PROFILE',
  'CUSTOMERS',
  'AGENCY',
  'ORDERS',
  'QUOTES',
  'PROJECTS',
  /** Capacity: `GET /templates`, `POST /evaluate` (OR with QUOTES/PROJECTS for backward compatibility). */
  'CAPACITY',
  /** Capacity rules admin: `/api/capacity-assessment/admin/*` (OR with SETTINGS). */
  'CAPACITY_RULES',
  'SETTINGS',
  'EMAIL',
  'AUDIT',
  'MEMBERS',
  'COSTS',
  'TASKS',
  'EXPENSE_CLAIM',
  'TICKETS',
  'RECRUITMENT',
  'LICENSE',
  'RD_PROJECTS',
  'PRODUCT_ROADMAP',
  'DASHBOARD',
  'HR',
  'OKR_COMPANY',
  'OKR_TEAM',
  'OKR_MEMBER',
  'QA',
  'KNOWLEDGE',
  'DELIVERY_ASSETS',
  'ANNOUNCEMENTS',
  'PROD_ISSUE_AUTOMATION',
  'FEISHU',
  'SKILL_MARKETPLACE',
  'FEISHU_TICKET_REMINDER',
  'APPROVAL_CENTER',
  'COUNTERPARTY',
  'AI_CHAT',
];

export const API_GATE_VERBS = ['READ', 'EDIT', 'DELETE'];

/**
 * Representative Express `/api/...` prefixes gated by `requireApiPermission(<MODULE>)` in `server/index.js`.
 * Shown in the role permission catalog; adjust when mounts change.
 * @type {Record<string, string>}
 */
export const API_MODULE_ROUTE_HINTS = {
  AUTH: '/api/auth (including /api/auth/oauth/authorize/* and legacy /api/auth/oauth/cli/authorize/*)',
  PROFILE:
    '/api/auth/profile, /api/auth/profile-scope, /api/rd-projects/my-active-count, /api/rd-tasks/my, /api/leave/types, /api/leave/calculate-duration, /api/leave/requests, /api/leave/my-requests, /api/leave/my-balances',
  CUSTOMERS: '/api/customers, /api/contacts',
  AGENCY: '/api/agencies, /api/agency-contacts',
  ORDERS: '/api/orders',
  QUOTES: '/api/quotes, /api/price-rules, /api/quotation-config, /api/quotations, /api/product-features (also allowed via PRODUCT_ROADMAP)',
  PROJECTS: '/api/projects',
  CAPACITY:
    '/api/capacity-assessment/templates, /api/capacity-assessment/templates/:id, /api/capacity-assessment/evaluate, /api/capacity-assessment/saved-snapshots, /api/capacity-assessment/saved-snapshots/:id (GET/PATCH/DELETE; also allowed via QUOTES or PROJECTS API READ/EDIT)',
  CAPACITY_RULES:
    '/api/capacity-assessment/admin/* (versions, publish, rollback, CRUD, import/export, evaluate-preview, duplicate; also allowed via SETTINGS)',
  SETTINGS: '/api/settings, /api/ai-config',
  EMAIL: '/api/email',
  MEMBERS: '/api/members, /api/roles, /api/teams',
  AUDIT: '/api/audit, /api/usage',
  COSTS: '/api/costs',
  TASKS: '/api/todos',
  EXPENSE_CLAIM:
    '/api/expenses, /api/invoices, /api/expense-reports, /api/finance/employee-loans, /api/counterparty-entities, /api/parse-invoice',
  TICKETS: '/api/tickets, /api/ticket-comments, /api/ticket-attachments, /api/skills, /api/crew-duty, /api/customer-requirements',
  RECRUITMENT: '/api/recruitment',
  LICENSE: '/api/license',
  RD_PROJECTS: '/api/rd-projects, /api/rd-tasks, /api/rd-code-reviews, /api/product-iterations',
  PRODUCT_ROADMAP:
    '/api/product-roadmaps, /api/product-lines, /api/product-requirements, /api/prd-documents, /api/release-history, /api/deploy, /api/brainstorm, /api/product-features (also allowed via QUOTES), /api/product-manuals, /api/automation (with RD_PROJECTS)',
  DASHBOARD: '/api/reports',
  HR: '/api/hr (non-OKR HR), /api/hrm',
  OKR_COMPANY: '/api/hr/okr (company-level objectives & KRs)',
  OKR_TEAM: '/api/hr/okr (team-level objectives & KRs)',
  OKR_MEMBER: '/api/hr/okr (member/personal objectives & KRs)',
  QA: '/api/qa (with PRODUCT_ROADMAP)',
  KNOWLEDGE: '/api/knowledge',
  DELIVERY_ASSETS: '/api/service-images, /api/client-packages, /api/code-branches, /api/deployment-configs',
  ANNOUNCEMENTS: '/api/announcements',
  PROD_ISSUE_AUTOMATION: '/api/prod-issue-automation',
  FEISHU: '/api/feishu',
  SKILL_MARKETPLACE: '/api/skill-marketplace',
  FEISHU_TICKET_REMINDER: '/api/feishu (ticket reminder fields & test)',
  APPROVAL_CENTER: '/api/approval-center',
  COUNTERPARTY: '/api/counterparty-entities',
  AI_CHAT: '/api/ai/chat, /api/ai/memory, /api/ai/suggestions',
};

/**
 * @param {string} module
 */
export function getApiModuleRouteHint(module) {
  const m = normalizePermissionKey(module);
  return API_MODULE_ROUTE_HINTS[m] || '';
}

export function generateFullApiPermissionCatalog(modules = API_GATE_MODULES) {
  const out = [];
  for (const m of modules) {
    for (const v of API_GATE_VERBS) {
      out.push(buildApiPermissionKey(m, v));
    }
  }
  return out;
}

/**
 * Granular HRM employee directory gates (not covered by module×READ|EDIT|DELETE); see api.md / HRM PRD.
 */
export const API_HR_EMPLOYEES_IO_KEYS = ['API_HR_EMPLOYEES_IMPORT', 'API_HR_EMPLOYEES_EXPORT'];

/**
 * Full `API_*` catalog plus granular extras (used by Knex migrations merging Admin / HR_IO roles).
 * @param {string[]} [modules]
 * @returns {string[]}
 */
export function generateFullApiPermissionCatalogWithExtras(modules = API_GATE_MODULES) {
  return mergePermissionSets(generateFullApiPermissionCatalog(modules), API_HR_EMPLOYEES_IO_KEYS);
}

/**
 * Keys merged onto roles that already have `API_HR_EDIT` (see `20260326140000_merge_hrm_employee_io_api_permissions.js`).
 */
export const API_EXTRA_CATALOG_KEYS = API_HR_EMPLOYEES_IO_KEYS;

/**
 * Same strings as in `UI_NAV_MODULE_KEYS` (system ops logs + ticket automation settings).
 * @deprecated Import from catalog via `UI_NAV_MODULE_KEYS` only. **Kept** for historical Knex migrations
 * that merge Admin role permissions — do not remove or rename keys.
 */
export const UI_ADMIN_ROUTE_KEYS = ['UI_SYSTEM_OPS_PAGE_LOGS', 'UI_TICKETS_PAGE_AUTOMATION_SETTINGS'];

/**
 * Shell / layout (see document-prd/modules/access-control/ui-design.md): header approval link, task drawer, customer “new” badge.
 * Merged into open-testing baseline and appended to LoggedInUser via migration.
 */
export const UI_SHELL_LAYOUT_KEYS = [
  'UI_SHELL_PAGE_APPROVAL_CENTER',
  'UI_SHELL_SECTION_TASKS_DRAWER',
  'UI_CUSTOMERS_SECTION_BADGE_NEW',
];

/** Customers module — page-scoped actions (tabs, delete, masking, list scope). Not route gates; enforced in controllers + UI. */
export const PAGE_CUSTOMERS_RECORD_DELETE = 'PAGE_CUSTOMERS_RECORD_DELETE';
export const PAGE_CUSTOMERS_CONTACT_DELETE = 'PAGE_CUSTOMERS_CONTACT_DELETE';
export const PAGE_CUSTOMERS_TAB_CONTACTS = 'PAGE_CUSTOMERS_TAB_CONTACTS';
export const PAGE_CUSTOMERS_TAB_QUOTES = 'PAGE_CUSTOMERS_TAB_QUOTES';
export const PAGE_CUSTOMERS_TAB_ORDERS = 'PAGE_CUSTOMERS_TAB_ORDERS';
export const PAGE_CUSTOMERS_TAB_CONTRACTS = 'PAGE_CUSTOMERS_TAB_CONTRACTS';
export const PAGE_CUSTOMERS_TAB_SALES_PROJECTS = 'PAGE_CUSTOMERS_TAB_SALES_PROJECTS';
export const PAGE_CUSTOMERS_TAB_TICKETS = 'PAGE_CUSTOMERS_TAB_TICKETS';
export const PAGE_CUSTOMERS_TAB_RD_TASKS = 'PAGE_CUSTOMERS_TAB_RD_TASKS';
export const PAGE_CUSTOMERS_TAB_REQUIREMENTS = 'PAGE_CUSTOMERS_TAB_REQUIREMENTS';
export const PAGE_CUSTOMERS_TAB_FOLLOW_UPS = 'PAGE_CUSTOMERS_TAB_FOLLOW_UPS';
export const PAGE_CUSTOMERS_TAB_SALES_MODULES = 'PAGE_CUSTOMERS_TAB_SALES_MODULES';
export const PAGE_CUSTOMERS_CONTACT_UNMASK = 'PAGE_CUSTOMERS_CONTACT_UNMASK';
export const PAGE_CUSTOMERS_VIEW_ALL = 'PAGE_CUSTOMERS_VIEW_ALL';
/** Edit customer `following_sales_member` (API update/create/batch + UI). Requires `API_CUSTOMERS_EDIT` as well. */
export const PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT = 'PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT';
/** Top-level Marketing Docs tab on the customers list page. */
export const PAGE_CUSTOMERS_TAB_MARKETING_DOCS = 'PAGE_CUSTOMERS_TAB_MARKETING_DOCS';
/** Delete marketing docs from the customers Marketing Docs tab. */
export const PAGE_CUSTOMERS_MARKETING_DOC_DELETE = 'PAGE_CUSTOMERS_MARKETING_DOC_DELETE';
/** Deploy Log tab on customer detail page (AES-encrypted deployment memos). */
export const PAGE_CUSTOMERS_TAB_DEPLOY_LOGS = 'PAGE_CUSTOMERS_TAB_DEPLOY_LOGS';
/** Delete deploy log entries from the customer Deploy Log tab. */
export const PAGE_CUSTOMERS_DEPLOY_LOG_DELETE = 'PAGE_CUSTOMERS_DEPLOY_LOG_DELETE';
/** Customer list toolbar action: manage registration mailbox configs. */
export const PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE = 'PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE';

/** Sales & Finance: create a product feature. */
export const PAGE_SALES_FINANCE_FEATURE_CREATE = 'PAGE_SALES_FINANCE_FEATURE_CREATE';
/** Sales & Finance: edit an existing product feature. */
export const PAGE_SALES_FINANCE_FEATURE_EDIT = 'PAGE_SALES_FINANCE_FEATURE_EDIT';
/** Sales & Finance: delete a product feature. */
export const PAGE_SALES_FINANCE_FEATURE_DELETE = 'PAGE_SALES_FINANCE_FEATURE_DELETE';
/** Sales & Finance: modify agent level price rules. */
export const PAGE_SALES_FINANCE_AGENT_LEVELS_EDIT = 'PAGE_SALES_FINANCE_AGENT_LEVELS_EDIT';
/** Sales & Finance: modify tiered price rules. */
export const PAGE_SALES_FINANCE_TIERED_RULES_EDIT = 'PAGE_SALES_FINANCE_TIERED_RULES_EDIT';
/** Sales & Finance: modify one-time price rules. */
export const PAGE_SALES_FINANCE_ONETIME_RULES_EDIT = 'PAGE_SALES_FINANCE_ONETIME_RULES_EDIT';

/** Sales Projects: list and open any project (otherwise limited to `projects.members`). */
export const PAGE_SALES_PROJECTS_VIEW_ALL = 'PAGE_SALES_PROJECTS_VIEW_ALL';

/** Approval Center — page-scoped tab visibility. Enforced client-side; does not replace API gates. */
export const PAGE_APPROVAL_CENTER_TAB_TASKS = 'PAGE_APPROVAL_CENTER_TAB_TASKS';
export const PAGE_APPROVAL_CENTER_TAB_MY_APPLICATIONS = 'PAGE_APPROVAL_CENTER_TAB_MY_APPLICATIONS';
export const PAGE_APPROVAL_CENTER_TAB_HISTORY = 'PAGE_APPROVAL_CENTER_TAB_HISTORY';
export const PAGE_APPROVAL_CENTER_TAB_HANDLED = 'PAGE_APPROVAL_CENTER_TAB_HANDLED';
export const PAGE_APPROVAL_CENTER_TAB_DEFINITIONS = 'PAGE_APPROVAL_CENTER_TAB_DEFINITIONS';
/** My Profile page route visibility (`/profile`). */
export const PAGE_PROFILE_ACCESS = 'PAGE_PROFILE_ACCESS';

/** Wallet page route visibility (`/wallet`). */
export const PAGE_WALLET_ACCESS = 'PAGE_WALLET_ACCESS';

/** Members page — tab visibility. */
export const PAGE_MEMBERS_TAB_MEMBERS = 'PAGE_MEMBERS_TAB_MEMBERS';
export const PAGE_MEMBERS_TAB_USER_PERMISSION = 'PAGE_MEMBERS_TAB_USER_PERMISSION';
export const PAGE_MEMBERS_TAB_ROLES = 'PAGE_MEMBERS_TAB_ROLES';

/** Sales & Finance (quotes/orders/dun/price) page — top tab visibility. */
export const PAGE_SALES_TAB_QUOTES = 'PAGE_SALES_TAB_QUOTES';
export const PAGE_SALES_TAB_ORDERS = 'PAGE_SALES_TAB_ORDERS';
export const PAGE_SALES_TAB_DUN_PAYMENT = 'PAGE_SALES_TAB_DUN_PAYMENT';
export const PAGE_SALES_TAB_PRICE = 'PAGE_SALES_TAB_PRICE';
export const PAGE_SALES_TAB_SALES_MODULE = 'PAGE_SALES_TAB_SALES_MODULE';

/** Sales Projects page — top tab visibility (VIEW_ALL already exists above). */
export const PAGE_SALES_PROJECTS_TAB_PROJECTS = 'PAGE_SALES_PROJECTS_TAB_PROJECTS';
export const PAGE_SALES_PROJECTS_TAB_DEPLOYMENT = 'PAGE_SALES_PROJECTS_TAB_DEPLOYMENT';
export const PAGE_SALES_PROJECTS_TAB_LICENSE = 'PAGE_SALES_PROJECTS_TAB_LICENSE';
export const PAGE_SALES_PROJECTS_TAB_CHECK_LIST = 'PAGE_SALES_PROJECTS_TAB_CHECK_LIST';

/** Knowledge page — top tab visibility. */
export const PAGE_KNOWLEDGE_TAB_KNOWLEDGE_BASE = 'PAGE_KNOWLEDGE_TAB_KNOWLEDGE_BASE';
export const PAGE_KNOWLEDGE_TAB_CATEGORIES = 'PAGE_KNOWLEDGE_TAB_CATEGORIES';
export const PAGE_KNOWLEDGE_TAB_TAGS = 'PAGE_KNOWLEDGE_TAB_TAGS';

/** Product page — top tab visibility. */
export const PAGE_PRODUCT_ROADMAP_TAB_DASHBOARD = 'PAGE_PRODUCT_ROADMAP_TAB_DASHBOARD';
export const PAGE_PRODUCT_ROADMAP_TAB_ROADMAP = 'PAGE_PRODUCT_ROADMAP_TAB_ROADMAP';
export const PAGE_PRODUCT_ROADMAP_TAB_ITERATIONS = 'PAGE_PRODUCT_ROADMAP_TAB_ITERATIONS';
export const PAGE_PRODUCT_ROADMAP_TAB_REQUIREMENTS = 'PAGE_PRODUCT_ROADMAP_TAB_REQUIREMENTS';
export const PAGE_PRODUCT_ROADMAP_TAB_SETTINGS = 'PAGE_PRODUCT_ROADMAP_TAB_SETTINGS';

/** QA page — top tab visibility. */
export const PAGE_QA_TAB_DEFECTS = 'PAGE_QA_TAB_DEFECTS';
export const PAGE_QA_TAB_TESTCASES = 'PAGE_QA_TAB_TESTCASES';
export const PAGE_QA_TAB_INVENTORY = 'PAGE_QA_TAB_INVENTORY';
export const PAGE_QA_TAB_MODULES = 'PAGE_QA_TAB_MODULES';
export const PAGE_QA_TAB_ENVIRONMENT = 'PAGE_QA_TAB_ENVIRONMENT';
export const PAGE_QA_TAB_DASHBOARD = 'PAGE_QA_TAB_DASHBOARD';

/** HR Management page — top tab visibility. */
export const PAGE_HR_TAB_PEOPLE = 'PAGE_HR_TAB_PEOPLE';
export const PAGE_HR_TAB_LEAVE = 'PAGE_HR_TAB_LEAVE';
export const PAGE_HR_TAB_SALARY = 'PAGE_HR_TAB_SALARY';
export const PAGE_HR_TAB_ASSETS = 'PAGE_HR_TAB_ASSETS';

/** Expense Management page — top tab visibility. */
export const PAGE_EXPENSE_TAB_INVOICES = 'PAGE_EXPENSE_TAB_INVOICES';
export const PAGE_EXPENSE_TAB_CLAIMS = 'PAGE_EXPENSE_TAB_CLAIMS';
export const PAGE_EXPENSE_TAB_EMPLOYEE_LOANS = 'PAGE_EXPENSE_TAB_EMPLOYEE_LOANS';
export const PAGE_EXPENSE_TAB_COUNTERPARTY = 'PAGE_EXPENSE_TAB_COUNTERPARTY';
/** Expense Claims page toolbar action: show "Expense Settings" button. */
export const PAGE_EXPENSE_CLAIMS_SETTINGS_BUTTON = 'PAGE_EXPENSE_CLAIMS_SETTINGS_BUTTON';

/** Recruitment page — top tab visibility. */
export const PAGE_RECRUITMENT_TAB_CANDIDATES = 'PAGE_RECRUITMENT_TAB_CANDIDATES';
export const PAGE_RECRUITMENT_TAB_MY_INTERVIEWS = 'PAGE_RECRUITMENT_TAB_MY_INTERVIEWS';
export const PAGE_RECRUITMENT_TAB_JOBS = 'PAGE_RECRUITMENT_TAB_JOBS';
export const PAGE_RECRUITMENT_TAB_SETTINGS = 'PAGE_RECRUITMENT_TAB_SETTINGS';

/** Technical Center page — top tab visibility. */
export const PAGE_TECHNICAL_CENTER_TAB_VIBE = 'PAGE_TECHNICAL_CENTER_TAB_VIBE';
export const PAGE_TECHNICAL_CENTER_TAB_RUNNER = 'PAGE_TECHNICAL_CENTER_TAB_RUNNER';
export const PAGE_TECHNICAL_CENTER_TAB_BROWSER_RECORDING = 'PAGE_TECHNICAL_CENTER_TAB_BROWSER_RECORDING';
export const PAGE_TECHNICAL_CENTER_TAB_AUTOMATION_TASKS = 'PAGE_TECHNICAL_CENTER_TAB_AUTOMATION_TASKS';
export const PAGE_TECHNICAL_CENTER_TAB_KNOWLEDGE_SOURCES = 'PAGE_TECHNICAL_CENTER_TAB_KNOWLEDGE_SOURCES';
/** Technical Center — create/edit/delete knowledge sources (`ao_knowledge_sources`). */
export const PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE = 'PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE';

/** OKR page — top tab visibility. */
export const PAGE_OKR_TAB_COMPANY = 'PAGE_OKR_TAB_COMPANY';
export const PAGE_OKR_TAB_TEAM = 'PAGE_OKR_TAB_TEAM';
export const PAGE_OKR_TAB_MEMBER = 'PAGE_OKR_TAB_MEMBER';
export const PAGE_OKR_TAB_MY_OKR = 'PAGE_OKR_TAB_MY_OKR';
export const PAGE_OKR_TAB_DASHBOARD = 'PAGE_OKR_TAB_DASHBOARD';

/** Settings page — top tab visibility. */
export const PAGE_SETTINGS_TAB_COMPANY = 'PAGE_SETTINGS_TAB_COMPANY';
export const PAGE_SETTINGS_TAB_MAIL = 'PAGE_SETTINGS_TAB_MAIL';
export const PAGE_SETTINGS_TAB_STORAGE = 'PAGE_SETTINGS_TAB_STORAGE';
export const PAGE_SETTINGS_TAB_BANKING = 'PAGE_SETTINGS_TAB_BANKING';
export const PAGE_SETTINGS_TAB_AI_MODELS = 'PAGE_SETTINGS_TAB_AI_MODELS';
export const PAGE_SETTINGS_TAB_ANNOUNCEMENTS = 'PAGE_SETTINGS_TAB_ANNOUNCEMENTS';
export const PAGE_SETTINGS_TAB_FEISHU = 'PAGE_SETTINGS_TAB_FEISHU';
export const PAGE_SETTINGS_TAB_CLOUD_BILLING = 'PAGE_SETTINGS_TAB_CLOUD_BILLING';
export const PAGE_SETTINGS_TAB_MCP = 'PAGE_SETTINGS_TAB_MCP';

/** R&D Projects page — top tab visibility. */
export const PAGE_RD_PROJECTS_TAB_TASKS = 'PAGE_RD_PROJECTS_TAB_TASKS';
export const PAGE_RD_PROJECTS_TAB_DASHBOARD = 'PAGE_RD_PROJECTS_TAB_DASHBOARD';
export const PAGE_RD_PROJECTS_TAB_WEEKLY_REPORT = 'PAGE_RD_PROJECTS_TAB_WEEKLY_REPORT';
export const PAGE_RD_PROJECTS_TAB_CODE_REVIEW = 'PAGE_RD_PROJECTS_TAB_CODE_REVIEW';

/** Tickets page — top tab visibility. */
export const PAGE_TICKETS_TAB_DASHBOARD = 'PAGE_TICKETS_TAB_DASHBOARD';
export const PAGE_TICKETS_TAB_TICKETS = 'PAGE_TICKETS_TAB_TICKETS';

/** Audit page — top tab visibility. */
export const PAGE_AUDIT_TAB_OPERATION = 'PAGE_AUDIT_TAB_OPERATION';
export const PAGE_AUDIT_TAB_AI_CALLS = 'PAGE_AUDIT_TAB_AI_CALLS';
export const PAGE_AUDIT_TAB_ACCESS_PERMISSION = 'PAGE_AUDIT_TAB_ACCESS_PERMISSION';

/** Usage Stats page — top tab visibility. */
export const PAGE_USAGE_TAB_BY_MODULE = 'PAGE_USAGE_TAB_BY_MODULE';
export const PAGE_USAGE_TAB_BY_USER = 'PAGE_USAGE_TAB_BY_USER';

/** Delivery Assets page — top tab visibility. */
export const PAGE_DELIVERY_ASSETS_TAB_IMAGES = 'PAGE_DELIVERY_ASSETS_TAB_IMAGES';
export const PAGE_DELIVERY_ASSETS_TAB_CLIENTS = 'PAGE_DELIVERY_ASSETS_TAB_CLIENTS';
export const PAGE_DELIVERY_ASSETS_TAB_BRANCHES = 'PAGE_DELIVERY_ASSETS_TAB_BRANCHES';
export const PAGE_DELIVERY_ASSETS_TAB_DEPLOY_CONFIG = 'PAGE_DELIVERY_ASSETS_TAB_DEPLOY_CONFIG';

/**
 * All customer page-action permission keys (order = role editor display order).
 * @type {readonly string[]}
 */
export const PAGE_CUSTOMERS_PAGE_ACTION_KEYS = [
  PAGE_CUSTOMERS_RECORD_DELETE,
  PAGE_CUSTOMERS_CONTACT_DELETE,
  PAGE_CUSTOMERS_TAB_CONTACTS,
  PAGE_CUSTOMERS_TAB_QUOTES,
  PAGE_CUSTOMERS_TAB_ORDERS,
  PAGE_CUSTOMERS_TAB_CONTRACTS,
  PAGE_CUSTOMERS_TAB_SALES_PROJECTS,
  PAGE_CUSTOMERS_TAB_TICKETS,
  PAGE_CUSTOMERS_TAB_RD_TASKS,
  PAGE_CUSTOMERS_TAB_REQUIREMENTS,
  PAGE_CUSTOMERS_TAB_FOLLOW_UPS,
  PAGE_CUSTOMERS_TAB_SALES_MODULES,
  PAGE_CUSTOMERS_CONTACT_UNMASK,
  PAGE_CUSTOMERS_VIEW_ALL,
  PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT,
  PAGE_CUSTOMERS_TAB_MARKETING_DOCS,
  PAGE_CUSTOMERS_MARKETING_DOC_DELETE,
  PAGE_CUSTOMERS_TAB_DEPLOY_LOGS,
  PAGE_CUSTOMERS_DEPLOY_LOG_DELETE,
  PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE,
];

/**
 * Sales & Finance page actions (quotes toolbar). Price rules are also enforced on `/api/price-rules` (with QUOTES API).
 * @type {readonly string[]}
 */
export const PAGE_SALES_FINANCE_PAGE_ACTION_KEYS = [
  PAGE_SALES_FINANCE_FEATURE_CREATE,
  PAGE_SALES_FINANCE_FEATURE_EDIT,
  PAGE_SALES_FINANCE_FEATURE_DELETE,
  PAGE_SALES_FINANCE_AGENT_LEVELS_EDIT,
  PAGE_SALES_FINANCE_TIERED_RULES_EDIT,
  PAGE_SALES_FINANCE_ONETIME_RULES_EDIT,
];

/**
 * Sales Projects page actions (list/detail scope). Enforced in `/api/projects` controllers + UI helpers.
 * @type {readonly string[]}
 */
export const PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS = [
  PAGE_SALES_PROJECTS_VIEW_ALL,
  PAGE_SALES_PROJECTS_TAB_PROJECTS,
  PAGE_SALES_PROJECTS_TAB_DEPLOYMENT,
  PAGE_SALES_PROJECTS_TAB_LICENSE,
  PAGE_SALES_PROJECTS_TAB_CHECK_LIST,
];

/**
 * Approval Center page actions (tab visibility). Display order = role editor display order.
 * @type {readonly string[]}
 */
export const PAGE_APPROVAL_CENTER_PAGE_ACTION_KEYS = [
  PAGE_APPROVAL_CENTER_TAB_TASKS,
  PAGE_APPROVAL_CENTER_TAB_MY_APPLICATIONS,
  PAGE_APPROVAL_CENTER_TAB_HISTORY,
  PAGE_APPROVAL_CENTER_TAB_HANDLED,
  PAGE_APPROVAL_CENTER_TAB_DEFINITIONS,
];
export const PAGE_PROFILE_PAGE_ACTION_KEYS = [
  PAGE_PROFILE_ACCESS,
  PAGE_WALLET_ACCESS,
];

export const PAGE_MEMBERS_PAGE_ACTION_KEYS = [
  PAGE_MEMBERS_TAB_MEMBERS, PAGE_MEMBERS_TAB_USER_PERMISSION, PAGE_MEMBERS_TAB_ROLES,
];
export const PAGE_SALES_PAGE_ACTION_KEYS = [
  PAGE_SALES_TAB_QUOTES, PAGE_SALES_TAB_ORDERS, PAGE_SALES_TAB_DUN_PAYMENT, PAGE_SALES_TAB_PRICE, PAGE_SALES_TAB_SALES_MODULE,
];
export const PAGE_KNOWLEDGE_PAGE_ACTION_KEYS = [
  PAGE_KNOWLEDGE_TAB_KNOWLEDGE_BASE, PAGE_KNOWLEDGE_TAB_CATEGORIES, PAGE_KNOWLEDGE_TAB_TAGS,
];
export const PAGE_PRODUCT_ROADMAP_PAGE_ACTION_KEYS = [
  PAGE_PRODUCT_ROADMAP_TAB_DASHBOARD, PAGE_PRODUCT_ROADMAP_TAB_ROADMAP,
  PAGE_PRODUCT_ROADMAP_TAB_ITERATIONS, PAGE_PRODUCT_ROADMAP_TAB_REQUIREMENTS, PAGE_PRODUCT_ROADMAP_TAB_SETTINGS,
];
export const PAGE_QA_PAGE_ACTION_KEYS = [
  PAGE_QA_TAB_DEFECTS, PAGE_QA_TAB_TESTCASES, PAGE_QA_TAB_INVENTORY,
  PAGE_QA_TAB_MODULES, PAGE_QA_TAB_ENVIRONMENT, PAGE_QA_TAB_DASHBOARD,
];
export const PAGE_HR_PAGE_ACTION_KEYS = [
  PAGE_HR_TAB_PEOPLE, PAGE_HR_TAB_LEAVE, PAGE_HR_TAB_SALARY, PAGE_HR_TAB_ASSETS,
];
export const PAGE_EXPENSE_PAGE_ACTION_KEYS = [
  PAGE_EXPENSE_TAB_INVOICES,
  PAGE_EXPENSE_TAB_CLAIMS,
  PAGE_EXPENSE_TAB_EMPLOYEE_LOANS,
  PAGE_EXPENSE_TAB_COUNTERPARTY,
  PAGE_EXPENSE_CLAIMS_SETTINGS_BUTTON,
];
export const PAGE_RECRUITMENT_PAGE_ACTION_KEYS = [
  PAGE_RECRUITMENT_TAB_CANDIDATES, PAGE_RECRUITMENT_TAB_MY_INTERVIEWS,
  PAGE_RECRUITMENT_TAB_JOBS, PAGE_RECRUITMENT_TAB_SETTINGS,
];
export const PAGE_TECHNICAL_CENTER_PAGE_ACTION_KEYS = [
  PAGE_TECHNICAL_CENTER_TAB_VIBE, PAGE_TECHNICAL_CENTER_TAB_RUNNER,
  PAGE_TECHNICAL_CENTER_TAB_BROWSER_RECORDING, PAGE_TECHNICAL_CENTER_TAB_AUTOMATION_TASKS,
  PAGE_TECHNICAL_CENTER_TAB_KNOWLEDGE_SOURCES, PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE,
];
export const PAGE_OKR_PAGE_ACTION_KEYS = [
  PAGE_OKR_TAB_COMPANY, PAGE_OKR_TAB_TEAM, PAGE_OKR_TAB_MEMBER,
  PAGE_OKR_TAB_MY_OKR, PAGE_OKR_TAB_DASHBOARD,
];
export const PAGE_SETTINGS_PAGE_ACTION_KEYS = [
  PAGE_SETTINGS_TAB_COMPANY, PAGE_SETTINGS_TAB_MAIL, PAGE_SETTINGS_TAB_STORAGE,
  PAGE_SETTINGS_TAB_BANKING, PAGE_SETTINGS_TAB_AI_MODELS, PAGE_SETTINGS_TAB_ANNOUNCEMENTS,
  PAGE_SETTINGS_TAB_FEISHU, PAGE_SETTINGS_TAB_CLOUD_BILLING, PAGE_SETTINGS_TAB_MCP,
];
export const PAGE_RD_PROJECTS_PAGE_ACTION_KEYS = [
  PAGE_RD_PROJECTS_TAB_TASKS, PAGE_RD_PROJECTS_TAB_DASHBOARD,
  PAGE_RD_PROJECTS_TAB_WEEKLY_REPORT, PAGE_RD_PROJECTS_TAB_CODE_REVIEW,
];
export const PAGE_TICKETS_PAGE_ACTION_KEYS = [
  PAGE_TICKETS_TAB_DASHBOARD, PAGE_TICKETS_TAB_TICKETS,
];
export const PAGE_AUDIT_PAGE_ACTION_KEYS = [
  PAGE_AUDIT_TAB_OPERATION, PAGE_AUDIT_TAB_AI_CALLS, PAGE_AUDIT_TAB_ACCESS_PERMISSION,
];
export const PAGE_USAGE_PAGE_ACTION_KEYS = [
  PAGE_USAGE_TAB_BY_MODULE, PAGE_USAGE_TAB_BY_USER,
];
export const PAGE_DELIVERY_ASSETS_PAGE_ACTION_KEYS = [
  PAGE_DELIVERY_ASSETS_TAB_IMAGES, PAGE_DELIVERY_ASSETS_TAB_CLIENTS,
  PAGE_DELIVERY_ASSETS_TAB_BRANCHES, PAGE_DELIVERY_ASSETS_TAB_DEPLOY_CONFIG,
];

/**
 * English labels + descriptions for role editor (client i18n may override labels).
 * @type {Record<string, { label: string, description: string }>}
 */
export const PAGE_ACTION_CATALOG_ITEM_META = {
  [PAGE_CUSTOMERS_RECORD_DELETE]: {
    label: 'Delete customer records',
    description: 'Allow deleting a customer from the CRM (API + UI).',
  },
  [PAGE_CUSTOMERS_CONTACT_DELETE]: {
    label: 'Delete customer contacts',
    description: 'Allow deleting individual contacts on a customer.',
  },
  [PAGE_CUSTOMERS_TAB_CONTACTS]: {
    label: 'Tab: Contacts',
    description: 'Show the Contacts tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_TAB_QUOTES]: {
    label: 'Tab: Quotes',
    description: 'Show the Quotes tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_TAB_ORDERS]: {
    label: 'Tab: Orders',
    description: 'Show the Orders tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_TAB_CONTRACTS]: {
    label: 'Tab: Contracts',
    description: 'Show the Contracts tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_TAB_SALES_PROJECTS]: {
    label: 'Tab: Sales projects',
    description: 'Show the Sales projects tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_TAB_TICKETS]: {
    label: 'Tab: Tickets',
    description: 'Show the Tickets tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_TAB_RD_TASKS]: {
    label: 'Tab: R&D tasks',
    description: 'Show the RD tasks tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_TAB_REQUIREMENTS]: {
    label: 'Tab: Requirements',
    description: 'Show the Requirements tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_TAB_FOLLOW_UPS]: {
    label: 'Tab: Follow-ups',
    description: 'Show the Follow-ups tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_TAB_SALES_MODULES]: {
    label: 'Tab: Sales Module',
    description: 'Show the Sales Module tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_CONTACT_UNMASK]: {
    label: 'View unmasked contact PII',
    description: 'Show full contact name, email, and phone without masking (Customers API edit alone does not unmask).',
  },
  [PAGE_CUSTOMERS_VIEW_ALL]: {
    label: 'View all customers',
    description: 'List and open any customer; without this, only customers where Following sales matches the user are visible.',
  },
  [PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT]: {
    label: 'Edit Following Sales Field',
    description:
      'Allow setting or changing the customer Following Sales (account owner) field on create, update, and import; still requires Customers API edit.',
  },
  [PAGE_CUSTOMERS_TAB_MARKETING_DOCS]: {
    label: 'Tab: Marketing Docs',
    description: 'Show the Marketing Docs tab on the customers list page.',
  },
  [PAGE_CUSTOMERS_MARKETING_DOC_DELETE]: {
    label: 'Delete marketing documents',
    description: 'Allow deleting files from the Marketing Docs tab on the customers page.',
  },
  [PAGE_CUSTOMERS_TAB_DEPLOY_LOGS]: {
    label: 'Tab: Deploy Log',
    description: 'Show the Deploy Log tab on the customer detail page.',
  },
  [PAGE_CUSTOMERS_DEPLOY_LOG_DELETE]: {
    label: 'Delete deploy log entries',
    description: 'Allow deleting deployment memo entries from the customer Deploy Log tab.',
  },
  [PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE]: {
    label: 'Manage customer registration mail settings',
    description: 'Show and manage the Customer List mailbox configuration drawer.',
  },
  [PAGE_SALES_FINANCE_FEATURE_CREATE]: {
    label: 'Feature: Create',
    description: 'Allow creating new product features.',
  },
  [PAGE_SALES_FINANCE_FEATURE_EDIT]: {
    label: 'Feature: Edit',
    description: 'Allow editing existing product features.',
  },
  [PAGE_SALES_FINANCE_FEATURE_DELETE]: {
    label: 'Feature: Delete',
    description: 'Allow deleting product features.',
  },
  [PAGE_SALES_FINANCE_AGENT_LEVELS_EDIT]: {
    label: 'Price Rules: Agent Levels',
    description: 'Allow modifying agent level discount rules.',
  },
  [PAGE_SALES_FINANCE_TIERED_RULES_EDIT]: {
    label: 'Price Rules: Tiered Rules',
    description: 'Allow modifying tiered quantity discount rules.',
  },
  [PAGE_SALES_FINANCE_ONETIME_RULES_EDIT]: {
    label: 'Price Rules: One-Time Rules',
    description: 'Allow modifying one-time payment price rules.',
  },
  [PAGE_SALES_PROJECTS_VIEW_ALL]: {
    label: 'View all sales projects',
    description:
      'List and open any sales project. Without this, lists are limited to projects where the user appears in Members (Projects API edit alone does not grant the full list).',
  },
  [PAGE_APPROVAL_CENTER_TAB_TASKS]: {
    label: 'Tab: My Tasks',
    description: 'Show the My Tasks tab in the Approval Center (pending tasks assigned to me).',
  },
  [PAGE_APPROVAL_CENTER_TAB_MY_APPLICATIONS]: {
    label: 'Tab: My Applications',
    description: 'Show the My Applications tab in the Approval Center (workflows I initiated).',
  },
  [PAGE_APPROVAL_CENTER_TAB_HISTORY]: {
    label: 'Tab: History',
    description: 'Show the History tab in the Approval Center (completed / cancelled workflows).',
  },
  [PAGE_APPROVAL_CENTER_TAB_HANDLED]: {
    label: 'Tab: Handled',
    description: 'Show the Handled tab in the Approval Center (workflows I participated in).',
  },
  [PAGE_APPROVAL_CENTER_TAB_DEFINITIONS]: {
    label: 'Tab: Flow Definitions',
    description: 'Show the Flow Definitions tab in the Approval Center (view / edit workflow templates). Requires Approval Center API read.',
  },
  [PAGE_PROFILE_ACCESS]: {
    label: 'Page: My Profile',
    description: 'Allow opening the My Profile page (`/profile`) from the user menu or direct route.',
  },
  [PAGE_WALLET_ACCESS]: {
    label: 'Page: Wallet',
    description: 'Allow opening the Wallet page (`/wallet`) from the user menu or direct route.',
  },
  [PAGE_MEMBERS_TAB_MEMBERS]: { label: 'Tab: Members', description: 'Show the Members list tab.' },
  [PAGE_MEMBERS_TAB_USER_PERMISSION]: { label: 'Tab: User Permission', description: 'Show the User Permission flow tab.' },
  [PAGE_MEMBERS_TAB_ROLES]: { label: 'Tab: Roles', description: 'Show the Roles tab.' },
  [PAGE_SALES_TAB_QUOTES]: { label: 'Tab: Quotes', description: 'Show the Quotes tab on the Sales & Finance page.' },
  [PAGE_SALES_TAB_ORDERS]: { label: 'Tab: Orders', description: 'Show the Orders tab on the Sales & Finance page.' },
  [PAGE_SALES_TAB_DUN_PAYMENT]: { label: 'Tab: Dunning & Payment', description: 'Show the Dunning & Payment tab on the Sales & Finance page.' },
  [PAGE_SALES_TAB_PRICE]: { label: 'Tab: Price', description: 'Show the Price tab on the Sales & Finance page.' },
  [PAGE_SALES_TAB_SALES_MODULE]: { label: 'Tab: Sales Module', description: 'Show the Sales Module tab on the Sales & Finance page.' },
  [PAGE_SALES_PROJECTS_TAB_PROJECTS]: { label: 'Tab: Projects', description: 'Show the Projects list tab.' },
  [PAGE_SALES_PROJECTS_TAB_DEPLOYMENT]: { label: 'Tab: Deployment', description: 'Show the Deployment tab.' },
  [PAGE_SALES_PROJECTS_TAB_LICENSE]: { label: 'Tab: License', description: 'Show the License tab.' },
  [PAGE_SALES_PROJECTS_TAB_CHECK_LIST]: { label: 'Tab: Checklist Templates', description: 'Show the Checklist Templates tab.' },
  [PAGE_KNOWLEDGE_TAB_KNOWLEDGE_BASE]: { label: 'Tab: Knowledge Base', description: 'Show the Knowledge Base main tab.' },
  [PAGE_KNOWLEDGE_TAB_CATEGORIES]: { label: 'Tab: Categories', description: 'Show the Categories management tab.' },
  [PAGE_KNOWLEDGE_TAB_TAGS]: { label: 'Tab: Tags', description: 'Show the Tags management tab.' },
  [PAGE_PRODUCT_ROADMAP_TAB_DASHBOARD]: { label: 'Tab: Dashboard', description: 'Show the Product Dashboard tab.' },
  [PAGE_PRODUCT_ROADMAP_TAB_ROADMAP]: { label: 'Tab: Roadmap', description: 'Show the Roadmap tab.' },
  [PAGE_PRODUCT_ROADMAP_TAB_ITERATIONS]: { label: 'Tab: Iterations', description: 'Show the Iterations tab.' },
  [PAGE_PRODUCT_ROADMAP_TAB_REQUIREMENTS]: { label: 'Tab: Requirements', description: 'Show the Product Requirements tab.' },
  [PAGE_PRODUCT_ROADMAP_TAB_SETTINGS]: { label: 'Tab: Product Lines', description: 'Show the Product Lines / Settings tab.' },
  [PAGE_QA_TAB_DEFECTS]: { label: 'Tab: Defects', description: 'Show the Defects tab.' },
  [PAGE_QA_TAB_TESTCASES]: { label: 'Tab: Test Cases', description: 'Show the Test Cases tab.' },
  [PAGE_QA_TAB_INVENTORY]: { label: 'Tab: Test Inventory', description: 'Show the Test Inventory tab.' },
  [PAGE_QA_TAB_MODULES]: { label: 'Tab: Modules', description: 'Show the QA Modules tab.' },
  [PAGE_QA_TAB_ENVIRONMENT]: { label: 'Tab: Environment', description: 'Show the QA Environment tab.' },
  [PAGE_QA_TAB_DASHBOARD]: { label: 'Tab: Dashboard', description: 'Show the QA Dashboard tab.' },
  [PAGE_HR_TAB_PEOPLE]: { label: 'Tab: Employee Directory', description: 'Show the Employee Directory tab.' },
  [PAGE_HR_TAB_LEAVE]: { label: 'Tab: Leave & Policy', description: 'Show the Leave & Policy tab.' },
  [PAGE_HR_TAB_SALARY]: { label: 'Tab: Salary', description: 'Show the Salary tab.' },
  [PAGE_HR_TAB_ASSETS]: { label: 'Tab: Asset Inventory', description: 'Show the Asset Inventory tab.' },
  [PAGE_EXPENSE_TAB_INVOICES]: { label: 'Tab: Invoices', description: 'Show the Invoices tab.' },
  [PAGE_EXPENSE_TAB_CLAIMS]: { label: 'Tab: Claims', description: 'Show the Expense Claims tab.' },
  [PAGE_EXPENSE_TAB_EMPLOYEE_LOANS]: { label: 'Tab: Employee Loans', description: 'Show the Employee Loans tab.' },
  [PAGE_EXPENSE_TAB_COUNTERPARTY]: { label: 'Tab: Counterparty', description: 'Show the Counterparty Entities tab.' },
  [PAGE_EXPENSE_CLAIMS_SETTINGS_BUTTON]: {
    label: 'Action: Expense Settings button',
    description: 'Show the Expense Settings action button on the Expense Claims/Invoicing page.',
  },
  [PAGE_RECRUITMENT_TAB_CANDIDATES]: { label: 'Tab: Candidates', description: 'Show the Candidates tab.' },
  [PAGE_RECRUITMENT_TAB_MY_INTERVIEWS]: { label: 'Tab: My Interviews', description: 'Show the My Interviews tab.' },
  [PAGE_RECRUITMENT_TAB_JOBS]: { label: 'Tab: Jobs', description: 'Show the Jobs tab.' },
  [PAGE_RECRUITMENT_TAB_SETTINGS]: { label: 'Tab: Settings', description: 'Show the Recruitment Settings tab.' },
  [PAGE_TECHNICAL_CENTER_TAB_VIBE]: { label: 'Tab: Vibe Coding', description: 'Show the Vibe Coding tab.' },
  [PAGE_TECHNICAL_CENTER_TAB_RUNNER]: { label: 'Tab: Runner', description: 'Show the Runner tab.' },
  [PAGE_TECHNICAL_CENTER_TAB_BROWSER_RECORDING]: { label: 'Tab: Browser Recording', description: 'Show the Browser Recording tab.' },
  [PAGE_TECHNICAL_CENTER_TAB_AUTOMATION_TASKS]: { label: 'Tab: Automation Tasks', description: 'Show the Automation Tasks tab.' },
  [PAGE_TECHNICAL_CENTER_TAB_KNOWLEDGE_SOURCES]: { label: 'Tab: Knowledge Sources', description: 'Show the Knowledge Sources admin tab (dsphere V1).' },
  [PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE]: {
    label: 'Knowledge Sources: Create / edit / delete',
    description: 'Create, update, and remove dsphere-cli knowledge source rows (in addition to users matched by the legacy admin-role signal on write routes).',
  },
  [PAGE_OKR_TAB_COMPANY]: { label: 'Tab: Company OKR', description: 'Show the Company-level OKR tab.' },
  [PAGE_OKR_TAB_TEAM]: { label: 'Tab: Team OKR', description: 'Show the Team-level OKR tab.' },
  [PAGE_OKR_TAB_MEMBER]: { label: 'Tab: Member OKR', description: 'Show the Member-level OKR tab.' },
  [PAGE_OKR_TAB_MY_OKR]: { label: 'Tab: My OKR', description: 'Show the My OKR tab.' },
  [PAGE_OKR_TAB_DASHBOARD]: { label: 'Tab: OKR Dashboard', description: 'Show the OKR Dashboard tab.' },
  [PAGE_SETTINGS_TAB_COMPANY]: { label: 'Tab: Company', description: 'Show the Company settings tab.' },
  [PAGE_SETTINGS_TAB_MAIL]: { label: 'Tab: Mail', description: 'Show the Mail configuration tab.' },
  [PAGE_SETTINGS_TAB_STORAGE]: { label: 'Tab: Storage', description: 'Show the Storage settings tab.' },
  [PAGE_SETTINGS_TAB_BANKING]: { label: 'Tab: Banking', description: 'Show the Banking settings tab.' },
  [PAGE_SETTINGS_TAB_AI_MODELS]: {
    label: 'Page: AI LLM',
    description: 'Access the AI LLM page (models, platform catalog selection, and module assignments).',
  },
  [PAGE_SETTINGS_TAB_ANNOUNCEMENTS]: { label: 'Tab: Announcements', description: 'Show the Announcements tab.' },
  [PAGE_SETTINGS_TAB_FEISHU]: { label: 'Tab: Feishu', description: 'Show the Feishu integration tab.' },
  [PAGE_SETTINGS_TAB_CLOUD_BILLING]: { label: 'Tab: Cloud Billing', description: 'Show the Cloud Billing tab.' },
  [PAGE_SETTINGS_TAB_MCP]: { label: 'Tab: MCP', description: 'Show the MCP configuration tab.' },
  [PAGE_RD_PROJECTS_TAB_TASKS]: { label: 'Tab: Tasks', description: 'Show the R&D Tasks tab.' },
  [PAGE_RD_PROJECTS_TAB_DASHBOARD]: { label: 'Tab: Dashboard', description: 'Show the R&D Dashboard tab.' },
  [PAGE_RD_PROJECTS_TAB_WEEKLY_REPORT]: { label: 'Tab: Weekly Report', description: 'Show the Weekly Report tab.' },
  [PAGE_RD_PROJECTS_TAB_CODE_REVIEW]: { label: 'Tab: Code Review', description: 'Show the Code Review tab.' },
  [PAGE_TICKETS_TAB_DASHBOARD]: { label: 'Tab: Dashboard', description: 'Show the Tickets Dashboard tab.' },
  [PAGE_TICKETS_TAB_TICKETS]: { label: 'Tab: Tickets', description: 'Show the Tickets list tab.' },
  [PAGE_AUDIT_TAB_OPERATION]: { label: 'Tab: Operation Log', description: 'Show the Operation audit log tab.' },
  [PAGE_AUDIT_TAB_AI_CALLS]: { label: 'Tab: AI Calls', description: 'Show the AI Calls audit tab.' },
  [PAGE_AUDIT_TAB_ACCESS_PERMISSION]: { label: 'Tab: Access Permission', description: 'Show the Access Permission audit tab.' },
  [PAGE_USAGE_TAB_BY_MODULE]: { label: 'Tab: By Module', description: 'Show the Usage by Module tab.' },
  [PAGE_USAGE_TAB_BY_USER]: { label: 'Tab: By User', description: 'Show the Usage by User tab.' },
  [PAGE_DELIVERY_ASSETS_TAB_IMAGES]: { label: 'Tab: Images', description: 'Show the Docker Images tab.' },
  [PAGE_DELIVERY_ASSETS_TAB_CLIENTS]: { label: 'Tab: Clients', description: 'Show the Clients tab.' },
  [PAGE_DELIVERY_ASSETS_TAB_BRANCHES]: { label: 'Tab: Branches', description: 'Show the Branches tab.' },
  [PAGE_DELIVERY_ASSETS_TAB_DEPLOY_CONFIG]: { label: 'Tab: Deploy Config', description: 'Show the Deploy Config tab.' },
};

/**
 * Structured page-action groups for the role editor.
 * @returns {Array<{ module: string, label: string, routeHint: string, items: Array<{ key: string, label: string, description: string }> }>}
 */
export function buildPageActionsByModuleForRoleEditor() {
  return [
    {
      module: 'CUSTOMERS',
      label: humanizePermissionModuleLabel('CUSTOMERS'),
      routeHint: 'Customer page actions (detail tabs, delete, masking, list scope)',
      items: PAGE_CUSTOMERS_PAGE_ACTION_KEYS.map((key) => {
        const meta = PAGE_ACTION_CATALOG_ITEM_META[key] || {
          label: key.replace(/^PAGE_CUSTOMERS_/, '').replace(/_/g, ' '),
          description: '',
        };
        return { key, label: meta.label, description: meta.description };
      }),
    },
    {
      module: 'SALES_FINANCE',
      label: 'Sales & Finance',
      routeHint: 'Quotes list toolbar (Sales & Finance)',
      items: PAGE_SALES_FINANCE_PAGE_ACTION_KEYS.map((key) => {
        const meta = PAGE_ACTION_CATALOG_ITEM_META[key] || {
          label: key.replace(/^PAGE_SALES_FINANCE_/, '').replace(/_/g, ' '),
          description: '',
        };
        return { key, label: meta.label, description: meta.description };
      }),
    },
    {
      module: 'SALES_PROJECTS',
      label: 'Sales Projects',
      routeHint: 'Sales Projects list and detail (/api/projects)',
      items: PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS.map((key) => {
        const meta = PAGE_ACTION_CATALOG_ITEM_META[key] || {
          label: key.replace(/^PAGE_SALES_PROJECTS_/, '').replace(/_/g, ' '),
          description: '',
        };
        return { key, label: meta.label, description: meta.description };
      }),
    },
    {
      module: 'APPROVAL_CENTER',
      label: humanizePermissionModuleLabel('APPROVAL_CENTER'),
      routeHint: 'Approval Center tab visibility (/approval-center)',
      items: PAGE_APPROVAL_CENTER_PAGE_ACTION_KEYS.map((key) => {
        const meta = PAGE_ACTION_CATALOG_ITEM_META[key] || {
          label: key.replace(/^PAGE_APPROVAL_CENTER_/, '').replace(/_/g, ' '),
          description: '',
        };
        return { key, label: meta.label, description: meta.description };
      }),
    },
    .../** @type {Array<[string, string, string, readonly string[]]>} */ ([
      ['MEMBERS', 'Members', 'Members page tab visibility', PAGE_MEMBERS_PAGE_ACTION_KEYS],
      ['SALES_TABS', 'Sales & Finance Tabs', 'Sales & Finance page tab visibility', PAGE_SALES_PAGE_ACTION_KEYS],
      ['KNOWLEDGE', 'Knowledge', 'Knowledge page tab visibility', PAGE_KNOWLEDGE_PAGE_ACTION_KEYS],
      ['PRODUCT_ROADMAP', 'Product', 'Product page tab visibility', PAGE_PRODUCT_ROADMAP_PAGE_ACTION_KEYS],
      ['QA', 'QA', 'QA page tab visibility', PAGE_QA_PAGE_ACTION_KEYS],
      ['HR', 'HR Management', 'HR Management page tab visibility', PAGE_HR_PAGE_ACTION_KEYS],
      ['EXPENSE', 'Expense', 'Expense Management page tabs and claim-page actions', PAGE_EXPENSE_PAGE_ACTION_KEYS],
      ['RECRUITMENT', 'Recruitment', 'Recruitment page tab visibility', PAGE_RECRUITMENT_PAGE_ACTION_KEYS],
      ['TECHNICAL_CENTER', 'Technical Center', 'Technical Center page tab visibility', PAGE_TECHNICAL_CENTER_PAGE_ACTION_KEYS],
      ['OKR', 'OKR', 'OKR page tab visibility', PAGE_OKR_PAGE_ACTION_KEYS],
      ['APP_SETTINGS', 'Settings', 'Settings page tab visibility', PAGE_SETTINGS_PAGE_ACTION_KEYS],
      ['RD_PROJECTS', 'R&D Projects', 'R&D Projects page tab visibility', PAGE_RD_PROJECTS_PAGE_ACTION_KEYS],
      ['TICKETS', 'Tickets', 'Tickets page tab visibility', PAGE_TICKETS_PAGE_ACTION_KEYS],
      ['AUDIT', 'Audit', 'Audit page tab visibility', PAGE_AUDIT_PAGE_ACTION_KEYS],
      ['USAGE', 'Usage Stats', 'Usage Stats page tab visibility', PAGE_USAGE_PAGE_ACTION_KEYS],
      ['DELIVERY_ASSETS', 'Delivery Assets', 'Delivery Assets page tab visibility', PAGE_DELIVERY_ASSETS_PAGE_ACTION_KEYS],
      ['PROFILE', 'Profile', 'My Profile page visibility (`/profile`)', PAGE_PROFILE_PAGE_ACTION_KEYS],
    ]).map(([mod, lbl, hint, keys]) => ({
      module: mod,
      label: lbl,
      routeHint: hint,
      items: keys.map((key) => {
        const meta = PAGE_ACTION_CATALOG_ITEM_META[key] || { label: key, description: '' };
        return { key, label: meta.label, description: meta.description };
      }),
    })),
  ];
}

/**
 * Product / route visibility (see document-prd/modules/access-control/ui-design.md — UI parity with modules). Checked client-side via `hasUiPermission` / `canSeeNavUi`.
 * @type {readonly string[]}
 */
export const UI_NAV_MODULE_KEYS = [
  'UI_NAV_HOME',
  'UI_NAV_PROFILE',
  'UI_NAV_OKR',
  'UI_NAV_CUSTOMERS',
  'UI_NAV_AGENCIES',
  'UI_NAV_SALES',
  'UI_NAV_SALES_PROJECTS',
  'UI_NAV_PRODUCT_ROADMAP',
  'UI_NAV_RD_PROJECTS',
  'UI_NAV_QA',
  'UI_NAV_TECHNICAL_CENTER',
  'UI_NAV_SKILL_MARKETPLACE',
  'UI_NAV_AI_LLM',
  'UI_NAV_AI_ASSISTANT',
  'UI_NAV_LLM_SECURITY',
  'UI_NAV_TICKETS',
  'UI_TICKETS_PAGE_AUTOMATION_SETTINGS',
  'UI_NAV_KNOWLEDGE',
  'UI_NAV_RECRUITMENT',
  'UI_NAV_HR',
  'UI_NAV_EXPENSE',
  'UI_NAV_MEMBERS',
  'UI_NAV_EMAIL',
  'UI_NAV_SETTINGS',
  'UI_NAV_USAGE',
  'UI_NAV_AUDIT',
  'UI_SYSTEM_OPS_PAGE_LOGS',
  'UI_NAV_LICENSE',
  'UI_NAV_APPROVAL_CENTER',
  'UI_NAV_TASKS',
  'UI_NAV_DASHBOARD',
  'UI_HRM_EMPLOYEES_EXPORT',
  'UI_HRM_EMPLOYEES_IMPORT',
  'UI_NAV_AGENTIC_WORKSPACE',
];

/**
 * UI nav keys merged into LoggedInUser / `buildOpenTestingFullPermissionSet` for that row.
 * **Empty:** every `UI_NAV_*` / catalog UI entry in {@link UI_NAV_MODULE_KEYS} must be granted by
 * assigned roles only; otherwise those keys on LoggedInUser are unioned for all users and role UI
 * toggles cannot revoke pages. Default staff visibility is preserved by merging
 * assignable roles (historically also merged onto a dedicated staff role; staff nav now folds into baseline tuning via migrations).
 * @returns {string[]}
 */
export function getUiNavKeysForLoggedInUserBaseline() {
  return [];
}

/**
 * Subset of `UI_NAV_MODULE_KEYS` excluded from the role editor UI catalog (HRM import/export toggles
 * stay assignable via API / imports; not shown as separate catalog rows).
 * @type {ReadonlySet<string>}
 */
export const UI_NAV_KEYS_OMITTED_FROM_ROLE_EDITOR_CATALOG = new Set([
  'UI_HRM_EMPLOYEES_EXPORT',
  'UI_HRM_EMPLOYEES_IMPORT',
]);

/**
 * System built-in role code name (`roles.name`). **Semantic**: every authenticated user’s effective
 * permissions include this row’s `permissions` merged in (union with roles from `users.role_ids`).
 * Users need **not** list this role id in `role_ids` — merge is implicit in `resolveRolesForUser`
 * via `fetchLoggedInUserPermissions` (see document-prd/modules/access-control/prd.md §1–4).
 */
export const LOGGED_IN_USER_ROLE_NAME = 'LoggedInUser';

/**
 * Roles that must not be removed via API. Only the implicit baseline `LoggedInUser` row is locked;
 * other built-ins (Admin, Sales, …) are editable/deletable like custom roles.
 * @type {readonly string[]}
 */
export const ROLES_PROTECTED_FROM_DELETE = [LOGGED_IN_USER_ROLE_NAME];

/**
 * @param {import('mysql2/promise').Pool} pool
 * @param {number|string} tenantId - Required tenant scope (fail-closed)
 * @returns {Promise<string[]>}
 */
export async function fetchLoggedInUserPermissions(pool, tenantId) {
  const tid = requireTenantId(tenantId, 'fetchLoggedInUserPermissions');
  try {
    const [rows] = await pool.query(
      `SELECT permissions FROM roles WHERE name = ? AND tenant_id = ? LIMIT 1`,
      [LOGGED_IN_USER_ROLE_NAME, tid],
    );
    if (!rows.length) return [];
    let p = rows[0].permissions;
    try {
      p = typeof p === 'string' ? JSON.parse(p) : (p || []);
    } catch {
      return [];
    }
    return Array.isArray(p) ? p.map((x) => String(x ?? '').trim()).filter(Boolean) : [];
  } catch (e) {
    console.warn('[permissions] fetchLoggedInUserPermissions failed:', e?.message || e);
    return [];
  }
}

/**
 * Stable union preserving first-seen order.
 * @param {...string[][]} lists
 * @returns {string[]}
 */
export function mergePermissionSets(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const x of list) {
      const s = String(x ?? '').trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

/**
 * Legacy page keys aligned with `RoleDrawer` / nav (uppercase); used for open-testing baseline + import/export parity.
 */
export const ROLE_DRAWER_LEGACY_PAGE_KEYS = [
  'DASHBOARD',
  'LIST',
  'AGENCY',
  'QUOTES',
  'ORDERS',
  'PROJECTS',
  'TICKETS',
  'KNOWLEDGE',
  'ALIYUN_BILLING',
  'DUN_PAYMENT',
  'MEMBERS',
  'AUDIT',
  'SETTINGS',
  'EXPENSE_CLAIM',
  'RD_PROJECTS',
  'TECHNICAL_CENTER',
  'PRODUCT_ROADMAP',
  'QA',
  'HR',
  'HR_OKR',
  'APPROVAL_CENTER',
  'RECRUITMENT',
  'AI_CHAT',
  'TASKS',
  'LICENSE',
  'USAGE',
  'DELIVERY_ASSETS',
];

/**
 * Human-readable module title for role editor (e.g. `APPROVAL_CENTER` → `Approval Center`).
 * @param {string} module
 */
export function humanizePermissionModuleLabel(module) {
  return String(module || '')
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');
}

/**
 * English default label for UI_* keys in the permission catalog (client may override via i18n).
 * @param {string} key e.g. UI_NAV_TICKETS
 */
export function humanizeUiPermissionCatalogLabel(key) {
  const s = String(key || '').replace(/^UI_/, '');
  return s
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');
}

/**
 * @param {'READ'|'EDIT'|'DELETE'} verb
 */
function humanizeApiVerbCatalogLabel(verb) {
  const v = String(verb || 'READ').toUpperCase();
  if (v === 'READ') return 'Read';
  if (v === 'EDIT') return 'Edit';
  if (v === 'DELETE') return 'Delete';
  return verb;
}

/**
 * Full English label for one API gate key (module × verb).
 * @param {string} module
 * @param {'READ'|'EDIT'|'DELETE'} verb
 */
export function humanizeApiPermissionItemLabel(module, verb) {
  return `${humanizePermissionModuleLabel(module)} — ${humanizeApiVerbCatalogLabel(verb)}`;
}

/**
 * English UI permission summaries (aligned with UI_NAV_MODULE_KEYS + UI_SHELL_LAYOUT_KEYS).
 * @type {Record<string, string>}
 */
export const UI_PERMISSION_CATALOG_DESCRIPTIONS = {
  UI_NAV_HOME: 'Show the Home entry in navigation and related landing routes.',
  UI_NAV_PROFILE: 'Show the My Profile permission area in role configuration.',
  UI_NAV_OKR: 'Show OKR entry in main navigation and the OKR workspace route.',
  UI_NAV_CUSTOMERS: 'Show Customers (CRM) list and customer-related routes.',
  UI_NAV_AGENCIES: 'Show Agencies / partners in navigation.',
  UI_NAV_SALES: 'Show Sales and finance-related areas (orders, quotes, billing flows).',
  UI_NAV_SALES_PROJECTS: 'Show Sales projects and linked workspace routes.',
  UI_NAV_PRODUCT_ROADMAP: 'Show Product and requirements modules.',
  UI_NAV_RD_PROJECTS: 'Show R&D workstation and development project routes.',
  UI_NAV_QA: 'Show QA / quality modules in navigation.',
  UI_NAV_TECHNICAL_CENTER: 'Show Technical center content and tools.',
  UI_NAV_SKILL_MARKETPLACE: 'Show Skill marketplace entry points.',
  UI_NAV_AI_LLM: 'Show the AI LLM page (model list, platform vs custom, module assignments).',
  UI_NAV_AI_ASSISTANT: 'Enable AI Assistant chat widget for the user.',
  UI_NAV_LLM_SECURITY: 'Show the LLM Security page (DLP policies, prompt injection detection, security events).',
  UI_NAV_DELIVERY_ASSETS: 'Show Delivery assets and handoff resources.',
  UI_NAV_TICKETS: 'Show Tickets / support queue and ticket workflows.',
  UI_TICKETS_PAGE_AUTOMATION_SETTINGS:
    'Show ticket automation settings (rules, triggers) inside ticket administration.',
  UI_NAV_KNOWLEDGE: 'Show Knowledge base and documentation areas.',
  UI_NAV_CLOUD_BILLING: 'Show Cloud service billing and related usage views.',
   UI_NAV_RECRUITMENT: 'Show Recruitment and hiring workflows.',
   UI_NAV_HR: 'Show HR management and employee-related routes.',
   UI_HRM_EMPLOYEES_EXPORT: 'Allow exporting employee data to CSV/Excel.',
   UI_HRM_EMPLOYEES_IMPORT: 'Allow importing employee data from CSV/Excel.',
   UI_NAV_EXPENSE: 'Show Expense claims and reimbursement flows.',
  UI_NAV_MEMBERS: 'Show Members directory and team management.',
  UI_NAV_EMAIL: 'Show Email mailbox entry and mailbox workspace routes.',
  UI_NAV_SETTINGS: 'Show Settings and configuration areas.',
  UI_NAV_USAGE: 'Show Usage statistics and metering views.',
  UI_NAV_AUDIT: 'Show Audit log access in the UI (who did what).',
  UI_SYSTEM_OPS_PAGE_LOGS: 'Show system / operations logs pages for troubleshooting.',
  UI_NAV_LICENSE: 'Show License management and entitlement views.',
  UI_NAV_APPROVAL_CENTER: 'Show Approval center routes in main navigation.',
  UI_NAV_TASKS: 'Show Tasks page and task-related navigation.',
  UI_NAV_DASHBOARD: 'Show Dashboard summaries and widgets.',
  UI_NAV_AGENTIC_WORKSPACE: 'Show Agentic Workspace — create and run agentic tasks linked to CLI runtimes.',
  UI_NAV_DSPHERE: 'Show Dsphere Orchestrator routes in main navigation.',
  UI_SHELL_PAGE_APPROVAL_CENTER: 'Show the Approval center shortcut in the header / shell.',
  UI_SHELL_SECTION_TASKS_DRAWER: 'Open the Tasks drawer from the shell (global task list).',
  UI_CUSTOMERS_SECTION_BADGE_NEW: 'Show the “new customer” badge / highlight in customer navigation.',
};

/**
 * @param {string} key
 */
export function getUiPermissionCatalogDescription(key) {
  const k = String(key || '');
  return UI_PERMISSION_CATALOG_DESCRIPTIONS[k] || `Controls UI visibility for ${humanizeUiPermissionCatalogLabel(k)}.`;
}

/**
 * Structured catalog for the role permission drawer (API_GATE_MODULES × verbs + UI_* keys).
 * @returns {{
 *   verbs: string[],
 *   apiByModule: Array<{ module: string, label: string, items: Array<{ key: string, label: string }> }>,
 *   uiItems: Array<{ key: string, group: 'nav' | 'shell', label: string, description: string }>,
 *   legacyPageKeys: string[],
 * }}
 */
export function buildPermissionCatalogForRoleEditor() {
  return {
    verbs: [...API_GATE_VERBS],
    apiByModule: API_GATE_MODULES.map((module) => {
      const baseItems = API_GATE_VERBS.map((verb) => ({
        key: buildApiPermissionKey(module, verb),
        label: humanizeApiPermissionItemLabel(module, verb),
      }));
      const items =
        module === 'HR'
          ? [
              ...baseItems,
              {
                key: 'API_HR_EMPLOYEES_IMPORT',
                label: `${humanizePermissionModuleLabel('HR')} — Employees import`,
              },
              {
                key: 'API_HR_EMPLOYEES_EXPORT',
                label: `${humanizePermissionModuleLabel('HR')} — Employees export`,
              },
            ]
          : baseItems;
      return {
        module,
        label: humanizePermissionModuleLabel(module),
        routeHint: getApiModuleRouteHint(module),
        items,
      };
    }),
    uiItems: [
      ...UI_NAV_MODULE_KEYS.filter((key) => !UI_NAV_KEYS_OMITTED_FROM_ROLE_EDITOR_CATALOG.has(key)).map(
        (key) => ({
          key,
          group: 'nav',
          label: humanizeUiPermissionCatalogLabel(key),
          description: getUiPermissionCatalogDescription(key),
        }),
      ),
      ...UI_SHELL_LAYOUT_KEYS.map((key) => ({
        key,
        group: 'shell',
        label: humanizeUiPermissionCatalogLabel(key),
        description: getUiPermissionCatalogDescription(key),
      })),
    ],
    /** Legacy page/nav keys still stored on roles; not listed as API/UI rows but are not "unknown". */
    legacyPageKeys: mergePermissionSets(
      ROLE_DRAWER_LEGACY_PAGE_KEYS,
      ADDITIONAL_LEGACY_PAGE_KEYS_FOR_OPEN_TESTING,
    ),
    pageActionsByModule: buildPageActionsByModuleForRoleEditor(),
  };
}

/** Extra legacy keys used by gates but not always in RoleDrawer (module-as-page). */
export const ADDITIONAL_LEGACY_PAGE_KEYS_FOR_OPEN_TESTING = [
  'ANNOUNCEMENTS',
  'PROD_ISSUE_AUTOMATION',
  'FEISHU',
  'SKILL_MARKETPLACE',
  'FEISHU_TICKET_REMINDER',
  'COSTS',
  'COST_CONTROL',
];

/**
 * Full permission union for **LoggedInUser** open-testing default (document-prd/modules/access-control/prd.md + api.md): all `API_*` gate keys + UI + legacy nav keys.
 * Tighten later via DB edit or `POST /api/roles/import/snapshot`.
 */
export function buildOpenTestingFullPermissionSet() {
  return mergePermissionSets(
    generateFullApiPermissionCatalog(),
    getUiNavKeysForLoggedInUserBaseline(),
    UI_SHELL_LAYOUT_KEYS,
    ROLE_DRAWER_LEGACY_PAGE_KEYS,
    ADDITIONAL_LEGACY_PAGE_KEYS_FOR_OPEN_TESTING,
    [...PAGE_CUSTOMERS_PAGE_ACTION_KEYS],
    [...PAGE_SALES_FINANCE_PAGE_ACTION_KEYS],
    [...PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS],
    [...PAGE_APPROVAL_CENTER_PAGE_ACTION_KEYS],
    [...PAGE_MEMBERS_PAGE_ACTION_KEYS],
    [...PAGE_SALES_PAGE_ACTION_KEYS],
    [...PAGE_KNOWLEDGE_PAGE_ACTION_KEYS],
    [...PAGE_PRODUCT_ROADMAP_PAGE_ACTION_KEYS],
    [...PAGE_QA_PAGE_ACTION_KEYS],
    [...PAGE_HR_PAGE_ACTION_KEYS],
    [...PAGE_EXPENSE_PAGE_ACTION_KEYS],
    [...PAGE_RECRUITMENT_PAGE_ACTION_KEYS],
    [...PAGE_TECHNICAL_CENTER_PAGE_ACTION_KEYS],
    [...PAGE_OKR_PAGE_ACTION_KEYS],
    [...PAGE_SETTINGS_PAGE_ACTION_KEYS],
    [...PAGE_RD_PROJECTS_PAGE_ACTION_KEYS],
    [...PAGE_TICKETS_PAGE_ACTION_KEYS],
    [...PAGE_AUDIT_PAGE_ACTION_KEYS],
    [...PAGE_USAGE_PAGE_ACTION_KEYS],
    [...PAGE_DELIVERY_ASSETS_PAGE_ACTION_KEYS],
    [...PAGE_PROFILE_PAGE_ACTION_KEYS],
  );
}

/**
 * Complete Admin permission set: every API key (including extras), every UI nav key,
 * every shell/layout key, every legacy page key, and every page-action key.
 * Used by Knex migrations to keep the built-in Admin role at full access.
 * @returns {string[]}
 */
export function buildAdminFullPermissionSet() {
  return mergePermissionSets(
    generateFullApiPermissionCatalogWithExtras(),
    [...UI_NAV_MODULE_KEYS],
    UI_SHELL_LAYOUT_KEYS,
    ROLE_DRAWER_LEGACY_PAGE_KEYS,
    ADDITIONAL_LEGACY_PAGE_KEYS_FOR_OPEN_TESTING,
    [...PAGE_CUSTOMERS_PAGE_ACTION_KEYS],
    [...PAGE_SALES_FINANCE_PAGE_ACTION_KEYS],
    [...PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS],
    [...PAGE_APPROVAL_CENTER_PAGE_ACTION_KEYS],
    [...PAGE_MEMBERS_PAGE_ACTION_KEYS],
    [...PAGE_SALES_PAGE_ACTION_KEYS],
    [...PAGE_KNOWLEDGE_PAGE_ACTION_KEYS],
    [...PAGE_PRODUCT_ROADMAP_PAGE_ACTION_KEYS],
    [...PAGE_QA_PAGE_ACTION_KEYS],
    [...PAGE_HR_PAGE_ACTION_KEYS],
    [...PAGE_EXPENSE_PAGE_ACTION_KEYS],
    [...PAGE_RECRUITMENT_PAGE_ACTION_KEYS],
    [...PAGE_TECHNICAL_CENTER_PAGE_ACTION_KEYS],
    [...PAGE_OKR_PAGE_ACTION_KEYS],
    [...PAGE_SETTINGS_PAGE_ACTION_KEYS],
    [...PAGE_RD_PROJECTS_PAGE_ACTION_KEYS],
    [...PAGE_TICKETS_PAGE_ACTION_KEYS],
    [...PAGE_AUDIT_PAGE_ACTION_KEYS],
    [...PAGE_USAGE_PAGE_ACTION_KEYS],
    [...PAGE_DELIVERY_ASSETS_PAGE_ACTION_KEYS],
    [...PAGE_PROFILE_PAGE_ACTION_KEYS],
  );
}

/**
 * @param {string[]|undefined|null} permissions
 * @returns {{ uiPermissions: string[], apiPermissions: string[] }}
 */
export function splitPermissionsByPrefix(permissions) {
  const arr = Array.isArray(permissions) ? permissions : [];
  const uiPermissions = [];
  const apiPermissions = [];
  for (const p of arr) {
    const s = String(p ?? '').trim();
    if (!s) continue;
    if (s.startsWith('UI_')) uiPermissions.push(s);
    else if (s.startsWith('API_')) apiPermissions.push(s);
  }
  return { uiPermissions, apiPermissions };
}

/**
 * Normalize `users.role_ids` from MySQL JSON / mysql2 (array, number, string, double-encoded string).
 * @param {unknown} raw
 * @returns {number[]}
 */
export function parseUserRoleIds(raw) {
  if (raw == null || raw === '') return [];
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(raw)) {
    return parseUserRoleIds(raw.toString('utf8'));
  }
  if (Array.isArray(raw)) {
    return raw.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return [raw];
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return [];
    try {
      const p = JSON.parse(s);
      if (Array.isArray(p)) {
        return p.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
      }
      if (typeof p === 'number' && Number.isFinite(p) && p > 0) return [p];
      if (typeof p === 'string') {
        const inner = p.trim();
        if (inner.startsWith('[')) {
          try {
            const arr = JSON.parse(inner);
            if (Array.isArray(arr)) {
              return arr.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
            }
          } catch {
            return [];
          }
        }
      }
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Built-in system-admin role codes: always union `API_MEMBERS_READ|EDIT|DELETE` and all
 * `PAGE_MEMBERS_TAB_*` keys into effective permissions so `/api/members`, `/api/roles`, `/api/teams`
 * gates and the Members UI tabs (Roles / User Permission) stay available even if the Admin role row
 * was accidentally stripped.
 * Matches other server areas that treat `Admin` / `管理员` as admin (e.g. leave / employee loans).
 *
 * @param {string|undefined|null} roleName
 * @returns {boolean}
 */
export function roleNameImpliesMembersApiGovernance(roleName) {
  const raw = String(roleName ?? '').trim();
  if (!raw) return false;
  if (raw === '管理员') return true;
  return normalizePermissionKey(raw) === 'ADMIN';
}

/**
 * Best-effort role field backfill from users table when auth payload does not carry role columns.
 * This keeps permission resolution resilient across mixed schema states.
 *
 * @param {import('mysql2/promise').Pool} pool
 * @param {number|string|undefined|null} userId
 * @returns {Promise<{ role_ids?: unknown, role_id?: unknown, role?: unknown }|null>}
 */
async function backfillUserRoleFieldsById(pool, userId) {
  const id = Number(userId);
  if (!Number.isFinite(id) || id <= 0) return null;

  const readSingle = async (sql) => {
    try {
      const [rows] = await pool.query(sql, [id]);
      return rows?.[0] || null;
    } catch {
      return null;
    }
  };

  const roleIdsRow = await readSingle('SELECT role_ids FROM users WHERE id = ? LIMIT 1');
  const roleIdRow = await readSingle('SELECT role_id FROM users WHERE id = ? LIMIT 1');
  const roleRow = await readSingle('SELECT role FROM users WHERE id = ? LIMIT 1');

  if (!roleIdsRow && !roleIdRow && !roleRow) return null;
  return {
    role_ids: roleIdsRow?.role_ids ?? null,
    role_id: roleIdRow?.role_id ?? null,
    role: roleRow?.role ?? null,
  };
}

/**
 * Effective permissions for a user: **always** merges `MINIMAL_AUTHENTICATED_API_KEYS`, then the
 * `LoggedInUser` row from DB (baseline for all login sessions), then permissions from roles
 * referenced by `user.role_ids`.
 * @param {import('mysql2/promise').Pool} pool
 * @param {{ role_ids?: unknown }} user
 * @param {number|string} tenantId - Required tenant scope (fail-closed)
 * @returns {Promise<{ roleNames: string[], pageAccess: string[], permissions: string[] }>}
 */
export async function resolveRolesForUser(pool, user, tenantId) {
  requireTenantId(tenantId, 'resolveRolesForUser');
  let roleNames = [];
  const mergedRoleIds = mergePermissionSets(
    parseUserRoleIds(user?.role_ids).map((id) => String(id)),
    parseUserRoleIds(user?.role_id).map((id) => String(id)),
  )
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id) && id > 0);
  let roleIds = mergedRoleIds;

  // Legacy fallback: some historical rows kept text `users.role` without role_ids.
  if (roleIds.length === 0) {
    let legacyRoleName = String(user?.role || '').trim();
    if (!legacyRoleName) {
      const backfilled = await backfillUserRoleFieldsById(pool, user?.id);
      if (backfilled) {
        roleIds = mergePermissionSets(
          parseUserRoleIds(backfilled.role_ids).map((id) => String(id)),
          parseUserRoleIds(backfilled.role_id).map((id) => String(id)),
        )
          .map((id) => Number(id))
          .filter((id) => Number.isFinite(id) && id > 0);
        legacyRoleName = String(backfilled.role || '').trim();
      }
    }
    if (roleIds.length > 0) {
      // Backfill provided role ids; no need for legacy name lookup.
    } else if (legacyRoleName) {
      const [legacyRows] = await pool.query('SELECT id FROM roles WHERE name = ? LIMIT 1', [legacyRoleName]);
      if (legacyRows.length > 0) {
        roleIds = [Number(legacyRows[0].id)];
      }
    }
  }

  let permissionsFromRoles = [];
  if (roleIds.length > 0) {
    const [roles] = await pool.query('SELECT name, permissions FROM roles WHERE id IN (?)', [roleIds]);
    roleNames = roles.map((r) => r.name);
    roles.forEach((r) => {
      let p = [];
      try {
        p = typeof r.permissions === 'string' ? JSON.parse(r.permissions) : (r.permissions || []);
      } catch {
        p = [];
      }
      if (Array.isArray(p)) {
        permissionsFromRoles = [...new Set([...permissionsFromRoles, ...p])];
      }
    });
  }

  const loggedInBase = await fetchLoggedInUserPermissions(pool, tenantId);
  let permissions = mergePermissionSets(MINIMAL_AUTHENTICATED_API_KEYS, loggedInBase, permissionsFromRoles);
  if (roleNames.some(roleNameImpliesMembersApiGovernance)) {
    const membersApiKeys = API_GATE_VERBS.map((verb) => buildApiPermissionKey('MEMBERS', verb));
    permissions = mergePermissionSets(permissions, membersApiKeys, [...PAGE_MEMBERS_PAGE_ACTION_KEYS]);
  }
  const pageAccess = permissions;
  return { roleNames, pageAccess, permissions };
}

// Explicit exports for specific permission checks
export const UI_HRM_EMPLOYEES_EXPORT = 'UI_HRM_EMPLOYEES_EXPORT';
export const UI_HRM_EMPLOYEES_IMPORT = 'UI_HRM_EMPLOYEES_IMPORT';
