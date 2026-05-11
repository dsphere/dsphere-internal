/**
 * Primary UI nav key for each API gate module — used to group API rows under the related
 * product area in the role permission editor. Modules omitted here appear under "Additional API Modules".
 *
 * Keep aligned with `server/config/permissions.js` `API_GATE_MODULES` and `UI_NAV_MODULE_KEYS`.
 */
export const API_MODULE_PRIMARY_UI_NAV_KEY: Record<string, string> = {
    PROFILE: 'UI_NAV_PROFILE',
    CUSTOMERS: 'UI_NAV_CUSTOMERS',
    AGENCY: 'UI_NAV_AGENCIES',
    ORDERS: 'UI_NAV_SALES',
    QUOTES: 'UI_NAV_SALES',
    PROJECTS: 'UI_NAV_SALES_PROJECTS',
    SETTINGS: 'UI_NAV_SETTINGS',
    EMAIL: 'UI_NAV_EMAIL',
    AUDIT: 'UI_NAV_AUDIT',
    MEMBERS: 'UI_NAV_MEMBERS',
    COSTS: 'UI_NAV_CLOUD_BILLING',
    TASKS: 'UI_NAV_TASKS',
    EXPENSE_CLAIM: 'UI_NAV_EXPENSE',
    TICKETS: 'UI_NAV_TICKETS',
    RECRUITMENT: 'UI_NAV_RECRUITMENT',
    LICENSE: 'UI_NAV_LICENSE',
    RD_PROJECTS: 'UI_NAV_RD_PROJECTS',
    PRODUCT_ROADMAP: 'UI_NAV_PRODUCT_ROADMAP',
    DASHBOARD: 'UI_NAV_DASHBOARD',
    HR: 'UI_NAV_HR',
    OKR_COMPANY: 'UI_NAV_OKR',
    OKR_TEAM: 'UI_NAV_OKR',
    OKR_MEMBER: 'UI_NAV_OKR',
    QA: 'UI_NAV_QA',
    KNOWLEDGE: 'UI_NAV_KNOWLEDGE',
    DELIVERY_ASSETS: 'UI_NAV_DELIVERY_ASSETS',
    ANNOUNCEMENTS: 'UI_NAV_HOME',
    PROD_ISSUE_AUTOMATION: 'UI_NAV_TECHNICAL_CENTER',
    FEISHU: 'UI_NAV_TECHNICAL_CENTER',
    SKILL_MARKETPLACE: 'UI_NAV_SKILL_MARKETPLACE',
    FEISHU_TICKET_REMINDER: 'UI_NAV_TICKETS',
    APPROVAL_CENTER: 'UI_NAV_APPROVAL_CENTER',
    COUNTERPARTY: 'UI_NAV_EXPENSE',
    AI_CHAT: 'UI_NAV_AI_ASSISTANT',
};

/**
 * @param module API gate module name (e.g. `TICKETS`)
 * @returns Primary `UI_NAV_*` key, or `undefined` when the module is shown in the unmapped section.
 */
export function getPrimaryUiNavKeyForApiModule(module: string): string | undefined {
    const k = API_MODULE_PRIMARY_UI_NAV_KEY[module];
    return k || undefined;
}
