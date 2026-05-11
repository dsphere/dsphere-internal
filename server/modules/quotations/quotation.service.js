import prisma from '../../utils/prisma.js';
import { requireTenantId, tenantWhere } from '../../utils/tenantScope.js';

async function quotationBelongsToTenant(quotationId, tenantId) {
  const tw = tenantWhere(requireTenantId(tenantId, 'quotationBelongsToTenant'));
  const rows = await prisma.$queryRawUnsafe(
    `SELECT 1 AS ok FROM quotations WHERE id = ? AND ${tw.whereClause}`,
    Number(quotationId),
    ...tw.params
  );
  return Boolean(rows?.length);
}

async function setQuotationTenant(quotationId, tenantId) {
  if (!tenantId) return;
  await prisma.$executeRawUnsafe(
    'UPDATE `quotations` SET tenant_id = ? WHERE id = ?',
    tenantId,
    Number(quotationId)
  );
}

/**
 * Find tier rule matching head_count (min_count <= head_count <= max_count or max_count null).
 */
async function findTierRule(ruleId, headCount) {
  if (ruleId == null || headCount == null) return null;
  const rules = await prisma.quotation_tier_rules.findMany({
    where: { rule_id: Number(ruleId) },
    orderBy: { min_count: 'asc' }
  });
  const count = Number(headCount);
  for (const r of rules) {
    const min = Number(r.min_count);
    const max = r.max_count != null ? Number(r.max_count) : Infinity;
    if (count >= min && count <= max) return r;
  }
  return null;
}

/**
 * Recompute line totals and quotation total; persist.
 */
export async function recalculateQuotationAmounts(quotationId, tenantId = null) {
  if (!(await quotationBelongsToTenant(quotationId, tenantId))) return null;
  const q = await prisma.quotations.findUnique({
    where: { id: Number(quotationId) },
    include: {
      quotation_lines: true,
      quotation_templates: { select: { tiered_rule_id: true } }
    }
  });
  if (!q) return null;
  const tierRule = await findTierRule(q.quotation_templates?.tiered_rule_id ?? null, q.head_count);
  const totalDiscountRate = q.total_discount_rate != null ? Number(q.total_discount_rate) : 1;
  let totalBeforeDiscount = 0;
  const tierUnitPrice = tierRule?.unit_price != null ? Number(tierRule.unit_price) : null;
  const tierDiscountRate = tierRule?.discount_rate != null ? Number(tierRule.discount_rate) : null;

  for (const line of q.quotation_lines) {
    const qty = Number(line.quantity);
    const unitPrice = Number(line.unit_price);
    let lineBeforeDiscount = qty * (tierUnitPrice ?? unitPrice);
    if (tierDiscountRate != null) lineBeforeDiscount *= tierDiscountRate;
    const lineDiscRate = line.line_discount_rate != null ? Number(line.line_discount_rate) : 1;
    const lineTotal = lineBeforeDiscount * lineDiscRate;
    totalBeforeDiscount += lineTotal;
    await prisma.quotation_lines.update({
      where: { id: line.id },
      data: {
        line_total_before_discount: lineBeforeDiscount,
        line_total: lineTotal
      }
    });
  }
  const totalAmount = totalBeforeDiscount * totalDiscountRate;
  await prisma.quotations.update({
    where: { id: q.id },
    data: { total_before_discount: totalBeforeDiscount, total_amount: totalAmount }
  });
  return prisma.quotations.findFirst({
    where: { id: q.id, tenant_id: requireTenantId(tenantId, 'recalculateQuotationAmounts') },
    include: {
      quotation_lines: { orderBy: { sort_order: 'asc' } },
      quotation_function_selections: true,
      quotation_templates: true,
      quotation_delivery_modes: true,
      customers: { select: { id: true, company_name: true } }
    }
  });
}

/**
 * Create quotation from template: copy lines, init function selections, then recalc amounts.
 */
export async function createQuotation(data, createdBy, tenantId = null) {
  const customerId = Number(data.customerId);
  const deliveryModeId = Number(data.deliveryModeId);
  const templateId = Number(data.templateId);
  const tid = requireTenantId(tenantId, 'createQuotation');
  const [customer, template] = await Promise.all([
    prisma.customers.findFirst({ where: { id: customerId, tenant_id: tid }, select: { id: true } }),
    prisma.quotation_templates.findFirst({
      where: { id: templateId, tenant_id: tid },
      include: { quotation_template_lines: { orderBy: { sort_order: 'asc' } } }
    })
  ]);
  if (!customer) throw new Error('Customer not found');
  if (!template) throw new Error('Template not found');
  if (template.delivery_mode_id !== deliveryModeId) throw new Error('Template does not belong to this delivery mode');
  const quotation = await prisma.quotations.create({
    data: {
      customer_id: customerId,
      delivery_mode_id: deliveryModeId,
      template_id: templateId,
      status: 'draft',
      created_by: createdBy != null ? Number(createdBy) : null
    }
  });
  const lineInserts = template.quotation_template_lines.map((tl, i) => ({
    quotation_id: quotation.id,
    function_item_id: tl.function_item_id,
    selling_unit_id: tl.selling_unit_id,
    quantity: tl.default_quantity,
    unit_price: tl.unit_price,
    line_discount_rate: null,
    line_total_before_discount: null,
    line_total: 0,
    sort_order: tl.sort_order ?? i
  }));
  await prisma.quotation_lines.createMany({ data: lineInserts });
  const functionItemIds = [...new Set(template.quotation_template_lines.map((tl) => tl.function_item_id))];
  await prisma.quotation_function_selections.createMany({
    data: functionItemIds.map((fid) => ({
      quotation_id: quotation.id,
      function_item_id: fid,
      selected: true
    }))
  });
  await setQuotationTenant(quotation.id, tenantId);
  return recalculateQuotationAmounts(quotation.id, tenantId);
}

/**
 * Update quotation: headCount, totalDiscountRate, lines, functionSelections; then recalc.
 */
export async function updateQuotation(id, data, tenantId = null) {
  const numId = Number(id);
  const quotation = await prisma.quotations.findFirst({
    where: { id: numId, tenant_id: requireTenantId(tenantId, 'updateQuotation') },
    include: { quotation_templates: { select: { tiered_rule_id: true } } }
  });
  if (!quotation) return null;
  if (!(await quotationBelongsToTenant(numId, tenantId))) return null;
  const updates = {};
  if (data.headCount !== undefined) updates.head_count = data.headCount != null ? Number(data.headCount) : null;
  if (data.totalDiscountRate !== undefined) updates.total_discount_rate = data.totalDiscountRate != null ? Number(data.totalDiscountRate) : null;
  if (Object.keys(updates).length > 0) {
    await prisma.quotations.update({ where: { id: numId }, data: updates });
  }
  if (Array.isArray(data.lines)) {
    await prisma.quotation_lines.deleteMany({ where: { quotation_id: numId } });
    if (data.lines.length > 0) {
      await prisma.quotation_lines.createMany({
        data: data.lines.map((line, i) => ({
          quotation_id: numId,
          function_item_id: Number(line.functionItemId),
          selling_unit_id: Number(line.sellingUnitId),
          quantity: Number(line.quantity ?? 0),
          unit_price: Number(line.unitPrice ?? 0),
          line_discount_rate: line.lineDiscountRate != null ? Number(line.lineDiscountRate) : null,
          line_total_before_discount: null,
          line_total: 0,
          sort_order: line.sortOrder ?? i
        }))
      });
    }
  }
  if (Array.isArray(data.functionSelections)) {
    await prisma.quotation_function_selections.deleteMany({ where: { quotation_id: numId } });
    if (data.functionSelections.length > 0) {
      await prisma.quotation_function_selections.createMany({
        data: data.functionSelections.map((sel) => ({
          quotation_id: numId,
          function_item_id: Number(sel.functionItemId),
          selected: Boolean(sel.selected)
        }))
      });
    }
  }
  return recalculateQuotationAmounts(numId, tenantId);
}

/**
 * List quotations with filters and pagination.
 */
export async function listQuotations(filters = {}, pagination = {}, tenantId = null) {
  const clauses = [];
  if (filters.customerId != null) clauses.push({ customer_id: Number(filters.customerId) });
  if (filters.deliveryModeId != null) clauses.push({ delivery_mode_id: Number(filters.deliveryModeId) });
  if (filters.status != null) clauses.push({ status: String(filters.status) });
  if (tenantId) {
    const tw = tenantWhere(tenantId);
    const rows = await prisma.$queryRawUnsafe(`SELECT id FROM quotations WHERE ${tw.whereClause}`, ...tw.params);
    const ids = rows
      .map((r) => Number(r.id))
      .filter((id) => Number.isSafeInteger(id));
    if (ids.length === 0) return { items: [], total: 0 };
    clauses.push({ id: { in: ids } });
  }
  const where = clauses.length === 0 ? {} : clauses.length === 1 ? clauses[0] : { AND: clauses };
  const page = Math.max(1, Number(pagination.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(pagination.pageSize) || 20));
  const skip = (page - 1) * pageSize;
  const [items, total] = await Promise.all([
    prisma.quotations.findMany({
      where,
      include: {
        customers: { select: { id: true, company_name: true } },
        quotation_delivery_modes: { select: { id: true, code: true, name: true } },
        quotation_templates: { select: { id: true, name: true } }
      },
      orderBy: { created_at: 'desc' },
      skip,
      take: pageSize
    }),
    prisma.quotations.count({ where })
  ]);
  return { items, total };
}

/**
 * Get quotation by id with full detail.
 */
export async function getQuotationById(id, tenantId = null) {
  const numId = Number(id);
  if (!(await quotationBelongsToTenant(numId, tenantId))) return null;
  return prisma.quotations.findUnique({
    where: { id: numId },
    include: {
      quotation_lines: { orderBy: { sort_order: 'asc' } },
      quotation_function_selections: true,
      quotation_templates: true,
      quotation_delivery_modes: true,
      customers: { select: { id: true, company_name: true, short_name: true } }
    }
  });
}
