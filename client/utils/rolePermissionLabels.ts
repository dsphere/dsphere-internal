/**
 * Locale keys for permission catalog (Role Permissions page). Falls back to server-provided labels.
 */

export function tApiModuleLabel(t: (key: string) => string, module: string, catalogLabel: string): string {
  const k = `role.permission.api.module.${module}`;
  const v = t(k);
  return v !== k ? v : catalogLabel;
}

export function tUiPermissionLabel(t: (key: string) => string, permissionKey: string): string {
  const k = `role.permission.ui.${permissionKey}`;
  const v = t(k);
  return v !== k ? v : permissionKey.replace(/^UI_/, '').replace(/^NAV_/, '').replace(/_/g, ' ');
}

/** Short explanation for UI_* keys; falls back to catalog (English) from the server. */
export function tUiPermissionDescription(
  t: (key: string) => string,
  permissionKey: string,
  catalogDescription: string,
): string {
  const k = `role.permission.ui.desc.${permissionKey}`;
  const v = t(k);
  return v !== k ? v : catalogDescription;
}

export function tPageActionLabel(t: (key: string) => string, permissionKey: string, catalogLabel: string): string {
  const k = `role.permission.page.${permissionKey}`;
  const v = t(k);
  return v !== k ? v : catalogLabel;
}

export function tPageActionDescription(
  t: (key: string) => string,
  permissionKey: string,
  catalogDescription: string,
): string {
  const k = `role.permission.page.desc.${permissionKey}`;
  const v = t(k);
  return v !== k ? v : catalogDescription;
}
