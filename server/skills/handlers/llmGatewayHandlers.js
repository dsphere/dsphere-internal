/**
 * LLM Gateway module skill handlers for AI assistant.
 */
import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import { gatewayConfigService } from '../../modules/llm_gateway/gatewayConfig.service.js';
import { dlpPolicyService } from '../../modules/llm_gateway/dlp/dlpPolicyService.js';
import { dlpLogService } from '../../modules/llm_gateway/dlp/dlpLogService.js';
import { securityDashboardService } from '../../modules/llm_gateway/security/securityDashboardService.js';
import { securityEventService } from '../../modules/llm_gateway/security/securityEventService.js';
import { complianceExportService } from '../../modules/llm_gateway/security/complianceExportService.js';
import { securityPipelineOrchestrator } from '../../modules/llm_gateway/security/defenseInDepth.js';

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

function parsePositiveInt(value, fieldName, required = false) {
  const raw = String(value ?? '').trim();
  if (!raw) {
    if (!required) return null;
    const err = new Error(`${fieldName} is required`);
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    const err = new Error(`${fieldName} must be a positive integer`);
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  return parsed;
}

function asString(value) {
  return value == null ? undefined : String(value);
}

function asNumber(value) {
  if (value == null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function asBoolean(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }
  return Boolean(value);
}

export async function llm_gateway_get_config(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'READ', 'Forbidden: API_AI_READ required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.get_config');
  const config = await gatewayConfigService.get(tenantId);
  return { meta: {}, data: { config } };
}

export async function llm_gateway_update_config(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'EDIT', 'Forbidden: API_AI_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.update_config');
  const userId = parsePositiveInt(ctx.userId, 'userId', true);

  const patch = {};
  if (args.enabled !== undefined) patch.enabled = asBoolean(args.enabled);
  if (args.dlpEnabled !== undefined) patch.dlpEnabled = asBoolean(args.dlpEnabled);
  if (args.routing !== undefined) patch.routing = args.routing;
  if (args.policies !== undefined) patch.policies = args.policies;
  if (args.enabledModelKeys !== undefined) patch.enabledModelKeys = args.enabledModelKeys;
  if (args.observability !== undefined) patch.observability = args.observability;
  if (args.security !== undefined) patch.security = args.security;

  const config = await gatewayConfigService.update(tenantId, patch, userId);
  return { meta: {}, data: { config } };
}

export async function llm_gateway_list_dlp_policies(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'READ', 'Forbidden: API_AI_READ required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.list_dlp_policies');
  const policies = await dlpPolicyService.list(tenantId);
  return { meta: {}, data: { policies } };
}

export async function llm_gateway_get_dlp_policy(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'READ', 'Forbidden: API_AI_READ required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.get_dlp_policy');
  const policyId = parsePositiveInt(args.policyId, 'policyId', true);
  const policy = await dlpPolicyService.getById(tenantId, policyId);
  return { meta: {}, data: { policy } };
}

export async function llm_gateway_create_dlp_policy(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'EDIT', 'Forbidden: API_AI_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.create_dlp_policy');
  const userId = parsePositiveInt(ctx.userId, 'userId', true);

  if (!args.name) {
    const err = new Error('name is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }
  if (!args.type) {
    const err = new Error('type is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const policy = await dlpPolicyService.create(
    tenantId,
    {
      name: asString(args.name),
      type: asString(args.type),
      priority: asNumber(args.priority),
      enabled: asBoolean(args.enabled),
      config: args.config || {},
    },
    userId
  );
  return { meta: {}, data: { policy } };
}

export async function llm_gateway_update_dlp_policy(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'EDIT', 'Forbidden: API_AI_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.update_dlp_policy');
  const policyId = parsePositiveInt(args.policyId, 'policyId', true);

  const updateData = {};
  if (args.name !== undefined) updateData.name = asString(args.name);
  if (args.type !== undefined) updateData.type = asString(args.type);
  if (args.priority !== undefined) updateData.priority = asNumber(args.priority);
  if (args.enabled !== undefined) updateData.enabled = asBoolean(args.enabled);
  if (args.config !== undefined) updateData.config = args.config;

  const policy = await dlpPolicyService.update(tenantId, policyId, updateData);
  return { meta: {}, data: { policy } };
}

export async function llm_gateway_toggle_dlp_policy(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'EDIT', 'Forbidden: API_AI_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.toggle_dlp_policy');
  const policyId = parsePositiveInt(args.policyId, 'policyId', true);

  if (args.enabled === undefined) {
    const err = new Error('enabled is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const policy = await dlpPolicyService.toggle(tenantId, policyId, asBoolean(args.enabled));
  return { meta: {}, data: { policy } };
}

export async function llm_gateway_list_dlp_logs(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'READ', 'Forbidden: API_AI_READ required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.list_dlp_logs');

  const params = {
    page: asNumber(args.page) || 1,
    pageSize: Math.min(asNumber(args.pageSize) || 20, 100),
    detectorType: asString(args.detectorType),
    actionTaken: asString(args.actionTaken),
    startDate: asString(args.startDate),
    endDate: asString(args.endDate),
    userId: asString(args.userId),
  };

  const result = await dlpLogService.list(tenantId, params);
  return { meta: { pagination: result.pagination }, data: { logs: result.data } };
}

export async function llm_gateway_get_security_dashboard(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'READ', 'Forbidden: API_AI_READ required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.get_security_dashboard');

  const period = asString(args.period) || '7d';
  if (!['7d', '30d', '90d'].includes(period)) {
    const err = new Error('period must be 7d, 30d, or 90d');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const stats = await securityDashboardService.getStats(tenantId, { period });
  return { meta: {}, data: { stats } };
}

export async function llm_gateway_list_security_events(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'READ', 'Forbidden: API_AI_READ required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.list_security_events');

  const params = {
    page: asNumber(args.page) || 1,
    pageSize: Math.min(asNumber(args.pageSize) || 20, 100),
    eventType: asString(args.eventType),
    severity: asString(args.severity),
    startDate: asString(args.startDate),
    endDate: asString(args.endDate),
    userId: asString(args.userId),
  };

  const result = await securityEventService.list(tenantId, params);
  return { meta: { pagination: result.pagination }, data: { events: result.data } };
}

export async function llm_gateway_get_security_event(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'READ', 'Forbidden: API_AI_READ required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.get_security_event');
  const eventId = parsePositiveInt(args.eventId, 'eventId', true);

  const event = await securityEventService.getById(tenantId, eventId);
  if (!event) {
    const err = new Error('Security event not found');
    err.code = 'NOT_FOUND';
    throw err;
  }

  return { meta: {}, data: { event } };
}

export async function llm_gateway_get_security_status(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'READ', 'Forbidden: API_AI_READ required');
  requireSkillTenant(ctx, 'llm_gateway.get_security_status');

  const status = securityPipelineOrchestrator.getSecurityStatus();
  return { meta: {}, data: { status } };
}

export async function llm_gateway_get_compliance_standards(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'READ', 'Forbidden: API_AI_READ required');
  requireSkillTenant(ctx, 'llm_gateway.get_compliance_standards');

  const standards = await complianceExportService.getAvailableStandards();
  return { meta: {}, data: { standards } };
}

export async function llm_gateway_generate_compliance_report(args, ctx) {
  requirePermission(ctx.pageAccess, 'AI', 'READ', 'Forbidden: API_AI_READ required');
  const tenantId = requireSkillTenant(ctx, 'llm_gateway.generate_compliance_report');

  const report = await complianceExportService.generateReport(tenantId, {
    standard: asString(args.standard) || 'SOC2',
    startDate: asString(args.startDate),
    endDate: asString(args.endDate),
    format: asString(args.format) || 'json',
  });

  return { meta: {}, data: { report } };
}
