/**
 * @deprecated Use delivery-center module API (/delivery-center/capacity/*) instead.
 */
import * as service from './capacityAssessment.service.js';
import * as adminService from './capacityAssessment.admin.service.js';
import * as savedService from './capacityAssessment.saved.service.js';
import { serializeRow } from './capacityAssessment.serialize.js';
import {
  CAPACITY_CONFIG_VERSION_HEADER,
  configVersionFromTemplateRow,
  maxConfigVersionFromTemplateRows,
} from './capacityAssessment.versioning.js';

function sendError(res, err) {
  const mapped = mapPrismaClientError(err);
  const status = mapped.statusCode || 500;
  const code = mapped.code || 'CAP_INTERNAL';
  const body = { error: mapped.message || 'Internal error', code };
  if (err && typeof err === 'object' && 'missing' in err && Array.isArray(/** @type {{ missing?: unknown }} */ (err).missing)) {
    body.missing = /** @type {{ missing: string[] }} */ (err).missing;
  }
  if (status >= 500) {
    console.error('[capacity-assessment]', err);
  }
  return res.status(status).json(body);
}

/** @param {unknown} err */
function mapPrismaClientError(err) {
  if (err && typeof err === 'object' && 'code' in err) {
    const c = /** @type {{ code?: string, meta?: unknown }} */ (err);
    if (c.code === 'P2002') {
      const e = new Error('Unique constraint violation');
      e.statusCode = 409;
      e.code = 'CAP_DUPLICATE';
      return e;
    }
    if (c.code === 'P2003') {
      const e = new Error('Foreign key constraint failed');
      e.statusCode = 400;
      e.code = 'CAP_FK';
      return e;
    }
    if (c.code === 'P2025') {
      const e = new Error('Record not found');
      e.statusCode = 404;
      e.code = 'CAP_NOT_FOUND';
      return e;
    }
  }
  return /** @type {Error & { statusCode?: number, code?: string }} */ (err);
}

function resolveActorId(req) {
  const n = Number(req.user?.id ?? req.headers['x-user-id']);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function resolveTenantId(req) {
  return req.auth?.tenantId || req.resolvedTenant?.id || null;
}

export async function evaluate(req, res) {
  try {
    const { templateCode, templateId, input } = req.body || {};
    if (!templateCode && !templateId) {
      return res.status(400).json({ error: 'templateCode or templateId is required', code: 'CAP_VALIDATION' });
    }
    const result = await service.evaluateRequest({ templateCode, templateId, input, tenantId: resolveTenantId(req) });
    res.setHeader(CAPACITY_CONFIG_VERSION_HEADER, String(result.configVersion));
    return res.json(result);
  } catch (err) {
    return sendError(res, err);
  }
}

/** Same body/response as POST /evaluate; SETTINGS-only (admin preview without QUOTES/PROJECTS). */
export async function adminEvaluatePreview(req, res) {
  try {
    const { templateCode, templateId, input } = req.body || {};
    const result = await service.evaluateRequest({ templateCode, templateId, input, tenantId: resolveTenantId(req) });
    res.setHeader(CAPACITY_CONFIG_VERSION_HEADER, String(result.configVersion));
    return res.json(result);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function listTemplates(req, res) {
  try {
    const actorId = resolveActorId(req);
    if (!actorId) {
      return res.status(401).json({ error: 'Unauthorized: valid user ID required', code: 'CAP_AUTH' });
    }
    const rows = await service.listTemplates();
    const serialized = rows.map((r) => ({
      ...r,
      id: r.id.toString(),
    }));
    const configVersion = maxConfigVersionFromTemplateRows(rows);
    res.setHeader(CAPACITY_CONFIG_VERSION_HEADER, String(configVersion));
    return res.json({ templates: serialized, configVersion });
  } catch (err) {
    return sendError(res, err);
  }
}

export async function getTemplate(req, res) {
  try {
    const { id } = req.params;
    const detail = await service.getTemplateDetailForPublic(id, resolveTenantId(req));
    if (!detail) {
      return res.status(404).json({ error: 'Not found', code: 'CAP_TEMPLATE_INVALID' });
    }
    const { template: row, conditionBranches } = detail;
    const cv = configVersionFromTemplateRow(row);
    res.setHeader(CAPACITY_CONFIG_VERSION_HEADER, String(cv));
    const base = serializeRow(row);
    return res.json({
      ...base,
      id: row.id.toString(),
      configVersion: cv,
      conditionBranches: conditionBranches.map((b) => serializeRow(b)),
    });
  } catch (err) {
    return sendError(res, err);
  }
}

export async function listSavedSnapshots(req, res) {
  try {
    const result = await savedService.listSavedAssessments(req.query || {}, resolveTenantId(req));
    return res.json(result);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function createSavedSnapshot(req, res) {
  try {
    const row = await savedService.createSavedAssessment(req.body || {}, resolveActorId(req), resolveTenantId(req));
    const cv = row?.evaluate_result?.configVersion;
    if (cv != null) {
      res.setHeader(CAPACITY_CONFIG_VERSION_HEADER, String(cv));
    }
    return res.status(201).json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function getSavedSnapshot(req, res) {
  try {
    const row = await savedService.getSavedAssessmentById(req.params.id, resolveTenantId(req));
    const cv = row?.evaluate_result?.configVersion;
    if (cv != null) {
      res.setHeader(CAPACITY_CONFIG_VERSION_HEADER, String(cv));
    }
    return res.json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function updateSavedSnapshot(req, res) {
  try {
    const row = await savedService.updateSavedAssessment(req.params.id, req.body || {}, resolveTenantId(req));
    const cv = row?.evaluate_result?.configVersion;
    if (cv != null) {
      res.setHeader(CAPACITY_CONFIG_VERSION_HEADER, String(cv));
    }
    return res.json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function deleteSavedSnapshot(req, res) {
  try {
    const code = req.body?.code;
    await savedService.deleteSavedAssessment(req.params.id, {
      code,
      actorId: resolveActorId(req),
      tenantId: resolveTenantId(req),
    });
    return res.sendStatus(204);
  } catch (err) {
    return sendError(res, err);
  }
}

// --- Admin (SETTINGS API) — see capacityAssessment.routes.js ---

export async function adminListVersions(req, res) {
  try {
    const result = await adminService.listVersions({
      page: req.query.page,
      pageSize: req.query.pageSize,
      tenantId: resolveTenantId(req),
    });
    return res.json(result);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminPublishVersion(req, res) {
  try {
    const summary = req.body?.summary;
    const row = await adminService.publishVersion({
      summary,
      createdByUserId: resolveActorId(req),
      tenantId: resolveTenantId(req),
    });
    return res.status(201).json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminRollbackVersion(req, res) {
  try {
    const result = await adminService.rollbackToVersion(req.params.id, resolveTenantId(req));
    return res.json(result);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminGetVersion(req, res) {
  try {
    const row = await adminService.getVersionById(req.params.id, resolveTenantId(req));
    if (!row) return res.status(404).json({ error: 'Not found', code: 'CAP_NOT_FOUND' });
    return res.json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminExportConfig(req, res) {
  try {
    const data = await adminService.exportFullConfigSnapshot(resolveTenantId(req));
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    res.setHeader('Content-Disposition', `attachment; filename="capacity-config-${stamp}.json"`);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.json(data);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminImportConfig(req, res) {
  try {
    const result = await adminService.importFullConfigSnapshot(req.body);
    return res.json(result);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminDuplicateRecord(req, res) {
  try {
    const entity = req.body?.entity;
    const id = req.body?.id;
    if (id == null || String(id).trim() === '') {
      return res.status(400).json({ error: 'id required', code: 'CAP_VALIDATION' });
    }
    const row = await adminService.duplicateAdminEntity(entity, id, resolveTenantId(req));
    if (!row) return res.status(404).json({ error: 'Not found', code: 'CAP_NOT_FOUND' });
    return res.status(201).json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminListResourceSpecs(req, res) {
  try {
    const rows = await adminService.listResourceSpecs(resolveTenantId(req));
    return res.json({ items: rows });
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminCreateResourceSpec(req, res) {
  try {
    const row = await adminService.createResourceSpec(req.body || {}, resolveTenantId(req));
    return res.status(201).json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminUpdateResourceSpec(req, res) {
  try {
    const row = await adminService.updateResourceSpec(req.params.id, req.body || {}, resolveTenantId(req));
    return res.json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminDeleteResourceSpec(req, res) {
  try {
    await adminService.deleteResourceSpec(req.params.id, resolveTenantId(req));
    return res.status(204).send();
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminListAppServices(req, res) {
  try {
    const rows = await adminService.listAppServices(resolveTenantId(req));
    return res.json({ items: rows });
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminCreateAppService(req, res) {
  try {
    const row = await adminService.createAppService(req.body || {}, resolveTenantId(req));
    return res.status(201).json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminUpdateAppService(req, res) {
  try {
    const row = await adminService.updateAppService(req.params.id, req.body || {}, resolveTenantId(req));
    return res.json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminDeleteAppService(req, res) {
  try {
    await adminService.deleteAppService(req.params.id, resolveTenantId(req));
    return res.status(204).send();
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminListComponentTypes(req, res) {
  try {
    const rows = await adminService.listComponentTypes(resolveTenantId(req));
    return res.json({ items: rows });
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminCreateComponentType(req, res) {
  try {
    const row = await adminService.createComponentType(req.body || {}, resolveTenantId(req));
    return res.status(201).json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminUpdateComponentType(req, res) {
  try {
    const row = await adminService.updateComponentType(req.params.id, req.body || {}, resolveTenantId(req));
    return res.json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminDeleteComponentType(req, res) {
  try {
    await adminService.deleteComponentType(req.params.id, resolveTenantId(req));
    return res.status(204).send();
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminListConditionBranches(req, res) {
  try {
    const rows = await adminService.listConditionBranches(resolveTenantId(req));
    return res.json({ items: rows });
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminCreateConditionBranch(req, res) {
  try {
    const row = await adminService.createConditionBranch(req.body || {}, resolveTenantId(req));
    return res.status(201).json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminUpdateConditionBranch(req, res) {
  try {
    const row = await adminService.updateConditionBranch(req.params.id, req.body || {}, resolveTenantId(req));
    return res.json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminDeleteConditionBranch(req, res) {
  try {
    await adminService.deleteConditionBranch(req.params.id, resolveTenantId(req));
    return res.status(204).send();
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminListCalculationRules(req, res) {
  try {
    const rows = await adminService.listCalculationRules(resolveTenantId(req));
    return res.json({ items: rows });
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminCreateCalculationRule(req, res) {
  try {
    const row = await adminService.createCalculationRule(req.body || {}, resolveTenantId(req));
    return res.status(201).json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminUpdateCalculationRule(req, res) {
  try {
    const row = await adminService.updateCalculationRule(req.params.id, req.body || {}, resolveTenantId(req));
    return res.json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminDeleteCalculationRule(req, res) {
  try {
    await adminService.deleteCalculationRule(req.params.id, resolveTenantId(req));
    return res.status(204).send();
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminListTemplates(req, res) {
  try {
    const rows = await adminService.listTemplatesAdmin(resolveTenantId(req));
    return res.json({ templates: rows });
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminCreateTemplate(req, res) {
  try {
    const row = await adminService.createEvaluationTemplate(req.body || {}, resolveTenantId(req));
    return res.status(201).json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminUpdateTemplate(req, res) {
  try {
    const row = await adminService.updateEvaluationTemplate(req.params.id, req.body || {}, resolveTenantId(req));
    return res.json(row);
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminDeleteTemplate(req, res) {
  try {
    await adminService.deleteEvaluationTemplate(req.params.id, resolveTenantId(req));
    return res.status(204).send();
  } catch (err) {
    return sendError(res, err);
  }
}

export async function adminReadiness(req, res) {
  try {
    const counts = await adminService.getAdminReadinessCounts(resolveTenantId(req));
    return res.json(counts);
  } catch (err) {
    return sendError(res, err);
  }
}
