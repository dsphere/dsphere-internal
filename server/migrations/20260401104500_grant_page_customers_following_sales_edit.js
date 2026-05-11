/**
 * Customer module: granular page action for editing Following Sales on customers.
 * Grant `PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT` to every role that already has `API_CUSTOMERS_EDIT`
 * so behavior matches the previous gate (Customers API edit only).
 */

export const up = async function (knex) {
  const { PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT, buildApiPermissionKey } = await import('../config/permissions.js');
  const API_CUSTOMERS_EDIT = buildApiPermissionKey('CUSTOMERS', 'EDIT');
  const KEY = PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT;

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
    if (!perms.includes(API_CUSTOMERS_EDIT)) continue;
    if (perms.includes(KEY)) continue;
    await knex('roles')
      .where({ id: row.id })
      .update({ permissions: JSON.stringify([...perms, KEY]), updated_at: knex.fn.now() });
  }
};

export const down = async function (knex) {
  const { PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT } = await import('../config/permissions.js');
  const KEY = PAGE_CUSTOMERS_FOLLOWING_SALES_EDIT;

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
    if (!perms.includes(KEY)) continue;
    const next = perms.filter((p) => p !== KEY);
    await knex('roles')
      .where({ id: row.id })
      .update({ permissions: JSON.stringify(next), updated_at: knex.fn.now() });
  }
};
