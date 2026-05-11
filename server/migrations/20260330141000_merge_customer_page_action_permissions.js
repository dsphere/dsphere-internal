/**
 * Customer module: page-scoped action keys (tabs, PII, delete splits, list scope).
 * Roles that already have CUSTOMERS API read or edit keep full customer page behavior by merging all PAGE_CUSTOMERS_* keys.
 * Down migration removes those keys from every role (no snapshot of prior state).
 */

export const up = async function (knex) {
  const {
    mergePermissionSets,
    PAGE_CUSTOMERS_PAGE_ACTION_KEYS,
    buildApiPermissionKey,
  } = await import('../config/permissions.js');

  const API_CUSTOMERS_READ = buildApiPermissionKey('CUSTOMERS', 'READ');
  const API_CUSTOMERS_EDIT = buildApiPermissionKey('CUSTOMERS', 'EDIT');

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
    const hasCustomersBase = perms.includes(API_CUSTOMERS_READ) || perms.includes(API_CUSTOMERS_EDIT);
    if (!hasCustomersBase) continue;
    const merged = mergePermissionSets(perms, PAGE_CUSTOMERS_PAGE_ACTION_KEYS);
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  }
};

export const down = async function (knex) {
  const { PAGE_CUSTOMERS_PAGE_ACTION_KEYS } = await import('../config/permissions.js');
  const remove = new Set(PAGE_CUSTOMERS_PAGE_ACTION_KEYS.map((k) => String(k)));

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
