/**
 * Contact PII: `/api/customers` unmasking now requires PAGE_CUSTOMERS_CONTACT_UNMASK (not Customers API edit alone).
 * Merge that page key onto roles that already have CUSTOMERS API edit so existing editors keep unmasked contacts.
 */

export const up = async function (knex) {
  const {
    mergePermissionSets,
    PAGE_CUSTOMERS_CONTACT_UNMASK,
    buildApiPermissionKey,
  } = await import('../config/permissions.js');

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
    if (!perms.includes(API_CUSTOMERS_EDIT)) continue;
    const merged = mergePermissionSets(perms, [PAGE_CUSTOMERS_CONTACT_UNMASK]);
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  }
};

export const down = async function (knex) {
  const { PAGE_CUSTOMERS_CONTACT_UNMASK } = await import('../config/permissions.js');
  const remove = String(PAGE_CUSTOMERS_CONTACT_UNMASK);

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
