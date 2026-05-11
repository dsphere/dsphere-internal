/**
 * All keys in `UI_NAV_MODULE_KEYS` were merged into LoggedInUser, so every authenticated user had
 * every product nav UI permission and assigned roles could not remove page access (union baseline).
 * Strip the full catalog from LoggedInUser and merge it onto Admin + Employee so admins keep full
 * UI and default staff (Employee role) keeps the previous “open” nav unless you edit that role.
 */

export const up = async function (knex) {
  const { mergePermissionSets, UI_NAV_MODULE_KEYS } = await import('../config/permissions.js');
  const navKeys = [...UI_NAV_MODULE_KEYS];
  const navSet = new Set(navKeys);

  const stripLoggedInUser = async () => {
    const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
    if (!row) return;
    let perms = [];
    try {
      perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
    } catch {
      perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const next = perms.filter((p) => !navSet.has(String(p)));
    await knex('roles').where({ name: 'LoggedInUser' }).update({
      permissions: JSON.stringify(next),
      updated_at: knex.fn.now(),
    });
  };

  const mergeRoleByName = async (name) => {
    const row = await knex('roles').where({ name }).first();
    if (!row) return;
    let perms = [];
    try {
      perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
    } catch {
      perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const merged = mergePermissionSets(perms, navKeys);
    await knex('roles').where({ name }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  };

  await stripLoggedInUser();
  await mergeRoleByName('Admin');
  await mergeRoleByName('Employee');
};

export const down = async function (knex) {
  const { mergePermissionSets, UI_NAV_MODULE_KEYS } = await import('../config/permissions.js');
  const navKeys = [...UI_NAV_MODULE_KEYS];
  const navSet = new Set(navKeys);

  const li = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (li) {
    let perms = [];
    try {
      perms = typeof li.permissions === 'string' ? JSON.parse(li.permissions) : li.permissions || [];
    } catch {
      perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const merged = mergePermissionSets(perms, navKeys);
    await knex('roles').where({ name: 'LoggedInUser' }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  }

  const stripRoleByName = async (name) => {
    const row = await knex('roles').where({ name }).first();
    if (!row) return;
    let perms = [];
    try {
      perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
    } catch {
      perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const next = perms.filter((p) => !navSet.has(String(p)));
    await knex('roles').where({ name }).update({
      permissions: JSON.stringify(next),
      updated_at: knex.fn.now(),
    });
  };

  await stripRoleByName('Admin');
  await stripRoleByName('Employee');
};
