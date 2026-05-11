/**
 * Remove built-in `Employee` role: merge its permissions into `LoggedInUser`, strip its id from
 * `users.role_ids`, update legacy `users.role` string (if column exists), then delete the role row.
 */

import {
  LOGGED_IN_USER_ROLE_NAME,
  mergePermissionSets,
} from '../config/permissions.js';

const EMPLOYEE_ROLE = 'Employee';

const parsePermArray = (value) => {
  try {
    const p = typeof value === 'string' ? JSON.parse(value) : (value || []);
    return Array.isArray(p) ? p.map((x) => String(x ?? '').trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
};

export const up = async function (knex) {
  const liuRow = await knex('roles').where({ name: LOGGED_IN_USER_ROLE_NAME }).first();
  if (!liuRow) {
    throw new Error('remove_employee_role: LoggedInUser role row is required');
  }

  const employeeRow = await knex('roles').where({ name: EMPLOYEE_ROLE }).first();
  const liuPerms = parsePermArray(liuRow.permissions);
  const liuPage = parsePermArray(liuRow.page_access);
  const empPerms = employeeRow ? parsePermArray(employeeRow.permissions) : [];
  const empPage = employeeRow ? parsePermArray(employeeRow.page_access) : [];
  const merged = mergePermissionSets(liuPerms, liuPage, empPerms, empPage);

  await knex('roles')
    .where({ name: LOGGED_IN_USER_ROLE_NAME })
    .update({
      permissions: JSON.stringify(merged),
      page_access: JSON.stringify(merged),
      updated_at: knex.fn.now(),
    });

  if (!employeeRow) {
    return;
  }

  const empId = Number(employeeRow.id);
  const users = await knex('users').select('id', 'role_ids');
  for (const u of users) {
    let ids = [];
    try {
      const raw = u.role_ids;
      if (raw == null) {
        ids = [];
      } else if (typeof raw === 'string') {
        const p = JSON.parse(raw);
        ids = Array.isArray(p) ? p.map((x) => Number(x)).filter((n) => Number.isFinite(n)) : [];
      } else if (Array.isArray(raw)) {
        ids = raw.map((x) => Number(x)).filter((n) => Number.isFinite(n));
      }
    } catch {
      ids = [];
    }
    const filtered = ids.filter((id) => Number(id) !== empId);
    if (filtered.length !== ids.length) {
      await knex('users').where({ id: u.id }).update({
        role_ids: JSON.stringify(filtered),
      });
    }
  }

  const hasRoleCol = await knex.schema.hasColumn('users', 'role');
  if (hasRoleCol) {
    await knex('users').where({ role: EMPLOYEE_ROLE }).update({
      role: LOGGED_IN_USER_ROLE_NAME,
    });
  }

  const hasLegacyRoleId = await knex.schema.hasColumn('users', 'role_id');
  if (hasLegacyRoleId) {
    await knex('users').where({ role_id: empId }).update({ role_id: null });
  }

  await knex('roles').where({ id: empId }).del();
};

export const down = async function (knex) {
  await knex('roles').insert({
    name: EMPLOYEE_ROLE,
    description: 'Re-created by migration rollback; permissions empty — reconfigure manually.',
    permissions: JSON.stringify([]),
    page_access: JSON.stringify([]),
    created_at: knex.fn.now(),
    updated_at: knex.fn.now(),
  });
};
