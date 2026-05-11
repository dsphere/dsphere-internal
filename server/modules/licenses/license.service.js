import prisma from '../../utils/prisma.js';
import { randomUUID } from 'crypto';
import { tenantWhere } from '../../utils/tenantScope.js';

const LICENSE_STATUS_ACTIVE = 'Active';
const LICENSE_STATUS_EXPIRING = 'Expiring';
const LICENSE_STATUS_EXPIRED = 'Expired';

/**
 * Parse a version string into [major, minor, patch, isPreRelease].
 * Handles: "8.6.0", "5.11.0-draft", "1.0.0-beta.1", etc.
 * Pre-release versions rank lower than their release counterparts.
 */
const parseSemver = (v) => {
  if (!v) return null;
  const m = String(v).match(/^(\d+)\.(\d+)\.(\d+)(.*)$/);
  if (!m) return null;
  return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10), m[4] ? 1 : 0];
};

const setLicenseResourceVersionTenant = async (id, tenantId) => {
  if (!tenantId || !id) return;
  await prisma.$executeRawUnsafe(
    'UPDATE `license_resource_versions` SET tenant_id = ? WHERE id = ?',
    tenantId,
    id
  );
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
  // Pre-release (isPreRelease=1) ranks lower than release (0); in desc order release first
  return pa[3] - pb[3];
};

const isNullIterationId = (value) => value == null || String(value).trim() === '';

export const licenseService = {
  /**
   * Create a new resource version
   * @param {Object} data - { version, description, menu_json, strategy_json, feature_json, all_feature_json, feature_group_json, created_by, product_line_id? }
   */
  async createResourceVersion(data, tenantId = null) {
    const plId = data.product_line_id ?? null;
    const iterationId = data.iteration_id ?? null;
    const { whereClause, params: tParams } = tenantWhere(tenantId, 'lrv');
    const dupRows = await prisma.$queryRawUnsafe(
      `SELECT lrv.id FROM license_resource_versions lrv
       WHERE lrv.version = ? AND lrv.product_line_id <=> ? AND lrv.iteration_id <=> ? AND (${whereClause}) LIMIT 1`,
      data.version,
      plId,
      iterationId,
      ...tParams
    );
    if (dupRows?.length) {
      throw new Error(`Version ${data.version} already exists for this product line`);
    }

    const row = await prisma.license_resource_versions.create({
      data: {
        id: randomUUID(),
        product_line_id: plId,
        iteration_id: iterationId,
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
    await setLicenseResourceVersionTenant(row.id, tenantId);
    return row;
  },

  /**
   * Get all resource versions (summary)
   */
  async getResourceVersions(tenantId = null) {
    const { whereClause, params } = tenantWhere(tenantId, 'lrv');
    return prisma.$queryRawUnsafe(
      `SELECT lrv.id, lrv.version, lrv.description, lrv.created_by, lrv.created_at, lrv.is_active
       FROM license_resource_versions lrv WHERE ${whereClause} ORDER BY lrv.created_at DESC`,
      ...params
    );
  },

  /**
   * Get resource versions for a product line.
   * @param {string} productLineId
   * @param {{ iterationId?: string }} options - if iterationId given, returns iteration snapshots; otherwise baselines only
   */
  async getResourceVersionsByProductLine(productLineId, { iterationId } = {}, tenantId = null) {
    const { whereClause, params: tParams } = tenantWhere(tenantId, 'lrv');
    let iterClause = '1=1';
    const params = iterationId
      ? [productLineId, iterationId, ...tParams]
      : [productLineId, ...tParams];
    if (iterationId) {
      iterClause = 'lrv.iteration_id = ?';
    }
    const rows = await prisma.$queryRawUnsafe(
      `SELECT lrv.id, lrv.version, lrv.description, lrv.created_by, lrv.created_at, lrv.iteration_id, lrv.is_active
       FROM license_resource_versions lrv
       WHERE lrv.product_line_id = ? AND (${iterClause}) AND (${whereClause})`,
      ...params
    );
    rows.sort(compareSemverDesc);
    if (iterationId) return rows;

    // Default list is baseline snapshots; however if the globally-active snapshot is iteration-scoped,
    // include it so consumers can still resolve the active version for this product line.
    const baselineRows = rows.filter((r) => isNullIterationId(r.iteration_id));
    const activeRow = rows.find((r) => r?.is_active === true || r?.is_active === 1 || String(r?.is_active || '').trim() === '1' || String(r?.is_active || '').toLowerCase() === 'true');
    if (!activeRow || isNullIterationId(activeRow.iteration_id)) {
      return baselineRows;
    }
    if (baselineRows.some((r) => String(r.id) === String(activeRow.id))) {
      return baselineRows;
    }
    return [activeRow, ...baselineRows];
  },

  /**
   * Mark one resource version active for its product line.
   * Clears is_active on every other row for the same product_line_id (any iteration_id, including null),
   * then sets the target row active — at most one active version per product line.
   */
  async activateResourceVersion(id, tenantId = null) {
    const target = await this.getResourceVersionById(id, tenantId);
    if (!target) {
      throw new Error('Resource version not found');
    }
    if (!target.product_line_id) {
      throw new Error('Resource version is not attached to a product line');
    }
    await prisma.$transaction([
      prisma.license_resource_versions.updateMany({
        where: {
          product_line_id: target.product_line_id,
          is_active: true,
        },
        data: { is_active: false },
      }),
      prisma.license_resource_versions.update({
        where: { id },
        data: { is_active: true },
      }),
    ]);
    return { id, is_active: true };
  },

  async getLatestResourceVersion(tenantId = null) {
    const { whereClause, params } = tenantWhere(tenantId, 'lrv');
    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM license_resource_versions lrv WHERE ${whereClause}`,
      ...params
    );
    if (!rows?.length) return null;
    rows.sort(compareSemverDesc);
    // Prefer the first official release (no pre-release suffix); fall back to first overall
    return rows.find(r => { const p = parseSemver(r.version); return p && p[3] === 0; }) || rows[0];
  },

  /**
   * Get resource version by ID with full details
   */
  async getResourceVersionById(id, tenantId = null) {
    const { whereClause, params } = tenantWhere(tenantId, 'lrv');
    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM license_resource_versions lrv WHERE lrv.id = ? AND (${whereClause})`,
      id,
      ...params
    );
    return rows?.[0] || null;
  },

  async listLicensePresets(tenantId = null) {
    const { whereClause, params } = tenantWhere(tenantId, 'lrv');
    return prisma.$queryRawUnsafe(
      `SELECT lp.* FROM license_presets lp
       INNER JOIN license_resource_versions lrv ON lp.resource_version_id = lrv.id
       WHERE ${whereClause}
       ORDER BY lp.created_at DESC`,
      ...params
    );
  },

  async createLicensePreset(data, tenantId = null) {
    const { whereClause, params: tParams } = tenantWhere(tenantId, 'lrv');
    const rows = await prisma.$queryRawUnsafe(
      `SELECT lrv.* FROM license_resource_versions lrv WHERE lrv.version = ? AND (${whereClause}) LIMIT 1`,
      data.version,
      ...tParams
    );
    const resource = rows?.[0] || null;

    if (!resource) {
      throw new Error(`Resource version ${data.version} not found`);
    }

    return await prisma.license_presets.create({
      data: {
        id: randomUUID(),
        name: data.name,
        resource_version_id: resource.id,
        resource_version: resource.version,
        config_json: data.configJson,
        created_by: data.createdBy,
      },
    });
  },

  async updateLicensePreset(id, data, tenantId = null) {
    const updateData = {};

    if (data.version) {
      const { whereClause, params: tParams } = tenantWhere(tenantId, 'lrv');
      const rows = await prisma.$queryRawUnsafe(
        `SELECT lrv.* FROM license_resource_versions lrv WHERE lrv.version = ? AND (${whereClause}) LIMIT 1`,
        data.version,
        ...tParams
      );
      const resource = rows?.[0] || null;
      if (!resource) {
        throw new Error(`Resource version ${data.version} not found`);
      }
      updateData.resource_version_id = resource.id;
      updateData.resource_version = resource.version;
    }

    if (data.name !== undefined) {
      updateData.name = data.name;
    }

    if (data.configJson !== undefined) {
      updateData.config_json = data.configJson;
    }

    if (tenantId) {
      const preset = await prisma.license_presets.findUnique({ where: { id }, select: { resource_version_id: true } });
      if (!preset) {
        throw new Error('Preset not found');
      }
      const rv = await this.getResourceVersionById(preset.resource_version_id, tenantId);
      if (!rv) {
        throw new Error('Preset not found');
      }
    }

    return await prisma.license_presets.update({
      where: { id },
      data: updateData,
    });
  },

  async deleteLicensePreset(id, tenantId = null) {
    if (tenantId) {
      const preset = await prisma.license_presets.findUnique({ where: { id }, select: { resource_version_id: true } });
      if (!preset) return { count: 0 };
      const rv = await this.getResourceVersionById(preset.resource_version_id, tenantId);
      if (!rv) return { count: 0 };
    }
    return await prisma.license_presets.deleteMany({
      where: { id },
    });
  },

  /**
   * Save resource version: create or update by version.
   * - New version number (no existing record with that version): create a NEW record, return it. Current record is unchanged.
   * - Same version as current record: update current record in place.
   * - When renameOnly is true and new version is unique: rename current record in place (do not create).
   * - Version already used by another record and forceOverwrite is true: update THAT record (overwrite it). Current record unchanged.
   * - Version already used by another record and forceOverwrite is not true: throw VERSION_EXISTS for frontend to show overwrite confirm.
   */
  async updateResourceVersion(id, data, options = { forceOverwrite: false, renameOnly: false }, tenantId = null) {
    const currentIdStr = String(id);
    const current = await this.getResourceVersionById(id, tenantId);
    if (!current) {
      throw new Error('Resource version not found');
    }
    if (!data.version || typeof data.version !== 'string' || !data.version.trim()) {
      throw new Error('Version is required for save');
    }
    const newVersion = data.version.trim();
    const updatePayload = {
      version: newVersion,
    };
    if (data.description !== undefined) updatePayload.description = data.description;
    if (data.menu_json !== undefined) updatePayload.menu_json = data.menu_json;
    if (data.strategy_json !== undefined) updatePayload.strategy_json = data.strategy_json;
    if (data.feature_json !== undefined) updatePayload.feature_json = data.feature_json;
    if (data.all_feature_json !== undefined) updatePayload.all_feature_json = data.all_feature_json;
    if (data.feature_group_json !== undefined) updatePayload.feature_group_json = data.feature_group_json;

    const { whereClause, params: tParams } = tenantWhere(tenantId, 'lrv');
    const evRows = await prisma.$queryRawUnsafe(
      `SELECT lrv.* FROM license_resource_versions lrv
       WHERE lrv.version = ? AND lrv.product_line_id <=> ? AND lrv.iteration_id <=> ? AND (${whereClause}) LIMIT 1`,
      newVersion,
      current.product_line_id,
      current.iteration_id,
      ...tParams
    );
    const existingWithVersion = evRows?.[0] || null;

    if (!existingWithVersion) {
      if (options.renameOnly === true) {
        return await prisma.license_resource_versions.update({
          where: { id },
          data: updatePayload,
        });
      }
      const newRecord = await prisma.license_resource_versions.create({
        data: {
          id: randomUUID(),
          product_line_id: current.product_line_id,
          iteration_id: current.iteration_id,
          ...updatePayload,
        },
      });
      await setLicenseResourceVersionTenant(newRecord.id, tenantId);
      return newRecord;
    }

    const existingIdStr = String(existingWithVersion.id);
    if (existingIdStr === currentIdStr) {
      return await prisma.license_resource_versions.update({
        where: { id },
        data: updatePayload,
      });
    }
    if (options.renameOnly === true) {
      const err = new Error(`Version ${newVersion} already exists`);
      err.code = 'VERSION_EXISTS';
      err.existingId = existingWithVersion.id;
      throw err;
    }
    if (options.forceOverwrite !== true) {
      const err = new Error(`Version ${newVersion} already exists`);
      err.code = 'VERSION_EXISTS';
      err.existingId = existingWithVersion.id;
      throw err;
    }
    return await prisma.license_resource_versions.update({
      where: { id: existingWithVersion.id },
      data: updatePayload,
    });
  },

  /**
   * Delete resource version
   */
  async deleteResourceVersion(id, tenantId = null) {
    if (tenantId) {
      const row = await this.getResourceVersionById(id, tenantId);
      if (!row) return { count: 0 };
    }
    return await prisma.license_resource_versions.deleteMany({
      where: { id },
    });
  },

  async listLicenseRecords(tenantId = null) {
    const { whereClause, params } = tenantWhere(tenantId, 'lrv');
    return prisma.$queryRawUnsafe(
      `SELECT lr.* FROM license_records lr
       INNER JOIN license_resource_versions lrv ON lr.resource_version_id = lrv.id
       WHERE ${whereClause}
       ORDER BY lr.created_at DESC`,
      ...params
    );
  },

  async getLicenseRecordById(id, tenantId = null) {
    const { whereClause, params } = tenantWhere(tenantId, 'lrv');
    const rows = await prisma.$queryRawUnsafe(
      `SELECT lr.* FROM license_records lr
       INNER JOIN license_resource_versions lrv ON lr.resource_version_id = lrv.id
       WHERE lr.id = ? AND (${whereClause}) LIMIT 1`,
      id,
      ...params
    );
    return rows?.[0] || null;
  },

  async getAllCustomersForLicense(tenantId = null) {
    const { whereClause, params } = tenantWhere(tenantId, 'c');
    return prisma.$queryRawUnsafe(
      `SELECT c.id, c.company_name, c.short_name FROM customers c WHERE ${whereClause} ORDER BY c.company_name ASC`,
      ...params
    );
  },

  async createLicenseRecord(data, tenantId = null) {
    const { whereClause, params: tParams } = tenantWhere(tenantId, 'lrv');
    const rows = await prisma.$queryRawUnsafe(
      `SELECT lrv.* FROM license_resource_versions lrv WHERE lrv.version = ? AND (${whereClause}) LIMIT 1`,
      data.version,
      ...tParams
    );
    const resource = rows?.[0] || null;

    if (!resource) {
      throw new Error(`Resource version ${data.version} not found`);
    }

    const recordData = {};

    recordData.id = randomUUID();
    recordData.resource_version_id = resource.id;
    recordData.resource_version = resource.version;

    if (data.customerName !== undefined) {
      recordData.customer_name = data.customerName;
    }
    if (data.contractNumber !== undefined) {
      recordData.contract_no = data.contractNumber || null;
    }
    if (data.type !== undefined) {
      recordData.type = data.type;
    }
    if (data.validFrom) {
      recordData.valid_from = new Date(data.validFrom);
    }
    if (data.validUntil) {
      recordData.valid_until = new Date(data.validUntil);
    }
    if (data.maxUsers !== undefined) {
      recordData.max_users = data.maxUsers;
    }
    if (data.maxOrgs !== undefined) {
      recordData.max_orgs = data.maxOrgs;
    }
    if (data.configJson !== undefined) {
      recordData.config_json = data.configJson;
    }
    if (data.licenseKey !== undefined) {
      recordData.license_key = data.licenseKey;
    }
    if (data.status !== undefined) {
      recordData.status = data.status;
    }
    if (data.createdBy !== undefined) {
      recordData.created_by = data.createdBy;
    }

    return await prisma.license_records.create({
      data: recordData,
    });
  },

  async updateLicenseRecord(id, data, tenantId = null) {
    if (tenantId) {
      const existing = await this.getLicenseRecordById(id, tenantId);
      if (!existing) {
        throw new Error('License record not found');
      }
    }

    const updateData = {};

    if (data.version) {
      const { whereClause, params: tParams } = tenantWhere(tenantId, 'lrv');
      const rows = await prisma.$queryRawUnsafe(
        `SELECT lrv.* FROM license_resource_versions lrv WHERE lrv.version = ? AND (${whereClause}) LIMIT 1`,
        data.version,
        ...tParams
      );
      const resource = rows?.[0] || null;
      if (!resource) {
        throw new Error(`Resource version ${data.version} not found`);
      }
      updateData.resource_version_id = resource.id;
      updateData.resource_version = resource.version;
    }

    if (data.customerName !== undefined) {
      updateData.customer_name = data.customerName;
    }
    if (data.contractNumber !== undefined) {
      updateData.contract_no = data.contractNumber || null;
    }
    if (data.type !== undefined) {
      updateData.type = data.type;
    }
    if (data.validFrom) {
      updateData.valid_from = new Date(data.validFrom);
    }
    if (data.validUntil) {
      updateData.valid_until = new Date(data.validUntil);
    }
    if (data.maxUsers !== undefined) {
      updateData.max_users = data.maxUsers;
    }
    if (data.maxOrgs !== undefined) {
      updateData.max_orgs = data.maxOrgs;
    }
    if (data.configJson !== undefined) {
      updateData.config_json = data.configJson;
    }
    if (data.licenseKey !== undefined) {
      updateData.license_key = data.licenseKey;
    }
    if (data.status !== undefined) {
      updateData.status = data.status;
    }

    return await prisma.license_records.update({
      where: { id },
      data: updateData,
    });
  },

  /**
   * Delete license record by ID
   */
  async deleteLicenseRecord(id, tenantId = null) {
    if (tenantId) {
      const row = await this.getLicenseRecordById(id, tenantId);
      if (!row) return { count: 0 };
    }
    return await prisma.license_records.deleteMany({
      where: { id },
    });
  }
};

export async function updateExpiringStatuses(tenantId) {
  const sevenDaysFromNow = new Date();
  sevenDaysFromNow.setDate(sevenDaysFromNow.getDate() + 7);

  // Set Expiring: valid_until <= 7 days from now AND status != Expired
  await prisma.license_records.updateMany({
    where: {
      tenant_id: tenantId,
      status: { not: LICENSE_STATUS_EXPIRED },
      valid_until: { lte: sevenDaysFromNow, gt: new Date() }
    },
    data: { status: LICENSE_STATUS_EXPIRING }
  });

  // Set Expired: valid_until < now AND status != Expired
  await prisma.license_records.updateMany({
    where: {
      tenant_id: tenantId,
      status: { not: LICENSE_STATUS_EXPIRED },
      valid_until: { lt: new Date() }
    },
    data: { status: LICENSE_STATUS_EXPIRED }
  });
}

export { LICENSE_STATUS_ACTIVE, LICENSE_STATUS_EXPIRING, LICENSE_STATUS_EXPIRED };
