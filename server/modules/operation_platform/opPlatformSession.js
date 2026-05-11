/**
 * Operation Platform Session Cookie
 *
 * Issues and verifies HMAC-signed session cookies for operation platform users.
 * Uses a separate cookie name (op_platform_session) so it is fully isolated
 * from the main dsphere_session used by the tenant application.
 */

import crypto from 'crypto';

const OP_COOKIE_NAME = 'op_platform_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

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
        process.env.OP_PLATFORM_SESSION_SECRET ||
        process.env.AUTH_SESSION_SECRET ||
        process.env.SESSION_SECRET ||
        ''
    ).trim();
    if (!secret) {
        throw new Error(
            'Missing operation platform session signing secret. Set OP_PLATFORM_SESSION_SECRET (or AUTH_SESSION_SECRET/SESSION_SECRET).',
        );
    }
    return secret;
};

const sign = (value) =>
    toBase64Url(
        crypto.createHmac('sha256', getSecret()).update(String(value || '')).digest()
    );

export const getOpPlatformCookieName = () => OP_COOKIE_NAME;

/**
 * Create a signed session token for an operation platform user.
 * @param {{ id: number, emailEncrypted: string, displayName: string, isAdmin: boolean }} session
 * @returns {string}
 */
export const createOpPlatformSessionToken = (session) => {
    const now = Date.now();
    const payload = {
        uid: String(session?.id ?? '').trim(),
        emailEncrypted: String(session?.emailEncrypted || ''),
        displayName: String(session?.displayName || ''),
        isAdmin: Boolean(session?.isAdmin),
        iat: now,
        exp: now + SESSION_TTL_MS,
    };
    if (!payload.uid) throw new Error('Session user id is required');
    const encoded = toBase64Url(JSON.stringify(payload));
    return `${encoded}.${sign(encoded)}`;
};

/**
 * Verify a session token. Returns decoded payload or null.
 * @param {string} token
 */
export const verifyOpPlatformSessionToken = (token) => {
    const raw = String(token || '').trim();
    if (!raw || !raw.includes('.')) return null;
    const [encoded, provided] = raw.split('.');
    if (!encoded || !provided) return null;
    const expected = sign(encoded);
    const pb = Buffer.from(provided);
    const eb = Buffer.from(expected);
    if (pb.length !== eb.length) return null;
    if (!crypto.timingSafeEqual(pb, eb)) return null;
    try {
        const parsed = JSON.parse(fromBase64Url(encoded));
        const exp = Number(parsed?.exp || 0);
        if (!Number.isFinite(exp) || exp <= Date.now()) return null;
        if (!String(parsed?.uid || '').trim()) return null;
        return parsed;
    } catch {
        return null;
    }
};

/** Parse cookie header string into key→value map. */
export const parseCookieHeader = (cookieHeader) => {
    const raw = String(cookieHeader || '').trim();
    if (!raw) return {};
    const out = {};
    for (const part of raw.split(';')) {
        const [name, ...rest] = part.split('=');
        const key = String(name || '').trim();
        if (!key) continue;
        try {
            out[key] = decodeURIComponent(rest.join('=').trim());
        } catch {
            out[key] = rest.join('=').trim();
        }
    }
    return out;
};

export const buildOpPlatformSetCookieValue = (token) => {
    const maxAge = Math.floor(SESSION_TTL_MS / 1000);
    const parts = [
        `${OP_COOKIE_NAME}=${encodeURIComponent(String(token || ''))}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${maxAge}`,
    ];
    if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
        parts.push('Secure');
    }
    return parts.join('; ');
};

export const buildOpPlatformClearCookieValue = () => {
    const parts = [
        `${OP_COOKIE_NAME}=`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        'Max-Age=0',
    ];
    if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
        parts.push('Secure');
    }
    return parts.join('; ');
};
