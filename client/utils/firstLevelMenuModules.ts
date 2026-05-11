/**
 * First-level menu modules for ticket automation (按模块关注人).
 * Single source of truth aligned with MainLayoutSidebar top-level nav.
 * path: route path prefix; moduleId: stored in API/backend pathToModuleId.
 */

export interface FirstLevelMenuModule {
  path: string;
  moduleId: string;
  /** Locale key for primary label (e.g. sidebar.tickets) */
  labelKey: string;
  /** Optional second locale key, joined as " {labelKey} & {labelKey2}" */
  labelKey2?: string;
  /** When set, overrides sidebar resolution (synthetic rows e.g. automation fallback). */
  labelZhDirect?: string;
  labelEnDirect?: string;
}

export const FIRST_LEVEL_MENU_MODULES: FirstLevelMenuModule[] = [
  {
    path: '—',
    moduleId: 'unknown',
    labelKey: 'sidebar.home',
    labelZhDirect: '未匹配一级路由（兜底）',
    labelEnDirect: 'Unmatched Top-Level Route (Fallback)',
  },
  { path: '/home', moduleId: 'home', labelKey: 'sidebar.home' },
  { path: '/hr-okr', moduleId: 'okr', labelKey: 'sidebar.okrManagement' },
  { path: '/customers', moduleId: 'customers', labelKey: 'sidebar.customers' },
  { path: '/sales', moduleId: 'sales', labelKey: 'sidebar.sales' },
  { path: '/salesprojects', moduleId: 'salesprojects', labelKey: 'sidebar.projects' },
  { path: '/product', moduleId: 'product', labelKey: 'sidebar.productRoadmap' },
  { path: '/rdprojects', moduleId: 'rdproject', labelKey: 'sidebar.rdProjects' },
  { path: '/qa', moduleId: 'qa', labelKey: 'sidebar.qa' },
  { path: '/technical-center', moduleId: 'technical-center', labelKey: 'sidebar.technicalCenter' },
  { path: '/skill-marketplace', moduleId: 'skill-marketplace', labelKey: 'sidebar.skillMarketplace' },
  { path: '/agenticorchestrator', moduleId: 'agenticorchestrator', labelKey: 'sidebar.dsphere' },
  { path: '/dsphere', moduleId: 'agenticorchestrator', labelKey: 'sidebar.dsphere' },
  { path: '/tickets', moduleId: 'tickets', labelKey: 'sidebar.tickets' },
  { path: '/knowledge', moduleId: 'knowledge', labelKey: 'sidebar.knowledge' },
  { path: '/email', moduleId: 'email', labelKey: 'sidebar.email' },

  { path: '/recruitment', moduleId: 'recruitment', labelKey: 'sidebar.recruitment' },
  { path: '/hr', moduleId: 'hr', labelKey: 'sidebar.hrManagement' },
  { path: '/expense', moduleId: 'expense', labelKey: 'sidebar.expense' },
  { path: '/members', moduleId: 'members', labelKey: 'sidebar.members' },
];

/** Resolve moduleId from pathname (longest prefix match). Used by error reporting. */
export function getModuleIdFromPathname(pathname: string): string | undefined {
  const sorted = [...FIRST_LEVEL_MENU_MODULES].sort((a, b) => b.path.length - a.path.length);
  const found = sorted.find((m) => pathname.startsWith(m.path));
  return found?.moduleId;
}
