import {
  httpMethodToVerb,
  buildApiPermissionKey,
  normalizePermissionKey,
} from '../config/permissions.js';
import { AUTOMATION_API_SECRET_VALUE } from '../constants/automationApiSecret.js';
import { logAccessPermissionDenial, DENIAL_KIND } from '../modules/audit/accessPermissionDenial.service.js';

const decodeHeaderValue = (value) => {
  if (typeof value !== 'string') return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const decodeUserNameHeader = (raw) => {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
};

const getClientIp = (req) => {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd && typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || null;
};

const MAX_PAGE_URI_HEADER = 2048;

/** SPA path from client `x-page-uri` (URL-encoded), best-effort audit only. */
const decodePageUriHeader = (raw) => {
  if (raw == null) return null;
  const s = Array.isArray(raw) ? raw[0] : raw;
  if (typeof s !== 'string' || !s.trim()) return null;
  try {
    const decoded = decodeURIComponent(s.trim());
    return decoded.length <= MAX_PAGE_URI_HEADER ? decoded : decoded.slice(0, MAX_PAGE_URI_HEADER);
  } catch {
    const t = s.trim();
    return t.length <= MAX_PAGE_URI_HEADER ? t : t.slice(0, MAX_PAGE_URI_HEADER);
  }
};

const scheduleAccessDenialLog = (req, denialKind, normalizedTargets) => {
  const uid = req.headers['x-user-id'];
  if (uid == null || String(uid).trim() === '') return;
  const userId = String(uid).trim();
  const userName = decodeUserNameHeader(req.headers['x-user-name']);
  const path = req.originalUrl || req.url || '';
  const httpMethod = req.method || 'GET';
  const ipAddress = getClientIp(req);
  const pageUri = decodePageUriHeader(req.headers['x-page-uri']);
  const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
  setImmediate(() => {
    logAccessPermissionDenial({
      userId,
      userName,
      denialKind,
      normalizedTargets,
      httpMethod,
      path,
      pageUri,
      ipAddress,
      tenantId,
    });
  });
};

const parsePageAccess = (rawPageAccess) => {
  if (!rawPageAccess) return [];
  const decoded = decodeHeaderValue(String(rawPageAccess || ''));
  if (!decoded) return [];
  try {
    const parsed = JSON.parse(decoded);
    if (Array.isArray(parsed)) return parsed.map(normalizePermissionKey).filter(Boolean);
  } catch {
    // Fall back to comma-separated parsing.
  }
  return decoded.split(',').map(normalizePermissionKey).filter(Boolean);
};

/**
 * Authenticated requests: DB-resolved list on req.auth (see document-prd/modules/access-control/architecture.md §3). Unauthenticated: header fallback for tests/compat.
 */
const getEffectivePageAccess = (req) => {
  const uid = req.auth?.userId;
  if (uid != null && Number(uid) > 0) {
    const list = req.auth.pageAccess;
    if (Array.isArray(list)) {
      return list;
    }
    return [];
  }
  return parsePageAccess(req.headers['x-user-page-access']);
};

const hasPermission = (permissions, target) => {
  const normalizedTarget = normalizePermissionKey(target);
  return permissions.includes(normalizedTarget);
};

const apiAnyAllows = (pageAccess, modules, verb) =>
  modules.some((mod) => hasPermission(pageAccess, buildApiPermissionKey(mod, verb)));

/**
 * Same rules as `requireApiPermission`, for ACL helpers (non-middleware).
 * @param {string[]|undefined|null} pageAccess
 * @param {string|string[]} moduleOrModules
 * @param {'READ'|'EDIT'|'DELETE'} verb
 */
export function evaluatePermissionFromPageAccess(pageAccess, moduleOrModules, verb) {
  const modules = (Array.isArray(moduleOrModules) ? moduleOrModules : [moduleOrModules])
    .map(normalizePermissionKey)
    .filter(Boolean);
  const pa = Array.isArray(pageAccess) ? pageAccess : [];
  if (pa.length === 0 || modules.length === 0) return false;
  const v = String(verb || 'READ').toUpperCase();
  return apiAnyAllows(pa, modules, v);
}

/**
 * @param {import('express').Request} req
 * @param {string|string[]} moduleOrModules
 * @param {'READ'|'EDIT'|'DELETE'} verb
 */
export function evaluateApiPermissionForRequest(req, moduleOrModules, verb) {
  return evaluatePermissionFromPageAccess(getEffectivePageAccess(req), moduleOrModules, verb);
}

/**
 * @param {import('express').Request} req
 * @param {string} permissionKey e.g. `API_HR_EMPLOYEES_EXPORT`
 */
export function evaluatePageAccessIncludesKey(req, permissionKey) {
  const k = normalizePermissionKey(permissionKey);
  if (!k) return false;
  const pageAccess = getEffectivePageAccess(req);
  if (!Array.isArray(pageAccess) || pageAccess.length === 0) return false;
  return pageAccess.some((p) => normalizePermissionKey(p) === k);
}

/**
 * HRM: GET `/employees/export` — granular key, not HTTP GET→READ on `API_HR_READ`.
 */
export const requireHrmEmployeeExportPermission = (req, res, next) => {
  const pageAccess = getEffectivePageAccess(req);
  if (!Array.isArray(pageAccess) || pageAccess.length === 0) {
    scheduleAccessDenialLog(req, DENIAL_KIND.MISSING_PAGE_ACCESS, ['API_HR_EMPLOYEES_EXPORT']);
    return res.status(403).json({
      error: 'Forbidden: missing page access permission',
      errorCode: 'MISSING_PAGE_ACCESS',
    });
  }
  if (!evaluatePageAccessIncludesKey(req, 'API_HR_EMPLOYEES_EXPORT')) {
    scheduleAccessDenialLog(req, DENIAL_KIND.INSUFFICIENT_PAGE_ACCESS, ['API_HR_EMPLOYEES_EXPORT']);
    return res.status(403).json({
      error: 'Forbidden: insufficient page access permission',
      errorCode: 'INSUFFICIENT_PAGE_ACCESS',
    });
  }
  return next();
};

/**
 * HRM: POST `/employees/import`, `/employees/parse-excel` — granular key, not POST→EDIT on `API_HR_EDIT`.
 */
export const requireHrmEmployeeImportPermission = (req, res, next) => {
  const pageAccess = getEffectivePageAccess(req);
  if (!Array.isArray(pageAccess) || pageAccess.length === 0) {
    scheduleAccessDenialLog(req, DENIAL_KIND.MISSING_PAGE_ACCESS, ['API_HR_EMPLOYEES_IMPORT']);
    return res.status(403).json({
      error: 'Forbidden: missing page access permission',
      errorCode: 'MISSING_PAGE_ACCESS',
    });
  }
  if (!evaluatePageAccessIncludesKey(req, 'API_HR_EMPLOYEES_IMPORT')) {
    scheduleAccessDenialLog(req, DENIAL_KIND.INSUFFICIENT_PAGE_ACCESS, ['API_HR_EMPLOYEES_IMPORT']);
    return res.status(403).json({
      error: 'Forbidden: insufficient page access permission',
      errorCode: 'INSUFFICIENT_PAGE_ACCESS',
    });
  }
  return next();
};

/**
 * `/api/contacts` router: PUT/POST require CUSTOMERS EDIT; DELETE allows EDIT or DELETE (contact delete is further gated by `PAGE_CUSTOMERS_CONTACT_DELETE` in the controller).
 */
export const requireCustomersApiForContactsRouter = (req, res, next) => {
  const pageAccess = getEffectivePageAccess(req);
  if (!Array.isArray(pageAccess) || pageAccess.length === 0) {
    scheduleAccessDenialLog(req, DENIAL_KIND.MISSING_PAGE_ACCESS, ['API_CUSTOMERS_EDIT']);
    return res.status(403).json({
      error: 'Forbidden: missing page access permission',
      errorCode: 'MISSING_PAGE_ACCESS',
    });
  }
  const method = String(req.method || 'GET').toUpperCase();
  let allowed = false;
  const mods = ['CUSTOMERS'];
  if (method === 'DELETE') {
    allowed =
      apiAnyAllows(pageAccess, mods, 'DELETE') || apiAnyAllows(pageAccess, mods, 'EDIT');
  } else if (method === 'PUT' || method === 'POST') {
    allowed = apiAnyAllows(pageAccess, mods, 'EDIT');
  } else {
    allowed = apiAnyAllows(pageAccess, mods, 'READ');
  }
  if (!allowed) {
    scheduleAccessDenialLog(req, DENIAL_KIND.INSUFFICIENT_PAGE_ACCESS, ['API_CUSTOMERS_EDIT']);
    return res.status(403).json({
      error: 'Forbidden: insufficient page access permission',
      errorCode: 'INSUFFICIENT_PAGE_ACCESS',
    });
  }
  return next();
};

/**
 * Global API gate (see document-prd/modules/access-control/api.md §2): require `API_<MODULE>_<VERB>` (HTTP method → READ/EDIT/DELETE).
 *
 * @param {string|string[]} moduleOrModules - API module segment(s), e.g. `TICKETS` or `['QA','PRODUCT_ROADMAP']` (OR).
 */
export const requireApiPermission = (moduleOrModules) => {
  const modules = (Array.isArray(moduleOrModules) ? moduleOrModules : [moduleOrModules])
    .map(normalizePermissionKey)
    .filter(Boolean);

  if (modules.length === 0) {
    return (_req, res, next) => next();
  }

  return (req, res, next) => {
    const verb = httpMethodToVerb(req.method);
    const normalizedTargets = modules.map((m) => buildApiPermissionKey(m, verb));

    const pageAccess = getEffectivePageAccess(req);
    if (pageAccess.length === 0) {
      scheduleAccessDenialLog(req, DENIAL_KIND.MISSING_PAGE_ACCESS, normalizedTargets);
      return res.status(403).json({
        error: 'Forbidden: missing page access permission',
        errorCode: 'MISSING_PAGE_ACCESS',
      });
    }

    const allowed = apiAnyAllows(pageAccess, modules, verb);

    if (!allowed) {
      scheduleAccessDenialLog(req, DENIAL_KIND.INSUFFICIENT_PAGE_ACCESS, normalizedTargets);
      return res.status(403).json({
        error: 'Forbidden: insufficient page access permission',
        errorCode: 'INSUFFICIENT_PAGE_ACCESS',
      });
    }

    return next();
  };
};

/**
 * Require a resolved actor (`attachActorAuth`): rejects unauthenticated requests without relying on forgeable headers.
 * Use for endpoints that should be available to any logged-in user but not anonymous (e.g. client log ingest).
 */
export const requireAuthenticatedActor = (req, res, next) => {
  const uid = req.auth?.userId;
  if (uid != null && Number(uid) > 0) {
    return next();
  }
  return res.status(401).json({ error: 'Unauthorized' });
};

/**
 * @deprecated Misleading name: identical to `requireApiPermission` (API_* keys only; no legacy page-key fallback).
 * Prefer `requireApiPermission` in new code.
 */
export const requireAnyPageAccess = requireApiPermission;

/**
 * `/api/automation/*` (cursor-agent, dsphere-flow, CI): bypasses the page-access gate when the
 * caller sends the AUTOMATION_API_SECRET environment variable via `x-automation-secret` or
 * `Authorization: Bearer <secret>`. If AUTOMATION_API_SECRET is not configured,
 * automation endpoints are disabled. Otherwise falls back to
 * `requireApiPermission(['PRODUCT_ROADMAP','RD_PROJECTS'])` (session / `x-user-page-access`).
 */
export const allowAutomationSecretOrApiPermission = (() => {
  const requireAutomationModules = requireApiPermission(['PRODUCT_ROADMAP', 'RD_PROJECTS']);
  const expected = AUTOMATION_API_SECRET_VALUE;
  const isEnabled = isAutomationEnabled();
  return (req, res, next) => {
    // If automation secret is not configured, reject all requests
    if (!isEnabled) {
      return res.status(503).json({ error: 'Automation API is not configured. Set AUTOMATION_API_SECRET environment variable.' });
    }
    // Prefer req.get: case-insensitive and matches real clients (Apifox, curl, fetch).
    const rawHeader =
      req.get('x-automation-secret') ?? req.headers['x-automation-secret'];
    const header = typeof rawHeader === 'string' ? rawHeader.trim() : '';
    const auth = req.get('authorization') ?? req.headers.authorization;
    const bearer =
      typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')
        ? auth.slice(7).trim()
        : '';
    if (header === expected || bearer === expected) {
      return next();
    }
    return requireAutomationModules(req, res, next);
  };
})();
