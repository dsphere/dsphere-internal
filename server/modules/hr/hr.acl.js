import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';

const normalizeRole = (role) => String(role || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');

const parseRolesHeader = (raw) => {
    if (!raw) return [];
    const serialized = String(raw || '').trim();
    if (!serialized) return [];
    let decoded = serialized;
    try {
        decoded = decodeURIComponent(serialized);
    } catch {
        decoded = serialized;
    }
    try {
        const parsed = JSON.parse(decoded);
        if (Array.isArray(parsed)) {
            return parsed.map(normalizeRole).filter(Boolean);
        }
    } catch {
        // fall through to plain token parsing
    }
    return decoded
        .split(',')
        .map(normalizeRole)
        .filter(Boolean);
};

export const parseUserContext = (req) => {
    const userIdRaw = req.headers['x-user-id'];
    const roleRaw = req.headers['x-user-role'];
    const rolesRaw = req.headers['x-user-roles'];
    const userId = Number(userIdRaw);
    return {
        id: Number.isFinite(userId) && userId > 0 ? userId : null,
        role: String(roleRaw || '').trim(),
        roles: parseRolesHeader(rolesRaw),
        pageAccess: Array.isArray(req.auth?.pageAccess) ? req.auth.pageAccess : [],
        tenantId: req.auth?.tenantId || req.resolvedTenant?.id || null
    };
};

export const ensureAuthenticated = (ctx) => {
    if (!ctx?.id) {
        const error = new Error('Unauthorized');
        error.statusCode = 401;
        throw error;
    }
};

export const ensureTenantContext = (ctx) => {
    if (!ctx?.tenantId) {
        const error = new Error('Tenant context is required');
        error.statusCode = 403;
        throw error;
    }
};

const hrPa = (ctx) => ctx.pageAccess || [];

export const canManageSalary = (ctx) =>
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'EDIT');

/** View or score another user's KPI (self handled in ensureKpiReadAccess). */
export const canManageKpi = (ctx) =>
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'READ') ||
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'EDIT');

export const canApproveLeave = (ctx) =>
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'EDIT');

export const canViewAllLeave = (ctx) =>
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'READ') ||
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'EDIT');

export const canManageOkrCompany = (ctx) =>
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'EDIT');

export const canManageOkrTeamOrMember = (ctx) =>
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'EDIT');

/** Maps objective `level` to OKR API gate module (`OKR_COMPANY` | `OKR_TEAM` | `OKR_MEMBER`). */
export const okrLevelToModule = (level) => {
    const L = String(level || '').toUpperCase();
    if (L === 'COMPANY') return 'OKR_COMPANY';
    if (L === 'TEAM') return 'OKR_TEAM';
    if (L === 'MEMBER') return 'OKR_MEMBER';
    return null;
};

/**
 * OKR data access by level: `HR` (same verb) or legacy `OKR` module, or `OKR_<LEVEL>` for COMPANY/TEAM/MEMBER.
 */
export const canAccessOkrLevelApi = (ctx, level, verb) => {
    const pa = hrPa(ctx);
    const v = String(verb || 'READ').toUpperCase();
    if (evaluatePermissionFromPageAccess(pa, 'HR', v)) return true;
    if (evaluatePermissionFromPageAccess(pa, 'OKR', v)) return true;
    const mod = okrLevelToModule(level);
    if (!mod) return false;
    return evaluatePermissionFromPageAccess(pa, mod, v);
};

export const ensureOkrLevelApiAccess = (ctx, level, verb) => {
    ensureAuthenticated(ctx);
    if (!canAccessOkrLevelApi(ctx, level, verb)) {
        throwForbidden();
    }
};

const OKR_LEVEL_ORDER = ['COMPANY', 'TEAM', 'MEMBER'];

/** Levels the actor may read (for list queries without a single-level filter). */
export const getOkrReadableLevels = (ctx) =>
    OKR_LEVEL_ORDER.filter((lvl) => canAccessOkrLevelApi(ctx, lvl, 'READ'));

export const ensureOkrAnyLevelReadAccess = (ctx) => {
    ensureAuthenticated(ctx);
    if (getOkrReadableLevels(ctx).length > 0) return;
    throwForbidden();
};

export const isOkrFeatureEnabled = () => String(process.env.HR_OKR_ENABLED || 'true').toLowerCase() !== 'false';

export const ensureSalaryReadAccess = (ctx, employeeId) => {
    ensureAuthenticated(ctx);
    if (ctx.id === Number(employeeId)) return;
    if (!canManageSalary(ctx)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

export const ensureSalaryWriteAccess = (ctx) => {
    ensureAuthenticated(ctx);
    if (!canManageSalary(ctx)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

export const ensureLeaveViewAccess = (ctx, employeeId) => {
    ensureAuthenticated(ctx);
    if (canViewAllLeave(ctx)) return;
    if (ctx.id !== Number(employeeId)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

export const ensureLeaveOwnerOrAdmin = (ctx, employeeId) => {
    ensureAuthenticated(ctx);
    if (canViewAllLeave(ctx)) return;
    if (ctx.id !== Number(employeeId)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

export const ensureLeaveApprovalAccess = (ctx) => {
    ensureAuthenticated(ctx);
    if (!canApproveLeave(ctx)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

const throwForbidden = () => {
    const error = new Error('Forbidden');
    error.statusCode = 403;
    throw error;
};

export const ensureOkrFeatureEnabled = () => {
    if (!isOkrFeatureEnabled()) {
        const error = new Error('OKR feature is disabled');
        error.statusCode = 403;
        throw error;
    }
};

/** @deprecated Prefer `ensureOkrAnyLevelReadAccess` or `ensureOkrLevelApiAccess` for OKR. */
export const ensureOkrReadAccess = (ctx) => {
    ensureAuthenticated(ctx);
};

export const ensureKpiReadAccess = (ctx, employeeId) => {
    ensureAuthenticated(ctx);
    if (ctx.id === Number(employeeId)) return;
    if (!canManageKpi(ctx)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

export const ensureOkrObjectiveCreateAccess = (ctx, payload) => {
    const level = String(payload?.level || '').toUpperCase();
    ensureOkrLevelApiAccess(ctx, level, 'EDIT');
    const ownerUserId = Number(payload?.ownerUserId || ctx.id);
    if (ownerUserId !== Number(ctx.id) && !canManageOkrCompany(ctx)) {
        throwForbidden();
    }
};

export const ensureOkrObjectiveWriteAccess = (ctx, objective) => {
    if (!objective) throwForbidden();
    const level = String(objective.level || '').toUpperCase();
    ensureOkrLevelApiAccess(ctx, level, 'EDIT');
    if (canManageOkrCompany(ctx)) return;

    const ownerUserId = Number(objective.owner_user_id || objective.ownerUserId || 0);
    const createdBy = Number(objective.created_by || objective.createdBy || 0);
    if (ctx.id !== ownerUserId && ctx.id !== createdBy) throwForbidden();
};
