/**
 * Sales Projects: merge `PAGE_SALES_PROJECTS_VIEW_ALL` onto roles that have **Projects API edit**
 * so power users keep full-list UX. READ-only roles stay membership-scoped (see `hasSalesProjectsFullScopeAccess`).
 */

export const up = async function (knex) {
  const {
    mergePermissionSets,
    PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS,
    buildApiPermissionKey,
  } = await import('../config/permissions.js');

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
    if (!perms.includes(API_PROJECTS_EDIT)) continue;
    const merged = mergePermissionSets(perms, PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS);
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  }
};

export const down = async function (knex) {
  const { PAGE_SALES_PROJECTS_PAGE_ACTION_KEYS } = await import('../config/permissions.js');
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
    const next = perms.filter((p) => !remove.has(p));
    if (next.length === perms.length) continue;
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify(next),
      updated_at: knex.fn.now(),
    });
  }
};
