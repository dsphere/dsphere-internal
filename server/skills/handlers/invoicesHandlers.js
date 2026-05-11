/**
 * Invoices module skill handlers for AI assistant.
 */
import { requireTenantId } from '../../utils/tenantScope.js';
import * as invoiceService from '../../modules/invoices/invoice.service.js';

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

export async function invoices_list_invoices(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'invoices.list_invoices');
  const userId = parsePositiveInt(ctx.userId, 'userId', true);
  const filters = {};
  if (args.customerId) filters.customerId = asNumber(args.customerId);
  if (args.status) filters.status = asString(args.status);
  const invoices = await invoiceService.getInvoices(userId, filters, tenantId);
  return { meta: {}, data: { invoices } };
}

export async function invoices_create_invoice(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'invoices.create_invoice');

  const invoiceData = {
    file_name: asString(args.fileName),
    file_path: asString(args.filePath),
    file_url: asString(args.fileUrl),
    file_type: asString(args.fileType),
    file_size: asNumber(args.fileSize),
    md5: asString(args.md5),
    amount: asNumber(args.amount),
    invoice_date: asString(args.invoiceDate),
    invoice_number: asString(args.invoiceNumber),
    seller: asString(args.seller),
    invoice_type: asString(args.invoiceType),
    city: asString(args.city),
    category: asString(args.category),
    subcategory: asString(args.subcategory),
    parse_failed: args.parseFailed,
    notes: asString(args.notes),
  };

  const invoice = await invoiceService.createInvoice(invoiceData, tenantId);
  return { meta: {}, data: { invoice } };
}

export async function invoices_update_invoice(args, ctx) {
  const tenantId = requireSkillTenant(ctx, 'invoices.update_invoice');
  const userId = parsePositiveInt(ctx.userId, 'userId', true);
  const invoiceId = asString(args.invoiceId);

  if (!invoiceId) {
    const err = new Error('invoiceId is required');
    err.code = 'INVALID_ARGUMENT';
    throw err;
  }

  const updates = {};
  if (args.notes !== undefined) updates.notes = asString(args.notes);
  if (args.category !== undefined) updates.category = asString(args.category);
  if (args.amount !== undefined) updates.amount = asNumber(args.amount);
  if (args.invoice_date !== undefined) updates.invoice_date = asString(args.invoiceDate);
  if (args.invoice_number !== undefined) updates.invoice_number = asString(args.invoiceNumber);
  if (args.seller !== undefined) updates.seller = asString(args.seller);
  if (args.invoice_type !== undefined) updates.invoice_type = asString(args.invoiceType);
  if (args.city !== undefined) updates.city = asString(args.city);
  if (args.parse_failed !== undefined) updates.parse_failed = args.parseFailed;
  if (args.subcategory !== undefined) updates.subcategory = asString(args.subcategory);
  if (args.is_used !== undefined) updates.is_used = args.isUsed;
  if (args.expense_claim_id !== undefined) updates.expense_claim_id = asNumber(args.expenseClaimId);

  const invoice = await invoiceService.updateInvoice(invoiceId, userId, updates, tenantId);
  return { meta: {}, data: { invoice } };
}
