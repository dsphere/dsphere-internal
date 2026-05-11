import crypto from 'crypto';
import { getTenantMobileSigningKey } from './tenantSigningKey.js';

const ACCESS_TOKEN_TTL_MS_DEFAULT = 15 * 60 * 1000;
const REFRESH_TOKEN_TTL_MS_DEFAULT = 30 * 24 * 60 * 60 * 1000;
const TOKEN_VERSION = 'v2';

const base64urlEncode = (value) => Buffer.from(value).toString('base64url');

const base64urlDecodeToString = (value) => {
    try {
        return Buffer.from(String(value || ''), 'base64url').toString('utf8');
    } catch {
        return '';
    }
};

const parsePositiveInt = (value, fallback) => {
    const n = Number.parseInt(String(value || ''), 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
};

const getAccessTokenTtlMs = () => parsePositiveInt(
    process.env.MOBILE_ACCESS_TOKEN_TTL_MS,
    ACCESS_TOKEN_TTL_MS_DEFAULT
);

export const getRefreshTokenTtlMs = () => parsePositiveInt(
    process.env.MOBILE_REFRESH_TOKEN_TTL_MS,
    REFRESH_TOKEN_TTL_MS_DEFAULT
);

const getEnvAccessTokenSecret = () => {
    const secret = String(
        process.env.MOBILE_ACCESS_TOKEN_SECRET
        || process.env.AUTH_SESSION_SECRET
        || process.env.SESSION_SECRET
        || ''
    ).trim();
    if (!secret) {
        throw new Error('MOBILE_ACCESS_TOKEN_SECRET is not configured');
    }
    return secret;
};

const signWithKey = (key, value) => {
    const keyBuffer = Buffer.isBuffer(key) ? key : Buffer.from(key, 'utf8');
    return crypto
        .createHmac('sha256', keyBuffer)
        .update(String(value || ''))
        .digest('base64url');
};

const signWithEnvSecret = (value) => {
    const secret = getEnvAccessTokenSecret();
    return signWithKey(secret, value);
};

const buildAccessPayload = (claims = {}) => {
    const now = Date.now();
    const payload = {
        uid: String(claims.uid || claims.id || '').trim(),
        email: String(claims.email || '').trim(),
        name: String(claims.name || '').trim(),
        role: String(claims.role || '').trim(),
        roles: Array.isArray(claims.roles) ? claims.roles : [],
        tenantId: claims.tenantId ? String(claims.tenantId).trim() : null,
        pageAccess: Array.isArray(claims.pageAccess) ? claims.pageAccess : [],
        iat: now,
        exp: now + getAccessTokenTtlMs()
    };
    if (!payload.uid) {
        throw new Error('Missing uid for mobile access token payload');
    }
    return payload;
};

/**
 * Create a mobile access token (async for per-tenant key derivation).
 *
 * Token format:
 *   - With tenantId: v2:{tenantId}:{base64url-payload}.{signature}
 *     Signed with per-tenant HKDF-derived key
 *   - Without tenantId: {base64url-payload}.{signature}
 *     Signed with env-based MOBILE_ACCESS_TOKEN_SECRET
 *
 * @param {object} claims - Token claims including uid/id, email, name, role, roles, tenantId, pageAccess
 * @returns {Promise<string>} The signed token
 */
export const createMobileAccessToken = async (claims = {}) => {
    const payload = buildAccessPayload(claims);
    const encodedPayload = base64urlEncode(JSON.stringify(payload));

    if (payload.tenantId) {
        const signingKey = await getTenantMobileSigningKey(payload.tenantId);
        const signature = signWithKey(signingKey, encodedPayload);
        return `${TOKEN_VERSION}:${payload.tenantId}:${encodedPayload}.${signature}`;
    }

    const signature = signWithEnvSecret(encodedPayload);
    return `${encodedPayload}.${signature}`;
};

/**
 * Verify a mobile access token (async for per-tenant key derivation).
 *
 * Supports:
 *   - v2 tokens: v2:{tenantId}:{payload}.{sig} (per-tenant signing)
 *   - Legacy tokens without version prefix are rejected
 *
 * @param {string} token - The token to verify
 * @returns {Promise<object|null>} Parsed payload if valid, null otherwise
 */
export const verifyMobileAccessToken = async (token) => {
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

    const signingKey = await getTenantMobileSigningKey(tenantId);
    const expectedSignature = signWithKey(signingKey, encodedPayload);

    const providedBuffer = Buffer.from(providedSignature, 'base64url');
    const expectedBuffer = Buffer.from(expectedSignature, 'base64url');
    if (providedBuffer.length !== expectedBuffer.length) return null;
    if (!crypto.timingSafeEqual(providedBuffer, expectedBuffer)) return null;

    const parsed = JSON.parse(base64urlDecodeToString(encodedPayload) || '{}');
    if (parsed.tenantId !== tenantId) return null;
    if (!parsed?.uid) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return null;

    return parsed;
};

const verifyLegacyToken = (token) => {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encodedPayload, providedSignature] = parts;
    if (!encodedPayload || !providedSignature) return null;

    let expectedSignature;
    try {
        expectedSignature = signWithEnvSecret(encodedPayload);
    } catch {
        return null;
    }

    if (expectedSignature !== providedSignature) return null;

    const parsed = JSON.parse(base64urlDecodeToString(encodedPayload) || '{}');
    if (!parsed?.uid) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return null;

    return parsed;
};

export const createMobileRefreshToken = () => crypto.randomBytes(48).toString('base64url');

export const hashMobileRefreshToken = (refreshToken) => crypto
    .createHash('sha256')
    .update(String(refreshToken || ''))
    .digest('hex');
