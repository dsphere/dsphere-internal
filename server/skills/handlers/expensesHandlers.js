/**
 * Expenses module skill handlers for AI assistant.
 */
import { requireTenantId } from '../../utils/tenantScope.js';
import * as expenseService from '../../modules/expenses/expense.service.js';

function requireSkillTenant(ctx, operation) {
  return requireTenantId(ctx?.tenantId, `skills.${operation}`);
}

function asString(value) {
  return value == null ? undefined : String(value);
}

function asNumber(value) {
  if (value == null) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function expenses_list_claims(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'expenses.list_claims');
  const userId = asNumber(args.userId);
  const claims = await expenseService.getClaims(userId, null, null, {}, tenantId);
  return { meta: {}, data: { claims } };
}

export async function expenses_create_claim(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'expenses.create_claim');
  const userId = parsePositiveInt(ctx.userId, 'userId', true);

  const claim = await expenseService.createClaim(
    {
      userId: userId,
      amount: asNumber(args.amount),
      description: asString(args.description),
      category: asString(args.category),
      subcategory: asString(args.subcategory),
      city: asString(args.city),
      date: asString(args.expenseDate),
      attachments: args.attachments,
    },
    tenantId
  );
  return { meta: {}, data: { claim } };
}

export async function expenses_update_claim(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'expenses.update_claim');
  const claimId = asString(args.claimId);

  if (!claimId) {
    const err = new Error('claimId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const updateData = {};
  if (args.amount !== undefined) updateData.amount = asNumber(args.amount);
  if (args.description !== undefined) updateData.description = asString(args.description);
  if (args.category !== undefined) updateData.category = asString(args.category);
  if (args.expenseDate !== undefined) updateData.expense_date = asString(args.expenseDate);
  if (args.receiptUrl !== undefined) updateData.receipt_url = asString(args.receiptUrl);
  if (args.status !== undefined) updateData.status = asString(args.status);

  const claim = await expenseService.updateClaim(
    claimId,
    updateData,
    parsePositiveInt(ctx.userId, 'userId', true),
    tenantId
  );
  return { meta: {}, data: { claim } };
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

export async function expenses_list_categories(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'expenses.list_categories');
  const categories = await expenseService.getCategories(tenantId);
  return { meta: {}, data: { categories } };
}

export async function expenses_create_category(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'expenses.create_category');

  const category = await expenseService.createCategory(
    asString(args.name),
    asString(args.subcategory),
    tenantId
  );
  return { meta: {}, data: { category } };
}

export async function expenses_update_category(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'expenses.update_category');
  const categoryId = asString(args.categoryId);

  if (!categoryId) {
    const err = new Error('categoryId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const category = await expenseService.updateCategory(
    categoryId,
    {
      name: asString(args.name),
      subcategory: asString(args.subcategory),
    },
    tenantId
  );
  return { meta: {}, data: { category } };
}
