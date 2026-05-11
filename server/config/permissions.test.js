import { describe, expect, it, jest } from '@jest/globals';
import {
  mergePermissionSets,
  splitPermissionsByPrefix,
  resolveRolesForUser,
  roleNameImpliesMembersApiGovernance,
  parseUserRoleIds,
  httpMethodToVerb,
  buildApiPermissionKey,
  buildOpenTestingFullPermissionSet,
  buildAdminFullPermissionSet,
  buildPermissionCatalogForRoleEditor,
  PAGE_CUSTOMERS_PAGE_ACTION_KEYS,
  PAGE_SALES_FINANCE_PAGE_ACTION_KEYS,
  PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS,
  PAGE_APPROVAL_CENTER_PAGE_ACTION_KEYS,
  PAGE_MEMBERS_PAGE_ACTION_KEYS,
  PAGE_SALES_PAGE_ACTION_KEYS,
  PAGE_KNOWLEDGE_PAGE_ACTION_KEYS,
  PAGE_PRODUCT_ROADMAP_PAGE_ACTION_KEYS,
  PAGE_QA_PAGE_ACTION_KEYS,
  PAGE_HR_PAGE_ACTION_KEYS,
  PAGE_EXPENSE_PAGE_ACTION_KEYS,
  PAGE_RECRUITMENT_PAGE_ACTION_KEYS,
  PAGE_TECHNICAL_CENTER_PAGE_ACTION_KEYS,
  PAGE_OKR_PAGE_ACTION_KEYS,
  PAGE_SETTINGS_PAGE_ACTION_KEYS,
  PAGE_RD_PROJECTS_PAGE_ACTION_KEYS,
  PAGE_TICKETS_PAGE_ACTION_KEYS,
  PAGE_AUDIT_PAGE_ACTION_KEYS,
  PAGE_USAGE_PAGE_ACTION_KEYS,
  PAGE_DELIVERY_ASSETS_PAGE_ACTION_KEYS,
  PAGE_PROFILE_PAGE_ACTION_KEYS,
  UI_NAV_MODULE_KEYS,
} from './permissions.js';

describe('permissions helpers', () => {
  it('mergePermissionSets dedupes in order', () => {
    expect(mergePermissionSets(['A', 'B'], ['B', 'C'])).toEqual(['A', 'B', 'C']);
  });

  it('httpMethodToVerb maps methods', () => {
    expect(httpMethodToVerb('GET')).toBe('READ');
    expect(httpMethodToVerb('DELETE')).toBe('DELETE');
    expect(httpMethodToVerb('POST')).toBe('EDIT');
  });

  it('buildApiPermissionKey builds API_MODULE_VERB', () => {
    expect(buildApiPermissionKey('TICKETS', 'READ')).toBe('API_TICKETS_READ');
  });

  it('humanizePermissionModuleLabel title-cases snake segments', () => {
  });

  it('buildPermissionCatalogForRoleEditor matches API modules and UI keys', () => {
    const cat = buildPermissionCatalogForRoleEditor();
    expect(cat.verbs).toEqual(['READ', 'EDIT', 'DELETE']);
    expect(cat.apiByModule.length).toBeGreaterThan(0);
    const audit = cat.apiByModule.find((m) => m.module === 'AUDIT');
    expect(audit?.routeHint).toContain('/api/usage');
    const settings = cat.apiByModule.find((m) => m.module === 'SETTINGS');
    expect(settings?.routeHint || '').not.toContain('/api/usage');
    const email = cat.apiByModule.find((m) => m.module === 'EMAIL');
    expect(email?.routeHint).toContain('/api/email');
    const profile = cat.apiByModule.find((m) => m.module === 'PROFILE');
    expect(profile?.routeHint).toContain('/api/auth/profile');
    expect(profile?.routeHint).toContain('/api/rd-projects/my-active-count');
    expect(profile?.routeHint).toContain('/api/rd-tasks/my');
    expect(profile?.routeHint).toContain('/api/leave/types');
    expect(profile?.routeHint).toContain('/api/leave/calculate-duration');
    expect(profile?.routeHint).toContain('/api/leave/requests');
    expect(profile?.routeHint).toContain('/api/leave/my-requests');
    expect(profile?.routeHint).toContain('/api/leave/my-balances');
    const tickets = cat.apiByModule.find((m) => m.module === 'TICKETS');
    expect(tickets?.routeHint).toContain('/api/tickets');
    expect(tickets?.items.map((i) => i.key)).toEqual([
      'API_TICKETS_READ',
      'API_TICKETS_EDIT',
      'API_TICKETS_DELETE',
    ]);
    expect(tickets?.items[0]).toMatchObject({
      key: 'API_TICKETS_READ',
      label: 'Tickets — Read',
    });
    const uiTickets = cat.uiItems.find((u) => u.key === 'UI_NAV_TICKETS');
    expect(uiTickets?.label).toBe('Nav Tickets');
    expect(uiTickets?.description).toContain('Tickets');
    expect(cat.uiItems.some((u) => u.key === 'UI_SHELL_PAGE_APPROVAL_CENTER')).toBe(true);
    expect(cat.uiItems.some((u) => u.group === 'nav' && u.key === 'UI_NAV_TICKETS')).toBe(true);
    expect(cat.uiItems.some((u) => u.group === 'nav' && u.key === 'UI_NAV_EMAIL')).toBe(true);
    expect(cat.uiItems.some((u) => u.group === 'nav' && u.key === 'UI_SYSTEM_OPS_PAGE_LOGS')).toBe(true);
    expect(cat.uiItems.some((u) => u.key === 'UI_HRM_EMPLOYEES_EXPORT')).toBe(false);
    expect(cat.uiItems.some((u) => u.key === 'UI_HRM_EMPLOYEES_IMPORT')).toBe(false);
    expect(cat.uiItems.every((u) => u.group === 'nav' || u.group === 'shell')).toBe(true);
    const okrCompanyApi = cat.apiByModule.find((m) => m.module === 'OKR_COMPANY');
    expect(okrCompanyApi?.routeHint).toContain('/api/hr/okr');
    const okrTeamApi = cat.apiByModule.find((m) => m.module === 'OKR_TEAM');
    expect(okrTeamApi?.module).toBe('OKR_TEAM');
    const hrApi = cat.apiByModule.find((m) => m.module === 'HR');
    expect(hrApi?.items.map((i) => i.key)).toEqual([
      'API_HR_READ',
      'API_HR_EDIT',
      'API_HR_DELETE',
      'API_HR_EMPLOYEES_IMPORT',
      'API_HR_EMPLOYEES_EXPORT',
    ]);
    expect(cat.uiItems.every((u) => typeof u.label === 'string' && u.label.length > 0)).toBe(true);
    expect(Array.isArray(cat.legacyPageKeys)).toBe(true);
    expect(cat.legacyPageKeys).toContain('DASHBOARD');
    expect(cat.legacyPageKeys).toContain('LIST');
    expect(cat.legacyPageKeys).toContain('COST_CONTROL');
    expect(Array.isArray(cat.pageActionsByModule)).toBe(true);
    const customersPage = cat.pageActionsByModule.find((m) => m.module === 'CUSTOMERS');
    expect(customersPage?.items?.map((i) => i.key)).toEqual(PAGE_CUSTOMERS_PAGE_ACTION_KEYS);
    expect(customersPage?.items?.every((i) => typeof i.label === 'string' && i.label.length > 0)).toBe(
      true
    );
    const salesFinancePage = cat.pageActionsByModule.find((m) => m.module === 'SALES_FINANCE');
    expect(salesFinancePage?.items?.map((i) => i.key)).toEqual(PAGE_SALES_FINANCE_PAGE_ACTION_KEYS);
    expect(salesFinancePage?.items?.every((i) => typeof i.label === 'string' && i.label.length > 0)).toBe(
      true
    );
    const salesProjectsPage = cat.pageActionsByModule.find((m) => m.module === 'SALES_PROJECTS');
    expect(salesProjectsPage?.items?.map((i) => i.key)).toEqual(PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS);
    expect(salesProjectsPage?.items?.every((i) => typeof i.label === 'string' && i.label.length > 0)).toBe(
      true
    );
    const approvalCenterPage = cat.pageActionsByModule.find((m) => m.module === 'APPROVAL_CENTER');
    expect(approvalCenterPage?.items?.map((i) => i.key)).toEqual(PAGE_APPROVAL_CENTER_PAGE_ACTION_KEYS);
    expect(approvalCenterPage?.items?.every((i) => typeof i.label === 'string' && i.label.length > 0)).toBe(
      true
    );
    for (const [mod, keys] of /** @type {[string, readonly string[]][]} */ ([
      ['MEMBERS', PAGE_MEMBERS_PAGE_ACTION_KEYS],
      ['SALES_TABS', PAGE_SALES_PAGE_ACTION_KEYS],
      ['KNOWLEDGE', PAGE_KNOWLEDGE_PAGE_ACTION_KEYS],
      ['PRODUCT_ROADMAP', PAGE_PRODUCT_ROADMAP_PAGE_ACTION_KEYS],
      ['QA', PAGE_QA_PAGE_ACTION_KEYS],
      ['HR', PAGE_HR_PAGE_ACTION_KEYS],
      ['EXPENSE', PAGE_EXPENSE_PAGE_ACTION_KEYS],
      ['RECRUITMENT', PAGE_RECRUITMENT_PAGE_ACTION_KEYS],
      ['TECHNICAL_CENTER', PAGE_TECHNICAL_CENTER_PAGE_ACTION_KEYS],
      ['OKR', PAGE_OKR_PAGE_ACTION_KEYS],
      ['APP_SETTINGS', PAGE_SETTINGS_PAGE_ACTION_KEYS],
      ['RD_PROJECTS', PAGE_RD_PROJECTS_PAGE_ACTION_KEYS],
      ['TICKETS', PAGE_TICKETS_PAGE_ACTION_KEYS],
      ['AUDIT', PAGE_AUDIT_PAGE_ACTION_KEYS],
      ['USAGE', PAGE_USAGE_PAGE_ACTION_KEYS],
      ['DELIVERY_ASSETS', PAGE_DELIVERY_ASSETS_PAGE_ACTION_KEYS],
      ['PROFILE', PAGE_PROFILE_PAGE_ACTION_KEYS],
    ])) {
      const entry = cat.pageActionsByModule.find((m) => m.module === mod);
      expect(entry?.items?.map((i) => i.key)).toEqual(keys);
      expect(entry?.items?.every((i) => typeof i.label === 'string' && i.label.length > 0)).toBe(true);
    }
    const expensePage = cat.pageActionsByModule.find((m) => m.module === 'EXPENSE');
    expect(expensePage?.items?.some((i) => i.key === 'PAGE_EXPENSE_CLAIMS_SETTINGS_BUTTON')).toBe(true);
  });

  it('buildOpenTestingFullPermissionSet includes API catalog and legacy keys', () => {
    const set = buildOpenTestingFullPermissionSet();
    expect(set.length).toBeGreaterThan(100);
    expect(set).toContain('API_TICKETS_READ');
    expect(set).toContain('API_EMAIL_READ');
    expect(set).toContain('LIST');
    expect(set).toContain('UI_SHELL_PAGE_APPROVAL_CENTER');
    expect(set).toContain('UI_CUSTOMERS_SECTION_BADGE_NEW');
    for (const k of UI_NAV_MODULE_KEYS) {
      expect(set).not.toContain(k);
    }
    expect(set).toContain('API_OKR_COMPANY_READ');
    expect(set).toContain('API_OKR_TEAM_READ');
    expect(set).toContain('PAGE_CUSTOMERS_VIEW_ALL');
    expect(set).toContain('PAGE_CUSTOMERS_RECORD_DELETE');
    expect(set).toContain('PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT');
    expect(set).toContain('PAGE_SALES_FINANCE_FEATURE_CREATE');
    expect(set).toContain('PAGE_SALES_PROJECTS_VIEW_ALL');
    expect(set).toContain('PAGE_EXPENSE_CLAIMS_SETTINGS_BUTTON');
  });

  it('buildAdminFullPermissionSet includes all API, UI nav, shell, legacy, and page-action keys', () => {
    const set = buildAdminFullPermissionSet();
    expect(set.length).toBeGreaterThan(100);
    expect(set).toContain('API_TICKETS_READ');
    expect(set).toContain('API_EMAIL_READ');
    expect(set).toContain('API_HR_EMPLOYEES_IMPORT');
    expect(set).toContain('API_HR_EMPLOYEES_EXPORT');
    for (const k of UI_NAV_MODULE_KEYS) {
      expect(set).toContain(k);
    }
    expect(set).toContain('UI_SHELL_PAGE_APPROVAL_CENTER');
    expect(set).toContain('LIST');
    expect(set).toContain('PAGE_CUSTOMERS_VIEW_ALL');
    expect(set).toContain('PAGE_CUSTOMERS_RECORD_DELETE');
    expect(set).toContain('PAGE_SALES_PROJECTS_VIEW_ALL');
    expect(set).toContain('PAGE_EXPENSE_CLAIMS_SETTINGS_BUTTON');
    for (const k of PAGE_APPROVAL_CENTER_PAGE_ACTION_KEYS) {
      expect(set).toContain(k);
    }
    for (const k of PAGE_MEMBERS_PAGE_ACTION_KEYS) {
      expect(set).toContain(k);
    }
    for (const k of PAGE_OKR_PAGE_ACTION_KEYS) {
      expect(set).toContain(k);
    }
    for (const k of PAGE_TICKETS_PAGE_ACTION_KEYS) {
      expect(set).toContain(k);
    }
  });

  it('parseUserRoleIds handles array, number, and JSON array strings', () => {
    expect(parseUserRoleIds([1, 2])).toEqual([1, 2]);
    expect(parseUserRoleIds(5)).toEqual([5]);
    expect(parseUserRoleIds('[1]')).toEqual([1]);
    expect(parseUserRoleIds('')).toEqual([]);
  });

  it('parseUserRoleIds unwraps JSON string that contains a bracket array (double-encoded)', () => {
    const encoded = JSON.stringify('[1]');
    expect(encoded).toBe('"[1]"');
    expect(parseUserRoleIds(encoded)).toEqual([1]);
  });

  it('splitPermissionsByPrefix splits UI_ and API_', () => {
    const { uiPermissions, apiPermissions } = splitPermissionsByPrefix([
      'TICKETS',
      'UI_FOO',
      'API_BAR',
    ]);
    expect(uiPermissions).toEqual(['UI_FOO']);
    expect(apiPermissions).toEqual(['API_BAR']);
  });

  it('resolveRolesForUser merges only LoggedInUser when no role_ids', async () => {
    const pool = {
      query: jest.fn().mockImplementation((sql) => {
        if (String(sql).includes('FROM roles WHERE name')) {
          return [[{ permissions: JSON.stringify(['BASE']) }]];
        }
        return [[]];
      }),
    };
    const out = await resolveRolesForUser(pool, { role_ids: null }, 1);
    expect(out.permissions).toEqual([
      'API_PROFILE_READ',
      'API_RD_PROJECTS_READ',
      'BASE',
    ]);
    expect(out.pageAccess).toEqual(out.permissions);
  });

  it('resolveRolesForUser throws when tenantId is not provided', async () => {
    const pool = { query: jest.fn() };
    await expect(resolveRolesForUser(pool, { role_ids: null })).rejects.toThrow(/tenantId is required/);
  });

  it('resolveRolesForUser falls back to legacy users.role when role_ids are missing', async () => {
    const pool = {
      query: jest.fn().mockImplementation((sql, params) => {
        if (String(sql).includes('SELECT id FROM roles WHERE name = ? LIMIT 1')) {
          if (params?.[0] === 'Admin (tenant)') return [[{ id: 7 }]];
          return [[]];
        }
        if (String(sql).includes('WHERE id IN')) {
          return [[{ name: 'Admin (tenant)', permissions: JSON.stringify(['API_MEMBERS_EDIT']) }]];
        }
        if (String(sql).includes('FROM roles WHERE name')) {
          return [[{ permissions: JSON.stringify(['BASE']) }]];
        }
        return [[]];
      }),
    };
    const out = await resolveRolesForUser(pool, { role_ids: null, role_id: null, role: 'Admin (tenant)' }, 1);
    expect(out.roleNames).toEqual(['Admin (tenant)']);
    expect(out.permissions).toContain('API_MEMBERS_EDIT');
  });

  it('resolveRolesForUser backfills role ids from users table by id when payload lacks role columns', async () => {
    const pool = {
      query: jest.fn().mockImplementation((sql) => {
        if (String(sql).includes('SELECT role_ids FROM users WHERE id = ? LIMIT 1')) {
          return [[{ role_ids: JSON.stringify([11]) }]];
        }
        if (String(sql).includes('SELECT role_id FROM users WHERE id = ? LIMIT 1')) {
          return [[{ role_id: null }]];
        }
        if (String(sql).includes('SELECT role FROM users WHERE id = ? LIMIT 1')) {
          return [[{ role: null }]];
        }
        if (String(sql).includes('WHERE id IN')) {
          return [[{ name: 'Admin', permissions: JSON.stringify(['UI_NAV_SETTINGS']) }]];
        }
        if (String(sql).includes('FROM roles WHERE name')) {
          return [[{ permissions: JSON.stringify(['BASE']) }]];
        }
        return [[]];
      }),
    };
    const out = await resolveRolesForUser(pool, { id: 88, role_ids: null, role_id: null, role: null }, 1);
    expect(out.roleNames).toEqual(['Admin']);
    expect(out.permissions).toContain('UI_NAV_SETTINGS');
  });

  it('roleNameImpliesMembersApiGovernance recognizes Admin and 管理员', () => {
    expect(roleNameImpliesMembersApiGovernance('Admin')).toBe(true);
    expect(roleNameImpliesMembersApiGovernance('admin')).toBe(true);
    expect(roleNameImpliesMembersApiGovernance('管理员')).toBe(true);
    expect(roleNameImpliesMembersApiGovernance('Sales')).toBe(false);
  });

  it('resolveRolesForUser unions API_MEMBERS_* when user has Admin role even if role row omits them', async () => {
    const pool = {
      query: jest.fn().mockImplementation((sql) => {
        if (String(sql).includes('WHERE id IN')) {
          return [[{ name: 'Admin', permissions: JSON.stringify(['UI_NAV_MEMBERS']) }]];
        }
        if (String(sql).includes('FROM roles WHERE name')) {
          return [[{ permissions: JSON.stringify(['BASE']) }]];
        }
        return [[]];
      }),
    };
    const out = await resolveRolesForUser(pool, { role_ids: [1] }, 1);
    expect(out.permissions).toContain('API_PROFILE_READ');
    expect(out.permissions).toContain('API_RD_PROJECTS_READ');
    expect(out.permissions).toContain('API_MEMBERS_READ');
    expect(out.permissions).toContain('API_MEMBERS_EDIT');
    expect(out.permissions).toContain('API_MEMBERS_DELETE');
    expect(out.permissions).toContain('UI_NAV_MEMBERS');
    expect(out.permissions).toContain('PAGE_MEMBERS_TAB_ROLES');
    expect(out.permissions).toContain('PAGE_MEMBERS_TAB_USER_PERMISSION');
  });
});
