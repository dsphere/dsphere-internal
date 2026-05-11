import { evaluatePermissionFromPageAccess } from '../../middleware/pageAccess.js';
import { UI_HRM_EMPLOYEES_EXPORT, UI_HRM_EMPLOYEES_IMPORT, normalizePermissionKey } from '../../config/permissions.js';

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
        pageAccess: Array.isArray(req.auth?.pageAccess) ? req.auth.pageAccess : []
    };
};

export const ensureAuthenticated = (ctx) => {
    if (!ctx?.id) {
        const error = new Error('Unauthorized');
        error.statusCode = 401;
        throw error;
    }
};

export const ensureHrmFeatureEnabled = () => {
    const enabled = String(process.env.HRM_ENABLED || 'true').toLowerCase() !== 'false';
    if (!enabled) {
        const error = new Error('HRM feature is disabled');
        error.statusCode = 403;
        throw error;
    }
};

const hrPa = (ctx) => ctx.pageAccess || [];

const hasPageAccessKey = (ctx, key) => {
    const k = normalizePermissionKey(key);
    if (!k) return false;
    return hrPa(ctx).some((p) => normalizePermissionKey(p) === k);
};

export const canManageHrmMaster = (ctx) =>
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'EDIT');

export const canReadHrmMaster = (ctx) =>
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'READ') ||
    evaluatePermissionFromPageAccess(hrPa(ctx), 'HR', 'EDIT');

export const ensureHrmMasterReadAccess = (ctx) => {
    ensureAuthenticated(ctx);
    if (!canReadHrmMaster(ctx)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

export const ensureHrmMasterWriteAccess = (ctx) => {
    ensureAuthenticated(ctx);
    if (!canManageHrmMaster(ctx)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

export const ensureHrmEmployeeExportAccess = (ctx) => {
    ensureAuthenticated(ctx);
    if (!hasPageAccessKey(ctx, UI_HRM_EMPLOYEES_EXPORT)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

export const ensureHrmEmployeeImportAccess = (ctx) => {
    ensureAuthenticated(ctx);
    if (!hasPageAccessKey(ctx, UI_HRM_EMPLOYEES_IMPORT)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};
