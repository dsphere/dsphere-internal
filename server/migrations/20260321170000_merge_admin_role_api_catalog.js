/**
 * Merge full API_* catalog + UI admin route keys into Admin role (see document-prd/modules/access-control/api.md).
 * Irreversible down (no snapshot of prior JSON).
 */

export const up = async function (knex) {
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

export const down = async function () {
  // Intentional no-op: cannot safely strip merged keys without a snapshot.
};
