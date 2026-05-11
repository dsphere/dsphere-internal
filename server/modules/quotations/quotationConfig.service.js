import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';

/** Error code when delivery mode is referenced and cannot be deleted */
export const DELIVERY_MODE_IN_USE = 'DELIVERY_MODE_IN_USE';

/**
 * List delivery modes. Optional filter by is_active (query param).
 * @param {{ is_active?: boolean }} opts
 */
export const listDeliveryModes = async (opts = {}, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'listDeliveryModes');
  const where = { tenant_id: tid };
  if (opts.is_active !== undefined) {
    where.is_active = Boolean(opts.is_active);
  }
  return prisma.quotation_delivery_modes.findMany({
    where,
    orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
  });
};

/**
 * Create a delivery mode.
 * @param {{ code: string, name: string, sort_order?: number, is_active?: boolean, remark?: string }} data
 */
export const createDeliveryMode = async (data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'createDeliveryMode');
  return prisma.quotation_delivery_modes.create({
    data: {
      tenant_id: tid,
      code: data.code,
      name: data.name,
      sort_order: data.sort_order ?? 0,
      is_active: data.is_active !== false,
      remark: data.remark ?? null
    }
  });
};

/**
 * Update a delivery mode by id.
 * @param {number} id
 * @param {{ code?: string, name?: string, sort_order?: number, is_active?: boolean, remark?: string }} data
 */
export const updateDeliveryMode = async (id, data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'updateDeliveryMode');
  const payload = {};
  if (data.code !== undefined) payload.code = data.code;
  if (data.name !== undefined) payload.name = data.name;
  if (data.sort_order !== undefined) payload.sort_order = data.sort_order;
  if (data.is_active !== undefined) payload.is_active = data.is_active;
  if (data.remark !== undefined) payload.remark = data.remark;
  return prisma.quotation_delivery_modes.updateMany({
    where: { id: Number(id), tenant_id: tid },
    data: payload
  });
};

/**
 * Delete a delivery mode. Throws with code DELIVERY_MODE_IN_USE if referenced.
 * @param {number} id
 */
export const deleteDeliveryMode = async (id, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'deleteDeliveryMode');
  const numId = Number(id);
  const [usedByFunctionItems, usedByTemplates, usedByQuotations] = await Promise.all([
    prisma.quotation_function_items.count({ where: { delivery_mode_id: numId, tenant_id: tid } }),
    prisma.quotation_templates.count({ where: { delivery_mode_id: numId, tenant_id: tid } }),
    prisma.quotations.count({ where: { delivery_mode_id: numId, tenant_id: tid } })
  ]);
  if (usedByFunctionItems > 0 || usedByTemplates > 0 || usedByQuotations > 0) {
    const err = new Error('Delivery mode is in use and cannot be deleted');
    err.code = DELIVERY_MODE_IN_USE;
    throw err;
  }
  await prisma.quotation_delivery_modes.deleteMany({
    where: { id: numId, tenant_id: tid }
  });
  return { message: 'Delivery mode deleted successfully' };
};

/** Error code when selling unit is referenced and cannot be deleted */
export const SELLING_UNIT_IN_USE = 'SELLING_UNIT_IN_USE';

/**
 * List selling units. Optional filter by is_active.
 * @param {{ is_active?: boolean }} opts
 */
export const listSellingUnits = async (opts = {}, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'listSellingUnits');
  const where = { tenant_id: tid };
  if (opts.is_active !== undefined) {
    where.is_active = Boolean(opts.is_active);
  }
  return prisma.quotation_selling_units.findMany({
    where,
    orderBy: { id: 'asc' }
  });
};

/**
 * Create a selling unit.
 * @param {{ name: string, unit_symbol?: string, is_active?: boolean }} data
 */
export const createSellingUnit = async (data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'createSellingUnit');
  return prisma.quotation_selling_units.create({
    data: {
      tenant_id: tid,
      name: data.name,
      unit_symbol: data.unit_symbol ?? null,
      is_active: data.is_active !== false
    }
  });
};

/**
 * Update a selling unit by id.
 */
export const updateSellingUnit = async (id, data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'updateSellingUnit');
  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.unit_symbol !== undefined) payload.unit_symbol = data.unit_symbol;
  if (data.is_active !== undefined) payload.is_active = data.is_active;
  return prisma.quotation_selling_units.updateMany({
    where: { id: Number(id), tenant_id: tid },
    data: payload
  });
};

/**
 * Delete a selling unit. Throws with code SELLING_UNIT_IN_USE if referenced.
 */
export const deleteSellingUnit = async (id, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'deleteSellingUnit');
  const numId = Number(id);
  const [usedByTemplateLines, usedByLines] = await Promise.all([
    prisma.quotation_template_lines.count({ where: { selling_unit_id: numId, tenant_id: tid } }),
    prisma.quotation_lines.count({ where: { selling_unit_id: numId, tenant_id: tid } })
  ]);
  if (usedByTemplateLines > 0 || usedByLines > 0) {
    const err = new Error('Selling unit is in use and cannot be deleted');
    err.code = SELLING_UNIT_IN_USE;
    throw err;
  }
  await prisma.quotation_selling_units.deleteMany({
    where: { id: numId, tenant_id: tid }
  });
  return { message: 'Selling unit deleted successfully' };
};

// ---------- Resource versions (read-only from license_resource_versions) ----------

/**
 * List resource versions for quotation config (id, version, description).
 */
export const listResourceVersions = async (tenantId = null) => {
  const tid = requireTenantId(tenantId, 'listResourceVersions');
  return prisma.license_resource_versions.findMany({
    where: { tenant_id: tid },
    select: { id: true, version: true, description: true, created_at: true },
    orderBy: { created_at: 'desc' }
  });
};

/**
 * Parse JSON field (may be string or object).
 * @param {unknown} raw
 * @returns {unknown}
 */
const parseJsonField = (raw) => {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
};

/**
 * Get resources of a resource version: menu_json, strategy_json, feature_json parsed.
 * @param {string} id - license_resource_versions.id
 * @param {{ type?: 'menu'|'strategy'|'feature' }} opts - optional filter
 * @returns {{ menus?: unknown, strategies?: unknown, features?: unknown }}
 */
export const getResourceVersionResources = async (id, opts = {}, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'getResourceVersionResources');
  const row = await prisma.license_resource_versions.findFirst({
    where: { id: String(id), tenant_id: tid },
    select: { menu_json: true, strategy_json: true, feature_json: true, all_feature_json: true }
  });
  if (!row) return null;
  const typeFilter = opts.type;
  const result = {};
  if (!typeFilter || typeFilter === 'menu') {
    result.menus = parseJsonField(row.menu_json);
  }
  if (!typeFilter || typeFilter === 'strategy') {
    result.strategies = parseJsonField(row.strategy_json);
  }
  if (!typeFilter || typeFilter === 'feature') {
    result.features = parseJsonField(row.feature_json);
    result.all_feature_json = parseJsonField(row.all_feature_json);
  }
  return result;
};

// ---------- Function items ----------

export const FUNCTION_ITEM_NO_RESOURCE = 'FUNCTION_ITEM_NO_RESOURCE';
export const FUNCTION_ITEM_IN_USE = 'FUNCTION_ITEM_IN_USE';

/**
 * List function items by delivery mode (with resources).
 * When productLineId is provided, only returns items for that product line.
 */
export const listFunctionItems = async (deliveryModeId, productLineId = null, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'listFunctionItems');
  const modeId = Number(deliveryModeId);
  const where = { delivery_mode_id: modeId, tenant_id: tid };
  if (productLineId != null && String(productLineId).trim() !== '') {
    where.product_line_id = String(productLineId).trim();
  }
  return prisma.quotation_function_items.findMany({
    where,
    include: {
      quotation_function_item_resources: { orderBy: { sort_order: 'asc' } }
    },
    orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
  });
};

/**
 * List function items for a product line (for "involved features" picker).
 * Returns items where product_line_id = productLineId or product_line_id is null (global).
 */
export const listFunctionItemsByProductLine = async (productLineId, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'listFunctionItemsByProductLine');
  if (!productLineId) return [];
  const lineId = String(productLineId).trim();
  const items = await prisma.quotation_function_items.findMany({
    where: {
      tenant_id: tid,
      OR: [
        { product_line_id: lineId },
        { product_line_id: null }
      ]
    },
    include: {
      quotation_delivery_modes: { select: { name: true, code: true } }
    },
    orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
  });
  return items.map((row) => ({
    id: row.id,
    product_line_id: row.product_line_id || lineId,
    feature_name: row.name,
    page_menu: row.quotation_delivery_modes?.name || row.quotation_delivery_modes?.code || '',
    description: row.description
  }));
};

/**
 * Create function item with resources. resources must have at least one entry.
 */
export const createFunctionItem = async (deliveryModeId, data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'createFunctionItem');
  const resources = Array.isArray(data.resources) ? data.resources : [];
  if (resources.length === 0) {
    const err = new Error('Function item must have at least one associated resource');
    err.code = FUNCTION_ITEM_NO_RESOURCE;
    throw err;
  }
  const modeId = Number(deliveryModeId);
  const item = await prisma.quotation_function_items.create({
    data: {
      tenant_id: tid,
      delivery_mode_id: modeId,
      resource_version_id: data.resourceVersionId,
      product_line_id: data.productLineId ?? null,
      name: data.name,
      description: data.description ?? null,
      sort_order: data.sortOrder ?? 0
    }
  });
  await prisma.quotation_function_item_resources.createMany({
    data: resources.map((r, i) => ({
      function_item_id: item.id,
      resource_type: r.resourceType,
      resource_id: String(r.resourceId),
      sort_order: i
    }))
  });
  return prisma.quotation_function_items.findFirst({
    where: { id: item.id, tenant_id: tid },
    include: { quotation_function_item_resources: { orderBy: { sort_order: 'asc' } } }
  });
};

/**
 * Update function item; if resources provided, replace all (must have at least one).
 */
export const updateFunctionItem = async (id, data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'updateFunctionItem');
  const numId = Number(id);
  if (data.resources !== undefined) {
    const resources = Array.isArray(data.resources) ? data.resources : [];
    if (resources.length === 0) {
      const err = new Error('Function item must have at least one associated resource');
      err.code = FUNCTION_ITEM_NO_RESOURCE;
      throw err;
    }
    await prisma.$transaction([
      prisma.quotation_function_item_resources.deleteMany({ where: { function_item_id: numId } }),
      prisma.quotation_function_item_resources.createMany({
        data: resources.map((r, i) => ({
          function_item_id: numId,
          resource_type: r.resourceType,
          resource_id: String(r.resourceId),
          sort_order: i
        }))
      })
    ]);
  }
  const payload = {};
  if (data.resourceVersionId !== undefined) payload.resource_version_id = data.resourceVersionId;
  if (data.productLineId !== undefined) payload.product_line_id = data.productLineId;
  if (data.name !== undefined) payload.name = data.name;
  if (data.description !== undefined) payload.description = data.description;
  if (data.sortOrder !== undefined) payload.sort_order = data.sortOrder;
  if (Object.keys(payload).length > 0) {
    await prisma.quotation_function_items.updateMany({
      where: { id: numId, tenant_id: tid },
      data: payload
    });
  }
  return prisma.quotation_function_items.findFirst({
    where: { id: numId, tenant_id: tid },
    include: { quotation_function_item_resources: { orderBy: { sort_order: 'asc' } } }
  });
};

/**
 * Delete function item. Throws FUNCTION_ITEM_IN_USE if referenced.
 */
export const deleteFunctionItem = async (id, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'deleteFunctionItem');
  const numId = Number(id);
  const [templateLines, quotationLines, selections] = await Promise.all([
    prisma.quotation_template_lines.count({ where: { function_item_id: numId, tenant_id: tid } }),
    prisma.quotation_lines.count({ where: { function_item_id: numId, tenant_id: tid } }),
    prisma.quotation_function_selections.count({ where: { function_item_id: numId, tenant_id: tid } })
  ]);
  if (templateLines > 0 || quotationLines > 0 || selections > 0) {
    const err = new Error('Function item is in use and cannot be deleted');
    err.code = FUNCTION_ITEM_IN_USE;
    throw err;
  }
  await prisma.quotation_function_items.deleteMany({ where: { id: numId, tenant_id: tid } });
  return { message: 'Function item deleted successfully' };
};

// ---------- Amount rules & tier rules ----------

/**
 * List amount rules (for quotation config).
 */
export const listAmountRules = async (tenantId = null) => {
  const tid = requireTenantId(tenantId, 'listAmountRules');
  return prisma.quotation_amount_rules.findMany({
    where: { tenant_id: tid },
    orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
  });
};

/**
 * Update amount rule (name, config). Built-in rules are editable.
 */
export const updateAmountRule = async (id, data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'updateAmountRule');
  const numId = Number(id);
  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.config !== undefined) payload.config = data.config;
  if (data.is_active !== undefined) payload.is_active = data.is_active;
  if (Object.keys(payload).length === 0) {
    return prisma.quotation_amount_rules.findFirst({ where: { id: numId, tenant_id: tid } });
  }
  return prisma.quotation_amount_rules.updateMany({
    where: { id: numId, tenant_id: tid },
    data: payload
  });
};

/**
 * List tier rules for an amount rule (ruleType=tiered).
 */
export const listTierRules = async (ruleId, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'listTierRules');
  const id = Number(ruleId);
  return prisma.quotation_tier_rules.findMany({
    where: { rule_id: id, tenant_id: tid },
    orderBy: [{ sort_order: 'asc' }, { min_count: 'asc' }]
  });
};

/**
 * Replace all tier rules for an amount rule. Items: { minCount, maxCount, unitPrice?, discountRate? }.
 */
export const replaceTierRules = async (ruleId, items, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'replaceTierRules');
  const id = Number(ruleId);
  const list = Array.isArray(items) ? items : [];
  await prisma.$transaction([
    prisma.quotation_tier_rules.deleteMany({ where: { rule_id: id, tenant_id: tid } }),
    ...(list.length
      ? [
          prisma.quotation_tier_rules.createMany({
            data: list.map((row, i) => ({
              tenant_id: tid,
              rule_id: id,
              min_count: Number(row.minCount),
              max_count: row.maxCount != null ? Number(row.maxCount) : null,
              unit_price: row.unitPrice != null ? Number(row.unitPrice) : null,
              discount_rate: row.discountRate != null ? Number(row.discountRate) : null,
              sort_order: i
            }))
          })
        ]
      : [])
  ]);
  return prisma.quotation_tier_rules.findMany({
    where: { rule_id: id, tenant_id: tid },
    orderBy: [{ sort_order: 'asc' }]
  });
};

// ---------- Templates ----------

export const TEMPLATE_IN_USE = 'TEMPLATE_IN_USE';

/**
 * List templates by delivery mode (with lines).
 */
export const listTemplates = async (deliveryModeId, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'listTemplates');
  const modeId = Number(deliveryModeId);
  return prisma.quotation_templates.findMany({
    where: { delivery_mode_id: modeId, tenant_id: tid },
    include: { quotation_template_lines: { orderBy: { sort_order: 'asc' } } },
    orderBy: [{ sort_order: 'asc' }, { id: 'asc' }]
  });
};

/**
 * Validate template line refs: function_item must belong to same delivery_mode, selling_unit must exist.
 */
async function validateTemplateLines(deliveryModeId, lines, tenantId) {
  const tid = requireTenantId(tenantId, 'validateTemplateLines');
  if (!Array.isArray(lines) || lines.length === 0) return;
  const modeId = Number(deliveryModeId);
  const functionItemIds = [...new Set(lines.map((l) => Number(l.functionItemId)).filter(Boolean))];
  const sellingUnitIds = [...new Set(lines.map((l) => Number(l.sellingUnitId)).filter(Boolean))];
  const [functionItems, sellingUnits] = await Promise.all([
    prisma.quotation_function_items.findMany({
      where: { id: { in: functionItemIds }, delivery_mode_id: modeId, tenant_id: tid },
      select: { id: true }
    }),
    prisma.quotation_selling_units.findMany({
      where: { id: { in: sellingUnitIds }, tenant_id: tid },
      select: { id: true }
    })
  ]);
  const validFunctionIds = new Set(functionItems.map((f) => f.id));
  const validSellingIds = new Set(sellingUnits.map((s) => s.id));
  for (const line of lines) {
    if (line.functionItemId != null && !validFunctionIds.has(Number(line.functionItemId))) {
      throw new Error(`Function item ${line.functionItemId} does not belong to this delivery mode`);
    }
    if (line.sellingUnitId != null && !validSellingIds.has(Number(line.sellingUnitId))) {
      throw new Error(`Selling unit ${line.sellingUnitId} not found`);
    }
  }
}

/**
 * Create template with lines.
 */
export const createTemplate = async (deliveryModeId, data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'createTemplate');
  const modeId = Number(deliveryModeId);
  const lines = Array.isArray(data.lines) ? data.lines : [];
  await validateTemplateLines(modeId, lines, tid);
  const template = await prisma.quotation_templates.create({
    data: {
      tenant_id: tid,
      name: data.name,
      delivery_mode_id: modeId,
      tiered_rule_id: data.tieredRuleId != null ? Number(data.tieredRuleId) : null,
      remark: data.remark ?? null,
      sort_order: data.sortOrder ?? 0
    }
  });
  if (lines.length > 0) {
    await prisma.quotation_template_lines.createMany({
      data: lines.map((l, i) => ({
        tenant_id: tid,
        template_id: template.id,
        function_item_id: Number(l.functionItemId),
        selling_unit_id: Number(l.sellingUnitId),
        default_quantity: Number(l.defaultQuantity ?? 0),
        unit_price: Number(l.unitPrice),
        sort_order: l.sortOrder ?? i
      }))
    });
  }
  return prisma.quotation_templates.findFirst({
    where: { id: template.id, tenant_id: tid },
    include: { quotation_template_lines: { orderBy: { sort_order: 'asc' } } }
  });
};

/**
 * Update template; replace lines in full.
 */
export const updateTemplate = async (id, data, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'updateTemplate');
  const numId = Number(id);
  const template = await prisma.quotation_templates.findFirst({
    where: { id: numId, tenant_id: tid },
    select: { delivery_mode_id: true }
  });
  if (!template) return null;
  const lines = Array.isArray(data.lines) ? data.lines : [];
  await validateTemplateLines(template.delivery_mode_id, lines, tid);
  const payload = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.tieredRuleId !== undefined) payload.tiered_rule_id = data.tieredRuleId != null ? Number(data.tieredRuleId) : null;
  if (data.remark !== undefined) payload.remark = data.remark;
  if (data.sortOrder !== undefined) payload.sort_order = data.sortOrder;
  if (Object.keys(payload).length > 0) {
    await prisma.quotation_templates.updateMany({ where: { id: numId, tenant_id: tid }, data: payload });
  }
  await prisma.quotation_template_lines.deleteMany({ where: { template_id: numId, tenant_id: tid } });
  if (lines.length > 0) {
    await prisma.quotation_template_lines.createMany({
      data: lines.map((l, i) => ({
        tenant_id: tid,
        template_id: numId,
        function_item_id: Number(l.functionItemId),
        selling_unit_id: Number(l.sellingUnitId),
        default_quantity: Number(l.defaultQuantity ?? 0),
        unit_price: Number(l.unitPrice),
        sort_order: l.sortOrder ?? i
      }))
    });
  }
  return prisma.quotation_templates.findFirst({
    where: { id: numId, tenant_id: tid },
    include: { quotation_template_lines: { orderBy: { sort_order: 'asc' } } }
  });
};

/**
 * Delete template. Throws TEMPLATE_IN_USE if referenced by quotations.
 */
export const deleteTemplate = async (id, tenantId = null) => {
  const tid = requireTenantId(tenantId, 'deleteTemplate');
  const numId = Number(id);
  const used = await prisma.quotations.count({ where: { template_id: numId, tenant_id: tid } });
  if (used > 0) {
    const err = new Error('Template is in use by quotations and cannot be deleted');
    err.code = TEMPLATE_IN_USE;
    throw err;
  }
  await prisma.quotation_templates.deleteMany({ where: { id: numId, tenant_id: tid } });
  return { message: 'Template deleted successfully' };
}
