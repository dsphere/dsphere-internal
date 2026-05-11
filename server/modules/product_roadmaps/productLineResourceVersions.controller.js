import prisma from '../../utils/prisma.js';
import { licenseService } from '../licenses/license.service.js';

const reqTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

async function ensureProductLineExists(productLineId) {
  const line = await prisma.product_lines.findUnique({
    where: { id: productLineId },
    select: { id: true }
  });
  if (!line) {
    const err = new Error('Product line not found');
    err.statusCode = 404;
    throw err;
  }
  return line;
}

export async function listResourceVersions(req, res, next) {
  try {
    const { productLineId } = req.params;
    await ensureProductLineExists(productLineId);
    const iterationId = req.query.iterationId || undefined;
    const list = await licenseService.getResourceVersionsByProductLine(productLineId, { iterationId }, reqTenantId(req));
    res.json(list);
  } catch (err) {
    if (err.statusCode === 404) {
      return res.status(404).json({ error: err.message });
    }
    next(err);
  }
}

export async function activateResourceVersion(req, res, next) {
  try {
    const { productLineId, versionId } = req.params;
    await ensureProductLineExists(productLineId);
    const row = await prisma.license_resource_versions.findUnique({
      where: { id: versionId },
      select: { id: true, product_line_id: true },
    });
    if (!row || row.product_line_id !== productLineId) {
      return res.status(404).json({ error: 'Resource version not found' });
    }
    const result = await licenseService.activateResourceVersion(versionId, reqTenantId(req));
    res.json(result);
  } catch (err) {
    if (err.statusCode === 404) {
      return res.status(404).json({ error: err.message });
    }
    if (err.message === 'Resource version not found') {
      return res.status(404).json({ error: err.message });
    }
    if (err.message && err.message.includes('not attached to a product line')) {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
}

export async function importResourceVersion(req, res, next) {
  try {
    const { productLineId } = req.params;
    await ensureProductLineExists(productLineId);
    const {
      version,
      description,
      menu_json,
      strategy_json,
      feature_json,
      all_feature_json,
      feature_group_json
    } = req.body;
    if (!version) {
      return res.status(400).json({ error: 'Version is required' });
    }
    if (!all_feature_json) {
      return res.status(400).json({ error: 'AllFeature.json is required' });
    }
    const created_by = req.headers['x-user-name'] || 'Unknown';
    const iteration_id = req.body.iteration_id || null;
    const result = await licenseService.createResourceVersion({
      version,
      description,
      menu_json,
      strategy_json,
      feature_json,
      all_feature_json,
      feature_group_json,
      created_by,
      product_line_id: productLineId,
      iteration_id
    }, reqTenantId(req));
    res.status(201).json(result);
  } catch (err) {
    if (err.statusCode === 404) {
      return res.status(404).json({ error: err.message });
    }
    if (err.message && err.message.includes('already exists')) {
      return res.status(409).json({ error: err.message });
    }
    next(err);
  }
}
