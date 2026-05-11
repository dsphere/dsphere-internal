/**
 * HRM employee directory: granular API_HR_EMPLOYEES_IMPORT / API_HR_EMPLOYEES_EXPORT (see document-prd/modules/access-control/api.md).
 * - Admin: full API catalog with extras + UI admin route keys (parity with merge_admin_role_api_catalog).
 * - Any role that already has API_HR_EDIT: merge the two IO keys so existing HR editors keep import/export.
 * Does not add these keys to LoggedInUser (not a universal baseline).
 *
 * Uses only `generateFullApiPermissionCatalog` + `mergePermissionSets` + `UI_ADMIN_ROUTE_KEYS` from
 * config (same as 20260321170000_merge_admin_role_api_catalog). HRM IO keys are inlined so this migration
 * does not depend on helpers added later in permissions.js (avoids "is not a function" on old images).
 */

const API_HR_EMPLOYEES_IO_KEYS = ['API_HR_EMPLOYEES_IMPORT', 'API_HR_EMPLOYEES_EXPORT'];

export const up = async function (knex) {
  const { mergePermissionSets, generateFullApiPermissionCatalog, UI_ADMIN_ROUTE_KEYS } = await import(
    '../config/permissions.js'
  );

  const parsePerms = (raw) => {
    let perms = raw;
    try {
      perms = typeof perms === 'string' ? JSON.parse(perms) : (perms || []);
    } catch {
      perms = [];
    }
    return Array.isArray(perms) ? perms.map((x) => String(x)) : [];
  };

  const admin = await knex('roles').where({ name: 'Admin' }).first();
  if (admin) {
    const perms = parsePerms(admin.permissions);
    const add = mergePermissionSets(
      generateFullApiPermissionCatalog(),
      API_HR_EMPLOYEES_IO_KEYS,
      UI_ADMIN_ROUTE_KEYS
    );
    const merged = mergePermissionSets(perms, add);
    await knex('roles').where({ name: 'Admin' }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  }

  const roles = await knex('roles').select('id', 'permissions');
  for (const row of roles) {
    const perms = parsePerms(row.permissions);
    if (!perms.includes('API_HR_EDIT')) continue;
    const merged = mergePermissionSets(perms, API_HR_EMPLOYEES_IO_KEYS);
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  }
};

export const down = async function () {
  // Intentional no-op: cannot safely strip merged keys without a snapshot.
};
