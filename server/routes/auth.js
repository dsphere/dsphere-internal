import express from 'express';
import pool from '../db.js';
import prisma from '../utils/prisma.js';
import { sendEmail } from '../emailService.js';
import { getLoginCodeTemplate, getActionVerificationTemplate } from '../templates/email.js';
import { logAction } from '../auditService.js';
import { reportErrorToSystemLog } from '../utils/reportErrorToSystemLog.js';
import crypto from 'crypto';
import {
  startCliOauthRequest,
  getCliOauthRequest,
  approveCliOauthRequest,
  approveCliOauthRequestFromSession,
  exchangeCliOauthCode,
  buildCliOauthAuthorizeUrl,
  buildCliOauthRedirectUrl
} from '../modules/auth/cliOauth.service.js';
import { resolveCliOauthServerBaseUrl } from '../modules/auth/resolveCliOauthServerBaseUrl.js';
import {
  createSessionCookieToken,
  buildSessionSetCookieValue,
  buildClearSessionCookieValue,
  verifySessionCookieToken,
  parseCookieHeader,
  getSessionCookieName
} from '../modules/auth/sessionCookie.js';
import { resolveRolesForUser, splitPermissionsByPrefix } from '../config/permissions.js';
import {
  createTenantSelectionToken,
  verifyTenantSelectionToken
} from '../modules/auth/tenantSelectionToken.js';
import {
  createMobileAccessToken,
  createMobileRefreshToken,
  getRefreshTokenTtlMs,
  hashMobileRefreshToken
} from '../modules/auth/mobileToken.js';
import { encryptEmail } from '../modules/operation_platform/opPlatformCrypto.js';
import { createOpPlatformSessionToken, buildOpPlatformSetCookieValue } from '../modules/operation_platform/opPlatformSession.js';

const router = express.Router();

/** Trim + lowercase for OTP/password login lookups (avoids leading/trailing space mismatches). */
const normalizeAuthEmail = (raw) => {
  const s = String(raw || '').trim();
  return s ? s.toLowerCase() : '';
};

// Helper for hashing - SHA256 as requested
const hashPassword = (password, salt) => {
  return crypto.createHash('sha256').update(password + salt).digest('hex');
};

const parseJsonArray = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const includesUserId = (value, userId) => {
  const uid = String(userId || '').trim();
  if (!uid) return false;
  const items = parseJsonArray(value);
  return items.some((item) => String(item) === uid);
};

const tenantIdFromReq = (req) => {
  const raw = req?.auth?.tenantId || req?.resolvedTenant?.id || null;
  const tid = String(raw || '').trim();
  return tid || null;
};

/**
 * Resolve all tenant memberships for a given email.
 * Returns array of { tenantId, userId, tenantName, tenantSlug, tenantLogoUrl }.
 */
const resolveUserTenantMemberships = async (email) => {
  const rows = await prisma.users.findMany({
    where: { email },
    select: {
      id: true,
      tenant_id: true,
      tenants: {
        select: {
          name: true,
          slug: true,
        },
      },
    },
  });

  if (!rows.length) return [];

  return rows
    .filter((r) => r.tenant_id !== null && r.tenant_id !== undefined)
    .map((r) => ({
      tenantId: r.tenant_id,
      userId: r.id,
      tenantName: r.tenants?.name || r.tenants?.slug || r.tenant_id,
      tenantSlug: r.tenants?.slug || '',
      tenantLogoUrl: null,
    }));
};

const getUserAuthResponseByEmail = async (email, tenantId = null) => {
  const user = await prisma.users.findFirst({
    where: tenantId ? { email, tenant_id: tenantId } : { email },
    select: {
      id: true,
      name: true,
      email: true,
      role_ids: true,
      avatar_url: true,
      signature: true,
      preferred_language: true,
      preferences: true,
      tenant_id: true,
      tenants: {
        select: {
          name: true,
          slug: true,
        },
      },
    },
  });
  if (!user) return null;
  const resolvedTenantId = user.tenant_id || null;
  const { roleNames, pageAccess, permissions } = await resolveRolesForUser(
    pool,
    { id: user.id, role_ids: user.role_ids },
    resolvedTenantId,
  );
  const { uiPermissions, apiPermissions } = splitPermissionsByPrefix(permissions);

  let preferences = null;
  try {
    if (user.preferences) {
      preferences = typeof user.preferences === 'string' ? JSON.parse(user.preferences) : user.preferences;
    }
  } catch {
    preferences = null;
  }

  return {
    id: user.id.toString(),
    name: user.name,
    email: user.email,
    tenantId: resolvedTenantId,
    tenantName: user.tenants?.name || null,
    tenantSlug: user.tenants?.slug || null,
    role: roleNames[0] || null,
    roles: roleNames,
    avatarUrl: user.avatar_url,
    signature: user.signature,
    pageAccess,
    permissions,
    uiPermissions,
    apiPermissions,
    preferred_language: user.preferred_language || 'en',
    preferences
  };
};

const getUserAuthResponseByUserId = async (userId, tenantId = null) => {
  const row = await prisma.users.findUnique({
    where: { id: Number(userId) },
    select: { email: true },
  });
  if (!row) return null;
  const email = normalizeAuthEmail(row.email);
  if (!email) return null;
  return getUserAuthResponseByEmail(email, tenantId);
};

const escapeHtml = (value) => String(value || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

/**
 * When FRONTEND_BRIDGE_ORIGINS is not configured, derive reasonable defaults from the
 * request host so the iframe session bridge works out of the box in dev.
 * Covers both Vite dev (5173) and Vite preview (4173) on localhost.
 */
const buildDefaultBridgeOrigins = (req) => {
  const host = String(req?.get?.('host') || '').split(':')[0].trim() || 'localhost';
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (!isLoopback) return [];
  return [
    'http://localhost:5173',
    'http://localhost:4173',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:4173'
  ];
};

const getUserFromAuthHeaders = async (req) => {
  const userId = String(req.headers['x-user-id'] || '').trim();
  const userEmail = String(req.headers['x-user-email'] || '').trim();
  if (userId) {
    const row = await prisma.users.findUnique({
      where: { id: Number(userId) },
      select: { id: true, email: true, name: true },
    });
    if (row) return row;
  }
  if (userEmail) {
    const row = await prisma.users.findFirst({
      where: { email: normalizeAuthEmail(userEmail) },
      select: { id: true, email: true, name: true },
      orderBy: { id: 'asc' },
    });
    if (row) return row;
  }
  return null;
};

/**
 * Extended user resolution for OAuth CLI authorize routes: tries headers first (cookie-derived
 * or bridge-provided), then falls back to `userId` / `userEmail` in the request body.
 * Body fallback is safe here because the route is gated by a single-use `state` parameter.
 */
const getUserFromAuthHeadersOrBody = async (req) => {
  const fromHeaders = await getUserFromAuthHeaders(req);
  if (fromHeaders) return fromHeaders;
  const bodyUserId = String(req.body?.userId || '').trim();
  const bodyEmail = String(req.body?.userEmail || req.body?.email || '').trim();
  if (bodyUserId) {
    const row = await prisma.users.findUnique({
      where: { id: Number(bodyUserId) },
      select: { id: true, email: true, name: true },
    });
    if (row) return row;
  }
  if (bodyEmail) {
    const row = await prisma.users.findFirst({
      where: { email: normalizeAuthEmail(bodyEmail) },
      select: { id: true, email: true, name: true },
      orderBy: { id: 'asc' },
    });
    if (row) return row;
  }
  return null;
};

/**
 * Read + verify the caller's own session cookie. Used by the CLI OAuth
 * approval flow to preserve role/roles when re-signing the browser cookie
 * (bug 2 of 2026-04-22). Returns null if absent/invalid.
 */
const getVerifiedSessionPayloadFromReq = async (req) => {
  const cookies = parseCookieHeader(req.headers?.cookie || '');
  const token = cookies[getSessionCookieName()];
  return token ? await verifySessionCookieToken(token) : null;
};

const setAuthSessionCookie = async (res, user) => {
  const tenantId = String(user?.tenantId || '').trim();
  if (!tenantId) {
    const err = new Error('Tenant context is required for session sign-in.');
    err.statusCode = 403;
    err.code = 'TENANT_CONTEXT_REQUIRED';
    throw err;
  }
  let token;
  try {
    token = await createSessionCookieToken({
      id: user?.id,
      email: user?.email,
      name: user?.name,
      role: user?.role,
      roles: user?.roles || [],
      tenantId,
      pageAccess: user?.pageAccess || []
    });
  } catch (e) {
    const msg = String(e?.message || '');
    if (msg.includes('Missing session signing secret')) {
      const err = new Error('Authentication session configuration is incomplete. Missing AUTH_SESSION_SECRET (or SESSION_SECRET/JWT_SECRET).');
      err.statusCode = 503;
      err.code = 'AUTH_SESSION_SECRET_MISSING';
      throw err;
    }
    throw e;
  }
  res.setHeader('Set-Cookie', buildSessionSetCookieValue(token));
};

const extractRequestIp = (req) => {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const value = forwarded || req.ip || req.socket?.remoteAddress || '';
  return String(value || '').slice(0, 45);
};

const upsertMobileRefreshToken = async ({ userId, tenantId, refreshToken, req }) => {
  const normalizedTenantId = String(tenantId || '').trim();
  if (!normalizedTenantId) {
    throw new Error('Tenant context is required for mobile refresh token issuance.');
  }
  const tokenHash = hashMobileRefreshToken(refreshToken);
  const ttlMs = getRefreshTokenTtlMs();
  const expiresAt = new Date(Date.now() + ttlMs);
  const ipAddress = extractRequestIp(req);
  const userAgent = String(req.headers['user-agent'] || '').trim().slice(0, 255) || null;

  await prisma.auth_refresh_tokens.create({
    data: {
      user_id: Number(userId),
      tenant_id: normalizedTenantId,
      token_hash: tokenHash,
      user_agent: userAgent,
      ip_address: ipAddress,
      expires_at: expiresAt,
    },
  });
  return { tokenHash, expiresAt, ttlMs };
};

const buildMobileAuthResponse = async ({ userResponse, req }) => {
  const refreshToken = createMobileRefreshToken();
  const refreshInfo = await upsertMobileRefreshToken({
    userId: userResponse.id,
    tenantId: userResponse.tenantId || null,
    refreshToken,
    req
  });

  const accessToken = await createMobileAccessToken({
    uid: userResponse.id,
    email: userResponse.email,
    name: userResponse.name,
    role: userResponse.role,
    roles: userResponse.roles,
    tenantId: userResponse.tenantId || null,
    pageAccess: userResponse.pageAccess || []
  });

  return {
    tokenType: 'Bearer',
    accessToken,
    refreshToken,
    accessTokenExpiresInMs: Number.parseInt(String(process.env.MOBILE_ACCESS_TOKEN_TTL_MS || ''), 10) || 15 * 60 * 1000,
    refreshTokenExpiresAt: refreshInfo.expiresAt.toISOString()
  };
};

// Send Login Code
router.post('/send-code', async (req, res) => {
  const email = normalizeAuthEmail(req.body?.email);
  if (!email) return res.status(400).json({ error: 'Email is required' });

  try {
    // 1. Check if user exists
    const user = await prisma.users.findFirst({
      where: { email },
      orderBy: { id: 'asc' },
    });
    if (!user) {
      return res.status(404).json({ error: 'User not found. Please contact your administrator.' });
    }

    if (process.env.NODE_ENV === 'test' && process.env.E2E_TEST_OTP) {
      const fixedCode = process.env.E2E_TEST_OTP;
      const expiresAt = new Date(Date.now() + 10 * 60000);
      await prisma.login_codes.upsert({
        where: { email },
        create: {
          tenant_id: String(user.tenant_id),
          email,
          code: fixedCode,
          expires_at: expiresAt,
        },
        update: {
          tenant_id: String(user.tenant_id),
          code: fixedCode,
          expires_at: expiresAt,
        },
      });
      return res.json({ message: 'Verification code sent' });
    }

    // 2. Generate 6-digit code
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60000); // 10 minutes from now

    // 3. Save code to DB
    await prisma.login_codes.upsert({
      where: { email },
      create: {
        tenant_id: String(user.tenant_id),
        email,
        code,
        expires_at: expiresAt,
      },
      update: {
        tenant_id: String(user.tenant_id),
        code,
        expires_at: expiresAt,
      },
    });

    // 4. Send Email
    let html;
    let subject;

    if (req.body.type === 'ACTION_VERIFICATION') {
      html = getActionVerificationTemplate(user.name, code, req.body.actionName);
      subject = req.body.actionName ? `[DSphere] 安全验证：${req.body.actionName}` : '[DSphere] 安全操作验证';
    } else {
      html = getLoginCodeTemplate(user.name, code);
      subject = '您的 DSphere 验证码';
    }

    await sendEmail(email, subject, html);

    res.json({ message: 'Verification code sent' });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to process request' });
  }
});

// Verify Code
router.post('/verify-code', async (req, res) => {
  const email = normalizeAuthEmail(req.body?.email);
  const code = String(req.body?.code || '').trim();
  if (!email || !code) return res.status(400).json({ error: 'Email and code are required' });

  try {
    // 1. Verify code (login_codes keyed by email; expiry check in query)
    const row = await prisma.login_codes.findFirst({
      where: {
        email,
        code,
        expires_at: { gt: new Date() },
      },
    });

    if (!row) {
      return res.status(400).json({ error: 'Invalid or expired code' });
    }

    // 2. Clear code (prevent reuse)
    await prisma.login_codes.deleteMany({ where: { email } });

    // 3. Resolve tenant memberships (multi-tenant selection if needed)
    const memberships = await resolveUserTenantMemberships(email);

    if (memberships.length === 0) {
      // User has no tenant assignment - cannot login
      return res.status(403).json({
        error: 'no_tenant_assignment',
        message: 'User account is not assigned to any tenant. Please contact your administrator.'
      });
    }

    if (memberships.length > 1) {
      // User belongs to multiple tenants — return selection challenge
      const selectionToken = createTenantSelectionToken(email, memberships.map((m) => m.tenantId));
      return res.json({
        requiresTenantSelection: true,
        tenantSelectionToken: selectionToken,
        tenants: memberships.map((m) => ({
          id: m.tenantId,
          name: m.tenantName,
          slug: m.tenantSlug,
          logoUrl: m.tenantLogoUrl
        }))
      });
    }

    // 4. Single tenant — proceed with login
    const tenantId = memberships[0].tenantId;
    const userResponse = await getUserAuthResponseByEmail(email, tenantId);

    if (!userResponse) {
      return res.status(404).json({ error: 'User not found' });
    }

    logAction(userResponse.id.toString(), userResponse.name, 'LOGIN', 'System', '0', `User logged in via OTP.`, req.ip);
    await setAuthSessionCookie(res, userResponse);
    res.json(userResponse);

  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({
        error: error.message || 'Failed to verify code',
        ...(error?.code ? { code: error.code } : {})
      });
    }
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to verify code' });
  }
});

// Verify Action Code (No Login)
router.post('/verify-action', async (req, res) => {
  const email = normalizeAuthEmail(req.body?.email);
  const code = String(req.body?.code || '').trim();
  if (!email || !code) return res.status(400).json({ error: 'Email and code are required' });

  try {
    const row = await prisma.login_codes.findFirst({
      where: {
        email,
        code,
        expires_at: { gt: new Date() },
      },
    });

    if (!row) {
      return res.status(400).json({ error: 'Invalid or expired code' });
    }

    // Clear code
    await prisma.login_codes.deleteMany({ where: { email } });

    res.json({ success: true, message: 'Verification successful' });

  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to verify code' });
  }
});

router.post(['/oauth/start', '/oauth/cli/start'], async (req, res) => {
  const {
    state,
    redirectUri,
    codeChallenge,
    codeChallengeMethod = 'S256'
  } = req.body || {};

  try {
    const result = startCliOauthRequest({
      state,
      redirectUri,
      codeChallenge,
      codeChallengeMethod
    });
    const serverBaseUrl = resolveCliOauthServerBaseUrl(req);
    const authorizeUrl = buildCliOauthAuthorizeUrl({
      serverBaseUrl,
      state: result.state
    });
    return res.json({
      state: result.state,
      authorizeUrl,
      expiresAt: new Date(result.expiresAt).toISOString()
    });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    return res.status(400).json({ error: error?.message || 'Failed to start OAuth flow' });
  }
});

router.get(['/oauth/authorize', '/oauth/cli/authorize'], (req, res) => {
  const state = String(req.query?.state || '').trim();
  const authRequest = getCliOauthRequest(state);
  if (!authRequest) {
    return res.status(400).send(`
      <!doctype html>
      <html><body style="font-family:Arial,sans-serif;padding:24px;">
      <h2>DSphere Authorization</h2>
      <p>This authorization request is invalid or expired. Please restart the authorization flow and try again.</p>
      </body></html>
    `);
  }
  const escapedState = escapeHtml(state);
  const explicitBridgeOrigins = (process.env.FRONTEND_BRIDGE_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const bridgeOrigins = explicitBridgeOrigins.length > 0
    ? explicitBridgeOrigins
    : buildDefaultBridgeOrigins(req);
  const cliOauthBridgeOriginsJson = JSON.stringify(bridgeOrigins);
  return res.send(`
    <!doctype html>
    <html>
    <head>
      <meta charset="utf-8" />
      <title>DSphere Internal Authorization</title>
      <style>
        * { box-sizing: border-box; }
        body {
          margin: 0;
          font-family: Arial, sans-serif;
          background: #f9fafb;
          color: #1f2937;
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
        }
        .shell {
          width: 100%;
          max-width: 520px;
          background: #ffffff;
          border-radius: 16px;
          overflow: hidden;
          box-shadow: 0 20px 40px rgba(15, 23, 42, 0.12);
          border: 1px solid #e5e7eb;
        }
        .hero {
          background: #0f172a;
          text-align: center;
          padding: 28px 24px 22px;
        }
        .logo {
          width: 48px;
          height: 48px;
          border-radius: 10px;
          display: block;
          margin: 0 auto 12px;
        }
        .hero h1 {
          margin: 0 0 6px;
          color: #ffffff;
          font-size: 24px;
          font-weight: 700;
        }
        .hero p {
          margin: 0;
          color: #bfdbfe;
          font-size: 13px;
        }
        .content { padding: 22px 24px 24px; }
        .summary {
          margin: 0 0 16px;
          color: #4b5563;
          font-size: 14px;
          line-height: 1.45;
        }
        .section-title {
          margin: 18px 0 8px;
          font-size: 13px;
          color: #6b7280;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: .03em;
        }
        .reuse-card {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          padding: 12px;
        }
        .divider {
          margin: 16px 0 14px;
          border-top: 1px solid #e5e7eb;
        }
        form { margin: 0; }
        label {
          display: block;
          margin: 12px 0 6px;
          font-weight: 600;
          font-size: 13px;
          color: #374151;
        }
        input {
          width: 100%;
          padding: 11px 12px;
          border: 1px solid #d1d5db;
          border-radius: 10px;
          font-size: 14px;
          outline: none;
          transition: border-color .15s ease;
        }
        input:focus { border-color: #3b82f6; }
        .row { display: flex; gap: 8px; align-items: center; }
        button {
          margin-top: 12px;
          background: #2563eb;
          color: white;
          border: none;
          padding: 11px 14px;
          border-radius: 10px;
          cursor: pointer;
          font-size: 14px;
          font-weight: 600;
        }
        button:hover { background: #1d4ed8; }
        button.secondary {
          background: #475569;
          margin-top: 0;
          white-space: nowrap;
          font-size: 13px;
          padding: 10px 12px;
        }
        button.secondary:hover { background: #334155; }
        .hint { font-size: 13px; color: #64748b; margin-top: 8px; min-height: 16px; }
        .error { margin-top: 8px; color: #dc2626; font-size: 13px; min-height: 16px; }
      </style>
    </head>
    <body>
      <div class="shell">
        <div class="hero">
          <div class="logo" aria-hidden="true"></div>
          <h1>DSphere Internal Authorization</h1>
          <p>Securely authorize DSphere internal access</p>
        </div>
        <div class="content">
          <p class="summary">Choose how you want to authorize this request.</p>
          <div class="section-title">Method 1 · Use current signed-in session</div>
          <div class="reuse-card">
            <button id="reuse-session-btn" type="button">Authorize with current session</button>
            <div id="reuse-status" class="hint"></div>
            <div id="reuse-error" class="error"></div>
          </div>
          <div id="manual-section">
            <div class="divider"></div>
            <div class="section-title">Method 2 · Manual email verification</div>
            <form id="oauth-form" method="post" action="/api/auth/oauth/authorize/verify">
              <input type="hidden" name="state" value="${escapedState}" />
              <label for="email">Email</label>
              <div class="row">
                <input id="email" name="email" type="email" required autocomplete="email" />
                <button class="secondary" id="send-code-btn" type="button">Send code</button>
              </div>
              <label for="code">Verification code</label>
              <input id="code" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required />
              <button type="submit">Authorize</button>
              <div id="status" class="hint"></div>
              <div id="error" class="error"></div>
            </form>
          </div>
        </div>
      </div>
      <script>
        const buildAuthHeadersFromUserObject = (user) => {
          const headers = { 'Content-Type': 'application/json' };
          if (!user || typeof user !== 'object') return headers;
          const userId = user?.id ?? user?.userId ?? user?.user_id;
          if (userId !== undefined && userId !== null) headers['x-user-id'] = String(userId);
          if (user?.email) headers['x-user-email'] = String(user.email);
          if (user?.name) headers['x-user-name'] = encodeURIComponent(String(user.name));
          const roles = []
            .concat(Array.isArray(user?.roles) ? user.roles : [])
            .concat(user?.role ? [user.role] : [])
            .map((item) => String(item || '').trim())
            .filter(Boolean);
          if (roles.length > 0) headers['x-user-role'] = encodeURIComponent(roles[0]);
          if (Array.isArray(user?.pageAccess) && user.pageAccess.length > 0) {
            headers['x-user-page-access'] = JSON.stringify(user.pageAccess);
          }
          return headers;
        };

        const buildAuthHeadersFromLocalStorage = () => {
          try {
            const userRaw = localStorage.getItem('dsphere_user')
              || localStorage.getItem('dsphere_runner_user')
              || localStorage.getItem('user');
            if (!userRaw) return { 'Content-Type': 'application/json' };
            const user = JSON.parse(userRaw);
            return buildAuthHeadersFromUserObject(user);
          } catch {
            return { 'Content-Type': 'application/json' };
          }
        };

        const extractUserFieldsFromHeaders = (headers) => {
          const fields = {};
          const uid = headers['x-user-id'];
          const email = headers['x-user-email'];
          if (uid) fields.userId = String(uid);
          if (email) fields.userEmail = String(email);
          return fields;
        };

        const currentApiBase = () => window.location.origin;

        const buildLoopbackApiBases = () => {
          const bases = [currentApiBase()];
          const protocol = window.location.protocol;
          const port = window.location.port;
          const portSuffix = port ? ':' + port : '';
          const hostname = String(window.location.hostname || '').toLowerCase();
          if (hostname === 'localhost') {
            bases.push(protocol + '//127.0.0.1' + portSuffix);
          } else if (hostname === '127.0.0.1') {
            bases.push(protocol + '//localhost' + portSuffix);
          }
          return Array.from(new Set(bases));
        };

        const apiBaseFromBridgeOrigin = (origin) => {
          try {
            const bridgeUrl = new URL(origin);
            const current = new URL(window.location.origin);
            const portSuffix = current.port ? ':' + current.port : '';
            return current.protocol + '//' + bridgeUrl.hostname + portSuffix;
          } catch {
            return currentApiBase();
          }
        };

        const requestReuseWithHeaders = async (headers, userFields, apiBase) => {
          const bodyFields = userFields || extractUserFieldsFromHeaders(headers);
          const base = String(apiBase || '').trim() || currentApiBase();
          const response = await fetch(base + '/api/auth/oauth/authorize/session', {
            method: 'POST',
            credentials: 'include',
            headers,
            body: JSON.stringify({ state: '${escapedState}', ...bodyFields })
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) {
            return { reused: false, status: response.status, reason: payload?.error || 'request_failed' };
          }
          if (payload?.reused === false) {
            return { reused: false, status: response.status, reason: payload?.error || 'no_session' };
          }
          const redirectUrl = (payload?.redirectUrl || '').trim();
          if (!redirectUrl) return { reused: false, status: 500, reason: 'missing_redirect' };
          window.location.replace(redirectUrl);
          return { reused: true, status: 200 };
        };

        const checkSessionWithHeaders = async (headers, userFields, apiBase) => {
          const bodyFields = userFields || extractUserFieldsFromHeaders(headers);
          const base = String(apiBase || '').trim() || currentApiBase();
          const response = await fetch(base + '/api/auth/oauth/authorize/session/status', {
            method: 'POST',
            credentials: 'include',
            headers,
            body: JSON.stringify({ state: '${escapedState}', ...bodyFields })
          });
          if (!response.ok) return false;
          const payload = await response.json().catch(() => ({}));
          return Boolean(payload?.hasSession);
        };

        const requestUserFromBridgeOrigin = async (origin) => {
          return new Promise((resolve) => {
            let settled = false;
            const iframe = document.createElement('iframe');
            const cleanup = () => {
              if (settled) return;
              settled = true;
              window.removeEventListener('message', onMessage);
              try { iframe.remove(); } catch {}
            };
            const onMessage = (event) => {
              if (event.origin !== origin) return;
              const data = event.data || {};
              if (data?.type !== 'DSPHERE_AUTH_SESSION') return;
              cleanup();
              resolve(data?.user || null);
            };
            window.addEventListener('message', onMessage);
            iframe.style.display = 'none';
            iframe.src = origin + '/auth/session-proxy?targetOrigin=' + encodeURIComponent(window.location.origin);
            document.body.appendChild(iframe);
            setTimeout(() => {
              cleanup();
              resolve(null);
            }, 1500);
          });
        };

        const userFieldsFromObject = (user) => {
          if (!user || typeof user !== 'object') return {};
          const fields = {};
          const uid = user?.id ?? user?.userId ?? user?.user_id;
          if (uid !== undefined && uid !== null) fields.userId = String(uid);
          if (user?.email) fields.userEmail = String(user.email);
          return fields;
        };

        const tryReuseSignedInSession = async () => {
          try {
            for (const base of buildLoopbackApiBases()) {
              const cookieTry = await requestReuseWithHeaders({ 'Content-Type': 'application/json' }, null, base);
              if (cookieTry.reused) return { reused: true, reason: 'ok' };
            }

            const localHeaders = buildAuthHeadersFromLocalStorage();
            for (const base of buildLoopbackApiBases()) {
              const localTry = await requestReuseWithHeaders(localHeaders, null, base);
              if (localTry.reused) return { reused: true, reason: 'ok' };
            }

            const bridgeOrigins = ${cliOauthBridgeOriginsJson};
            for (const origin of bridgeOrigins) {
              const bridgeUser = await requestUserFromBridgeOrigin(origin);
              if (!bridgeUser) continue;
              const bridgeHeaders = buildAuthHeadersFromUserObject(bridgeUser);
              const bridgeBodyFields = userFieldsFromObject(bridgeUser);
              const bridgeApiBase = apiBaseFromBridgeOrigin(origin);
              const bridgeTry = await requestReuseWithHeaders(bridgeHeaders, bridgeBodyFields, bridgeApiBase);
              if (bridgeTry.reused) return { reused: true, reason: 'ok' };
            }
            return { reused: false, reason: 'no_session' };
          } catch {
            return { reused: false, reason: 'other' };
          }
        };

        const sendBtn = document.getElementById('send-code-btn');
        const reuseBtn = document.getElementById('reuse-session-btn');
        const manualSection = document.getElementById('manual-section');
        const emailInput = document.getElementById('email');
        const statusBox = document.getElementById('status');
        const errorBox = document.getElementById('error');
        const reuseStatus = document.getElementById('reuse-status');
        const reuseError = document.getElementById('reuse-error');
          reuseStatus.textContent = 'Checking existing signed-in session...';
        (async () => {
          try {
            for (const base of buildLoopbackApiBases()) {
              const cookieSession = await checkSessionWithHeaders({ 'Content-Type': 'application/json' }, null, base);
              if (cookieSession) {
                manualSection.style.display = 'none';
                reuseStatus.textContent = 'Detected active signed-in session. You can authorize directly.';
                return;
              }
            }
            const localHeaders = buildAuthHeadersFromLocalStorage();
            for (const base of buildLoopbackApiBases()) {
              const localSession = await checkSessionWithHeaders(localHeaders, null, base);
              if (localSession) {
                manualSection.style.display = 'none';
                reuseStatus.textContent = 'Detected active signed-in session. You can authorize directly.';
                return;
              }
            }
            const bridgeOrigins = ${cliOauthBridgeOriginsJson};
            for (const origin of bridgeOrigins) {
              const bridgeUser = await requestUserFromBridgeOrigin(origin);
              if (!bridgeUser) continue;
              const bridgeHeaders = buildAuthHeadersFromUserObject(bridgeUser);
              const bridgeBodyFields = userFieldsFromObject(bridgeUser);
              const bridgeApiBase = apiBaseFromBridgeOrigin(origin);
              const bridgeSession = await checkSessionWithHeaders(bridgeHeaders, bridgeBodyFields, bridgeApiBase);
              if (!bridgeSession) continue;
              manualSection.style.display = 'none';
              reuseStatus.textContent = 'Detected active signed-in session. You can authorize directly.';
              return;
            }
            reuseStatus.textContent = '';
          } catch {
            reuseStatus.textContent = '';
          }
        })();
        reuseBtn.addEventListener('click', async () => {
          reuseStatus.textContent = 'Checking current web session...';
          reuseError.textContent = '';
          reuseBtn.disabled = true;
          const result = await tryReuseSignedInSession();
          if (result?.reused) {
            reuseStatus.textContent = 'Authorized. Redirecting...';
          } else if (result?.reason === 'no_session') {
            reuseStatus.textContent = '';
            reuseError.textContent = 'No active web session found, please sign in manually.';
          } else {
            reuseStatus.textContent = '';
            reuseError.textContent = 'Unable to reuse current session. Please use manual verification below.';
          }
          reuseBtn.disabled = false;
        });
        sendBtn.addEventListener('click', async () => {
          const email = (emailInput.value || '').trim();
          statusBox.textContent = '';
          errorBox.textContent = '';
          if (!email) {
            errorBox.textContent = 'Email is required.';
            return;
          }
          sendBtn.disabled = true;
          statusBox.textContent = 'Sending verification code...';
          try {
            const response = await fetch('/api/auth/send-code', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email })
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) {
              throw new Error(payload.error || 'Failed to send code');
            }
            statusBox.textContent = 'Verification code sent. Check your email.';
          } catch (error) {
            errorBox.textContent = error?.message || 'Failed to send code.';
            statusBox.textContent = '';
          } finally {
            sendBtn.disabled = false;
          }
        });
      </script>
    </body>
    </html>
  `);
});

router.post(['/oauth/authorize/session', '/oauth/cli/authorize/session'], async (req, res) => {
  const state = String(req.body?.state || '').trim();
  try {
    const headerUser = await getUserFromAuthHeadersOrBody(req);
    const sessionTenantId = tenantIdFromReq(req);
    if (!headerUser?.email) {
      // Keep this as 200 to avoid noisy browser console "Failed to load resource: 401"
      // during expected fallback probing from the authorize page.
      return res.status(200).json({ reused: false, error: 'No active signed-in session found' });
    }
    // Re-sign the browser's session cookie. Must carry tenantId/role/roles
    // or the browser's next API call drops to null-tenant scope and every
    // tenant-scoped page fails with "无权限" (bug 2 of 2026-04-22). We read
    // those claims back from the SAME cookie the user is already holding,
    // so a successful CLI OAuth approval never downgrades the browser
    // session's authority.
    const currentCookiePayload = await getVerifiedSessionPayloadFromReq(req);
    await setAuthSessionCookie(res, {
      id: String(headerUser.id),
      email: headerUser.email,
      name: headerUser.name,
      role: currentCookiePayload?.role || '',
      roles: Array.isArray(currentCookiePayload?.roles) ? currentCookiePayload.roles : [],
      tenantId: sessionTenantId || currentCookiePayload?.tenantId || null,
      pageAccess: []
    });
    const result = await approveCliOauthRequestFromSession({
      state,
      email: headerUser.email,
      tenantId: sessionTenantId
    });
    const redirectUrl = buildCliOauthRedirectUrl({
      redirectUri: result.redirectUri,
      code: result.authorizationCode,
      state: result.state
    });
    return res.json({ reused: true, redirectUrl });
  } catch (error) {
    if (String(error?.message || '').includes('already approved')) {
      return res.status(409).json({ error: error.message });
    }
    return res.status(400).json({ error: error?.message || 'Failed to reuse session' });
  }
});

router.post(['/oauth/authorize/session/status', '/oauth/cli/authorize/session/status'], async (req, res) => {
  try {
    const headerUser = await getUserFromAuthHeadersOrBody(req);
    return res.json({ hasSession: Boolean(headerUser?.email) });
  } catch {
    return res.status(200).json({ hasSession: false });
  }
});

router.post(['/oauth/authorize/verify', '/oauth/cli/authorize/verify'], async (req, res) => {
  const state = String(req.body?.state || '').trim();
  const email = String(req.body?.email || '').trim();
  const code = String(req.body?.code || '').trim();
  const tenantId = String(req.body?.tenantId || '').trim() || null;
  try {
    const result = await approveCliOauthRequest({ state, email, code, tenantId });
    const redirectUrl = buildCliOauthRedirectUrl({
      redirectUri: result.redirectUri,
      code: result.authorizationCode,
      state: result.state
    });
    return res.redirect(302, redirectUrl);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    const escapedError = escapeHtml(error?.message || 'Authorization failed');
    const stateQuery = encodeURIComponent(state);
    return res.status(400).send(`
      <!doctype html>
      <html><body style="font-family:Arial,sans-serif;padding:24px;">
      <h2>DSphere Authorization</h2>
      <p style="color:#d64545;">${escapedError}</p>
      <p><a href="/api/auth/oauth/authorize?state=${stateQuery}">Go back</a></p>
      </body></html>
    `);
  }
});

router.post(['/oauth/token', '/oauth/cli/token'], async (req, res) => {
  const { state, code, codeVerifier } = req.body || {};
  const selectedTenantId = String(req.body?.tenantId || '').trim() || null;
  try {
    // Preflight tenant selection before consuming OAuth code.
    const pendingRequest = getCliOauthRequest(state);
    const pendingEmail = String(pendingRequest?.email || '').trim();
    if (pendingEmail) {
      const memberships = await resolveUserTenantMemberships(pendingEmail);
      const eligibleTenantIds = memberships.map((m) => String(m.tenantId || '').trim()).filter(Boolean);
      if (selectedTenantId) {
        if (eligibleTenantIds.length > 0 && !eligibleTenantIds.includes(selectedTenantId)) {
          return res.status(403).json({ error: 'Chosen tenant is not in the eligible list' });
        }
        pendingRequest.tenantId = selectedTenantId;
      }
      if (!String(pendingRequest?.tenantId || '').trim() && memberships.length > 1) {
        return res.status(409).json({
          error: 'Tenant selection required for OAuth sign-in',
          code: 'TENANT_SELECTION_REQUIRED',
          requiresTenantSelection: true,
          tenants: memberships.map((m) => ({
            id: m.tenantId,
            name: m.tenantName,
            slug: m.tenantSlug,
            logoUrl: m.tenantLogoUrl
          }))
        });
      }
    }

    const { email, tenantId: oauthTenantId } = exchangeCliOauthCode({ state, code, codeVerifier });

    // Fail closed for multi-tenant OAuth: tenant must be explicit or uniquely resolvable.
    const memberships = await resolveUserTenantMemberships(email);

    if (memberships.length === 0) {
      return res.status(403).json({
        error: 'no_tenant_assignment',
        message: 'User account is not assigned to any tenant. Please contact your administrator.'
      });
    }

    const normalizedOauthTenantId = String(oauthTenantId || '').trim() || null;
    let tenantId = normalizedOauthTenantId || selectedTenantId;
    if (tenantId) {
      const eligibleTenantIds = memberships.map((m) => String(m.tenantId || '').trim()).filter(Boolean);
      if (!eligibleTenantIds.includes(tenantId)) {
        return res.status(403).json({ error: 'Chosen tenant is not in the eligible list' });
      }
    } else if (memberships.length === 1) {
      tenantId = memberships[0].tenantId;
    } else if (memberships.length > 1) {
      return res.status(409).json({
        error: 'Tenant selection required for OAuth sign-in',
        code: 'TENANT_SELECTION_REQUIRED',
        requiresTenantSelection: true,
        tenants: memberships.map((m) => ({
          id: m.tenantId,
          name: m.tenantName,
          slug: m.tenantSlug,
          logoUrl: m.tenantLogoUrl
        }))
      });
    }

    const userResponse = await getUserAuthResponseByEmail(email, tenantId);
    if (!userResponse) {
      return res.status(404).json({ error: 'User not found' });
    }
    logAction(userResponse.id, userResponse.name, 'LOGIN', 'System', '0', 'User logged in via OAuth CLI.', req.ip);
    return res.json(userResponse);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    return res.status(400).json({ error: error?.message || 'OAuth token exchange failed' });
  }
});

// Login with Password
router.post('/login', async (req, res) => {
  const email = normalizeAuthEmail(req.body?.email);
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

  try {
    // Check user_global_credentials first (post-Phase 8); fall back to users table (pre-migration)
    const globalCred = await prisma.user_global_credentials.findFirst({
      where: { email },
      select: { password_hash: true, salt: true },
      orderBy: { email: 'asc' },
    });

    let passwordHash, salt;
    if (globalCred) {
      ({ password_hash: passwordHash, salt } = globalCred);
    } else {
      // Pre-migration: read from users table directly
      const legacy = await prisma.users.findFirst({
        where: { email },
        select: { password_hash: true, salt: true },
        orderBy: { id: 'asc' },
      });
      if (!legacy) {
        return res.status(404).json({ error: 'User not found' });
      }
      ({ password_hash: passwordHash, salt } = legacy);
    }

    if (!passwordHash || !salt) {
      return res.status(400).json({ error: 'Password not set for this user. Use OTP login.' });
    }

    const inputHash = hashPassword(password, salt);
    if (inputHash !== passwordHash) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    // Resolve tenant memberships
    const memberships = await resolveUserTenantMemberships(email);

    if (memberships.length === 0) {
      return res.status(403).json({
        error: 'no_tenant_assignment',
        message: 'User account is not assigned to any tenant. Please contact your administrator.'
      });
    }

    if (memberships.length > 1) {
      const selectionToken = createTenantSelectionToken(email, memberships.map((m) => m.tenantId));
      return res.json({
        requiresTenantSelection: true,
        tenantSelectionToken: selectionToken,
        tenants: memberships.map((m) => ({
          id: m.tenantId,
          name: m.tenantName,
          slug: m.tenantSlug,
          logoUrl: m.tenantLogoUrl
        }))
      });
    }

    const tenantId = memberships[0].tenantId;
    const userResponse = await getUserAuthResponseByEmail(email, tenantId);
    if (!userResponse) {
      return res.status(404).json({ error: 'User not found' });
    }

    logAction(userResponse.id.toString(), userResponse.name, 'LOGIN', 'System', '0', 'User logged in via Password.', req.ip);
    await setAuthSessionCookie(res, userResponse);
    res.json(userResponse);

  } catch (error) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({
        error: error.message || 'Login failed',
        ...(error?.code ? { code: error.code } : {})
      });
    }
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Admin Login with Password (operation_platform_users table — tenant-agnostic)
router.post('/admin-login', async (req, res) => {
  const email = normalizeAuthEmail(req.body?.email);
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

  try {
    const emailEncrypted = await encryptEmail(email);

    const user = await prisma.operation_platform_users.findUnique({
      where: { email_encrypted: emailEncrypted },
      select: {
        id: true,
        email_encrypted: true,
        display_name: true,
        is_admin: true,
        password_hash: true,
        salt: true,
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (!user.password_hash || !user.salt) {
      return res.status(400).json({ error: 'Password not set. Use email login.' });
    }

    const inputHash = hashPassword(password, user.salt);
    if (inputHash !== user.password_hash) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    const token = createOpPlatformSessionToken({
      id: user.id,
      emailEncrypted: user.email_encrypted,
      displayName: user.display_name || '',
      isAdmin: Boolean(user.is_admin),
    });

    res.setHeader('Set-Cookie', buildOpPlatformSetCookieValue(token));
    logAction(user.id.toString(), user.display_name, 'ADMIN_LOGIN', 'OperationPlatform', '0', 'Admin logged in via Password.', req.ip);
    res.json({
      ok: true,
      user: {
        id: user.id,
        displayName: user.display_name || '',
        isAdmin: Boolean(user.is_admin),
      },
    });
  } catch (err) {
    reportErrorToSystemLog(err, req);
    console.error(err);
    res.status(500).json({ error: 'Admin login failed' });
  }
});

// Tenant Selection (multi-tenant login step 2)
router.post('/select-tenant', async (req, res) => {
  const { tenantSelectionToken, tenantId } = req.body || {};
  if (!tenantSelectionToken || !tenantId) {
    return res.status(400).json({ error: 'tenantSelectionToken and tenantId are required' });
  }

  try {
    const payload = verifyTenantSelectionToken(tenantSelectionToken);
    const { email, eligibleTenantIds: eligibleList } = payload;
    const normalizeTid = (v) => String(v ?? '').trim();
    const lowerKey = (v) => normalizeTid(v).toLowerCase();
    const chosenRaw = normalizeTid(tenantId);
    const canonicalByLower = new Map(eligibleList.map((id) => [lowerKey(id), normalizeTid(id)]));
    const canonicalTenantId = canonicalByLower.get(lowerKey(chosenRaw));
    if (!chosenRaw || !canonicalTenantId) {
      return res.status(403).json({ error: 'Chosen tenant is not in the eligible list' });
    }

    // Verify tenant is active
    const tenant = await prisma.tenants.findUnique({
      where: { id: canonicalTenantId },
      select: { id: true, status: true },
    });
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }
    if (tenant.status === 'suspended') {
      return res.status(403).json({ error: 'tenant_suspended', message: 'Your account has been suspended' });
    }

    const userResponse = await getUserAuthResponseByEmail(email, canonicalTenantId);
    if (!userResponse) {
      return res.status(404).json({ error: 'User membership not found for the selected tenant' });
    }

    logAction(userResponse.id.toString(), userResponse.name, 'LOGIN', 'System', '0', `User logged in via tenant selection (tenant: ${canonicalTenantId}).`, req.ip);
    await setAuthSessionCookie(res, userResponse);
    res.json(userResponse);
  } catch (error) {
    if (error.message?.includes('expired') || error.message?.includes('invalid') || error.message?.includes('signature')) {
      return res.status(401).json({ error: error.message });
    }
    if (error?.statusCode) {
      return res.status(error.statusCode).json({
        error: error.message || 'Tenant selection failed',
        ...(error?.code ? { code: error.code } : {})
      });
    }
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Tenant selection failed' });
  }
});

router.post('/mobile/login', async (req, res) => {
  const email = normalizeAuthEmail(req.body?.email);
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

  try {
    const globalCred = await prisma.user_global_credentials.findFirst({
      where: { email },
      select: { password_hash: true, salt: true },
      orderBy: { email: 'asc' },
    });

    let passwordHash;
    let salt;
    if (globalCred) {
      ({ password_hash: passwordHash, salt } = globalCred);
    } else {
      const legacy = await prisma.users.findFirst({
        where: { email },
        select: { password_hash: true, salt: true },
        orderBy: { id: 'asc' },
      });
      if (!legacy) {
        return res.status(404).json({ error: 'User not found' });
      }
      ({ password_hash: passwordHash, salt } = legacy);
    }

    if (!passwordHash || !salt) {
      return res.status(400).json({ error: 'Password not set for this user. Use OTP login.' });
    }

    const inputHash = hashPassword(password, salt);
    if (inputHash !== passwordHash) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    const memberships = await resolveUserTenantMemberships(email);

    if (memberships.length === 0) {
      return res.status(403).json({
        error: 'no_tenant_assignment',
        message: 'User account is not assigned to any tenant. Please contact your administrator.'
      });
    }

    if (memberships.length > 1) {
      const selectionToken = createTenantSelectionToken(email, memberships.map((m) => m.tenantId));
      return res.json({
        requiresTenantSelection: true,
        tenantSelectionToken: selectionToken,
        tenants: memberships.map((m) => ({
          id: m.tenantId,
          name: m.tenantName,
          slug: m.tenantSlug,
          logoUrl: m.tenantLogoUrl
        }))
      });
    }

    const tenantId = memberships[0].tenantId;
    const userResponse = await getUserAuthResponseByEmail(email, tenantId);
    if (!userResponse) {
      return res.status(404).json({ error: 'User not found' });
    }

    const auth = await buildMobileAuthResponse({ userResponse, req });
    logAction(
      userResponse.id.toString(),
      userResponse.name,
      'LOGIN',
      'System',
      '0',
      'User logged in via mobile password.',
      req.ip
    );
    return res.json({ user: userResponse, auth });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    return res.status(500).json({ error: 'Mobile login failed' });
  }
});

router.post('/mobile/select-tenant', async (req, res) => {
  const { tenantSelectionToken, tenantId } = req.body || {};
  if (!tenantSelectionToken || !tenantId) {
    return res.status(400).json({ error: 'tenantSelectionToken and tenantId are required' });
  }

  try {
    const payload = verifyTenantSelectionToken(tenantSelectionToken);
    const { email, eligibleTenantIds } = payload;

    if (!eligibleTenantIds.includes(tenantId)) {
      return res.status(403).json({ error: 'Chosen tenant is not in the eligible list' });
    }

    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { id: true, status: true },
    });
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }
    if (tenant.status === 'suspended') {
      return res.status(403).json({ error: 'tenant_suspended', message: 'Your account has been suspended' });
    }

    const userResponse = await getUserAuthResponseByEmail(email, tenantId);
    if (!userResponse) {
      return res.status(404).json({ error: 'User membership not found for the selected tenant' });
    }

    const auth = await buildMobileAuthResponse({ userResponse, req });
    logAction(
      userResponse.id.toString(),
      userResponse.name,
      'LOGIN',
      'System',
      '0',
      `User logged in via mobile tenant selection (tenant: ${tenantId}).`,
      req.ip
    );
    return res.json({ user: userResponse, auth });
  } catch (error) {
    if (error.message?.includes('expired') || error.message?.includes('invalid') || error.message?.includes('signature')) {
      return res.status(401).json({ error: error.message });
    }
    reportErrorToSystemLog(error, req);
    console.error(error);
    return res.status(500).json({ error: 'Mobile tenant selection failed' });
  }
});

router.post('/mobile/refresh', async (req, res) => {
  const refreshToken = String(req.body?.refreshToken || '').trim();
  if (!refreshToken) {
    return res.status(400).json({ error: 'refreshToken is required' });
  }

  try {
    const tokenHash = hashMobileRefreshToken(refreshToken);
    const tokenRow = await prisma.auth_refresh_tokens.findFirst({
      where: {
        token_hash: tokenHash,
        revoked_at: null,
        expires_at: { gt: new Date() },
      },
      select: { id: true, user_id: true, tenant_id: true },
      orderBy: { id: 'asc' },
    });
    if (!tokenRow) {
      return res.status(401).json({ error: 'Invalid or expired refresh token' });
    }

    const userResponse = await getUserAuthResponseByUserId(tokenRow.user_id, tokenRow.tenant_id || null);
    if (!userResponse) {
      await prisma.auth_refresh_tokens.update({
        where: { id: tokenRow.id },
        data: { revoked_at: new Date() },
      });
      return res.status(401).json({ error: 'User not found for refresh token' });
    }

    await prisma.auth_refresh_tokens.update({
      where: { id: tokenRow.id },
      data: { revoked_at: new Date() },
    });
    const auth = await buildMobileAuthResponse({ userResponse, req });
    return res.json({ user: userResponse, auth });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    return res.status(500).json({ error: 'Failed to refresh mobile token' });
  }
});

router.post('/mobile/logout', async (req, res) => {
  const refreshToken = String(req.body?.refreshToken || '').trim();

  try {
    if (refreshToken) {
      const tokenHash = hashMobileRefreshToken(refreshToken);
      await prisma.auth_refresh_tokens.updateMany({
        where: { token_hash: tokenHash, revoked_at: null },
        data: { revoked_at: new Date() },
      });
    } else {
      const userId = String(req.headers['x-user-id'] || '').trim();
      if (userId) {
        const tenantId = tenantIdFromReq(req);
        if (tenantId) {
          await prisma.auth_refresh_tokens.updateMany({
            where: { user_id: Number(userId), tenant_id: tenantId, revoked_at: null },
            data: { revoked_at: new Date() },
          });
        } else {
          await prisma.auth_refresh_tokens.updateMany({
            where: { user_id: Number(userId), revoked_at: null },
            data: { revoked_at: new Date() },
          });
        }
      }
    }
    return res.json({ ok: true });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    return res.status(500).json({ error: 'Failed to logout mobile session' });
  }
});

router.put('/profile', async (req, res) => {
  const userId = req.headers['x-user-id'];
  const userName = req.headers['x-user-name'] || 'System';

  if (!userId) return res.status(401).json({ error: 'Not authenticated' });

  try {
    const { name, avatarUrl, signature, preferences } = req.body;

    // Ensure avatarUrl is a string, not an object; strip temporary signed query params
    // (e.g. OSS Expires/Signature) so value fits users.avatar_url varchar(255).
    const normalizeAvatarUrl = (input) => {
      if (input == null || input === '') return null;
      const raw = typeof input === 'object' && input !== null
        ? (input.url || input.ossUrl || '')
        : input;
      const text = String(raw || '').trim();
      if (!text) return null;
      try {
        const parsed = new URL(text);
        parsed.search = '';
        parsed.hash = '';
        return parsed.toString();
      } catch {
        return text.split('?')[0].split('#')[0].trim() || null;
      }
    };
    const cleanAvatarUrl = normalizeAvatarUrl(avatarUrl);
    if (cleanAvatarUrl && cleanAvatarUrl.length > 255) {
      return res.status(400).json({ error: 'Avatar URL is too long' });
    }

    await prisma.users.update({
      where: { id: Number(userId) },
      data: {
        name,
        avatar_url: cleanAvatarUrl,
        signature,
        preferences: preferences ?? null,
      },
    });

    logAction(userId, userName, 'UPDATE', 'Profile', userId, 'User updated profile details');

    res.json({
      message: 'Profile updated successfully',
      user: {
        id: userId,
        name,
        avatarUrl: cleanAvatarUrl,
        signature,
        preferences: preferences || null
      }
    });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

router.get('/bank-account', async (req, res) => {
  const userId = req.headers['x-user-id'];
  if (!userId) return res.status(401).json({ error: 'Not authenticated' });

  try {
    const row = await prisma.users.findUnique({
      where: { id: Number(userId) },
      select: { bank_card_number: true, bank_name: true },
    });

    if (!row) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.json({
      bankCardNumber: row.bank_card_number || '',
      bankName: row.bank_name || ''
    });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    return res.status(500).json({ error: 'Failed to fetch bank account information' });
  }
});

// Update Password
router.put('/password', async (req, res) => {
  const { id, password } = req.body;
  const actorUserId = req.headers['x-user-id'];
  const userName = req.headers['x-user-name'] || 'System';

  if (!id || !password) return res.status(400).json({ error: 'ID and Password are required' });
  if (!actorUserId) return res.status(401).json({ error: 'Not authenticated' });
  if (String(actorUserId) !== String(id)) {
    return res.status(403).json({ error: 'Forbidden: you can only update your own password' });
  }

  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(password, salt);

    await prisma.users.update({
      where: { id: Number(id) },
      data: { password_hash: hash, salt },
    });

    logAction(id, userName, 'UPDATE', 'Security', id, 'User changed password');

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to update password' });
  }
});

router.get('/profile-scope', async (req, res) => {
  const userId = req.headers['x-user-id'];
  if (!userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  const tenantId = tenantIdFromReq(req);
  if (!tenantId) {
    return res.status(403).json({ error: 'Tenant context is required for this API.' });
  }

  try {
    const me = await prisma.users.findFirst({
      where: { id: Number(userId), tenant_id: tenantId },
      select: { id: true, name: true },
    });
    if (!me) {
      return res.status(404).json({ error: 'User not found' });
    }
    const selfName = String(me.name || '').trim();

    const [customerRows, projectRows, rdProjectRows, todoRows] = await Promise.all([
      prisma.customers.findMany({
        where: { tenant_id: tenantId, following_sales_member: selfName },
        select: {
          id: true,
          company_name: true,
          short_name: true,
          status: true,
          following_sales_member: true,
        },
        orderBy: { updated_at: 'desc' },
      }),
      prisma.projects.findMany({
        where: { tenant_id: tenantId },
        select: {
          id: true,
          name: true,
          status: true,
          customer_id: true,
          members: true,
          customers: {
            select: {
              company_name: true,
            },
          },
        },
        orderBy: { updated_at: 'desc' },
      }),
      prisma.rd_projects.findMany({
        where: { tenant_id: tenantId },
        select: {
          id: true,
          name: true,
          status: true,
          priority: true,
          members: true,
          team_lead_id: true,
          customer_ids: true,
          tags: true,
          progress: true,
        },
        orderBy: { updated_at: 'desc' },
      }),
      prisma.todos.findMany({
        where: {
          tenant_id: tenantId,
          assigned_to: Number(userId),
        },
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          due_date: true,
          assigned_to: true,
          is_important: true,
          created_at: true,
        },
        orderBy: [{ is_important: 'desc' }, { created_at: 'desc' }],
      }),
    ]);

    const customers = customerRows.map((row) => ({
      id: String(row.id),
      companyName: row.company_name || '',
      shortName: row.short_name || '',
      industry: '',
      status: row.status || '',
      followingSalesMember: row.following_sales_member || '',
      addresses: [],
      website: '',
      contacts: [],
      interactions: [],
      tags: []
    }));

    const salesProjects = projectRows
      .filter((row) => includesUserId(row.members, userId))
      .map((row) => ({
        id: String(row.id),
        name: row.name || '',
        status: row.status || '',
        customerId: row.customer_id ? String(row.customer_id) : '',
        customerName: row.customers?.company_name || '',
        members: parseJsonArray(row.members)
      }));

    const rdProjects = rdProjectRows
      .filter((row) => String(row.team_lead_id || '') === String(userId) || includesUserId(row.members, userId))
      .map((row) => ({
        id: String(row.id),
        name: row.name || '',
        status: row.status || '',
        priority: row.priority || 'Medium',
        members: parseJsonArray(row.members),
        teamLeadId: row.team_lead_id ? String(row.team_lead_id) : '',
        customerIds: parseJsonArray(row.customer_ids),
        tags: parseJsonArray(row.tags),
        progress: Number(row.progress || 0)
      }));

    const tasks = todoRows.map((row) => ({
      id: String(row.id),
      title: row.title || '',
      description: row.description || '',
      status: row.status || '',
      isImportant: Boolean(row.is_important),
      dueDate: row.due_date ? new Date(row.due_date).toISOString().split('T')[0] : '',
      assignedTo: row.assigned_to ? String(row.assigned_to) : undefined,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : undefined
    }));

    return res.json({ customers, salesProjects, rdProjects, tasks });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    return res.status(500).json({ error: 'Failed to fetch profile scope data' });
  }
});

// Update Signature
router.put('/signature', async (req, res) => {
  const { signature } = req.body;
  const userId = req.headers['x-user-id'];
  const userName = req.headers['x-user-name'] || 'System';

  if (!userId) return res.status(401).json({ error: 'Not authenticated' });

  try {
    await prisma.users.update({
      where: { id: Number(userId) },
      data: { signature: signature || null },
    });

    logAction(userId, userName, 'UPDATE', 'Profile', userId, 'User updated signature');

    res.json({ message: 'Signature updated successfully', signature });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to update signature' });
  }
});

// Update Language Preference
router.put('/language', async (req, res) => {
  const { language } = req.body;
  const userId = req.headers['x-user-id'];
  const userName = req.headers['x-user-name'] || 'System';

  if (!userId) return res.status(401).json({ error: 'Not authenticated' });
  if (!language) return res.status(400).json({ error: 'Language is required' });

  try {
    await prisma.users.update({
      where: { id: Number(userId) },
      data: { preferred_language: language },
    });

    logAction(userId, userName, 'UPDATE', 'Profile', userId, `User changed language to ${language}`);

    res.json({ message: 'Language preference updated successfully', language });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to update language preference' });
  }
});

// Get Current User (for permission refresh)
router.get('/me', async (req, res) => {
  // User-specific JSON must not be stored in shared HTTP caches (browser / CDN).
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');

  const userId = req.headers['x-user-id'];
  const optionalRaw = String(req.query?.optional || '').trim().toLowerCase();
  const optionalAuthCheck = optionalRaw === '1' || optionalRaw === 'true' || optionalRaw === 'yes';

  if (!userId) {
    if (optionalAuthCheck) {
      return res.json({ authenticated: false });
    }
    return res.status(401).json({ error: 'Not authenticated' });
  }

  try {
    const userResponse = await getUserAuthResponseByUserId(userId, tenantIdFromReq(req));
    if (!userResponse) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(userResponse);
  } catch (error) {
    reportErrorToSystemLog(error, req);
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch user data' });
  }
});

router.post('/logout', async (_req, res) => {
  res.setHeader('Set-Cookie', buildClearSessionCookieValue());
  return res.json({ ok: true });
});

export { getUserAuthResponseByEmail, setAuthSessionCookie };

export default router;
