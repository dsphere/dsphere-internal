import crypto from 'crypto';
import pool from '../../db.js';

const DEFAULT_REQUEST_TTL_MS = 5 * 60 * 1000;
const DEFAULT_CODE_TTL_MS = 2 * 60 * 1000;
const LOCALHOST_HOSTS = new Set(['localhost', '127.0.0.1']);
const CHROMIUMAPP_REDIRECT_HOST_RE = /^[a-p]{32}\.chromiumapp\.org$/;

const oauthRequests = new Map();
const oauthCodes = new Map();

const toPositiveInt = (value, fallback) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.floor(parsed);
};

const REQUEST_TTL_MS = toPositiveInt(process.env.CLI_OAUTH_REQUEST_TTL_MS, DEFAULT_REQUEST_TTL_MS);
const CODE_TTL_MS = toPositiveInt(process.env.CLI_OAUTH_CODE_TTL_MS, DEFAULT_CODE_TTL_MS);

const toBase64Url = (buffer) => Buffer.from(buffer)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

const pruneExpiredRecords = () => {
    const now = Date.now();
    for (const [state, request] of oauthRequests.entries()) {
        if (!request || request.expiresAt <= now) {
            oauthRequests.delete(state);
            if (request?.authorizationCode) {
                oauthCodes.delete(request.authorizationCode);
            }
        }
    }
    for (const [code, codeRecord] of oauthCodes.entries()) {
        if (!codeRecord || codeRecord.expiresAt <= now) {
            oauthCodes.delete(code);
        }
    }
};

const requireAllowedRedirectUri = (redirectUri) => {
    let parsed;
    try {
        parsed = new URL(String(redirectUri || ''));
    } catch {
        throw new Error('redirectUri must be a valid URL');
    }
    if (parsed.protocol === 'chrome-extension:') {
        return parsed.toString();
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('redirectUri protocol must be http, https, or chrome-extension');
    }
    const host = String(parsed.hostname || '').toLowerCase();
    if (LOCALHOST_HOSTS.has(host)) return parsed.toString();
    if (parsed.protocol === 'https:' && CHROMIUMAPP_REDIRECT_HOST_RE.test(host)) {
        return parsed.toString();
    }
    throw new Error('redirectUri must be localhost, chrome-extension, or chromiumapp callback');
};

const requireAllowedOauthRedirect = (redirectUri) => requireAllowedRedirectUri(redirectUri);

const requireState = (state) => {
    const normalized = String(state || '').trim();
    if (!normalized) {
        throw new Error('state is required');
    }
    return normalized;
};

const requireCodeChallenge = (codeChallenge) => {
    const normalized = String(codeChallenge || '').trim();
    if (!normalized) {
        throw new Error('codeChallenge is required');
    }
    if (normalized.length < 43 || normalized.length > 128) {
        throw new Error('codeChallenge length is invalid');
    }
    return normalized;
};

const appendQueryParams = (urlValue, params = {}) => {
    const target = new URL(urlValue);
    for (const [key, value] of Object.entries(params)) {
        target.searchParams.set(String(key), String(value));
    }
    return target.toString();
};

export const startCliOauthRequest = ({ state, redirectUri, codeChallenge, codeChallengeMethod = 'S256' }) => {
    pruneExpiredRecords();
    const normalizedState = requireState(state);
    const normalizedRedirectUri = requireAllowedOauthRedirect(redirectUri);
    const normalizedCodeChallenge = requireCodeChallenge(codeChallenge);
    const challengeMethod = String(codeChallengeMethod || '').trim().toUpperCase();
    if (challengeMethod !== 'S256') {
        throw new Error('Unsupported codeChallengeMethod');
    }
    const now = Date.now();
    oauthRequests.set(normalizedState, {
        state: normalizedState,
        redirectUri: normalizedRedirectUri,
        codeChallenge: normalizedCodeChallenge,
        codeChallengeMethod: challengeMethod,
        createdAt: now,
        expiresAt: now + REQUEST_TTL_MS,
        status: 'pending',
        authorizationCode: null,
        email: null,
        tenantId: null,
        used: false
    });
    return {
        state: normalizedState,
        expiresAt: now + REQUEST_TTL_MS
    };
};

export const getCliOauthRequest = (state) => {
    pruneExpiredRecords();
    const normalizedState = String(state || '').trim();
    if (!normalizedState) return null;
    const request = oauthRequests.get(normalizedState);
    if (!request || request.expiresAt <= Date.now()) return null;
    return request;
};

export const approveCliOauthRequest = async ({ state, email, code, tenantId = null }) => {
    pruneExpiredRecords();
    const normalizedState = requireState(state);
    const normalizedEmail = String(email || '').trim();
    const normalizedCode = String(code || '').trim();
    if (!normalizedEmail || !normalizedCode) {
        throw new Error('Email and code are required');
    }
    const request = oauthRequests.get(normalizedState);
    if (!request || request.expiresAt <= Date.now()) {
        throw new Error('OAuth request not found or expired');
    }
    if (request.status === 'approved' && request.authorizationCode) {
        throw new Error('OAuth request already approved');
    }

    const [rows] = await pool.query(
        'SELECT * FROM login_codes WHERE email = ? AND code = ? AND expires_at > NOW()',
        [normalizedEmail, normalizedCode]
    );
    if (!rows.length) {
        throw new Error('Invalid or expired code');
    }

    const normalizedTenantId = String(tenantId || '').trim() || null;
    const [users] = normalizedTenantId
        ? await pool.query(
            'SELECT id FROM users WHERE email = ? AND tenant_id = ? LIMIT 1',
            [normalizedEmail, normalizedTenantId]
        )
        : await pool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [normalizedEmail]);
    if (!users.length) {
        throw new Error('User not found');
    }

    await pool.query('DELETE FROM login_codes WHERE email = ?', [normalizedEmail]);

    const authorizationCode = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + CODE_TTL_MS;
    request.status = 'approved';
    request.approvedAt = Date.now();
    request.authorizationCode = authorizationCode;
    request.email = normalizedEmail;
    request.tenantId = normalizedTenantId;
    request.used = false;
    oauthRequests.set(normalizedState, request);
    oauthCodes.set(authorizationCode, {
        state: normalizedState,
        expiresAt
    });
    return {
        state: normalizedState,
        authorizationCode,
        redirectUri: request.redirectUri,
        email: normalizedEmail,
        tenantId: request.tenantId
    };
};

export const approveCliOauthRequestFromSession = async ({ state, email, tenantId = null }) => {
    pruneExpiredRecords();
    const normalizedState = requireState(state);
    const normalizedEmail = String(email || '').trim();
    if (!normalizedEmail) {
        throw new Error('Email is required');
    }
    const request = oauthRequests.get(normalizedState);
    if (!request || request.expiresAt <= Date.now()) {
        throw new Error('OAuth request not found or expired');
    }
    if (request.status === 'approved' && request.authorizationCode) {
        throw new Error('OAuth request already approved');
    }

    const normalizedTenantId = String(tenantId || '').trim() || null;
    const [users] = normalizedTenantId
        ? await pool.query(
            'SELECT id FROM users WHERE email = ? AND tenant_id = ? LIMIT 1',
            [normalizedEmail, normalizedTenantId]
        )
        : await pool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [normalizedEmail]);
    if (!users.length) {
        throw new Error('User not found');
    }

    const authorizationCode = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + CODE_TTL_MS;
    request.status = 'approved';
    request.approvedAt = Date.now();
    request.authorizationCode = authorizationCode;
    request.email = normalizedEmail;
    request.tenantId = normalizedTenantId;
    request.used = false;
    oauthRequests.set(normalizedState, request);
    oauthCodes.set(authorizationCode, {
        state: normalizedState,
        expiresAt
    });
    return {
        state: normalizedState,
        authorizationCode,
        redirectUri: request.redirectUri,
        email: normalizedEmail,
        tenantId: request.tenantId
    };
};

export const exchangeCliOauthCode = ({ state, code, codeVerifier }) => {
    pruneExpiredRecords();
    const normalizedState = requireState(state);
    const normalizedCode = String(code || '').trim();
    const normalizedVerifier = String(codeVerifier || '').trim();
    if (!normalizedCode || !normalizedVerifier) {
        throw new Error('code and codeVerifier are required');
    }
    const request = oauthRequests.get(normalizedState);
    if (!request || request.expiresAt <= Date.now()) {
        throw new Error('OAuth request not found or expired');
    }
    if (request.status !== 'approved' || !request.authorizationCode) {
        throw new Error('OAuth request is not approved yet');
    }
    if (request.used) {
        throw new Error('Authorization code already used');
    }
    if (request.authorizationCode !== normalizedCode) {
        throw new Error('Authorization code mismatch');
    }
    const codeRecord = oauthCodes.get(normalizedCode);
    if (!codeRecord || codeRecord.expiresAt <= Date.now() || codeRecord.state !== normalizedState) {
        throw new Error('Authorization code is invalid or expired');
    }
    const expectedChallenge = toBase64Url(
        crypto.createHash('sha256').update(normalizedVerifier).digest()
    );
    if (expectedChallenge !== request.codeChallenge) {
        throw new Error('Invalid code verifier');
    }
    request.used = true;
    const resultEmail = request.email;
    const resultTenantId = request.tenantId || null;
    oauthRequests.delete(normalizedState);
    oauthCodes.delete(normalizedCode);
    return {
        state: normalizedState,
        email: resultEmail,
        tenantId: resultTenantId
    };
};

export const buildCliOauthAuthorizeUrl = ({ serverBaseUrl, state }) => {
    const baseUrl = String(serverBaseUrl || '').replace(/\/+$/, '');
    const normalizedState = requireState(state);
    if (!baseUrl) throw new Error('serverBaseUrl is required');
    return `${baseUrl}/api/auth/oauth/authorize?state=${encodeURIComponent(normalizedState)}`;
};

export const buildCliOauthRedirectUrl = ({ redirectUri, code, state }) => {
    const normalizedRedirectUri = requireAllowedOauthRedirect(redirectUri);
    const normalizedCode = String(code || '').trim();
    const normalizedState = requireState(state);
    if (!normalizedCode) throw new Error('code is required');
    return appendQueryParams(normalizedRedirectUri, {
        code: normalizedCode,
        state: normalizedState
    });
};
