import {
    getSessionCookieName,
    parseCookieHeader,
    verifySessionCookieToken
} from '../modules/auth/sessionCookie.js';
import { verifyMobileAccessToken } from '../modules/auth/mobileToken.js';

const normalizeRoleList = (roles = []) => {
    if (!Array.isArray(roles)) return [];
    return roles
        .map((role) => String(role || '').trim().toLowerCase())
        .filter(Boolean);
};

/**
 * Copy verified session payload onto request headers consumed by attachActorAuth / legacy controllers.
 * @param {import('express').Request} req
 * @param {Record<string, unknown>} sessionPayload
 */
function applySessionPayloadToHeaders(req, sessionPayload) {
    req.headers['x-user-id'] = String(sessionPayload.uid || '').trim();
    if (sessionPayload.name) {
        req.headers['x-user-name'] = encodeURIComponent(String(sessionPayload.name));
    }
    if (sessionPayload.role) {
        req.headers['x-user-role'] = encodeURIComponent(String(sessionPayload.role));
    }
    const roles = normalizeRoleList(sessionPayload.roles);
    if (roles.length > 0) {
        req.headers['x-user-roles'] = encodeURIComponent(JSON.stringify(roles));
    }
    if (Array.isArray(sessionPayload.pageAccess) && sessionPayload.pageAccess.length > 0) {
        req.headers['x-user-page-access'] = JSON.stringify(sessionPayload.pageAccess);
    }
}

function clearForgeableIdentityHeaders(req) {
    delete req.headers['x-user-id'];
    delete req.headers['x-user-name'];
    delete req.headers['x-user-role'];
    delete req.headers['x-user-roles'];
    delete req.headers['x-user-page-access'];
}

const getBearerToken = (authorizationHeader) => {
    const raw = String(authorizationHeader || '').trim();
    if (!raw) return null;
    const matched = raw.match(/^Bearer\s+(.+)$/i);
    return matched?.[1] ? matched[1].trim() : null;
};

/**
 * When `ALLOW_HEADER_AUTH=true` or `NODE_ENV=test`, client-supplied `x-user-id` is still honored
 * (Jest/supertest, E2E, optional curl). Otherwise identity comes only from the HttpOnly session cookie.
 *
 * Local `npm run dev` sets `NODE_ENV=development` and `ALLOW_HEADER_AUTH=false` (see server/package.json)
 * so browser dev matches production: session cookie only — catch auth issues early.
 * Use `npm run dev:header-auth` only when debugging header-based clients.
 */
function allowHeaderFallbackAuth() {
    if (String(process.env.ALLOW_HEADER_AUTH || '').toLowerCase() === 'true') {
        return true;
    }
    return String(process.env.NODE_ENV || '').toLowerCase() === 'test';
}

/**
 * OAuth CLI authorize endpoints accept `x-user-*` headers from the inline bridge iframe
 * even when `ALLOW_HEADER_AUTH=false`. These routes are gated by a single-use `state`
 * parameter, so forged headers can only approve a flow the caller already controls.
 */
const HEADER_AUTH_EXEMPT_PREFIXES = [
    '/api/auth/oauth/authorize/session',
    '/api/auth/oauth/cli/authorize/session'
];

function isHeaderAuthExemptPath(reqPath) {
    const normalized = String(reqPath || '').split('?')[0];
    return HEADER_AUTH_EXEMPT_PREFIXES.some((prefix) => normalized === prefix || normalized.startsWith(prefix + '/'));
}

/**
 * Prefer verified `dsphere_session` cookie over any client `x-user-id` header (forgery-resistant).
 * Runs before `attachActorAuth`.
 *
 * This middleware is async because token verification now involves per-tenant
 * key derivation which requires database access.
 */
export const attachAuthHeadersFromSessionCookie = async (req, _res, next) => {
    try {
        const cookies = parseCookieHeader(req.headers.cookie || '');
        const token = cookies[getSessionCookieName()];
        let sessionPayload = null;
        if (token) {
            try {
                sessionPayload = await verifySessionCookieToken(token);
            } catch {
                sessionPayload = null;
            }
        }
        const uidFromSession = sessionPayload && String(sessionPayload.uid || '').trim();

        if (uidFromSession) {
            applySessionPayloadToHeaders(req, sessionPayload);
            if (sessionPayload.tenantId) {
                if (!req.auth || typeof req.auth !== 'object') req.auth = {};
                req.auth.tenantId = sessionPayload.tenantId;
            }
            return next();
        }

        const bearerToken = getBearerToken(req.headers.authorization);
        let mobileAccessPayload = null;
        if (bearerToken) {
            try {
                mobileAccessPayload = await verifyMobileAccessToken(bearerToken);
            } catch {
                mobileAccessPayload = null;
            }
        }
        const uidFromMobileToken = mobileAccessPayload && String(mobileAccessPayload.uid || '').trim();
        if (uidFromMobileToken) {
            applySessionPayloadToHeaders(req, mobileAccessPayload);
            if (mobileAccessPayload.tenantId) {
                if (!req.auth || typeof req.auth !== 'object') req.auth = {};
                req.auth.tenantId = mobileAccessPayload.tenantId;
            }
            return next();
        }

        if (allowHeaderFallbackAuth() || isHeaderAuthExemptPath(req.path)) {
            return next();
        }

        clearForgeableIdentityHeaders(req);
        return next();
    } catch (error) {
        return next(error);
    }
};
