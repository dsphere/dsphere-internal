/**
 * Access permission denial audit: 403 from requireApiPermission (see document-prd/modules/access-control/architecture.md / prd.md).
 */
import prisma from '../../utils/prisma.js';
import { scheduleAccessDenialAutomation } from './accessPermissionDenialAutomation.service.js';

const DENIAL_KIND = {
  MISSING_PAGE_ACCESS: 'MISSING_PAGE_ACCESS',
  INSUFFICIENT_PAGE_ACCESS: 'INSUFFICIENT_PAGE_ACCESS',
};

const MAX_PATH = 512;
const MAX_PAGE_URI = 2048;

function truncatePath(p) {
  if (p == null || typeof p !== 'string') return '';
  return p.length <= MAX_PATH ? p : p.slice(0, MAX_PATH);
}

function truncatePageUri(p) {
  if (p == null || typeof p !== 'string') return null;
  const t = p.trim();
  if (!t) return null;
  return t.length <= MAX_PAGE_URI ? t : t.slice(0, MAX_PAGE_URI);
}

/**
 * @param {Object} p
 * @param {string} p.userId
 * @param {string|null} [p.userName]
 * @param {string} p.denialKind MISSING_PAGE_ACCESS | INSUFFICIENT_PAGE_ACCESS
 * @param {string[]} p.normalizedTargets Required page-access keys (e.g. ['TICKETS'])
 * @param {string} p.httpMethod
 * @param {string} p.path
 * @param {string|null} [p.pageUri] Client SPA path from `x-page-uri` (decoded).
 * @param {string|null} [p.ipAddress]
 */
export async function logAccessPermissionDenial({
  userId,
  userName,
  denialKind,
  normalizedTargets,
  httpMethod,
  path,
  pageUri,
  ipAddress,
  tenantId = null,
}) {
  try {
    const targets = Array.isArray(normalizedTargets) ? normalizedTargets : [];
    const requiredJson = JSON.stringify(targets);
    const moduleCode = targets.length ? targets[0] : null;
    const pageUriStored = truncatePageUri(pageUri);
    const tid = String(tenantId || '').trim();
    await prisma.access_permission_denials.create({
      data: {
        user_id: userId,
        user_name: userName ?? null,
        denial_kind: denialKind,
        required_permission: requiredJson,
        module_code: moduleCode,
        http_method: String(httpMethod || 'GET').slice(0, 16),
        path: truncatePath(path),
        page_uri: pageUriStored,
        ip_address: ipAddress ?? null,
        ...(tid ? { tenant_id: tid } : {}),
      },
    });
    scheduleAccessDenialAutomation({
      userId,
      userName,
      denialKind,
      normalizedTargets: targets,
      httpMethod,
      path: truncatePath(path),
      pageUri: pageUriStored,
      ipAddress,
      tenantId: String(tenantId || '').trim() || null,
    });
  } catch (err) {
    console.error('[accessPermissionDenial] log failed:', err?.message || err);
  }
}

export { DENIAL_KIND };

/**
 * @param {Object} opts
 * @returns {{ data: Array, pagination: { page, pageSize, total, totalPages } }}
 */
export async function getAccessPermissionDenials(opts = {}) {
  const tenantId = String(opts.tenantId || '').trim();
  if (!tenantId) {
    const err = new Error('Tenant context is required');
    err.code = 'TENANT_REQUIRED';
    throw err;
  }
  const page = Math.max(1, parseInt(opts.page, 10) || 1);
  const pageSize = Math.min(200, Math.max(1, parseInt(opts.pageSize, 10) || 20));
  const where = {
    tenant_id: tenantId,
    user_id: { in: [] },
  };
  const tenantUsers = await prisma.users.findMany({
    where: { tenant_id: tenantId },
    select: { id: true }
  });
  const tenantUserIds = tenantUsers.map((u) => String(u.id));
  where.user_id.in = tenantUserIds.length > 0 ? tenantUserIds : ['-1'];

  if (opts.userId) where.user_id = String(opts.userId).trim();
  if (opts.denialKind) where.denial_kind = String(opts.denialKind).trim();
  if (opts.from || opts.to) {
    where.created_at = {};
    if (opts.from) where.created_at.gte = new Date(opts.from);
    if (opts.to) where.created_at.lte = new Date(opts.to);
  }

  const [list, total] = await Promise.all([
    prisma.access_permission_denials.findMany({
      where,
      orderBy: { created_at: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.access_permission_denials.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return {
    data: list.map((row) => ({
      id: String(row.id),
      userId: row.user_id,
      userName: row.user_name,
      denialKind: row.denial_kind,
      requiredPermission: row.required_permission,
      moduleCode: row.module_code,
      httpMethod: row.http_method,
      path: row.path,
      pageUri: row.page_uri,
      ipAddress: row.ip_address,
      createdAt: row.created_at,
    })),
    pagination: { page, pageSize, total, totalPages },
  };
}
