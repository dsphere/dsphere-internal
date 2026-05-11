/**
 * Feishu web login (public endpoints — no session required).
 * 使用飞书官方「网页应用扫码登录」：前端 QR SDK + OAuth2 授权码回调（open.feishu.cn 无 /authen/v1/qrcode/* 路由）。
 */
import crypto from 'crypto';
import express from 'express';
import pool from '../db.js';
import feishuClient from '../modules/feishu/feishu.client.js';
import { getRawConfig } from '../modules/feishu/feishu.config.service.js';
import { logAction } from '../auditService.js';
import { reportErrorToSystemLog } from '../utils/reportErrorToSystemLog.js';
import { getUserAuthResponseByEmail, setAuthSessionCookie } from './auth.js';

const router = express.Router();

const FEISHU_QR_SDK_URL =
  'https://lf-package-cn.feishucdn.com/obj/feishu-static/lark/passport/qrcode/LarkSSOSDKWebQRCode-1.0.3.js';

const oauthStates = new Map();

function pruneOauthStates() {
  const now = Date.now();
  for (const [k, exp] of oauthStates.entries()) {
    if (exp < now) oauthStates.delete(k);
  }
}

function issueOauthState() {
  pruneOauthStates();
  const state = crypto.randomBytes(24).toString('hex');
  oauthStates.set(state, Date.now() + 10 * 60 * 1000);
  return state;
}

function takeOauthState(state) {
  const s = String(state || '').trim();
  const exp = oauthStates.get(s);
  oauthStates.delete(s);
  return Boolean(exp && Date.now() <= exp);
}

/** 与飞书应用后台「安全设置 → 重定向 URL」完全一致；开发环境默认走 Vite 代理到本服务 */
function getFeishuLoginRedirectUri() {
  return String(process.env.FEISHU_LOGIN_REDIRECT_URI || 'http://localhost:5173/api/feishu-auth/callback').trim();
}

function feishuAppOrigin() {
  try {
    return new URL(getFeishuLoginRedirectUri()).origin;
  } catch {
    return 'http://localhost:5173';
  }
}

function postLoginRedirectUrl() {
  const origin = feishuAppOrigin();
  const path = String(process.env.FEISHU_POST_LOGIN_PATH || '/').trim() || '/';
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

function buildPassportAuthorizeUrl(appId, redirectUri, state, scope) {
  const p = new URLSearchParams();
  p.set('client_id', appId);
  p.set('redirect_uri', redirectUri);
  p.set('response_type', 'code');
  p.set('state', state);
  if (scope) p.set('scope', scope);
  return `https://passport.feishu.cn/suite/passport/oauth/authorize?${p.toString()}`;
}

const normalizeAuthEmail = (raw) => {
  const s = String(raw || '').trim();
  return s ? s.toLowerCase() : '';
};

function isFeishuQrLoginEnabled(config) {
  if (!config) return false;
  return String(config.feishu_qr_login_enabled || '').toLowerCase() === 'true';
}

async function ensureFeishuClientReady() {
  const config = await getRawConfig();
  if (!config.feishu_app_id || !config.feishu_app_secret) {
    return { ok: false, error: 'Feishu app is not configured.' };
  }
  await feishuClient.reinitialize(config);
  return { ok: true };
}

/**
 * GET /api/feishu-auth/login-options
 * 未登录可调用：是否展示飞书扫码入口（需集成中开启且已配置 app 凭证）。
 */
router.get('/login-options', async (req, res) => {
  try {
    const config = await getRawConfig();
    const appOk = Boolean(config.feishu_app_id && config.feishu_app_secret);
    const feishuQrLoginEnabled = appOk && isFeishuQrLoginEnabled(config);
    return res.json({ feishuQrLoginEnabled });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    return res.json({ feishuQrLoginEnabled: false });
  }
});

/**
 * 将飞书 user_info 映射到本站用户并写会话（与旧轮询成功逻辑一致）。
 */
async function completeFeishuLogin(req, identity) {
  const emailNorm = normalizeAuthEmail(identity.email);
  const openId = identity.openId ? String(identity.openId).trim() : '';
  const unionId = identity.unionId ? String(identity.unionId).trim() : null;

  if (!openId) {
    const err = new Error('Feishu did not return user identity.');
    err.statusCode = 502;
    throw err;
  }

  const [byOpen] = await pool.query(
    'SELECT id, email, tenant_id AS tenantId FROM users WHERE feishu_open_id = ? LIMIT 1',
    [openId]
  );
  let row = byOpen[0] || null;

  if (!row && emailNorm) {
    const [byEmail] = await pool.query(
      'SELECT id, email, tenant_id AS tenantId FROM users WHERE email = ?',
      [emailNorm]
    );
    const tenantScopedRows = byEmail.filter((candidate) => {
      const tid = String(candidate?.tenantId || '').trim();
      return Boolean(tid);
    });
    if (tenantScopedRows.length > 1) {
      const err = new Error(
        'This Feishu account matches multiple tenant memberships. Please use password/OTP login first and select a tenant explicitly.'
      );
      err.statusCode = 409;
      throw err;
    }
    row = tenantScopedRows[0] || null;
  }

  if (!row) {
    const err = new Error(
      emailNorm
        ? 'No matching account. Please ask an administrator to create your account.'
        : 'Could not match your Feishu identity to an account. Ensure app permissions include email and your DSphere email matches your Feishu work email.'
    );
    err.statusCode = 403;
    err.feishuNoAccount = true;
    throw err;
  }

  const [openConflict] = await pool.query(
    'SELECT id FROM users WHERE feishu_open_id = ? AND id <> ? LIMIT 1',
    [openId, row.id]
  );
  if (openConflict.length > 0) {
    const err = new Error('This Feishu account is already linked to another user.');
    err.statusCode = 409;
    throw err;
  }

  try {
    await pool.query(`UPDATE users SET feishu_open_id = ?, feishu_union_id = ? WHERE id = ?`, [
      openId,
      unionId,
      row.id
    ]);
  } catch (e) {
    if (e?.code === 'ER_DUP_ENTRY') {
      const err = new Error('This Feishu account is already linked to another user.');
      err.statusCode = 409;
      throw err;
    }
    throw e;
  }

  const tenantId = String(row?.tenantId || '').trim();
  if (!tenantId) {
    const err = new Error('Matched account has no tenant assignment. Please contact your administrator.');
    err.statusCode = 403;
    throw err;
  }

  const userResponse = await getUserAuthResponseByEmail(row.email, tenantId);
  if (!userResponse) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }

  logAction(
    userResponse.id,
    userResponse.name,
    'LOGIN',
    'System',
    '0',
    'User logged in via Feishu web OAuth.',
    req.ip
  );

  return userResponse;
}

/**
 * GET /api/feishu-auth/qr-bootstrap
 * 返回前端 QR SDK 所需的 goto（passport 授权页）与脚本地址。
 */
router.get('/qr-bootstrap', async (req, res) => {
  try {
    const configPre = await getRawConfig();
    if (!isFeishuQrLoginEnabled(configPre)) {
      return res.status(403).json({
        error: 'Feishu QR login is disabled in integration settings.',
        code: 'QR_LOGIN_DISABLED'
      });
    }
    const ready = await ensureFeishuClientReady();
    if (!ready.ok) {
      return res.status(503).json({ error: ready.error || 'Feishu not configured' });
    }
    const config = await getRawConfig();
    const appId = config.feishu_app_id;
    const redirectUri = getFeishuLoginRedirectUri();
    const state = issueOauthState();
    const scope = String(process.env.FEISHU_LOGIN_OAUTH_SCOPE || 'openid profile email').trim();
    const gotoUrl = buildPassportAuthorizeUrl(appId, redirectUri, state, scope);
    return res.json({
      appId,
      gotoUrl,
      state,
      redirectUri,
      sdkUrl: FEISHU_QR_SDK_URL
    });
  } catch (error) {
    reportErrorToSystemLog(error, req);
    return res.status(500).json({ error: error?.message || 'Feishu QR bootstrap failed' });
  }
});

/**
 * GET /api/feishu-auth/callback
 * 飞书 OAuth 重定向：换票、建会话、回到前端。
 */
router.get('/callback', async (req, res) => {
  const origin = feishuAppOrigin();
  const errRedirect = (msg) =>
    res.redirect(302, `${origin}/?feishu_oauth_err=${encodeURIComponent(String(msg || 'OAuth failed'))}`);

  try {
    const cfg = await getRawConfig();
    if (!isFeishuQrLoginEnabled(cfg)) {
      return errRedirect('Feishu QR login is disabled in integration settings.');
    }
    if (req.query.error) {
      return errRedirect(String(req.query.error_description || req.query.error));
    }
    const code = req.query.code;
    const state = req.query.state;
    if (!code || !state) {
      return errRedirect('Missing code or state');
    }
    if (!takeOauthState(state)) {
      return errRedirect('Invalid or expired state; please refresh the QR page');
    }

    const ready = await ensureFeishuClientReady();
    if (!ready.ok) {
      return errRedirect(ready.error || 'Feishu not configured');
    }

    const redirectUri = getFeishuLoginRedirectUri();
    const profile = await feishuClient.exchangeOAuthCodeForUserProfile(code, redirectUri);
    const userResponse = await completeFeishuLogin(req, profile);

    setAuthSessionCookie(res, userResponse);
    return res.redirect(302, postLoginRedirectUrl());
  } catch (error) {
    reportErrorToSystemLog(error, req);
    if (error?.statusCode === 403 && error?.feishuNoAccount) {
      return errRedirect(error.message);
    }
    if (error?.statusCode === 409) {
      return errRedirect(error.message);
    }
    return errRedirect(error?.message || 'Feishu login failed');
  }
});

/** @deprecated 飞书网关不提供该 REST，已改为 QR SDK + /callback */
router.post('/qrcode', (req, res) => {
  res.status(410).json({
    error: 'Deprecated: Feishu does not expose /authen/v1/qrcode/* on open.feishu.cn. Use GET /api/feishu-auth/qr-bootstrap and the Feishu QR SDK.'
  });
});

/** @deprecated */
router.get('/status/:ticket', (req, res) => {
  res.status(410).json({ error: 'Deprecated: use OAuth callback flow.' });
});

export default router;
