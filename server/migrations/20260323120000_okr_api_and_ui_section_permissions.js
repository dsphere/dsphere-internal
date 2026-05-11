/**
 * OKR as its own API gate module (`API_OKR_*`) and granular UI section keys (`UI_OKR_PAGE_*`).
 * Merge into LoggedInUser so existing open-testing baselines gain OKR API + section toggles.
 * Keys are inlined so later refactors of `permissions.js` do not break replay of this migration.
 */

const UI_OKR_PAGE_KEYS = [
  'UI_OKR_PAGE_COMPANY',
  'UI_OKR_PAGE_TEAM',
  'UI_OKR_PAGE_MEMBER',
  'UI_OKR_PAGE_DASHBOARD',
];

export const up = async function (knex) {
  const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (!row) return;
  const { mergePermissionSets, buildApiPermissionKey, API_GATE_VERBS } = await import('../config/permissions.js');
  let perms = [];
  try {
    perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
  } catch {
    perms = [];
  }
  if (!Array.isArray(perms)) perms = [];
  const okrApiKeys = API_GATE_VERBS.map((v) => buildApiPermissionKey('OKR', v));
  const merged = mergePermissionSets(perms, [...UI_OKR_PAGE_KEYS], okrApiKeys);
  await knex('roles')
    .where({ name: 'LoggedInUser' })
    .update({ permissions: JSON.stringify(merged), updated_at: knex.fn.now() });
};

export const down = async function (knex) {
  const row = await knex('roles').where({ name: 'LoggedInUser' }).first();
  if (!row) return;
  const { buildApiPermissionKey, API_GATE_VERBS } = await import('../config/permissions.js');
  let perms = [];
  try {
    perms = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions || [];
  } catch {
    perms = [];
  }
  if (!Array.isArray(perms)) perms = [];
  const drop = new Set([
    ...UI_OKR_PAGE_KEYS,
    ...API_GATE_VERBS.map((v) => buildApiPermissionKey('OKR', v)),
  ]);
  const next = perms.filter((p) => !drop.has(String(p)));
  await knex('roles')
    .where({ name: 'LoggedInUser' })
    .update({ permissions: JSON.stringify(next), updated_at: knex.fn.now() });
};
