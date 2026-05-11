import prisma from '../../utils/prisma.js';
import pool from '../../db.js';
import { checkMemberLimit } from '../billing/billing.service.js';
import { requireTenantId, tenantWhere, withTenantId } from '../../utils/tenantScope.js';
import {
  LOGGED_IN_USER_ROLE_NAME,
  normalizePermissionKey,
  resolveRolesForUser,
} from '../../config/permissions.js';
import { notifyNewMember } from './member.notifications.js';
import { logAction } from '../../auditService.js';
import { invalidatePermissionsCacheForUser } from '../auth/permissionsResolver.js';
import { recalculatePendingAdvanceApprovalsForApplicant } from '../finance_employee_loans/employeeLoan.service.js';
import { validateRoleName } from '../../utils/roleNameValidation.js';

const toNullableString = (value) => {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text.length > 0 ? text : null;
};

const toNullableInt = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : null;
};

const toNullableDateTime = (value) => {
  const text = toNullableString(value);
  if (!text || text === '-') return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const parsed = new Date(`${text}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString();
  }

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
};

const escapeSqlIdentifier = (identifier) => `\`${String(identifier).replace(/`/g, '``')}\``;

const clearUserForeignKeyReferences = async (tx, userId) => {
  const foreignKeys = await tx.$queryRawUnsafe(`
    SELECT
      kcu.TABLE_NAME AS table_name,
      kcu.COLUMN_NAME AS column_name,
      cols.IS_NULLABLE AS is_nullable
    FROM information_schema.KEY_COLUMN_USAGE kcu
    INNER JOIN information_schema.COLUMNS cols
      ON cols.TABLE_SCHEMA = kcu.TABLE_SCHEMA
      AND cols.TABLE_NAME = kcu.TABLE_NAME
      AND cols.COLUMN_NAME = kcu.COLUMN_NAME
    WHERE kcu.TABLE_SCHEMA = DATABASE()
      AND kcu.REFERENCED_TABLE_NAME = 'users'
      AND kcu.REFERENCED_COLUMN_NAME = 'id'
  `);

  const requiredReferenceCounts = [];
  for (const fk of foreignKeys) {
    const tableName = fk.table_name;
    const columnName = fk.column_name;
    const isNullable = String(fk.is_nullable || '').toUpperCase() === 'YES';

    if (isNullable) {
      await tx.$executeRawUnsafe(
        `UPDATE ${escapeSqlIdentifier(tableName)} SET ${escapeSqlIdentifier(columnName)} = NULL WHERE ${escapeSqlIdentifier(columnName)} = ?`,
        userId
      );
      continue;
    }

    const countRows = await tx.$queryRawUnsafe(
      `SELECT COUNT(*) AS ref_count FROM ${escapeSqlIdentifier(tableName)} WHERE ${escapeSqlIdentifier(columnName)} = ?`,
      userId
    );
    const count = Number(countRows?.[0]?.ref_count || 0);
    if (count > 0) {
      requiredReferenceCounts.push(`${tableName}.${columnName} (${count})`);
    }
  }

  if (requiredReferenceCounts.length > 0) {
    throw new Error(
      `Cannot delete member because required references still exist: ${requiredReferenceCounts.join(', ')}`
    );
  }
};

const verifyActionCodeForEmail = async (email, code) => {
  if (!email || !code) return false;

  const loginCode = await prisma.login_codes.findFirst({
    where: {
      email,
      code,
      expires_at: {
        gt: new Date()
      }
    }
  });

  if (!loginCode) return false;

  await prisma.login_codes.deleteMany({
    where: { email }
  });

  return true;
};

const usersTenantWhere = (tenantId, base = {}) => {
  const t = requireTenantId(tenantId, 'usersTenantWhere');
  return { ...base, tenant_id: t };
};

const loadRolesByNames = async (roleNames, tenantId) => {
  if (!roleNames || roleNames.length === 0) return [];
  requireTenantId(tenantId, 'loadRolesByNames');
  const placeholders = roleNames.map(() => '?').join(',');
  const { whereClause, params } = tenantWhere(tenantId);
  const [rows] = await pool.execute(
    `SELECT id, permissions FROM roles WHERE name IN (${placeholders}) AND (${whereClause})`,
    [...roleNames, ...params]
  );
  return rows;
};

const _parseRoleIds = (roleIdsValue) => {
  if (!roleIdsValue) return [];
  if (Array.isArray(roleIdsValue)) {
    return roleIdsValue
      .map((value) => Number.parseInt(String(value), 10))
      .filter((value) => Number.isFinite(value));
  }
  try {
    const parsed = typeof roleIdsValue === 'string' ? JSON.parse(roleIdsValue) : roleIdsValue;
    if (Array.isArray(parsed)) {
      return parsed
        .map((value) => Number.parseInt(String(value), 10))
        .filter((value) => Number.isFinite(value));
    }
  } catch {
    // ignore malformed role_ids
  }
  return [];
};

export const getAllMembers = async (tenantId, options = {}) => {
  const tid = requireTenantId(tenantId, 'getAllMembers');
  const { page, pageSize, search, teamId } = options;

  const isPaginated = typeof page === 'number' && typeof pageSize === 'number';

  let whereClause = usersTenantWhere(tid);

  if (search && search.trim()) {
    const term = search.trim();
    whereClause = {
      ...whereClause,
      OR: [
        { name: { contains: term } },
        { email: { contains: term } },
        { title: { contains: term } },
      ],
    };
  }

  if (teamId) {
    whereClause = {
      ...whereClause,
      team_id: parseInt(teamId, 10),
    };
  }

  const totalCount = isPaginated
    ? await prisma.users.count({ where: whereClause })
    : 0;

  const users = await prisma.users.findMany({
    where: whereClause,
    include: {
      teams_users_team_idToteams: { // team
        select: { id: true, name: true }
      },
      users: { // manager
        select: { id: true, name: true }
      },

    },
    orderBy: {
      name: 'asc'
    },
    ...(isPaginated && {
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  });

  const { whereClause: roleWhereClause, params: roleParams } = tenantWhere(tid);
  const [roleRows] = await pool.execute(
    `SELECT id, name, permissions FROM roles WHERE ${roleWhereClause}`,
    roleParams
  );
  const allRoles = roleRows;
  const roleMap = new Map(allRoles.map(r => [r.id, r]));
  const members = await Promise.all(users.map(async (user) => {
    // Active Clients
    const clientCount = await prisma.customers.count({
      where: {
        following_sales_member: user.name,
        status: 'Active',
        tenant_id: tid
      }
    });

    // Total Revenue (from Orders linked to customers followed by this sales member)
    // Prisma aggregate doesn't support deep filtering easily on non-relation fields in one go without relation
    // But we can find customers first or use groupBy.
    // Find all customer IDs followed by this user, then sum orders for those customers.

    const customers = await prisma.customers.findMany({
      where: { following_sales_member: user.name, tenant_id: tid },
      select: { id: true }
    });

    const customerIds = customers.map(c => c.id);

    let totalRevenue = 0;
    if (customerIds.length > 0) {
      const revenue = await prisma.orders.aggregate({
        _sum: {
          total_price: true
        },
        where: {
          tenant_id: tid,
          customer_id: {
            in: customerIds
          }
        }
      });
      totalRevenue = Number(revenue._sum.total_price || 0);
    }

    // Parse role_ids and aggregate permissions
    let roleIds = [];
    if (user.role_ids) {
      try {
        roleIds = typeof user.role_ids === 'string' ? JSON.parse(user.role_ids) : user.role_ids;
        if (!Array.isArray(roleIds)) roleIds = typeof roleIds === 'number' ? [roleIds] : [];
      } catch { roleIds = []; }
    }

    const userRoles = roleIds.map(id => roleMap.get(id)).filter(r => r);
    const roleNames = userRoles.map(r => r.name);

    let pageAccess = [];
    userRoles.forEach(r => {
      let perms = [];
      if (r.permissions) {
        perms = typeof r.permissions === 'string' ? JSON.parse(r.permissions) : r.permissions;
      }
      if (Array.isArray(perms)) {
        pageAccess = [...new Set([...pageAccess, ...perms])];
      }
    });

    return {
      id: user.id.toString(),
      name: user.name,
      email: user.email,
      role: roleNames.length > 0 ? roleNames[0] : null,
      roles: roleNames,
      roleTitle: user.title, // schema maps 'title' to roleTitle in original response
      phone: user.phone,
      location: user.location,
      avatarUrl: user.avatar_url,
      activeClients: clientCount,
      totalRevenue: totalRevenue,
      pageAccess: pageAccess,
      managerId: user.manager_id ? user.manager_id.toString() : null,
      managerName: user.users ? user.users.name : null,
      teamId: user.team_id ? user.team_id.toString() : null,
      teamName: user.teams_users_team_idToteams ? user.teams_users_team_idToteams.name : null,
      orgId: user.org_id ? String(user.org_id) : null,
      employeeNo: user.employee_no || null,
      positionId: user.position_id ? String(user.position_id) : null,
      lineManagerUserId: user.line_manager_user_id ? String(user.line_manager_user_id) : null,
      joinDate: user.join_date || null,
      birthDate: user.birth_date || null,
      probationEndDate: user.probation_end_date || null,
      lastWorkingDay: user.last_working_day || null,
      firstWorkingDate: user.first_working_date || null,
      employmentStatus: user.employment_status || null,
      workLocation: user.location || null,
      resumeFileUrl: user.resume_file_url || null,
      laborContract: user.labor_contract || null,
      gender: user.gender || null,
      oneChild: !!user.one_child
    };
  }));

  if (isPaginated) {
    return {
      data: members,
      pagination: {
        page,
        limit: pageSize,
        total: totalCount,
        totalPages: Math.ceil(totalCount / pageSize),
      },
    };
  }

  return members;
};

export const getOkrDirectoryMembers = async (tenantId) => {
  const users = await prisma.users.findMany({
    where: usersTenantWhere(tenantId),
    select: {
      id: true,
      name: true,
      avatar_url: true,
      team_id: true,
      manager_id: true
    },
    orderBy: {
      name: 'asc'
    }
  });

  return users.map((user) => ({
    id: String(user.id),
    name: user.name,
    avatarUrl: user.avatar_url || null,
    teamId: user.team_id ? String(user.team_id) : null,
    managerId: user.manager_id ? String(user.manager_id) : null
  }));
};

export const getSimpleDirectoryMembers = async (tenantId) => {
  const users = await prisma.users.findMany({
    where: usersTenantWhere(tenantId),
    select: {
      id: true,
      name: true,
      avatar_url: true,
      teams_users_team_idToteams: {
        select: { name: true }
      },
      users: {
        select: { name: true }
      }
    },
    orderBy: {
      name: 'asc'
    }
  });

  return users.map((user) => ({
    id: String(user.id),
    name: user.name,
    avatarUrl: user.avatar_url || null,
    team: user.teams_users_team_idToteams?.name || null,
    manager: user.users?.name || null
  }));
};

export const getCustomerDirectoryMembers = async (ids = [], tenantId) => {
  const normalizedIds = (Array.isArray(ids) ? ids : String(ids || '').split(','))
    .map((id) => Number.parseInt(String(id).trim(), 10))
    .filter((id) => Number.isFinite(id));

  const where = usersTenantWhere(tenantId, {});
  if (normalizedIds.length > 0) {
    where.id = { in: Array.from(new Set(normalizedIds)) };
  }

  const users = await prisma.users.findMany({
    where,
    select: {
      id: true,
      name: true,
      avatar_url: true,
      title: true,
      teams_users_team_idToteams: {
        select: { name: true }
      }
    },
    orderBy: {
      name: 'asc'
    }
  });

  return users.map((user) => ({
    id: String(user.id),
    name: user.name,
    avatarUrl: user.avatar_url || null,
    title: user.title || null,
    teamName: user.teams_users_team_idToteams?.name || null
  }));
};

export const createMember = async (data, userName, tenantId) => {
  const tid = requireTenantId(tenantId, 'createMember');
  const {
    name,
    email,
    roles,
    role,
    roleTitle,
    phone,
    location,
    managerId,
    teamId,
    orgId,
    employeeNo,
    positionId,
    lineManagerUserId,
    joinDate,
    birthDate,
    probationEndDate,
    lastWorkingDay,
    firstWorkingDate,
    employmentStatus,
    workLocation,
    resumeFileUrl,
    laborContract,
    gender,
    oneChild
  } = data;
  const resolvedLocation = toNullableString(workLocation) || location;

  // Handle fallback and validate roles
  let rawRoles =
    roles && roles.length > 0 ? roles : (role ? [role] : [LOGGED_IN_USER_ROLE_NAME]);

  // Validate and sanitize all roles
  const finalRoles = rawRoles.map((r) => validateRoleName(r));

  const existing = await prisma.users.findFirst({
    where: usersTenantWhere(tid, { email })
  });

  if (existing) {
    throw new Error('Email already exists');
  }

  const { allowed, current, max } = await checkMemberLimit(tid);
  if (!allowed) {
    const err = new Error(
      `Member limit reached (${current}/${max} seats). Purchase more seats to add members.`
    );
    err.code = 'MEMBER_LIMIT';
    err.current = current;
    err.max = max;
    throw err;
  }

  // Resolve role IDs and Permissions
  let roleIds = [];
  let rolePermissions = [];

  if (finalRoles.length > 0) {
    const roleRecords = await loadRolesByNames(finalRoles, tid);

    roleIds = roleRecords.map(r => r.id);

    // Aggregate permissions
    roleRecords.forEach(r => {
      let p = [];
      if (r.permissions) {
        p = typeof r.permissions === 'string' ? JSON.parse(r.permissions) : r.permissions;
      }
      if (Array.isArray(p)) {
        rolePermissions = [...new Set([...rolePermissions, ...p])];
      }
    });
  }

  const newUser = await prisma.users.create({
    data: withTenantId({
      name,
      email,
      role_ids: JSON.stringify(roleIds),
      title: roleTitle || undefined,
      phone,
      location: resolvedLocation,
      manager_id: managerId ? parseInt(managerId) : null,
      team_id: teamId ? parseInt(teamId) : null,
      org_id: toNullableString(orgId),
      employee_no: toNullableString(employeeNo),
      position_id: toNullableString(positionId),
      line_manager_user_id: toNullableInt(lineManagerUserId),
      join_date: toNullableDateTime(joinDate),
      birth_date: toNullableDateTime(birthDate),
      probation_end_date: toNullableDateTime(probationEndDate),
      last_working_day: toNullableDateTime(lastWorkingDay),
      first_working_date: toNullableDateTime(firstWorkingDate),
      employment_status: toNullableString(employmentStatus) || 'ACTIVE',
      resume_file_url: toNullableString(resumeFileUrl),
      labor_contract: toNullableString(laborContract),
      gender: toNullableString(gender),
      one_child: !!oneChild
    }, tid)
  });

  const newMember = {
    id: newUser.id.toString(),
    name: newUser.name,
    email: newUser.email,
    role: finalRoles[0],
    roles: finalRoles,
    roleTitle: newUser.title,
    phone: newUser.phone,
    location: newUser.location,
    pageAccess: rolePermissions,
    managerId: newUser.manager_id ? newUser.manager_id.toString() : null,
    teamId: newUser.team_id ? newUser.team_id.toString() : null,
    orgId: toNullableString(orgId),
    employeeNo: toNullableString(employeeNo),
    positionId: toNullableString(positionId),
    lineManagerUserId: lineManagerUserId ? String(lineManagerUserId) : null,
    joinDate: toNullableString(joinDate),
    birthDate: toNullableString(birthDate),
    probationEndDate: toNullableString(probationEndDate),
    lastWorkingDay: toNullableString(lastWorkingDay),
    firstWorkingDate: toNullableString(firstWorkingDate),
    employmentStatus: toNullableString(employmentStatus),
    workLocation: toNullableString(resolvedLocation),
    resumeFileUrl: toNullableString(resumeFileUrl),
    laborContract: toNullableString(laborContract),
    gender: toNullableString(gender),
    oneChild: !!oneChild
  };

  // Notify and Log
  notifyNewMember(newMember).catch(console.error);
  await logAction('0', userName, 'CREATE', 'Member', newMember.id, `Created team member: ${name}`, null, tid);

  return newMember;
};

export const updateMember = async (id, data, userName, tenantId) => {
  const {
    name,
    email,
    roles,
    role,
    roleTitle,
    phone,
    location,
    managerId,
    teamId,
    orgId,
    employeeNo,
    positionId,
    lineManagerUserId,
    joinDate,
    birthDate,
    probationEndDate,
    lastWorkingDay,
    firstWorkingDate,
    employmentStatus,
    workLocation,
    resumeFileUrl,
    laborContract,
    gender,
    oneChild
  } = data;
  const resolvedLocation = toNullableString(workLocation) || location;
  const userId = parseInt(id);

  const managerBeforeUpdate = await prisma.users.findFirst({
    where: usersTenantWhere(tenantId, { id: userId }),
    select: { manager_id: true }
  });

  // Validate and sanitize roles
  let rawRoles = roles && roles.length > 0 ? roles : (role ? [role] : []);
  const finalRoles = rawRoles.length > 0 ? rawRoles.map((r) => validateRoleName(r)) : [];

  // Resolve Role IDs and Permissions
  let roleIds = undefined;
  let rolePermissions = [];

  if (finalRoles.length > 0) {
    const roleRecords = await loadRolesByNames(finalRoles, tenantId);

    roleIds = roleRecords.map(r => r.id);

    // Aggregate permissions
    roleRecords.forEach(r => {
      let p = [];
      if (r.permissions) {
        p = typeof r.permissions === 'string' ? JSON.parse(r.permissions) : r.permissions;
      }
      if (Array.isArray(p)) {
        rolePermissions = [...new Set([...rolePermissions, ...p])];
      }
    });
  } else if (rawRoles.length === 0 && (roles || role)) {
    // If explicit empty roles logic was passed, clear roles
    roleIds = [];
  }

  // Update user using transaction
  const updatedUser = await prisma.$transaction(async (tx) => {
    // Update basic info
    const user = await tx.users.update({
      where: usersTenantWhere(tenantId, { id: userId }),
      data: {
        name,
        email,
        ...(roleIds !== undefined ? { role_ids: JSON.stringify(roleIds) } : {}),
        title: roleTitle,
        phone,
        location: resolvedLocation,
        manager_id: managerId ? parseInt(managerId) : null,
        team_id: teamId ? parseInt(teamId) : null,
        org_id: toNullableString(orgId),
        employee_no: toNullableString(employeeNo),
        position_id: toNullableString(positionId),
        line_manager_user_id: toNullableInt(lineManagerUserId),
        join_date: toNullableDateTime(joinDate),
        birth_date: toNullableDateTime(birthDate),
        probation_end_date: toNullableDateTime(probationEndDate),
        last_working_day: toNullableDateTime(lastWorkingDay),
        first_working_date: toNullableDateTime(firstWorkingDate),
        employment_status: toNullableString(employmentStatus),
        resume_file_url: toNullableString(resumeFileUrl),
        labor_contract: toNullableString(laborContract),
        gender: toNullableString(gender),
        one_child: !!oneChild
      }
    });

    return user;
  });

  await logAction('0', userName, 'UPDATE', 'Member', id, `Updated member: ${name}`, null, tenantId);

  if (roleIds !== undefined) {
    invalidatePermissionsCacheForUser(userId);
  }

  const oldMid = managerBeforeUpdate?.manager_id ?? null;
  const newMid = updatedUser.manager_id ?? null;
  if (Number(oldMid ?? 0) !== Number(newMid ?? 0)) {
    void recalculatePendingAdvanceApprovalsForApplicant(userId).catch((e) =>
      console.error('recalculatePendingAdvanceApprovalsForApplicant', e)
    );
  }

  return {
    id: id,
    name: updatedUser.name,
    email: updatedUser.email,
    role: finalRoles.length > 0 ? finalRoles[0] : null,
    roles: finalRoles,
    roleTitle: updatedUser.title,
    phone: updatedUser.phone,
    location: updatedUser.location,
    pageAccess: rolePermissions,
    managerId: updatedUser.manager_id ? updatedUser.manager_id.toString() : null,
    teamId: updatedUser.team_id ? updatedUser.team_id.toString() : null,
    orgId: toNullableString(orgId),
    employeeNo: toNullableString(employeeNo),
    positionId: toNullableString(positionId),
    lineManagerUserId: lineManagerUserId ? String(lineManagerUserId) : null,
    joinDate: toNullableString(joinDate),
    birthDate: toNullableString(birthDate),
    probationEndDate: toNullableString(probationEndDate),
    lastWorkingDay: toNullableString(lastWorkingDay),
    firstWorkingDate: toNullableString(firstWorkingDate),
    employmentStatus: toNullableString(employmentStatus),
    workLocation: toNullableString(resolvedLocation),
    resumeFileUrl: toNullableString(resumeFileUrl),
    laborContract: toNullableString(laborContract),
    gender: toNullableString(gender),
    oneChild: !!oneChild
  };
};

export const deleteMember = async (id, context = {}) => {
  const userId = parseInt(id);
  const actorUserId = Number.parseInt(String(context.actorUserId || ''), 10);
  const userName = context.userName || 'System';
  const verificationCode = String(context.verificationCode || '').trim();
  const tenantId = context.tenantId ?? null;

  if (!Number.isFinite(actorUserId) || actorUserId <= 0) {
    throw new Error('Unauthorized');
  }

  if (!verificationCode) {
    throw new Error('Verification code is required.');
  }

  const actor = await prisma.users.findFirst({
    where: usersTenantWhere(tenantId, { id: actorUserId }),
    select: { email: true, role_ids: true }
  });

  if (!actor?.email) {
    throw new Error('Unauthorized');
  }

  const { permissions } = await resolveRolesForUser(pool, actor, tenantId);
  const keys = (Array.isArray(permissions) ? permissions : []).map((p) => normalizePermissionKey(p));
  if (!keys.includes('API_MEMBERS_DELETE')) {
    throw new Error('Access denied. Members delete permission required.');
  }

  const isValidCode = await verifyActionCodeForEmail(actor.email, verificationCode);
  if (!isValidCode) {
    throw new Error('Invalid or expired verification code.');
  }

  await prisma.$transaction(async (tx) => {
    await clearUserForeignKeyReferences(tx, userId);

    await tx.users.delete({
      where: usersTenantWhere(tenantId, { id: userId })
    });
  });

  await logAction('0', userName, 'DELETE', 'Member', id, `Deleted member ID: ${id}`, null, tenantId);
  invalidatePermissionsCacheForUser(userId);
  return { message: 'Member deleted successfully' };
};
