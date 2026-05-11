/**
 * Technical Center, Skill Marketplace, and Members UI were merged into LoggedInUser with all other
 * UI_NAV_* keys, so every user had them and role UI settings had no effect. Strip them from
 * LoggedInUser and merge onto Admin so full admins keep access; other roles get these keys only when assigned.
 */

/** Inline set so this migration stays stable if `permissions.js` baseline logic changes later. */
const STRIP_FROM_LOGGED_IN_USER = new Set([
  'UI_NAV_TECHNICAL_CENTER',
  'UI_NAV_SKILL_MARKETPLACE',
  'UI_NAV_MEMBERS',
]);

export const up = async function (knex) {
  const { mergePermissionSets } = await import('../config/permissions.js');
  const strip = STRIP_FROM_LOGGED_IN_USER;
  const stripList = [...strip];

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
    const next = perms.filter((p) => !strip.has(String(p)));
    await knex('roles').where({ name: 'LoggedInUser' }).update({
      permissions: JSON.stringify(next),
      updated_at: knex.fn.now(),
    });
  };

  const mergeAdmin = async () => {
    const row = await knex('roles').where({ name: 'Admin' }).first();
    if (!row) return;
    let perms = [];
    try {
      perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
    } catch {
      perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const merged = mergePermissionSets(perms, stripList);
    await knex('roles').where({ name: 'Admin' }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  };

  await stripLoggedInUser();
  await mergeAdmin();
};

export const down = async function (knex) {
  const { mergePermissionSets } = await import('../config/permissions.js');
  const add = [...STRIP_FROM_LOGGED_IN_USER];

  const li = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (li) {
    let perms = [];
    try {
      perms = typeof li.permissions === 'string' ? JSON.parse(li.permissions) : li.permissions || [];
    } catch {
      perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const merged = mergePermissionSets(perms, add);
    await knex('roles').where({ name: 'LoggedInUser' }).update({
      permissions: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });
  }

  const adm = await knex('roles').where({ name: 'Admin' }).first();
  if (adm) {
    let perms = [];
    try {
      perms = typeof adm.permissions === 'string' ? JSON.parse(adm.permissions) : adm.permissions || [];
    } catch {
      perms = [];
    }
    if (!Array.isArray(perms)) perms = [];
    const drop = new Set(add);
    const next = perms.filter((p) => !drop.has(String(p)));
    await knex('roles').where({ name: 'Admin' }).update({
      permissions: JSON.stringify(next),
      updated_at: knex.fn.now(),
    });
  }
};
