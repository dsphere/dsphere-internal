import prisma from '../../utils/prisma.js';
import pool from '../../db.js';
import { logAction } from '../../auditService.js';
import { requireTenantId, tenantWhere } from '../../utils/tenantScope.js';

const setTeamTenantId = async (teamId, tenantId) => {
  if (!tenantId) return;
  await pool.execute('UPDATE `teams` SET `tenant_id` = ? WHERE `id` = ?', [tenantId, teamId]);
};

const assertTeamInTenant = async (teamId, tenantId = null) => {
  requireTenantId(tenantId, 'assertTeamInTenant');
  const tid = parseInt(String(teamId), 10);
  const { whereClause, params } = tenantWhere(tenantId);
  const [rows] = await pool.execute(
    `SELECT id FROM teams WHERE id = ? AND (${whereClause})`,
    [tid, ...params]
  );
  return rows.length > 0;
};

/**
 * Get all teams with manager details
 * @returns {Promise<Array>} List of teams
 */
export const getAllTeams = async (tenantId = null) => {
  requireTenantId(tenantId, 'getAllTeams');
  const { whereClause, params } = tenantWhere(tenantId);
  const [idRows] = await pool.execute(
    `SELECT id FROM teams WHERE ${whereClause}`,
    params
  );
  const ids = idRows.map((r) => r.id);
  if (ids.length === 0) return [];
  const teams = await prisma.teams.findMany({
    where: { id: { in: ids } },
    include: {
      users_teams_manager_idTousers: {
        select: {
          name: true
        }
      }
    },
    orderBy: {
      name: 'asc'
    }
  });

  return teams.map(team => ({
    id: team.id.toString(),
    name: team.name,
    parentId: team.parent_id ? team.parent_id.toString() : null,
    managerId: team.manager_id ? team.manager_id.toString() : null,
    managerName: team.users_teams_manager_idTousers?.name || null,
    created_at: team.created_at
  }));
};

/**
 * Create a new team
 * @param {Object} data - Team data
 * @param {string} userName - User performing the action
 * @returns {Promise<Object>} Created team
 */
export const createTeam = async (data, userName, tenantId = null) => {
  requireTenantId(tenantId, 'createTeam');
  const { name, parentId, managerId } = data;

  const team = await prisma.teams.create({
    data: {
      name,
      parent_id: parentId ? parseInt(parentId) : null,
      manager_id: managerId ? parseInt(managerId) : null
    }
  });

  await setTeamTenantId(team.id, tenantId);

  await logAction(
    '0', 
    userName || 'System', 
    'CREATE', 
    'Team', 
    team.id.toString(), 
    `Created team: ${name}`
  );

  return {
    id: team.id.toString(),
    name: team.name,
    parentId: team.parent_id ? team.parent_id.toString() : null,
    managerId: team.manager_id ? team.manager_id.toString() : null
  };
};

/**
 * Update a team
 * @param {string} id - Team ID
 * @param {Object} data - Team data
 * @param {string} userName - User performing the action
 * @returns {Promise<Object>} Updated team
 */
export const updateTeam = async (id, data, userName, tenantId = null) => {
  const { name, parentId, managerId } = data;
  const teamId = parseInt(id);

  if (!(await assertTeamInTenant(teamId, tenantId))) {
    throw new Error('Team not found');
  }

  const team = await prisma.teams.update({
    where: { id: teamId },
    data: {
      name,
      parent_id: parentId ? parseInt(parentId) : null,
      manager_id: managerId ? parseInt(managerId) : null
    }
  });

  await logAction(
    '0',
    userName || 'System',
    'UPDATE',
    'Team',
    team.id.toString(),
    `Updated team: ${name}`
  );

  return {
    id: team.id.toString(),
    name: team.name,
    parentId: team.parent_id ? team.parent_id.toString() : null,
    managerId: team.manager_id ? team.manager_id.toString() : null
  };
};

/**
 * Delete a team
 * @param {string} id - Team ID
 * @param {string} userName - User performing the action
 * @returns {Promise<void>}
 */
export const deleteTeam = async (id, userName, tenantId = null) => {
  const teamId = parseInt(id);

  if (!(await assertTeamInTenant(teamId, tenantId))) {
    throw new Error('Team not found');
  }

  const team = await prisma.teams.findFirst({
    where: { id: teamId, tenant_id: requireTenantId(tenantId, 'deleteTeam') }
  });

  if (!team) {
    throw new Error('Team not found');
  }

  await prisma.teams.delete({
    where: { id: teamId }
  });

  await logAction(
    '0',
    userName || 'System',
    'DELETE',
    'Team',
    id,
    `Deleted team: ${team.name}`
  );
};
