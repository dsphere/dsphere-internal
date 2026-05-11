import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import * as counterpartyService from '../../modules/counterparty_entities/counterpartyEntities.service.js';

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

function canManageCounterparties(pageAccess) {
  return evaluatePermissionFromPageAccess(pageAccess, 'COUNTERPARTY', 'EDIT');
}

export async function counterparties_list_entities(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'COUNTERPARTY'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_COUNTERPARTY_READ required');
  const tenantId = requireSkillTenant(ctx, 'counterparties.list_entities');
  const rows = await counterpartyService.listEntities(
    parsePositiveInt(ctx.userId, 'userId', true),
    canManageCounterparties(ctx.pageAccess),
    tenantId
  );
  return { meta: {}, data: { entities: rows } };
}

export async function counterparties_list_for_expense(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'COUNTERPARTY'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_COUNTERPARTY_READ required');
  const tenantId = requireSkillTenant(ctx, 'counterparties.list_for_expense');
  const rows = await counterpartyService.listForExpense(
    parsePositiveInt(ctx.userId, 'userId', true),
    canManageCounterparties(ctx.pageAccess),
    tenantId
  );
  return { meta: {}, data: { entities: rows } };
}

export async function counterparties_get_entity(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'COUNTERPARTY'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_COUNTERPARTY_READ required');
  const tenantId = requireSkillTenant(ctx, 'counterparties.get_entity');
  const entity = await counterpartyService.getEntityById(
    parsePositiveInt(args.entityId, 'entityId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    canManageCounterparties(ctx.pageAccess),
    tenantId,
    { maskSensitive: false }
  );
  return { meta: {}, data: { entity } };
}

export async function counterparties_create_entity(args, ctx) {
  requirePermission(ctx.pageAccess, 'COUNTERPARTY', 'EDIT', 'Forbidden: API_COUNTERPARTY_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'counterparties.create_entity');
  const entity = await counterpartyService.createEntity(
    {
      entityType: asString(args.entityType),
      name: asString(args.name),
      remark: asString(args.remark),
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    { allowExtendedTypes: true, tenantId }
  );
  return { meta: {}, data: { entity } };
}

export async function counterparties_update_entity(args, ctx) {
  requirePermission(ctx.pageAccess, 'COUNTERPARTY', 'EDIT', 'Forbidden: API_COUNTERPARTY_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'counterparties.update_entity');
  const entity = await counterpartyService.updateEntity(
    parsePositiveInt(args.entityId, 'entityId', true),
    {
      entityType: asString(args.entityType),
      name: asString(args.name),
      remark: asString(args.remark),
      isActive: asBoolean(args.isActive),
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    canManageCounterparties(ctx.pageAccess),
    tenantId
  );
  return { meta: {}, data: { entity } };
}

export async function counterparties_list_accounts(args, ctx) {
  requirePermission(ctx.pageAccess, ['EXPENSE_CLAIM', 'COUNTERPARTY'], 'READ', 'Forbidden: API_EXPENSE_CLAIM_READ or API_COUNTERPARTY_READ required');
  const tenantId = requireSkillTenant(ctx, 'counterparties.list_accounts');
  const accounts = await counterpartyService.listAccountsForEntity(
    parsePositiveInt(args.entityId, 'entityId', true),
    parsePositiveInt(ctx.userId, 'userId', true),
    canManageCounterparties(ctx.pageAccess),
    tenantId,
    { maskSensitive: false }
  );
  return { meta: {}, data: { accounts } };
}

export async function counterparties_create_account(args, ctx) {
  requirePermission(ctx.pageAccess, 'COUNTERPARTY', 'EDIT', 'Forbidden: API_COUNTERPARTY_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'counterparties.create_account');
  const account = await counterpartyService.createAccount(
    parsePositiveInt(args.entityId, 'entityId', true),
    {
      accountType: asString(args.accountType),
      isDefault: asBoolean(args.isDefault),
      accountHolder: asString(args.accountHolder),
      bankName: asString(args.bankName),
      accountNumber: asString(args.accountNumber),
      cnapsCode: asString(args.cnapsCode),
      bankRegion: asString(args.bankRegion),
      branchName: asString(args.branchName),
      alipayLogonId: asString(args.alipayLogonId),
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    canManageCounterparties(ctx.pageAccess),
    tenantId
  );
  return { meta: {}, data: { account } };
}

export async function counterparties_update_account(args, ctx) {
  requirePermission(ctx.pageAccess, 'COUNTERPARTY', 'EDIT', 'Forbidden: API_COUNTERPARTY_EDIT required');
  const tenantId = requireSkillTenant(ctx, 'counterparties.update_account');
  const account = await counterpartyService.updateAccount(
    parsePositiveInt(args.accountId, 'accountId', true),
    {
      isDefault: asBoolean(args.isDefault),
      isActive: asBoolean(args.isActive),
      accountHolder: asString(args.accountHolder),
      bankName: asString(args.bankName),
      accountNumber: asString(args.accountNumber),
      cnapsCode: asString(args.cnapsCode),
      bankRegion: asString(args.bankRegion),
      branchName: asString(args.branchName),
      alipayLogonId: asString(args.alipayLogonId),
    },
    parsePositiveInt(ctx.userId, 'userId', true),
    canManageCounterparties(ctx.pageAccess),
    tenantId
  );
  return { meta: {}, data: { account } };
}
