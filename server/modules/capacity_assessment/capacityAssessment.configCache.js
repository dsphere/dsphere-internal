/**
 * Process-local cache for capacity evaluation public reads (template list + template lookup).
 * Any `cap_*` config mutation must call {@link invalidateCapacityConfigCache} after success.
 */
import prisma from '../../utils/prisma.js';

let listTemplatesCache = null;

/** @type {Map<string, import('@prisma/client').cap_evaluation_templates | null>} */
const templateById = new Map();
/** @type {Map<string, import('@prisma/client').cap_evaluation_templates | null>} */
const templateByCode = new Map();

export function invalidateCapacityConfigCache() {
  listTemplatesCache = null;
  templateById.clear();
  templateByCode.clear();
}

export async function listTemplatesCached() {
  if (listTemplatesCache) return listTemplatesCache;
  listTemplatesCache = await prisma.cap_evaluation_templates.findMany({
    where: { is_enabled: true },
    orderBy: [{ is_default: 'desc' }, { id: 'asc' }],
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      is_default: true,
      is_enabled: true,
      updated_at: true,
    },
  });
  return listTemplatesCache;
}

/**
 * @param {{ hasId: boolean, templateId?: string, code?: string, tenantId?: string|null }} p
 */
export async function findEnabledEvaluationTemplateForEvaluate(p) {
  const { hasId, templateId, code, tenantId } = p;
  const tenantWhere = tenantId ? { tenant_id: tenantId } : {};
  if (hasId) {
    const key = String(templateId).trim();
    if (templateById.has(key)) {
      const t = templateById.get(key);
      return t && t.is_enabled ? t : null;
    }
    let bid;
    try {
      bid = BigInt(key);
    } catch {
      return null;
    }
    const t = await prisma.cap_evaluation_templates.findFirst({
      where: { id: bid, is_enabled: true, ...tenantWhere },
    });
    templateById.set(key, t);
    return t;
  }
  const c = String(code ?? '').trim();
  if (templateByCode.has(c)) {
    const t = templateByCode.get(c);
    return t && t.is_enabled ? t : null;
  }
  const t = await prisma.cap_evaluation_templates.findFirst({
    where: { code: c, is_enabled: true, ...tenantWhere },
  });
  templateByCode.set(c, t);
  return t;
}

export async function getEnabledTemplateByIdCached(id, tenantId) {
  const key = String(id).trim();
  if (templateById.has(key)) {
    const t = templateById.get(key);
    return t && t.is_enabled ? t : null;
  }
  let bid;
  try {
    bid = BigInt(key);
  } catch {
    return null;
  }
  const tenantWhere = tenantId ? { tenant_id: tenantId } : {};
  const t = await prisma.cap_evaluation_templates.findFirst({
    where: { id: bid, is_enabled: true, ...tenantWhere },
  });
  templateById.set(key, t);
  return t;
}
