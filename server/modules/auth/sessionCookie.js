import crypto from 'crypto';
import { getTenantSessionSigningKey } from './tenantSigningKey.js';

const DEFAULT_COOKIE_NAME = 'dsphere_session';
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_VERSION = 'v2';

const toBase64Url = (value) => Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

const fromBase64Url = (value) => {
    const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4 || 4)) % 4);
    return Buffer.from(padded, 'base64').toString('utf8');
};

const getEnvSessionSecret = () => {
    const secret = String(
        process.env.AUTH_SESSION_SECRET
        || process.env.SESSION_SECRET
        || process.env.JWT_SECRET
        || ''
    ).trim();
    if (!secret) {
        throw new Error('Missing session signing secret. Set AUTH_SESSION_SECRET (or SESSION_SECRET/JWT_SECRET).');
    }
    return secret;
};

const getSessionTtlMs = () => {
    const parsed = Number(process.env.AUTH_SESSION_TTL_MS);
    if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_TTL_MS;
    return Math.floor(parsed);
};

const signWithKey = (key, value) => {
    const keyBuffer = Buffer.isBuffer(key) ? key : Buffer.from(key, 'utf8');
    return toBase64Url(
        crypto
            .createHmac('sha256', keyBuffer)
            .update(String(value || ''))
            .digest()
    );
};

const signWithEnvSecret = (value) => {
    const secret = getEnvSessionSecret();
    return signWithKey(secret, value);
};

export const getSessionCookieName = () => (
    String(process.env.AUTH_SESSION_COOKIE_NAME || DEFAULT_COOKIE_NAME).trim() || DEFAULT_COOKIE_NAME
);

const buildSessionPayload = (session) => {
    const now = Date.now();
    return {
        uid: String(session?.id || session?.userId || '').trim(),
        email: String(session?.email || '').trim(),
        name: String(session?.name || '').trim(),
        role: String(session?.role || '').trim(),
        roles: Array.isArray(session?.roles) ? session.roles : [],
        tenantId: session?.tenantId ? String(session.tenantId).trim() : null,
        /**
         * Do not embed merged pageAccess/permissions here. They are resolved per request from the
         * DB (`attachActorAuth` / permissionsResolver). Duplicating the full list in the cookie
         * routinely exceeds browser Set-Cookie limits (~4KB), which breaks login (cookie dropped).
         */
        pageAccess: [],
        iat: now,
        exp: now + getSessionTtlMs()
    };
};

/**
 * Create a session cookie token (async for per-tenant key derivation).
 *
 * Token format:
 *   - With tenantId: v2:{tenantId}:{base64url-payload}.{signature}
 *     Signed with per-tenant HKDF-derived key
 *   - Without tenantId: {base64url-payload}.{signature}
 *     Signed with env-based AUTH_SESSION_SECRET (for pre-tenant flows)
 *
 * @param {object} session - Session data including id/userId, email, name, role, roles, tenantId
 * @returns {Promise<string>} The signed token
 */
export const createSessionCookieToken = async (session) => {
    const payload = buildSessionPayload(session);
    if (!payload.uid) {
        throw new Error('Session user ID is required');
    }
    const encodedPayload = toBase64Url(JSON.stringify(payload));

    if (payload.tenantId) {
        const signingKey = await getTenantSessionSigningKey(payload.tenantId);
        const signature = signWithKey(signingKey, encodedPayload);
        return `${TOKEN_VERSION}:${payload.tenantId}:${encodedPayload}.${signature}`;
    }

    const signature = signWithEnvSecret(encodedPayload);
    return `${encodedPayload}.${signature}`;
};

/**
 * Verify a session cookie token (async for per-tenant key derivation).
 *
 * Supports:
 *   - v2 tokens: v2:{tenantId}:{payload}.{sig} (per-tenant signing)
 *   - Legacy tokens without version prefix are rejected
 *
 * @param {string} token - The token to verify
 * @returns {Promise<object|null>} Parsed payload if valid, null otherwise
 */
export const verifySessionCookieToken = async (token) => {
    const raw = String(token || '').trim();
    if (!raw || !raw.includes('.')) return null;

    try {
        if (raw.startsWith(`${TOKEN_VERSION}:`)) {
            return await verifyV2Token(raw);
        }

        return verifyLegacyToken(raw);
    } catch {
        return null;
    }
};

const verifyV2Token = async (token) => {
    const firstColonIdx = token.indexOf(':');
    const secondColonIdx = token.indexOf(':', firstColonIdx + 1);
    if (secondColonIdx === -1) return null;

    const tenantId = token.slice(firstColonIdx + 1, secondColonIdx);
    const rest = token.slice(secondColonIdx + 1);
    const dotIdx = rest.lastIndexOf('.');
    if (dotIdx === -1) return null;

    const encodedPayload = rest.slice(0, dotIdx);
    const providedSignature = rest.slice(dotIdx + 1);
    if (!encodedPayload || !providedSignature || !tenantId) return null;

    const signingKey = await getTenantSessionSigningKey(tenantId);
    const expectedSignature = signWithKey(signingKey, encodedPayload);

    const providedBuffer = Buffer.from(providedSignature);
    const expectedBuffer = Buffer.from(expectedSignature);
    if (providedBuffer.length !== expectedBuffer.length) return null;
    if (!crypto.timingSafeEqual(providedBuffer, expectedBuffer)) return null;

    const parsed = JSON.parse(fromBase64Url(encodedPayload));
    if (parsed.tenantId !== tenantId) return null;
    const exp = Number(parsed?.exp || 0);
    if (!Number.isFinite(exp) || exp <= Date.now()) return null;
    if (!String(parsed?.uid || '').trim()) return null;

    return parsed;
};

const verifyLegacyToken = (token) => {
    const [encodedPayload, providedSignature] = token.split('.');
    if (!encodedPayload || !providedSignature) return null;

    let expectedSignature;
    try {
        expectedSignature = signWithEnvSecret(encodedPayload);
    } catch {
        return null;
    }

    const providedBuffer = Buffer.from(providedSignature);
    const expectedBuffer = Buffer.from(expectedSignature);
    if (providedBuffer.length !== expectedBuffer.length) return null;
    if (!crypto.timingSafeEqual(providedBuffer, expectedBuffer)) return null;

    const parsed = JSON.parse(fromBase64Url(encodedPayload));
    const exp = Number(parsed?.exp || 0);
    if (!Number.isFinite(exp) || exp <= Date.now()) return null;
    if (!String(parsed?.uid || '').trim()) return null;

    return parsed;
};

export const parseCookieHeader = (cookieHeader) => {
    const raw = String(cookieHeader || '').trim();
    if (!raw) return {};
    const parts = raw.split(';');
    const parsed = {};
    for (const part of parts) {
        const [name, ...rest] = part.split('=');
        const key = String(name || '').trim();
        if (!key) continue;
        parsed[key] = decodeURIComponent(rest.join('=').trim());
    }
    return parsed;
};

export const buildSessionSetCookieValue = (token) => {
    const cookieName = getSessionCookieName();
    const maxAgeSec = Math.floor(getSessionTtlMs() / 1000);
    const cookieParts = [
        `${cookieName}=${encodeURIComponent(String(token || ''))}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${maxAgeSec}`
    ];
    if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
        cookieParts.push('Secure');
    }
    return cookieParts.join('; ');
};

export const buildClearSessionCookieValue = () => {
    const cookieName = getSessionCookieName();
    const cookieParts = [
        `${cookieName}=`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        'Max-Age=0'
    ];
    if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
        cookieParts.push('Secure');
    }
    return cookieParts.join('; ');
};
