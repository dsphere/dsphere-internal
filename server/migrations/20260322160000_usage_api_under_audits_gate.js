/**
 * /api/usage (except POST /events) now gates on AUDIT, not SETTINGS.
 * Roles that show Usage Statistics (UI_NAV_USAGE) need API_AUDIT_READ/EDIT for the same flows as before.
 */

export const up = async function (knex) {
  const rows = await knex('roles').select('id', 'permissions');
  for (const row of rows) {
    let perms = row.permissions;
    try {
      perms = typeof perms === 'string' ? JSON.parse(perms) : (perms || []);
    } catch {
      continue;
    }
    if (!Array.isArray(perms)) continue;
    const list = perms.map((p) => String(p));
    if (!list.includes('UI_NAV_USAGE')) continue;
    const set = new Set(list);
    let changed = false;
    if (!set.has('API_AUDIT_READ')) {
      set.add('API_AUDIT_READ');
      changed = true;
    }
    if (!set.has('API_AUDIT_EDIT')) {
      set.add('API_AUDIT_EDIT');
      changed = true;
    }
    if (!changed) continue;
    await knex('roles').where({ id: row.id }).update({
      permissions: JSON.stringify([...set]),
      updated_at: knex.fn.now(),
    });
  }
};

export const down = async function () {
  // No safe rollback without a snapshot of prior role JSON.
};
