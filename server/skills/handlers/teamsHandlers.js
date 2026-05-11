/**
 * Teams module skill handlers for AI assistant.
 */
import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import * as teamService from '../../modules/teams/team.service.js';

function requireSkillTenant(ctx, operation) {
  return requireTenantId(ctx?.tenantId, `skills.${operation}`);
}

function requirePermission(pageAccess, moduleOrModules, verb, message) {
  if (!evaluatePermissionFromPageAccess(pageAccess, moduleOrModules, verb)) {
    const err = new Error(message || `Forbidden: ${String(verb || 'READ').toUpperCase()} permission required`);
    err.code = 'FORBIDDEN';
    throw err;
  }
}

function asString(value) {
  return value == null ? undefined : String(value);
}

function asNumber(value) {
  if (value == null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function teams_list_teams(args, ctx) {
  requirePermission(ctx.pageAccess, 'MEMBERS', 'READ', 'Forbidden: API_MEMBERS_READ required');
  const tenantId = requireSkillTenant(ctx, 'teams.list_teams');
  const teams = await teamService.getAllTeams(tenantId);
  return { meta: {}, data: { teams } };
}

export async function teams_create_team(args, ctx) {
  requirePermission(ctx.pageAccess, 'MEMBERS', 'EDIT', 'Forbidden: API_MEMBERS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'teams.create_team');

  const team = await teamService.createTeam(
    {
      name: asString(args.name),
      parentId: asNumber(args.parentId),
      managerId: asNumber(args.managerId),
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { team } };
}

export async function teams_update_team(args, ctx) {
  requirePermission(ctx.pageAccess, 'MEMBERS', 'EDIT', 'Forbidden: API_MEMBERS_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'teams.update_team');
  const teamId = asString(args.teamId);

  if (!teamId) {
    const err = new Error('teamId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const updateData = {};
  if (args.name !== undefined) updateData.name = asString(args.name);
  if (args.parentId !== undefined) updateData.parentId = asNumber(args.parentId);
  if (args.managerId !== undefined) updateData.managerId = asNumber(args.managerId);

  const team = await teamService.updateTeam(
    teamId,
    updateData,
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { team } };
}
