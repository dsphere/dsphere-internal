/**
 * @deprecated Use delivery-center module API (/delivery-center/capacity/*) instead.
 * This module will be removed in a future release.
 */
import prisma from '../../utils/prisma.js';
import { parseConditionOrder, validateEvaluateChoices } from './capacityAssessment.choicesValidation.js';
import {
  findEnabledEvaluationTemplateForEvaluate,
  getEnabledTemplateByIdCached,
  listTemplatesCached,
} from './capacityAssessment.configCache.js';
import { evaluateCapacity } from './capacityAssessment.engine.js';
import { expandEvaluateWithTemplateResources } from './capacityAssessment.expandEvaluate.js';
import { loadNginxEvaluateProfile } from './capacityAssessment.nginxProfile.js';

/**
 * @param {{ templateCode?: string, templateId?: string, input: { isPoc?: boolean, userCount?: number, choices?: Record<string, string> }, tenantId?: string|null }}
 */
export async function evaluateRequest({ templateCode, templateId, input, tenantId }) {
  const hasId = templateId != null && String(templateId).trim() !== '';
  const code = templateCode != null ? String(templateCode).trim() : '';

  if (!hasId && !code) {
    const err = new Error('templateCode or templateId required');
    err.code = 'CAP_TEMPLATE_INVALID';
    err.statusCode = 400;
    throw err;
  }

  let template;
  if (hasId) {
    try {
      BigInt(String(templateId).trim());
    } catch {
      const err = new Error('Invalid templateId');
      err.code = 'CAP_TEMPLATE_INVALID';
      err.statusCode = 400;
      throw err;
    }
    template = await findEnabledEvaluationTemplateForEvaluate({
      hasId: true,
      templateId: String(templateId).trim(),
      tenantId,
    });
  } else {
    template = await findEnabledEvaluationTemplateForEvaluate({ hasId: false, code, tenantId });
  }

  if (!template) {
    const err = new Error('Template not found or disabled');
    err.code = 'CAP_TEMPLATE_INVALID';
    err.statusCode = 400;
    throw err;
  }

  const configVersion = Number(template.updated_at?.getTime?.() || template.id || 1);

  try {
    const isPoc = input?.isPoc === true;
    if (!isPoc) {
      const orderCodes = [...new Set(parseConditionOrder(template.condition_order))];
      if (orderCodes.length > 0) {
        const branches = await prisma.cap_condition_branches.findMany({
          where: {
            code: { in: orderCodes },
            is_enabled: true,
            ...(tenantId ? { tenant_id: tenantId } : {}),
          },
        });
        validateEvaluateChoices({
          conditionOrderCodes: orderCodes,
          choices: input?.choices,
          branches,
        });
      }
    }
    const nginxProfile = isPoc ? null : await loadNginxEvaluateProfile();
    const base = evaluateCapacity({
      template: { id: template.id, code: template.code, condition_order: template.condition_order },
      input: input || {},
      configVersion,
      nginxProfile,
    });
    return expandEvaluateWithTemplateResources(template, input || {}, base);
  } catch (e) {
    if (e.code === 'CAP_INPUT_USER_COUNT') {
      e.statusCode = 400;
    }
    throw e;
  }
}

export async function listTemplates() {
  return listTemplatesCached();
}

export async function getTemplateById(id, tenantId) {
  return getEnabledTemplateByIdCached(id, tenantId);
}

/**
 * Template row + enabled `cap_condition_branches` rows referenced by `condition_order` (order preserved).
 * @param {string} id
 * @param {string|null} tenantId
 * @returns {Promise<{ template: import('@prisma/client').cap_evaluation_templates, conditionBranches: Array<Pick<import('@prisma/client').cap_condition_branches, 'code'|'name'|'options'|'is_required'|'default_option_key'>> } | null>}
 */
export async function getTemplateDetailForPublic(id, tenantId) {
  const row = await getTemplateById(id, tenantId);
  if (!row) return null;
  const orderCodes = [...new Set(parseConditionOrder(row.condition_order))];
  if (orderCodes.length === 0) {
    return { template: row, conditionBranches: [] };
  }
  const branches = await prisma.cap_condition_branches.findMany({
    where: {
      code: { in: orderCodes },
      is_enabled: true,
      ...(tenantId ? { tenant_id: tenantId } : {}),
    },
    select: {
      code: true,
      name: true,
      options: true,
      is_required: true,
      default_option_key: true,
    },
  });
  const byCode = new Map(branches.map((b) => [b.code, b]));
  const ordered = orderCodes.map((c) => byCode.get(c)).filter((b) => b != null);
  return { template: row, conditionBranches: /** @type {typeof branches} */ (ordered) };
}

/**
 * @param {Number} snapshotId
 * @returns {Promise<{ cpu: any, memory: any, disk: any, result: any } | null>}
 */
export async function getSnapshotForAutoFill(snapshotId, tenantId) {
  const snapshot = await prisma.cap_saved_assessments.findUnique({
    where: { id: snapshotId, tenant_id: tenantId },
  });
  if (!snapshot) return null;
  const input = snapshot.evaluate_input || {};
  const result = snapshot.evaluate_result || {};
  return {
    cpu: input.cpu,
    memory: input.memory,
    disk: input.disk,
    result,
  };
}
