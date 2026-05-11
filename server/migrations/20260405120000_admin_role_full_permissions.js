/**
 * Grant the Admin role the complete permission set: all API gates, UI nav pages,
 * shell/layout keys, legacy page keys, and every page-action key (including tab
 * visibility permissions added in recent iterations).
 */

export const up = async function (knex) {
  const row = await knex('roles').where({ name: 'Admin' }).first();
  if (!row) return;

  let perms = [];
  try {
    perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : (row.permissions || []);
  } catch {
    perms = [];
  }
  if (!Array.isArray(perms)) perms = [];

  const { buildAdminFullPermissionSet, mergePermissionSets } = await import('../config/permissions.js');
  const fullSet = buildAdminFullPermissionSet();
  const merged = mergePermissionSets(perms, fullSet);

  await knex('roles').where({ name: 'Admin' }).update({
    permissions: JSON.stringify(merged),
    page_access: JSON.stringify(merged),
    updated_at: knex.fn.now(),
  });
};

export const down = async function () {
  // Intentional no-op: cannot safely strip merged keys without a snapshot.
};
