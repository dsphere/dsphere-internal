/**
 * Quotes module skill handlers for AI assistant.
 */
import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import * as quoteService from '../../modules/quotes/quote.service.js';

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

export async function quotes_list_quotes(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'READ', 'Forbidden: API_SETTINGS_READ required');
  const tenantId = requireSkillTenant(ctx, 'quotes.list_quotes');
  const userName = String(ctx.userName || 'AI Assistant');
  const filters = {};
  if (args.customerId) filters.customerId = asNumber(args.customerId);
  const quotes = await quoteService.getAllQuotes(userName, filters, false, null, tenantId);
  return { meta: {}, data: { quotes } };
}

export async function quotes_get_quote(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'READ', 'Forbidden: API_SETTINGS_READ required');
  const tenantId = requireSkillTenant(ctx, 'quotes.get_quote');
  const quoteId = asString(args.quoteId);

  if (!quoteId) {
    const err = new Error('quoteId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const userName = String(ctx.userName || 'AI Assistant');
  const quote = await quoteService.getQuoteById(quoteId, userName, false, tenantId);
  return { meta: {}, data: { quote } };
}

export async function quotes_create_quote(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'READ', 'Forbidden: API_SETTINGS_READ required');
  const tenantId = requireSkillTenant(ctx, 'quotes.create_quote');

  const quote = await quoteService.createQuote(
    {
      customerId: asNumber(args.customerId),
      projectName: asString(args.projectName),
      content: asString(args.content),
      totalPrice: asNumber(args.totalPrice),
      status: asString(args.status),
      validUntil: asString(args.validUntil),
    },
    String(ctx.userName || 'AI Assistant'),
    tenantId
  );
  return { meta: {}, data: { quote } };
}

export async function quotes_update_quote(args, ctx) {
  requirePermission(ctx.pageAccess, 'SETTINGS', 'READ', 'Forbidden: API_SETTINGS_READ required');
  const tenantId = requireSkillTenant(ctx, 'quotes.update_quote');
  const quoteId = asString(args.quoteId);

  if (!quoteId) {
    const err = new Error('quoteId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const updateData = {};
  if (args.projectName !== undefined) updateData.projectName = asString(args.projectName);
  if (args.content !== undefined) updateData.content = asString(args.content);
  if (args.totalPrice !== undefined) updateData.totalPrice = asNumber(args.totalPrice);
  if (args.status !== undefined) updateData.status = asString(args.status);
  if (args.validUntil !== undefined) updateData.validUntil = asString(args.validUntil);

  const quote = await quoteService.updateQuote(quoteId, updateData, String(ctx.userName || 'AI Assistant'), false, tenantId);
  return { meta: {}, data: { quote } };
}
