/**
 * LoggedInUser baseline: full API catalog + legacy/UI keys for open testing (see document-prd/modules/access-control/prd.md).
 * Tighten via role UI or POST /api/roles/import/snapshot.
 *
 * SECURITY: This migration is disabled in production (NODE_ENV=production).
 * It grants full permissions which is only appropriate for development/testing.
 */

export const up = async function (knex) {
  // Skip in production for security
  if (process.env.NODE_ENV === 'production') {
    console.warn('[migration] Skipping open-testing full permissions migration in production');
    return;
  }

  const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (!row) return;
  const { buildOpenTestingFullPermissionSet } = await import('../config/permissions.js');
  const perms = buildOpenTestingFullPermissionSet();
  await knex('roles').where({ name: 'LoggedInUser' }).update({
    permissions: JSON.stringify(perms),
    updated_at: knex.fn.now(),
  });
};

export const down = async function (knex) {
  await knex('roles').where({ name: 'LoggedInUser' }).update({
    permissions: JSON.stringify([]),
    updated_at: knex.fn.now(),
  });
};
