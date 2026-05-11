/**
 * Append UI_NAV_MODULE_KEYS to LoggedInUser.permissions (see document-prd/modules/access-control/ui-design.md — product nav UI parity).
 * Existing DBs that ran open-testing migration before UI_NAV_* existed get the new keys merged in.
 */

export const up = async function (knex) {
  const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (!row) return;
  const { mergePermissionSets, UI_NAV_MODULE_KEYS } = await import('../config/permissions.js');
  let perms = [];
  try {
    perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
  } catch {
    perms = [];
  }
  if (!Array.isArray(perms)) perms = [];
  const merged = mergePermissionSets(perms, [...UI_NAV_MODULE_KEYS]);
  await knex('roles')
    .where({ name: 'LoggedInUser' })
    .update({ permissions: JSON.stringify(merged), updated_at: knex.fn.now() });
};

export const down = async function (knex) {
  const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (!row) return;
  const { UI_NAV_MODULE_KEYS } = await import('../config/permissions.js');
  let perms = [];
  try {
    perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
  } catch {
    perms = [];
  }
  if (!Array.isArray(perms)) perms = [];
  const drop = new Set(UI_NAV_MODULE_KEYS);
  const next = perms.filter((p) => !drop.has(String(p)));
  await knex('roles')
    .where({ name: 'LoggedInUser' })
    .update({ permissions: JSON.stringify(next), updated_at: knex.fn.now() });
};
