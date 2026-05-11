/**
 * Tenant Selection Token — short-lived HMAC-signed token issued after
 * credential verification when the user belongs to multiple tenants.
 *
 * Token format: base64url(JSON payload) + "." + base64url(HMAC-SHA256 signature)
 * TTL: 5 minutes (enough for user to see and select a tenant card)
 *
 * The token is stateless — no server-side store needed.
 * On POST /api/auth/select-tenant the server verifies the signature and expiry,
 * then confirms the chosen tenantId is in the eligibleTenantIds list.
 */

import crypto from 'crypto';

const TOKEN_TTL_MS = 5 * 60 * 1000; // 5 minutes

const toBase64Url = (value) =>
    Buffer.from(value)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');

const fromBase64Url = (value) => {
    const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4 || 4)) % 4);
    return Buffer.from(padded, 'base64').toString('utf8');
};

const getSecret = () => {
    const secret = String(
        process.env.AUTH_SESSION_SECRET ||
        process.env.SESSION_SECRET ||
        process.env.JWT_SECRET ||
        ''
    ).trim();
    if (!secret) {
        throw new Error('Missing tenant token signing secret. Set AUTH_SESSION_SECRET (or SESSION_SECRET/JWT_SECRET).');
    }
    return secret;
};

const sign = (encodedPayload) => {
    const secret = getSecret();
    return toBase64Url(
        crypto
            .createHmac('sha256', secret + ':tenant-selection')
            .update(String(encodedPayload))
            .digest()
    );
};

/**
 * Create a signed tenant selection token.
 * @param {string} email
 * @param {string[]} eligibleTenantIds
 * @returns {string} signed token
 */
export const createTenantSelectionToken = (email, eligibleTenantIds) => {
    const now = Date.now();
    const payload = {
        email: String(email || '').toLowerCase().trim(),
        eligibleTenantIds: (Array.isArray(eligibleTenantIds) ? eligibleTenantIds : []).map((id) =>
            String(id ?? '').trim()
        ).filter(Boolean),
        iat: now,
        exp: now + TOKEN_TTL_MS
    };
    const encodedPayload = toBase64Url(JSON.stringify(payload));
    const signature = sign(encodedPayload);
    return `${encodedPayload}.${signature}`;
};

/**
 * Verify a tenant selection token.
 * @param {string} token
 * @returns {{ email: string, eligibleTenantIds: string[], iat: number, exp: number }}
 * @throws {Error} if token is invalid, expired, or tampered
 */
export const verifyTenantSelectionToken = (token) => {
    const raw = String(token || '').trim();
    if (!raw || !raw.includes('.')) throw new Error('Invalid tenant selection token');

    const [encodedPayload, providedSignature] = raw.split('.');
    if (!encodedPayload || !providedSignature) throw new Error('Malformed tenant selection token');

    const expectedSignature = sign(encodedPayload);
    const provided = Buffer.from(providedSignature);
    const expected = Buffer.from(expectedSignature);
    if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
        throw new Error('Tenant selection token signature invalid');
    }

    let payload;
    try {
        payload = JSON.parse(fromBase64Url(encodedPayload));
    } catch {
        throw new Error('Tenant selection token payload unreadable');
    }

    const exp = Number(payload?.exp || 0);
    if (!Number.isFinite(exp) || exp <= Date.now()) {
        throw new Error('Tenant selection token expired');
    }

    return {
        email: String(payload?.email || '').toLowerCase().trim(),
        eligibleTenantIds: Array.isArray(payload?.eligibleTenantIds)
            ? payload.eligibleTenantIds.map((id) => String(id ?? '').trim()).filter(Boolean)
            : [],
        iat: Number(payload?.iat || 0),
        exp
    };
};
