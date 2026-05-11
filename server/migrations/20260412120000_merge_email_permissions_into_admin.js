/**
 * Ensure Admin keeps full access to the newly introduced mailbox permission keys.
 * Adds UI_NAV_EMAIL and API_EMAIL_READ/EDIT/DELETE to the Admin role.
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

  const { mergePermissionSets, buildApiPermissionKey } = await import('../config/permissions.js');
  const next = mergePermissionSets(
    perms,
    ['UI_NAV_EMAIL'],
    [
      buildApiPermissionKey('EMAIL', 'READ'),
      buildApiPermissionKey('EMAIL', 'EDIT'),
      buildApiPermissionKey('EMAIL', 'DELETE'),
    ],
  );

  await knex('roles').where({ name: 'Admin' }).update({
    permissions: JSON.stringify(next),
    page_access: JSON.stringify(next),
    updated_at: knex.fn.now(),
  });
};

export const down = async function () {
  // Intentional no-op: cannot safely strip merged keys without historical snapshot.
};
