import { Prisma } from '@prisma/client';
import prisma from '../../utils/prisma.js';
import { logAction } from '../../modules/audit/audit.service.js';
import { tenantWhere } from '../../utils/tenantScope.js';

// Helper to check if feature is used
const mapUnitCategory = (val) => {
  if (val === 'Product User') return 'Product_User';
  if (val === 'Storage Capacity') return 'Storage_Capacity';
  return val;
};

const requireTenantId = (tenantId) => {
  const normalized = String(tenantId || '').trim();
  if (!normalized) {
    const err = new Error('Tenant context is required');
    err.code = 'TENANT_REQUIRED';
    throw err;
  }
  return normalized;
};

const getTenantProductLineIds = async (tenantId) => {
  const tid = requireTenantId(tenantId);
  const { whereClause, params } = tenantWhere(tid, 'pl');
  const rows = await prisma.$queryRawUnsafe(
    `SELECT DISTINCT pl.id AS product_line_id
       FROM product_lines pl
      WHERE ${whereClause}
        AND pl.id IS NOT NULL`,
    ...params
  );
  return (rows || []).map((r) => String(r.product_line_id || '').trim()).filter(Boolean);
};

const checkFeatureUsage = async (featureName, tenantId) => {
  const tid = requireTenantId(tenantId);
  // 1. Check Orders (JSON Array)
  // Using $queryRaw for JSON_CONTAINS to ensure exact behavior matching existing raw SQL
  const orderCheck = await prisma.$queryRaw`
    SELECT COUNT(*) as count 
    FROM orders 
    WHERE tenant_id = ${tid}
    AND product_features IS NOT NULL 
    AND JSON_CONTAINS(product_features, ${JSON.stringify(featureName)})
  `;

  // 2. Check Quotes (Quote Items Description)
  const quoteCheck = await prisma.$queryRaw`
    SELECT COUNT(*) as count
      FROM quote_items qi
      JOIN quotes q ON q.id = qi.quote_id
     WHERE q.tenant_id = ${tid}
       AND qi.description = ${featureName}
  `;

  // Handle BigInt result from count(*) in raw query
  const orderCount = Number(orderCheck[0]?.count || 0);
  const quoteCount = Number(quoteCheck[0]?.count || 0);

  return {
    isUsed: orderCount > 0 || quoteCount > 0,
    message: `Cannot modify or delete feature "${featureName}" because it is currently used in ${orderCount} order(s) and ${quoteCount} quote(s).`
  };
};

const assertFeatureInTenant = async (featureId, tenantId) => {
  const lineIds = await getTenantProductLineIds(tenantId);
  if (lineIds.length === 0) {
    return null;
  }
  return prisma.product_features.findFirst({
    where: {
      id: parseInt(featureId),
      product_line_id: { in: lineIds }
    }
  });
};

// Map Prisma result to API response format
const mapToResponse = (feature) => ({
  id: feature.id.toString(),
  name: feature.name,
  description: feature.description,
  category: feature.category,
  deploymentTypes: feature.deployment_types || [],
  priceDsphere: feature.price_dsphere ? Number(feature.price_dsphere) : 0,
  minUnitLimit: feature.min_unit_limit || 1,
  isOptional: !!feature.is_optional,
  unitCategory: feature.unit_category || 'Product User',
  productLineId: feature.product_line_id || null,
  resourceMenuRef: normalizeResourceMenuRef(feature.resource_menu_ref)
});

export const getAllProductFeatures = async (tenantId = null) => {
  const tid = requireTenantId(tenantId, 'getAllProductFeatures');
  const lineIds = await getTenantProductLineIds(tenantId);
  if (lineIds.length === 0) {
    return [];
  }
  const features = await prisma.product_features.findMany({
    where: {
      tenant_id: tid,
      product_line_id: { in: lineIds }
    },
    orderBy: {
      name: 'asc'
    }
  });
  return features.map(mapToResponse);
};

export const createProductFeature = async (data, userId, userName, tenantId = null) => {
  const { name, description, category, deploymentTypes, priceDsphere, minUnitLimit, isOptional, unitCategory, productLineId, resourceMenuRef } = data;
  const tid = requireTenantId(tenantId);
  const lineIds = await getTenantProductLineIds(tid);
  const lineId = String(productLineId || '').trim();
  if (!lineId) {
    const err = new Error('产品线不能为空');
    err.code = 'PRODUCT_LINE_REQUIRED';
    throw err;
  }
  if (!lineIds.includes(lineId)) {
    const err = new Error('系统错误，请联系管理员');
    err.code = 'PRODUCT_LINE_FORBIDDEN';
    throw err;
  }

  const newFeature = await prisma.product_features.create({
    data: {
      tenant_id: tid,
      name,
      description,
      category: category || 'Functionality',
      deployment_types: deploymentTypes || [],
      price_dsphere: priceDsphere || 0,
      min_unit_limit: minUnitLimit || 1,
      is_optional: isOptional || false,
      unit_category: mapUnitCategory(unitCategory || 'Product User'),
      product_line_id: lineId,
      resource_menu_ref: Array.isArray(resourceMenuRef) && resourceMenuRef.length > 0 ? resourceMenuRef : undefined
    }
  });

  const mappedFeature = mapToResponse(newFeature);
  await logAction(userId, userName, 'CREATE', 'ProductFeature', mappedFeature.id, `Created feature: ${name}`, null, tid);

  return mappedFeature;
};

export const updateProductFeature = async (id, data, userId, userName, tenantId = null) => {
  const { name, description, category, deploymentTypes, priceDsphere, minUnitLimit, isOptional, unitCategory, productLineId, resourceMenuRef } = data;

  // 1. Fetch current feature to check existence and tenant ownership
  const currentFeature = await assertFeatureInTenant(id, tenantId);

  if (!currentFeature) {
    throw new Error('Feature not found');
  }

  // 2. Check usage if needed
  const usage = await checkFeatureUsage(currentFeature.name, tenantId);
  if (usage.isUsed) {
    throw new Error(usage.message);
  }

  // 3. Validate target product line scope
  if (productLineId !== undefined) {
    const lineIds = await getTenantProductLineIds(tenantId);
    const lineId = String(productLineId || '').trim();
    if (!lineId) {
      const err = new Error('产品线不能为空');
      err.code = 'PRODUCT_LINE_REQUIRED';
      throw err;
    }
    if (!lineIds.includes(lineId)) {
      const err = new Error('系统错误，请联系管理员');
      err.code = 'PRODUCT_LINE_FORBIDDEN';
      throw err;
    }
  }

  // 4. Proceed with update
  const updatedFeature = await prisma.product_features.update({
    where: { id: parseInt(id) },
    data: {
      name,
      description,
      category,
      deployment_types: deploymentTypes,
      price_dsphere: priceDsphere,
      min_unit_limit: minUnitLimit,
      is_optional: isOptional,
      unit_category: mapUnitCategory(unitCategory),
      product_line_id: productLineId !== undefined ? (productLineId || null) : undefined,
      resource_menu_ref: resourceMenuRef !== undefined
        ? (Array.isArray(resourceMenuRef) && resourceMenuRef.length > 0 ? resourceMenuRef : Prisma.DbNull)
        : undefined
    }
  });

  const mappedFeature = mapToResponse(updatedFeature);
  await logAction(userId, userName, 'UPDATE', 'ProductFeature', id, `Updated feature: ${name}`, null, tenantId);

  return mappedFeature;
};

export const deleteProductFeature = async (id, userId, userName, tenantId = null) => {
  // 1. Fetch current feature
  const currentFeature = await assertFeatureInTenant(id, tenantId);

  if (!currentFeature) {
    throw new Error('Feature not found');
  }

  // 2. Check usage
  const usage = await checkFeatureUsage(currentFeature.name, tenantId);
  if (usage.isUsed) {
    throw new Error(usage.message);
  }

  // 3. Proceed with delete
  await prisma.product_features.delete({
    where: { id: parseInt(id) }
  });

  await logAction(userId, userName, 'DELETE', 'ProductFeature', id, 'Deleted feature', null, tenantId);
  return { message: 'Feature deleted successfully' };
};
function normalizeResourceMenuRef(raw) {
  if (!raw) return null;
  if (Array.isArray(raw)) return raw.length > 0 ? raw : null;
  if (typeof raw === 'object' && raw.v === 1) return [raw];
  return null;
}

