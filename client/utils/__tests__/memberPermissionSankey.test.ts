import { describe, it, expect } from '@jest/globals';
import type { RolePermissionCatalog, SystemRole } from '../../types';
import {
  buildMemberPermissionSankeyGraph,
  filterMemberSankeyGraph,
  getEffectiveMemberPermissionKeys,
} from '../memberPermissionSankey';

const catalogStub: RolePermissionCatalog = {
  verbs: ['READ'],
  apiByModule: [],
  uiItems: [
    { key: 'UI_NAV_CUSTOMERS', group: 'nav', label: 'Customers', description: '' },
    { key: 'UI_SHELL_PAGE_APPROVAL_CENTER', group: 'shell', label: 'Approval', description: '' },
  ],
  pageActionsByModule: [
    {
      module: 'CUSTOMERS',
      label: 'Customers',
      routeHint: '',
      items: [{ key: 'PAGE_CUSTOMERS_VIEW_ALL', label: 'View All', description: '' }],
    },
  ],
};

describe('memberPermissionSankey', () => {
  it('getEffectiveMemberPermissionKeys unions pageAccess and roles', () => {
    const roles: SystemRole[] = [
      { id: '1', name: 'R1', permissions: ['API_X_READ', 'UI_NAV_CUSTOMERS'], description: '' },
    ];
    const keys = getEffectiveMemberPermissionKeys(
      { roles: ['R1'], pageAccess: ['PAGE_CUSTOMERS_VIEW_ALL'] },
      roles,
    );
    expect(keys.sort()).toEqual(['API_X_READ', 'PAGE_CUSTOMERS_VIEW_ALL', 'UI_NAV_CUSTOMERS'].sort());
  });

  it('buildMemberPermissionSankeyGraph links user to nav/shell and nav to page actions when nav is granted', () => {
    const keys = ['UI_NAV_CUSTOMERS', 'UI_SHELL_PAGE_APPROVAL_CENTER', 'PAGE_CUSTOMERS_VIEW_ALL'];
    const g = buildMemberPermissionSankeyGraph(keys, catalogStub, 'u1', 'Alice');
    expect(g.nodes.some((n) => n.category === 'user')).toBe(true);
    expect(g.links.some((l) => l.source.includes('USER::') && l.target.includes('UI_NAV::'))).toBe(true);
    expect(g.links.some((l) => l.source.includes('UI_NAV::UI_NAV_CUSTOMERS') && l.target.includes('PA::'))).toBe(true);
  });

  it('filterMemberSankeyGraph can hide the user layer and keep ui→page links', () => {
    const keys = ['UI_NAV_CUSTOMERS', 'PAGE_CUSTOMERS_VIEW_ALL'];
    const g = buildMemberPermissionSankeyGraph(keys, catalogStub, 'u1', 'Alice');
    const f = filterMemberSankeyGraph(g, { showUser: false, showUiPage: true, showPageAction: true, uiPageFilter: null });
    expect(f.nodes.every((n) => n.category !== 'user')).toBe(true);
    expect(f.links.length).toBeGreaterThan(0);
  });
});
