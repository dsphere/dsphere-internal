/**
 * Add API_SKILL_MARKETPLACE_* to Admin role; baseline READ for LoggedInUser (see document-prd/modules/access-control/api.md).
 * Browse/install endpoints require READ; catalog upload/edit/delete require EDIT+DELETE.
 */

export const up = async function (knex) {
  const mergeAdmin = async () => {
    const row = await knex('roles').where({ name: 'Admin' }).first();
    if (!row) return;
    let perms = row.permissions;
    try {
      perms = typeof perms === 'string' ? JSON.parse(perms) : (perms || []);
    } catch {
      perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const { generateFullApiPermissionCatalog, UI_ADMIN_ROUTE_KEYS } = await import('../config/permissions.js');
    const add = [...generateFullApiPermissionCatalog(), ...UI_ADMIN_ROUTE_KEYS];
    const merged = [...new Set([...perms.map((x) => String(x)), ...add])];
    await knex('roles').where({ name: 'Admin' }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  };

  const appendLoggedInRead = async () => {
    const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
    if (!row) return;
    let perms = row.permissions;
    try {
      perms = typeof perms === 'string' ? JSON.parse(perms) : (perms || []);
    } catch {
      perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const key = 'API_SKILL_MARKETPLACE_READ';
    if (perms.includes(key)) return;
    const merged = [...perms, key];
    await knex('roles').where({ name: 'LoggedInUser' }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  };

  await mergeAdmin();
  await appendLoggedInRead();
};

export const down = async function () {
  // Intentional no-op: cannot safely strip merged keys without a snapshot.
};
