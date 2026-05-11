import type { PlanNavGateState } from '../contexts/PlanNavAccessContext';
import type { RolePermissionCatalog } from '../types';
import { getPrimaryUiNavKeyForApiModule } from './rolePermissionApiPrimaryUiNav';
import { getPrimaryUiNavKeyForPageActionModule } from './rolePermissionPageActionUiNav';

/**
 * Shell layout keys that only make sense when the tenant plan includes the paired main nav module.
 */
const SHELL_TO_PRIMARY_NAV: Record<string, string> = {
  UI_SHELL_PAGE_APPROVAL_CENTER: 'UI_NAV_APPROVAL_CENTER',
  UI_SHELL_SECTION_TASKS_DRAWER: 'UI_NAV_TASKS',
};

function isNavIncludedInPlan(navKey: string, gate: PlanNavGateState): boolean {
  return gate.planNavAccess[navKey] === true;
}

/**
 * When `planNavRestricted` is false or plan nav is not ready yet, returns `catalog` unchanged.
 * Otherwise keeps only main-nav rows allowed by {@link PlanNavGateState.planNavAccess}, shell rows
 * tied to an allowed nav module, page-action modules for allowed nav, and API modules mapped to allowed nav
 * (unmapped API modules are always kept).
 */
export function filterRolePermissionCatalogByPlan(
  catalog: RolePermissionCatalog,
  gate: PlanNavGateState,
): RolePermissionCatalog {
  if (!gate.planNavReady || !gate.planNavRestricted) {
    return catalog;
  }

  const uiItems = catalog.uiItems.filter((u) => {
    if (u.group === 'nav') {
      return isNavIncludedInPlan(u.key, gate);
    }
    if (u.group === 'shell') {
      const primary = SHELL_TO_PRIMARY_NAV[u.key];
      if (!primary) return true;
      return isNavIncludedInPlan(primary, gate);
    }
    return true;
  });

  const allowedNavKeys = new Set(uiItems.filter((u) => u.group === 'nav').map((u) => u.key));

  const pageActionsByModule = (catalog.pageActionsByModule ?? []).filter((mod) => {
    const pk = getPrimaryUiNavKeyForPageActionModule(mod.module);
    return pk != null && pk !== '' && allowedNavKeys.has(pk);
  });

  const apiByModule = catalog.apiByModule.filter((row) => {
    const pk = getPrimaryUiNavKeyForApiModule(row.module);
    if (pk == null || pk === '') return true;
    return allowedNavKeys.has(pk);
  });

  return {
    ...catalog,
    uiItems,
    pageActionsByModule: pageActionsByModule.length > 0 ? pageActionsByModule : undefined,
    apiByModule,
  };
}
