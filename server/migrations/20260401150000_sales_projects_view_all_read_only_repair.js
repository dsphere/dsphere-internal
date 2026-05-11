/**
 * Repair: `20260401143000` initially merged `PAGE_SALES_PROJECTS_VIEW_ALL` onto API_PROJECTS_READ
 * roles, which made every reader see all projects. Remove that key from READ-only roles so list
 * access matches membership unless the role has API_PROJECTS_EDIT or an explicit reassignment later.
 */

export const up = async function (knex) {
  const { PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS, buildApiPermissionKey } = await import('../config/permissions.js');
  const API_PROJECTS_READ = buildApiPermissionKey('PROJECTS', 'READ');
  const API_PROJECTS_EDIT = buildApiPermissionKey('PROJECTS', 'EDIT');
  const remove = new Set(PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS.map((k) => String(k)));

  const parsePerms = (raw) => {
    let perms = raw;
    try {
      perms = typeof perms === 'string' ? JSON.parse(perms) : (perms || []);
    } catch {
      perms = [];
    }
    return Array.isArray(perms) ? perms.map((x) => String(x)) : [];
  };

  const roles = await knex('roles').select('id', 'permissions');
  for (const row of roles) {
    const perms = parsePerms(row.permissions);
    const readOnly = perms.includes(API_PROJECTS_READ) && !perms.includes(API_PROJECTS_EDIT);
    if (!readOnly) continue;
    const next = perms.filter((p) => !remove.has(p));
    if (next.length === perms.length) continue;
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify(next),
      updated_at: knex.fn.now(),
    });
  }
};

export const down = async function (knex) {
  const {
    mergePermissionSets,
    PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS,
    buildApiPermissionKey,
  } = await import('../config/permissions.js');
  const API_PROJECTS_READ = buildApiPermissionKey('PROJECTS', 'READ');
  const API_PROJECTS_EDIT = buildApiPermissionKey('PROJECTS', 'EDIT');

  const parsePerms = (raw) => {
    let perms = raw;
    try {
      perms = typeof perms === 'string' ? JSON.parse(perms) : (perms || []);
    } catch {
      perms = [];
    }
    return Array.isArray(perms) ? perms.map((x) => String(x)) : [];
  };

  const roles = await knex('roles').select('id', 'permissions');
  for (const row of roles) {
    const perms = parsePerms(row.permissions);
    const readOnly = perms.includes(API_PROJECTS_READ) && !perms.includes(API_PROJECTS_EDIT);
    if (!readOnly) continue;
    const merged = mergePermissionSets(perms, PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS);
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  }
};
