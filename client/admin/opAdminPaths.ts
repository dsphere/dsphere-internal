const TENANT_TAB_ALLOW = new Set<string>(['details', 'members']);

/**
 * Parse `/admin/tenant/{tenantId}/{tab}` from a pathname.
 * Defaults tab to `details` when the segment is missing.
 */
export function parseAdminTenantPath(pathname: string): { tenantId: string; tab: 'details' | 'members' } | null {
  const p = String(pathname || '').replace(/\/$/, '') || '/';
  const m = p.match(/\/admin\/tenant\/([^/]+)(?:\/([^/]+))?$/);
  if (!m) return null;
  const tenantId = decodeURIComponent(m[1] || '');
  if (!tenantId) return null;
  const tabRaw = (m[2] || 'details').toLowerCase();
  const tab: 'details' | 'members' = tabRaw === 'members' && TENANT_TAB_ALLOW.has(tabRaw) ? 'members' : 'details';
  return { tenantId, tab };
}

export function adminTenantPath(tenantId: string, tab: 'details' | 'members') {
  return `/admin/tenant/${encodeURIComponent(tenantId)}/${tab}`;
}
