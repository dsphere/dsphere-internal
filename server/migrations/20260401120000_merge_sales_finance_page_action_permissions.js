/**
 * Sales & Finance: page actions for quotes toolbar (Price rules, Features).
 * Roles that already have QUOTES API read or edit keep current UX by merging both PAGE_SALES_FINANCE_* keys.
 */

export const up = async function (knex) {
  const {
    mergePermissionSets,
    PAGE_SALES_FINANCE_PAGE_ACTION_KEYS,
    buildApiPermissionKey,
  } = await import('../config/permissions.js');

  const API_QUOTES_READ = buildApiPermissionKey('QUOTES', 'READ');
  const API_QUOTES_EDIT = buildApiPermissionKey('QUOTES', 'EDIT');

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
    const hasQuotesBase = perms.includes(API_QUOTES_READ) || perms.includes(API_QUOTES_EDIT);
    if (!hasQuotesBase) continue;
    const merged = mergePermissionSets(perms, PAGE_SALES_FINANCE_PAGE_ACTION_KEYS);
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  }
};

export const down = async function (knex) {
  const { PAGE_SALES_FINANCE_PAGE_ACTION_KEYS } = await import('../config/permissions.js');
  const remove = new Set(PAGE_SALES_FINANCE_PAGE_ACTION_KEYS.map((k) => String(k)));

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
