/**
 * Primary UI nav key for each page-action catalog `module` (see `buildPageActionsByModuleForRoleEditor`
 * in server/config/permissions.js). Modules omitted here do not appear under a nav row’s Page Actions tab
 * (user sees “No page-level permissions…” for that product area).
 */
export const PAGE_ACTION_MODULE_PRIMARY_UI_NAV_KEY: Record<string, string> = {
    /** My Profile page access is managed in dedicated profile permission area. */
    PROFILE: 'UI_NAV_PROFILE',
    CUSTOMERS: 'UI_NAV_CUSTOMERS',
    /** Quotes toolbar (Price rules, Features) under Sales & Finance nav. */
    SALES_FINANCE: 'UI_NAV_SALES',
    /** Sales Projects page actions under Sales Projects nav. */
    SALES_PROJECTS: 'UI_NAV_SALES_PROJECTS',
    /** Approval Center tab visibility under Approval Center nav. */
    APPROVAL_CENTER: 'UI_NAV_APPROVAL_CENTER',
    MEMBERS: 'UI_NAV_MEMBERS',
    SALES_TABS: 'UI_NAV_SALES',
    KNOWLEDGE: 'UI_NAV_KNOWLEDGE',
    PRODUCT_ROADMAP: 'UI_NAV_PRODUCT_ROADMAP',
    QA: 'UI_NAV_QA',
    HR: 'UI_NAV_HR',
    EXPENSE: 'UI_NAV_EXPENSE',
    RECRUITMENT: 'UI_NAV_RECRUITMENT',
    TECHNICAL_CENTER: 'UI_NAV_TECHNICAL_CENTER',
    OKR: 'UI_NAV_OKR',
    APP_SETTINGS: 'UI_NAV_SETTINGS',
    RD_PROJECTS: 'UI_NAV_RD_PROJECTS',
    TICKETS: 'UI_NAV_TICKETS',
    AUDIT: 'UI_NAV_AUDIT',
    USAGE: 'UI_NAV_USAGE',
    DELIVERY_ASSETS: 'UI_NAV_DELIVERY_ASSETS',
};

export function getPrimaryUiNavKeyForPageActionModule(module: string): string | undefined {
    return PAGE_ACTION_MODULE_PRIMARY_UI_NAV_KEY[module] || undefined;
}
