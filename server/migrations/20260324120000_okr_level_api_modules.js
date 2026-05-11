/**
 * Replace singular `API_OKR_*` + `UI_OKR_PAGE_*` with three level-scoped OKR API modules
 * (`OKR_COMPANY`, `OKR_TEAM`, `OKR_MEMBER`). OKR UI is a single nav key (`UI_NAV_OKR`) only.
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
  const drop = new Set([
    ...UI_OKR_PAGE_KEYS,
    ...API_GATE_VERBS.map((v) => buildApiPermissionKey('OKR', v)),
  ]);
  const stripped = perms.filter((p) => !drop.has(String(p)));
  const levelModules = ['OKR_COMPANY', 'OKR_TEAM', 'OKR_MEMBER'];
  const newApiKeys = levelModules.flatMap((m) => API_GATE_VERBS.map((v) => buildApiPermissionKey(m, v)));
  const merged = mergePermissionSets(stripped, newApiKeys);
  await knex('roles')
    .where({ name: 'LoggedInUser' })
    .update({ permissions: JSON.stringify(merged), updated_at: knex.fn.now() });
};

export const down = async function (knex) {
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
  const levelModules = ['OKR_COMPANY', 'OKR_TEAM', 'OKR_MEMBER'];
  const dropNew = new Set(levelModules.flatMap((m) => API_GATE_VERBS.map((v) => buildApiPermissionKey(m, v))));
  const stripped = perms.filter((p) => !dropNew.has(String(p)));
  const okrLegacy = API_GATE_VERBS.map((v) => buildApiPermissionKey('OKR', v));
  const merged = mergePermissionSets(stripped, [...UI_OKR_PAGE_KEYS], okrLegacy);
  await knex('roles')
    .where({ name: 'LoggedInUser' })
    .update({ permissions: JSON.stringify(merged), updated_at: knex.fn.now() });
};
