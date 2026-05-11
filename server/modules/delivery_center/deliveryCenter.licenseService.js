/**
 * License service for delivery_center module.
 * Provides CRUD operations for license_records, license_resource_versions, and license_presets tables.
 */

import { randomUUID } from 'crypto';
import prisma from '../../utils/prisma.js';
import { tenantWhere } from '../../utils/tenantScope.js';

const LICENSE_STATUS_ACTIVE = 'Active';
const LICENSE_STATUS_EXPIRING = 'Expiring';
const LICENSE_STATUS_EXPIRED = 'Expired';

/**
 * Parse a version string into [major, minor, patch, isPreRelease].
 */
const parseSemver = (v) => {
  if (!v) return null;
  const m = String(v).match(/^(\d+)\.(\d+)\.(\d+)(.*)$/);
  if (!m) return null;
  return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10), m[4] ? 1 : 0];
};

const compareSemverDesc = (a, b) => {
  const pa = parseSemver(a.version);
  const pb = parseSemver(b.version);
  if (!pa && !pb) return 0;
  if (!pa) return 1;
  if (!pb) return -1;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pb[i] - pa[i];
  }
  return pa[3] - pb[3];
};

/**
 * Validate that a product line belongs to the given tenant.
 * @param {string} tenantId
 * @param {string} productLineId
 * @returns {Promise<boolean>}
 */
const validateProductLineTenant = async (tenantId, productLineId) => {
  if (!tenantId || !productLineId) return false;
  const pl = await prisma.product_lines.findFirst({
    where: { id: productLineId, tenant_id: tenantId },
    select: { id: true },
  });
  return !!pl;
};

/**
 * List license records for a tenant, optionally filtered by product line, customer name, and type.
 * @param {string} tenantId
 * @param {string} productLineId
 * @param {{ customerName?: string, type?: string }} filters
 * @returns {Promise<Array>}
 */
async function list(tenantId, productLineId, filters = {}) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }

  const conditions = ['lr.tenant_id = ?'];
  const params = [tenantId];

  if (productLineId) {
    // Validate productLineId belongs to this tenant before querying
    const isValid = await validateProductLineTenant(tenantId, productLineId);
    if (!isValid) {
      throw new Error('Product line not found or access denied');
    }
    conditions.push('lr.resource_version_id IN (SELECT id FROM license_resource_versions WHERE product_line_id = ? AND tenant_id = ?)');
    params.push(productLineId, tenantId);
  }

  if (filters.customerName) {
    conditions.push('lr.customer_name LIKE ?');
    params.push(`%${filters.customerName}%`);
  }

  if (filters.type) {
    conditions.push('lr.type = ?');
    params.push(filters.type);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  return prisma.$queryRawUnsafe(
    `SELECT lr.*, lrv.menu_json, lrv.strategy_json
     FROM license_records lr
     LEFT JOIN license_resource_versions lrv ON lr.resource_version_id = lrv.id
     ${whereClause}
     ORDER BY lr.created_at DESC`,
    ...params
  );
}

/**
 * Get a single license record by ID.
 * @param {string} tenantId
 * @param {string} id
 * @returns {Promise<Object|null>}
 */
async function getById(tenantId, id) {
  const { whereClause, params } = tenantWhere(tenantId, 'lr');
  const rows = await prisma.$queryRawUnsafe(
    `SELECT lr.* FROM license_records lr
     INNER JOIN license_resource_versions lrv ON lr.resource_version_id = lrv.id
     WHERE lr.id = ? AND (${whereClause}) AND lrv.tenant_id = ? LIMIT 1`,
    id,
    ...params,
    tenantId
  );
  return rows?.[0] || null;
}

/**
 * Create a new license record.
 * @param {string} tenantId
 * @param {Object} data - { version, customerName, contractNumber, type, validFrom, validUntil, maxUsers, maxOrgs, configJson, licenseKey, status, createdBy }
 * @returns {Promise<Object>}
 */
async function create(tenantId, data) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  if (!data.customerName || !data.customerName.trim()) {
    throw new Error('customerName is required');
  }
  // Filter license_resource_versions by tenant_id for proper isolation
  const rows = await prisma.$queryRawUnsafe(
    `SELECT lrv.* FROM license_resource_versions lrv WHERE lrv.version = ? AND lrv.tenant_id = ? LIMIT 1`,
    data.version,
    tenantId
  );
  const resource = rows?.[0] || null;

  if (!resource) {
    throw new Error(`Resource version ${data.version} not found`);
  }

  const recordData = {
    id: randomUUID(),
    tenant_id: tenantId,
    resource_version_id: resource.id,
    resource_version: resource.version,
  };

  if (data.customerName !== undefined) recordData.customer_name = data.customerName;
  if (data.contractNumber !== undefined) recordData.contract_no = data.contractNumber || null;
  if (data.type !== undefined) recordData.type = data.type;
  if (data.validFrom) {
    // Handle YYYYMMDD format from TXT import
    const dateStr = String(data.validFrom);
    if (/^\d{8}$/.test(dateStr)) {
      recordData.valid_from = new Date(`${dateStr.slice(0,4)}-${dateStr.slice(4,6)}-${dateStr.slice(6,8)}`);
    } else {
      recordData.valid_from = new Date(data.validFrom);
    }
  }
  if (data.validUntil) {
    // Handle YYYYMMDD format from TXT import
    const dateStr = String(data.validUntil);
    if (/^\d{8}$/.test(dateStr)) {
      recordData.valid_until = new Date(`${dateStr.slice(0,4)}-${dateStr.slice(4,6)}-${dateStr.slice(6,8)}`);
    } else {
      recordData.valid_until = new Date(data.validUntil);
    }
  }

  // 验证日期逻辑：validUntil 必须晚于或等于 validFrom
  if (recordData.valid_from && recordData.valid_until) {
    if (recordData.valid_until < recordData.valid_from) {
      throw new Error('validUntil must be after or equal to validFrom');
    }
  }

  if (data.maxUsers !== undefined) recordData.max_users = data.maxUsers;
  if (data.maxOrgs !== undefined) recordData.max_orgs = data.maxOrgs;
  if (data.configJson !== undefined) recordData.config_json = data.configJson;
  if (data.licenseKey !== undefined) recordData.license_key = data.licenseKey;
  if (data.status !== undefined) recordData.status = data.status;
  if (data.createdBy !== undefined) recordData.created_by = data.createdBy;

  return await prisma.license_records.create({
    data: recordData,
  });
}

/**
 * Update a license record.
 * @param {string} tenantId
 * @param {string} id
 * @param {Object} data - { version, customerName, contractNumber, type, validFrom, validUntil, maxUsers, maxOrgs, configJson, licenseKey, status }
 * @returns {Promise<Object>}
 */
async function update(tenantId, id, data) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  const existing = await getById(tenantId, id);
  if (!existing) {
    throw new Error('License record not found');
  }

  const updateData = {};

  if (data.version) {
    // Filter license_resource_versions by tenant_id for proper isolation
    const rows = await prisma.$queryRawUnsafe(
      `SELECT lrv.* FROM license_resource_versions lrv WHERE lrv.version = ? AND lrv.tenant_id = ? LIMIT 1`,
      data.version,
      tenantId
    );
    const resource = rows?.[0] || null;
    if (!resource) {
      throw new Error(`Resource version ${data.version} not found`);
    }
    updateData.resource_version_id = resource.id;
    updateData.resource_version = resource.version;
  }

  if (data.customerName !== undefined) updateData.customer_name = data.customerName;
  if (data.contractNumber !== undefined) updateData.contract_no = data.contractNumber || null;
  if (data.type !== undefined) updateData.type = data.type;
  if (data.validFrom) updateData.valid_from = new Date(data.validFrom);
  if (data.validUntil) updateData.valid_until = new Date(data.validUntil);
  if (data.maxUsers !== undefined) {
    if (typeof data.maxUsers === 'number' && data.maxUsers < 0) {
      throw new Error('maxUsers cannot be negative');
    }
    updateData.max_users = data.maxUsers;
  }
  if (data.maxOrgs !== undefined) {
    if (typeof data.maxOrgs === 'number' && data.maxOrgs < 0) {
      throw new Error('maxOrgs cannot be negative');
    }
    updateData.max_orgs = data.maxOrgs;
  }
  if (data.configJson !== undefined) updateData.config_json = data.configJson;
  if (data.licenseKey !== undefined) updateData.license_key = data.licenseKey;
  if (data.status !== undefined) updateData.status = data.status;

  return await prisma.license_records.update({
    where: { id, tenant_id: tenantId },
    data: updateData,
  });
}

/**
 * Delete a license record.
 * @param {string} tenantId
 * @param {string} id
 * @returns {Promise<Object>}
 */
async function deleteRecord(tenantId, id) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  const row = await getById(tenantId, id);
  if (!row) {
    throw new Error('License record not found');
  }
  return await prisma.license_records.deleteMany({
    where: { id, tenant_id: tenantId },
  });
}

/**
 * Extend license validity period.
 * @param {string} tenantId
 * @param {string} id
 * @param {string|Date} newValidUntil
 * @returns {Promise<Object>}
 */
async function extend(tenantId, id, newValidUntil) {
  if (!newValidUntil) {
    throw new Error('newValidUntil is required');
  }

  if (!tenantId) {
    throw new Error('Tenant context is required');
  }

  const existing = await getById(tenantId, id);
  if (!existing) {
    throw new Error('License record not found');
  }

  const newDate = new Date(newValidUntil);
  if (isNaN(newDate.getTime())) {
    throw new Error('Invalid date format for newValidUntil');
  }

  // 展期日期不能早于今天
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (newDate < today) {
    throw new Error('newValidUntil cannot be in the past');
  }

  return await prisma.license_records.update({
    where: { id, tenant_id: tenantId },
    data: {
      valid_until: newDate,
      status: LICENSE_STATUS_ACTIVE,
    },
  });
}

/**
 * Download license record - returns formatted license data for export.
 * @param {string} tenantId
 * @param {string} id
 * @returns {Promise<Object>}
 */
async function download(tenantId, id) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  const record = await getById(tenantId, id);
  if (!record) {
    throw new Error('License record not found');
  }

  return {
    id: record.id,
    customerName: record.customer_name,
    contractNumber: record.contract_no,
    type: record.type,
    version: record.resource_version,
    validFrom: record.valid_from,
    validUntil: record.valid_until,
    maxUsers: record.max_users,
    maxOrgs: record.max_orgs,
    licenseKey: record.license_key,
    status: record.status,
    configJson: record.config_json,
  };
}

/**
 * Import license from TXT content.
 * @param {string} tenantId
 * @param {string} txtContent - raw text content to parse
 * @returns {Promise<Object>} - created license record
 */
async function importTxt(tenantId, txtContent) {
  if (!txtContent || typeof txtContent !== 'string') {
    throw new Error('Invalid TXT content');
  }

  // Simple key=value parsing for license import
  const lines = txtContent.split('\n');
  const data = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;

    const key = trimmed.substring(0, eqIndex).trim().toLowerCase();
    const value = trimmed.substring(eqIndex + 1).trim();

    switch (key) {
      case 'customer':
      case 'customer_name':
        data.customerName = value;
        break;
      case 'contract':
      case 'contract_no':
        data.contractNumber = value;
        break;
      case 'type':
        data.type = value;
        break;
      case 'version':
      case 'resource_version':
        data.version = value;
        break;
      case 'valid_from':
        data.validFrom = value;
        break;
      case 'valid_until':
        data.validUntil = value;
        break;
      case 'max_users':
        data.maxUsers = parseInt(value, 10);
        break;
      case 'max_orgs':
        data.maxOrgs = parseInt(value, 10);
        break;
      case 'license_key':
        data.licenseKey = value;
        break;
      case 'status':
        data.status = value;
        break;
    }
  }

  if (!data.version) {
    throw new Error('Version is required for license import');
  }

  return await create(tenantId, data);
}

/**
 * List resource versions for a product line with tenant isolation.
 * @param {string} tenantId
 * @param {string} productLineId
 * @returns {Promise<Array>}
 */
async function listResources(tenantId, productLineId) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  // Validate productLineId belongs to this tenant
  const isValid = await validateProductLineTenant(tenantId, productLineId);
  if (!isValid) {
    throw new Error('Product line not found or access denied');
  }
  const rows = await prisma.$queryRawUnsafe(
    `SELECT id, version, description, created_by, created_at, is_active
     FROM license_resource_versions
     WHERE product_line_id = ? AND tenant_id = ?
     ORDER BY created_at DESC`,
    productLineId,
    tenantId
  );
  rows.sort(compareSemverDesc);
  return rows;
}

/**
 * Get a single resource version by ID with tenant isolation, including full JSON configs.
 * @param {string} tenantId
 * @param {string} productLineId
 * @param {string} versionId
 * @returns {Promise<Object|null>}
 */
async function getResourceVersion(tenantId, productLineId, versionId) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  if (!productLineId) {
    throw new Error('product_line_id is required');
  }
  // Validate productLineId belongs to this tenant
  const isValid = await validateProductLineTenant(tenantId, productLineId);
  if (!isValid) {
    throw new Error('Product line not found or access denied');
  }
  const rows = await prisma.$queryRawUnsafe(
    `SELECT id, version, description, created_by, created_at, is_active,
            menu_json, strategy_json, feature_json, all_feature_json, feature_group_json
     FROM license_resource_versions
     WHERE id = ? AND product_line_id = ? AND tenant_id = ?
     LIMIT 1`,
    versionId,
    productLineId,
    tenantId
  );
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Import a resource version with tenant isolation.
 * @param {string} tenantId
 * @param {string} productLineId
 * @param {Object} data - { version, description, menu_json, strategy_json, feature_json, all_feature_json, feature_group_json, created_by }
 * @returns {Promise<Object>}
 */
async function importResource(tenantId, productLineId, data) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  // Validate productLineId belongs to this tenant
  const isValid = await validateProductLineTenant(tenantId, productLineId);
  if (!isValid) {
    throw new Error('Product line not found or access denied');
  }
  const dupRows = await prisma.$queryRawUnsafe(
    `SELECT id FROM license_resource_versions
     WHERE version = ? AND product_line_id = ? AND tenant_id = ? AND iteration_id IS NULL LIMIT 1`,
    data.version,
    productLineId,
    tenantId
  );
  if (dupRows?.length) {
    throw new Error(`Version ${data.version} already exists for this product line`);
  }

  const row = await prisma.license_resource_versions.create({
    data: {
      id: randomUUID(),
      tenant_id: tenantId,
      product_line_id: productLineId,
      version: data.version,
      description: data.description ?? null,
      menu_json: data.menu_json ?? null,
      strategy_json: data.strategy_json ?? null,
      feature_json: data.feature_json ?? null,
      all_feature_json: data.all_feature_json ?? null,
      feature_group_json: data.feature_group_json ?? null,
      created_by: data.created_by ?? null,
    },
  });

  return row;
}

/**
 * List license presets for a tenant.
 * @param {string} tenantId
 * @returns {Promise<Array>}
 */
async function listPresets(tenantId) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  const { whereClause, params } = tenantWhere(tenantId, 'lp');
  return prisma.$queryRawUnsafe(
    `SELECT lp.* FROM license_presets lp
     INNER JOIN license_resource_versions lrv ON lp.resource_version_id = lrv.id
     WHERE ${whereClause} AND lrv.tenant_id = ?
     ORDER BY lp.created_at DESC`,
    ...params,
    tenantId
  );
}

/**
 * Create a license preset.
 * @param {string} tenantId
 * @param {Object} data - { name, version, configJson, createdBy }
 * @returns {Promise<Object>}
 */
async function createPreset(tenantId, data) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  // Filter license_resource_versions by tenant_id for proper isolation
  const rows = await prisma.$queryRawUnsafe(
    `SELECT lrv.* FROM license_resource_versions lrv WHERE lrv.version = ? AND lrv.tenant_id = ? LIMIT 1`,
    data.version,
    tenantId
  );
  const resource = rows?.[0] || null;

  if (!resource) {
    throw new Error(`Resource version ${data.version} not found`);
  }

  return await prisma.license_presets.create({
    data: {
      id: randomUUID(),
      tenant_id: tenantId,
      name: data.name,
      resource_version_id: resource.id,
      resource_version: resource.version,
      config_json: data.configJson,
      created_by: data.createdBy,
    },
  });
}

/**
 * Update a license preset.
 * @param {string} tenantId
 * @param {string} id
 * @param {Object} data - { name, version, configJson }
 * @returns {Promise<Object>}
 */
async function updatePreset(tenantId, id, data) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  const updateData = {};

  if (data.version) {
    // Filter license_resource_versions by tenant_id for proper isolation
    const rows = await prisma.$queryRawUnsafe(
      `SELECT lrv.* FROM license_resource_versions lrv WHERE lrv.version = ? AND lrv.tenant_id = ? LIMIT 1`,
      data.version,
      tenantId
    );
    const resource = rows?.[0] || null;
    if (!resource) {
      throw new Error(`Resource version ${data.version} not found`);
    }
    updateData.resource_version_id = resource.id;
    updateData.resource_version = resource.version;
  }

  if (data.name !== undefined) updateData.name = data.name;
  if (data.configJson !== undefined) updateData.config_json = data.configJson;

  // Verify the preset belongs to this tenant
  const preset = await prisma.license_presets.findFirst({
    where: { id, tenant_id: tenantId },
    select: { resource_version_id: true },
  });
  if (!preset) {
    throw new Error('Preset not found');
  }
  // Verify the license_resource_version belongs to this tenant
  const rvRows = await prisma.$queryRawUnsafe(
    `SELECT id FROM license_resource_versions WHERE id = ? AND tenant_id = ? LIMIT 1`,
    preset.resource_version_id,
    tenantId
  );
  if (!rvRows?.[0]) {
    throw new Error('Preset not found');
  }

  return await prisma.license_presets.update({
    where: { id },
    data: updateData,
  });
}

/**
 * Delete a license preset.
 * @param {string} tenantId
 * @param {string} id
 * @returns {Promise<Object>}
 */
async function deletePreset(tenantId, id) {
  if (!tenantId) {
    throw new Error('Tenant context is required');
  }
  // Verify the preset belongs to this tenant
  const preset = await prisma.license_presets.findFirst({
    where: { id, tenant_id: tenantId },
    select: { resource_version_id: true },
  });
  if (!preset) {
    throw new Error('Preset not found');
  }
  // Verify the license_resource_version belongs to this tenant
  const rvRows = await prisma.$queryRawUnsafe(
    `SELECT id FROM license_resource_versions WHERE id = ? AND tenant_id = ? LIMIT 1`,
    preset.resource_version_id,
    tenantId
  );
  if (!rvRows?.[0]) {
    throw new Error('Preset not found');
  }
  return await prisma.license_presets.deleteMany({
    where: { id, tenant_id: tenantId },
  });
}

const licenseService = {
  list,
  getById,
  create,
  update,
  delete: deleteRecord,
  extend,
  download,
  importTxt,
  listResources,
  getResourceVersion,
  importResource,
  listPresets,
  createPreset,
  updatePreset,
  deletePreset,
};

export {
  licenseService,
  listResources,
  getResourceVersion,
  LICENSE_STATUS_ACTIVE,
  LICENSE_STATUS_EXPIRING,
  LICENSE_STATUS_EXPIRED,
};
