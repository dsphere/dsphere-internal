/**
 * Append UI_NAV_AGENCIES to LoggedInUser (split from combined customer module visibility).
 */

export const up = async function (knex) {
  const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (!row) return;
  const { mergePermissionSets } = await import('../config/permissions.js');
  const add = ['UI_NAV_AGENCIES'];
  let perms = [];
  try {
    perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
  } catch {
    perms = [];
  }
  if (!Array.isArray(perms)) perms = [];
  const merged = mergePermissionSets(perms, add);
  await knex('roles')
    .where({ name: 'LoggedInUser' })
    .update({ permissions: JSON.stringify(merged), updated_at: knex.fn.now() });
};

export const down = async function (knex) {
  const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (!row) return;
  let perms = [];
  try {
    perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
  } catch {
    perms = [];
  }
  if (!Array.isArray(perms)) perms = [];
  const next = perms.filter((p) => String(p) !== 'UI_NAV_AGENCIES');
  await knex('roles')
    .where({ name: 'LoggedInUser' })
    .update({ permissions: JSON.stringify(next), updated_at: knex.fn.now() });
};
