import prisma from '../../utils/prisma.js';
import pool from '../../db.js';
import { validateRoleName } from '../../utils/roleNameValidation.js';
import { normalizeRoleDisplayName } from '../../utils/roleDisplayName.js';
import { clearPermissionsCache } from '../auth/permissionsResolver.js';
import {
  LOGGED_IN_USER_ROLE_NAME,
  mergePermissionSets,
  ROLES_PROTECTED_FROM_DELETE,
} from '../../config/permissions.js';
import { requireTenantId, tenantWhere } from '../../utils/tenantScope.js';

const assertRoleInTenant = async (roleId, tenantId = null) => {
  requireTenantId(tenantId, 'assertRoleInTenant');
  const rid = parseInt(String(roleId), 10);
  const { whereClause, params } = tenantWhere(tenantId);
  const [rows] = await pool.execute(
    `SELECT id FROM roles WHERE id = ? AND (${whereClause})`,
    [rid, ...params]
  );
  return rows.length > 0;
};

const normalizeJsonStringArray = (val) => {
  if (val == null) return [];
  if (Array.isArray(val)) {
    return val.map((x) => String(x ?? '').trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    try {
      const p = JSON.parse(val);
      return Array.isArray(p) ? normalizeJsonStringArray(p) : [];
    } catch {
      return [];
    }
  }
  return [];
};

/** Single source of truth: `permissions` drives `page_access` (same JSON array in DB). */
function syncPageAccessWithPermissions(permissions) {
  const perms = normalizeJsonStringArray(permissions);
  return { permissions: perms, page_access: perms };
}

function mergedRolePermissionArrays(permissions, page_access) {
  return mergePermissionSets(
    normalizeJsonStringArray(permissions),
    normalizeJsonStringArray(page_access),
  );
}

/**
 * Portable snapshot: **no DB ids or timestamps** — only name + permission arrays (safe to share / re-import elsewhere).
 * @returns {Promise<{ version: number, exportedAt: string, roles: Array<{ name: string, display_name?: string | null, description: string, permissions: string[], page_access: string[] }> }>}
 */
export const exportRolesSnapshot = async (tenantId = null) => {
  let where;
  if (tenantId) {
    const { whereClause, params } = tenantWhere(tenantId);
    const [rows] = await pool.execute(`SELECT id FROM roles WHERE ${whereClause}`, params);
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) {
      return {
        version: 1,
        exportedAt: new Date().toISOString(),
        roles: [],
      };
    }
    where = { id: { in: ids } };
  }
  const roles = await prisma.roles.findMany({
    where,
    orderBy: { name: 'asc' },
    select: {
      name: true,
      display_name: true,
      description: true,
      permissions: true,
      page_access: true,
    },
  });
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    roles: roles.map((r) => {
      const merged = mergedRolePermissionArrays(r.permissions, r.page_access);
      return {
        name: r.name,
        ...(r.display_name != null && String(r.display_name).trim() !== ''
          ? { display_name: r.display_name }
          : {}),
        description: r.description ?? '',
        permissions: merged,
        page_access: merged,
      };
    }),
  };
};

/**
 * Upsert each role by `name`. Does not delete roles missing from the snapshot.
 * @param {{ version?: number, roles?: unknown[] }} payload
 */
export const importRolesSnapshot = async (payload, tenantId = null) => {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid snapshot: expected object');
  }
  const version = Number(payload.version);
  if (version !== 1) {
    throw new Error(`Invalid snapshot version: expected 1, got ${payload.version}`);
  }
  const roles = payload.roles;
  if (!Array.isArray(roles) || roles.length === 0) {
    throw new Error('Invalid snapshot: roles must be a non-empty array');
  }

  let applied = 0;
  for (const raw of roles) {
    if (!raw || typeof raw !== 'object') continue;
    // Ignore any id / timestamps if present in hand-edited JSON
    const name = validateRoleName(String(raw.name || ''));
    const description = raw.description != null ? String(raw.description).slice(0, 255) : '';
    const merged = mergedRolePermissionArrays(raw.permissions, raw.page_access);
    const hasDisplayName = Object.prototype.hasOwnProperty.call(raw, 'display_name');
    const display_name = hasDisplayName ? normalizeRoleDisplayName(raw.display_name) : undefined;

    await prisma.roles.upsert({
      where: {
        uk_roles_tenant_name: { tenant_id: tenantId, name },
      },
      create: {
        tenant_id: tenantId,
        name,
        ...(hasDisplayName ? { display_name } : {}),
        description,
        permissions: merged,
        page_access: merged,
      },
      update: {
        description,
        permissions: merged,
        page_access: merged,
        ...(hasDisplayName ? { display_name } : {}),
      },
    });
    applied += 1;
  }

  clearPermissionsCache();
  return { applied, message: 'Roles imported (upsert by name)' };
};

export const getAllRoles = async (tenantId = null) => {
  let where;
  if (tenantId) {
    const { whereClause, params } = tenantWhere(tenantId);
    const [rows] = await pool.execute(`SELECT id FROM roles WHERE ${whereClause}`, params);
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) {
      return [];
    }
    where = { id: { in: ids } };
  }
  const roles = await prisma.roles.findMany({
    where,
    orderBy: {
      name: 'asc'
    }
  });

  return roles.map((role) => {
    const merged = mergedRolePermissionArrays(role.permissions, role.page_access);
    return {
      ...role,
      permissions: merged,
      page_access: merged,
    };
  });
};

function validateRoleNameOrThrow(raw) {
  try {
    return validateRoleName(String(raw || ''));
  } catch (e) {
    const err = new Error(e?.message || 'Invalid role name');
    err.code = 'INVALID_ROLE_NAME';
    throw err;
  }
}

export const createRole = async (data, tenantId = null) => {
  const { name, description, permissions, display_name } = data;
  const trimmedName = validateRoleNameOrThrow(name);
  // Only LoggedInUser is blocked on create — it is implicit and must not be duplicated.
  if (trimmedName === LOGGED_IN_USER_ROLE_NAME) {
    const err = new Error('Cannot create role with reserved name');
    err.code = 'RESERVED_ROLE_NAME';
    throw err;
  }

  const synced = syncPageAccessWithPermissions(permissions);
  const newRole = await prisma.roles.create({
    data: {
      tenant_id: tenantId,
      name: trimmedName,
      display_name: normalizeRoleDisplayName(display_name),
      description,
      permissions: synced.permissions,
      page_access: synced.page_access,
    },
  });

  clearPermissionsCache();
  return {
    ...newRole,
    permissions: newRole.permissions || [],
    page_access: newRole.page_access || [],
  };
};

export const updateRole = async (id, data, tenantId = null) => {
  const { name, description, permissions, display_name } = data;
  const numericId = parseInt(id, 10);
  if (!(await assertRoleInTenant(numericId, tenantId))) {
    const err = new Error('Role not found');
    err.code = 'ROLE_NOT_FOUND';
    throw err;
  }
  const existing = await prisma.roles.findUnique({
    where: { id: numericId, tenant_id: requireTenantId(tenantId) },
  });
  if (!existing) {
    const err = new Error('Role not found');
    err.code = 'ROLE_NOT_FOUND';
    throw err;
  }
  const nextName = name != null ? validateRoleNameOrThrow(name) : existing.name;
  if (existing.name === LOGGED_IN_USER_ROLE_NAME && nextName !== LOGGED_IN_USER_ROLE_NAME) {
    const err = new Error('Cannot rename LoggedInUser role');
    err.code = 'LOGGED_IN_USER_RENAME_FORBIDDEN';
    throw err;
  }
  if (nextName === LOGGED_IN_USER_ROLE_NAME && existing.name !== LOGGED_IN_USER_ROLE_NAME) {
    const err = new Error('Cannot use reserved role name');
    err.code = 'RESERVED_ROLE_NAME';
    throw err;
  }

  const permSource = permissions != null ? permissions : existing.permissions;
  const synced = syncPageAccessWithPermissions(permSource);

  const updateData = {
    name: nextName,
    description,
    permissions: synced.permissions,
    page_access: synced.page_access,
  };
  if (Object.prototype.hasOwnProperty.call(data, 'display_name')) {
    updateData.display_name = normalizeRoleDisplayName(display_name);
  }

  const updatedRole = await prisma.roles.update({
    where: { id: numericId },
    data: updateData,
  });

  clearPermissionsCache();
  return {
    ...updatedRole,
    permissions: updatedRole.permissions || [],
    page_access: updatedRole.page_access || [],
  };
};

export const deleteRole = async (id, tenantId = null) => {
  const numericId = parseInt(id, 10);
  if (!(await assertRoleInTenant(numericId, tenantId))) {
    const err = new Error('Role not found');
    err.code = 'ROLE_NOT_FOUND';
    throw err;
  }
  const existing = await prisma.roles.findUnique({
    where: { id: numericId, tenant_id: requireTenantId(tenantId) },
  });
  if (!existing) {
    const err = new Error('Role not found');
    err.code = 'ROLE_NOT_FOUND';
    throw err;
  }
  if (ROLES_PROTECTED_FROM_DELETE.includes(existing.name)) {
    const err = new Error('Cannot delete protected role');
    err.code = 'PROTECTED_ROLE';
    throw err;
  }
  await prisma.roles.delete({
    where: { id: numericId },
  });
  clearPermissionsCache();
  return { message: 'Role deleted successfully' };
};
