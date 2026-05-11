import { filterRolePermissionCatalogByPlan } from '../planRolePermissionCatalogFilter';
import type { RolePermissionCatalog } from '../../types';
import type { PlanNavGateState } from '../../contexts/PlanNavAccessContext';

const baseCatalog: RolePermissionCatalog = {
  verbs: ['READ', 'EDIT', 'DELETE'],
  uiItems: [
    { key: 'UI_NAV_HOME', group: 'nav', label: 'Home', description: '' },
    { key: 'UI_NAV_TICKETS', group: 'nav', label: 'Tickets', description: '' },
    { key: 'UI_SHELL_PAGE_APPROVAL_CENTER', group: 'shell', label: 'AC', description: '' },
  ],
  apiByModule: [
    {
      module: 'TICKETS',
      label: 'Tickets',
      routeHint: '/api/tickets',
      items: [{ key: 'API_TICKETS_READ', label: 'Read' }],
    },
    {
      module: 'AUTH',
      label: 'Auth',
      routeHint: '/api/auth',
      items: [{ key: 'API_AUTH_READ', label: 'Read' }],
    },
  ],
  pageActionsByModule: [
    {
      module: 'TICKETS',
      label: 'Tickets tabs',
      routeHint: '',
      items: [{ key: 'PAGE_TICKETS_TAB_X', label: 'Tab', description: '' }],
    },
  ],
};

describe('filterRolePermissionCatalogByPlan', () => {
  it('returns catalog unchanged when not restricted', () => {
    const gate: PlanNavGateState = {
      planNavReady: true,
      planNavRestricted: false,
      planNavAccess: {},
      trial: null,
    };
    const out = filterRolePermissionCatalogByPlan(baseCatalog, gate);
    expect(out).toBe(baseCatalog);
  });

  it('filters nav, shell, page actions, and mapped API by plan', () => {
    const gate: PlanNavGateState = {
      planNavReady: true,
      planNavRestricted: true,
      planNavAccess: {
        UI_NAV_HOME: true,
        UI_NAV_TICKETS: false,
        UI_NAV_APPROVAL_CENTER: false,
      },
      trial: null,
    };
    const out = filterRolePermissionCatalogByPlan(baseCatalog, gate);
    expect(out.uiItems.map((u) => u.key)).toEqual(['UI_NAV_HOME']);
    expect(out.apiByModule.some((r) => r.module === 'TICKETS')).toBe(false);
    expect(out.apiByModule.some((r) => r.module === 'AUTH')).toBe(true);
    expect(out.pageActionsByModule ?? []).toHaveLength(0);
  });

  it('keeps shell when paired nav is on plan', () => {
    const gate: PlanNavGateState = {
      planNavReady: true,
      planNavRestricted: true,
      planNavAccess: {
        UI_NAV_HOME: true,
        UI_NAV_APPROVAL_CENTER: true,
      },
      trial: null,
    };
    const out = filterRolePermissionCatalogByPlan(baseCatalog, gate);
    expect(out.uiItems.some((u) => u.key === 'UI_SHELL_PAGE_APPROVAL_CENTER')).toBe(true);
  });
});
