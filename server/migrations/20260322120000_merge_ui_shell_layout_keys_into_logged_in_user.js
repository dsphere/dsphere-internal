/**
 * Append UI_SHELL_LAYOUT_KEYS to LoggedInUser.permissions (see document-prd/modules/access-control/ui-design.md).
 * Fresh installs already get them via buildOpenTestingFullPermissionSet in 20260321233000;
 * this migration updates existing DBs that ran before UI_SHELL_LAYOUT_KEYS existed.
 */

export const up = async function (knex) {
  const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (!row) return;
  const { mergePermissionSets, UI_SHELL_LAYOUT_KEYS } = await import('../config/permissions.js');
  let perms = [];
  try {
    perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions;
  } catch {
    perms = [];
  }
  if (!Array.isArray(perms)) perms = [];
  const merged = mergePermissionSets(perms, UI_SHELL_LAYOUT_KEYS);
  await knex('roles')
    .where({ name: 'LoggedInUser' })
    .update({ permissions: JSON.stringify(merged), updated_at: knex.fn.now() });
};

export const down = async function (knex) {
  const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (!row) return;
  const { UI_SHELL_LAYOUT_KEYS } = await import('../config/permissions.js');
  const drop = new Set(UI_SHELL_LAYOUT_KEYS);
  let perms = [];
  try {
    perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions;
  } catch {
    perms = [];
  }
  if (!Array.isArray(perms)) perms = [];
  const filtered = perms.filter((p) => !drop.has(String(p ?? '').trim()));
  await knex('roles')
    .where({ name: 'LoggedInUser' })
    .update({ permissions: JSON.stringify(filtered), updated_at: knex.fn.now() });
};
