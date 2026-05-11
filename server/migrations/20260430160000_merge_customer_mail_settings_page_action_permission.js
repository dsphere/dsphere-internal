/**
 * Merge PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE into roles that already have Customers API read/edit.
 */

export const up = async function up(knex) {
  const {
    mergePermissionSets,
    PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE,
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
    const merged = mergePermissionSets(perms, [PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE]);
    if (merged.length === perms.length) continue;
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  }
};

export const down = async function down(knex) {
  const { PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE } = await import('../config/permissions.js');
  const remove = String(PAGE_CUSTOMERS_MAIL_SETTINGS_MANAGE);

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
    const next = perms.filter((p) => p !== remove);
    if (next.length === perms.length) continue;
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify(next),
      updated_at: knex.fn.now(),
    });
  }
};
