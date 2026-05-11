/**
 * Cross-page API dependencies — APIs from OTHER modules that a given page actually invokes at runtime.
 *
 * Example: the OKR page calls `/api/members/okr-directory` and `/api/teams` to display member
 * avatars and names. Those endpoints are gated by `API_MEMBERS_READ`, which is normally shown
 * only under the Members page in the role editor. This map surfaces those dependencies under
 * the OKR page so admins can grant them without forcing full Members page access.
 *
 * The `module` must match an entry in `API_GATE_MODULES` (server/config/permissions.js).
 * `verbs` lists the minimum HTTP-verb gates required (READ / EDIT / DELETE).
 */
export interface RelatedApiDependency {
    module: string;
    verbs: ('READ' | 'EDIT' | 'DELETE')[];
    reason: string;
    /** When true, this dependency is shown in a separate "Global Shared APIs" group. */
    global?: boolean;
}

/**
 * APIs invoked by the layout shell on every authenticated page load (header badges, polling).
 * Shown under every nav item so admins understand the baseline API surface.
 */
export const GLOBAL_SHARED_APIS: RelatedApiDependency[] = [
    { module: 'TASKS', verbs: ['READ'], reason: '/api/todos/count — pending task count badge (header, polled every 30 s)', global: true },
    { module: 'APPROVAL_CENTER', verbs: ['READ'], reason: '/api/approval-center/tasks/count — approval count badge (header, polled every 30 s)', global: true },
];

export const PAGE_RELATED_APIS: Record<string, RelatedApiDependency[]> = {
    UI_NAV_OKR: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Member directory (names, avatars, teams) for OKR objectives and key results' },
    ],
    UI_NAV_CUSTOMERS: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Sales member info for customer assignment and follow-up' },
    ],
    UI_NAV_SALES_PROJECTS: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Member names and avatars in project team lists' },
        { module: 'CUSTOMERS', verbs: ['READ'], reason: 'Customer lookup for project association' },
    ],
    UI_NAV_TICKETS: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Assignee avatars and names in ticket lists' },
        { module: 'CUSTOMERS', verbs: ['READ'], reason: 'Customer lookup for ticket creation and display' },
    ],
    UI_NAV_PRODUCT_ROADMAP: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Member names in product requirement assignments' },
        { module: 'CUSTOMERS', verbs: ['READ'], reason: 'Customer directory lookup for roadmap iterations and requirement customer labels' },
        { module: 'FEISHU', verbs: ['READ'], reason: 'Feishu automation binding status for iteration detail' },
    ],
    UI_NAV_RD_PROJECTS: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Developer avatars and names in R&D task lists' },
    ],
    UI_NAV_EXPENSE: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Employee names for expense report attribution' },
    ],
    UI_NAV_HR: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Employee directory for HR management' },
    ],
    UI_NAV_RECRUITMENT: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Interviewer and recruiter information' },
    ],
    UI_NAV_QA: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Tester names and assignments' },
    ],
    UI_NAV_KNOWLEDGE: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Author names in knowledge articles' },
        { module: 'CUSTOMERS', verbs: ['READ'], reason: 'Customer context for customer Q&A entries' },
    ],
    UI_NAV_APPROVAL_CENTER: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Approver and requester information' },
    ],
    UI_NAV_DASHBOARD: [
        { module: 'MEMBERS', verbs: ['READ'], reason: 'Member names in dashboard summaries' },
        { module: 'CUSTOMERS', verbs: ['READ'], reason: 'Customer data for sales dashboards' },
    ],
};

export function getRelatedApisForNavKey(navKey: string): RelatedApiDependency[] {
    return PAGE_RELATED_APIS[navKey] ?? [];
}

/** Page-specific + global shared APIs merged, deduplicating by module. */
export function getAllRelatedApisForNavKey(navKey: string): {
    pageApis: RelatedApiDependency[];
    globalApis: RelatedApiDependency[];
} {
    const pageApis = getRelatedApisForNavKey(navKey);
    const pageModules = new Set(pageApis.map((d) => d.module));
    const globalApis = GLOBAL_SHARED_APIS.filter((d) => !pageModules.has(d.module));
    return { pageApis, globalApis };
}
