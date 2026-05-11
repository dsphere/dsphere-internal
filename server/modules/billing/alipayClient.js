/**
 * Alipay Open API client — no external SDK.
 * Uses Node.js built-in `crypto` (RSA2 / SHA256withRSA) and `axios` (already in deps).
 *
 * Settings source:
 *   operation_platform_config (managed from Operation Platform "AliPay Settings" page).
 *   No env fallback is used.
 */

import crypto from 'crypto';
import axios from 'axios';
import { assertAlipaySettingsConfigured, getActiveAlipaySettings } from './alipaySettings.service.js';

const SETTINGS_CACHE_TTL_MS = 60 * 1000;
let _settingsCache = null;
let _settingsCacheExpiresAt = 0;

function clearAlipaySettingsCache() {
  _settingsCache = null;
  _settingsCacheExpiresAt = 0;
}

async function readAlipaySettings({ forceRefresh = false } = {}) {
  if (!forceRefresh && _settingsCache && Date.now() < _settingsCacheExpiresAt) {
    return _settingsCache;
  }
  const settings = await getActiveAlipaySettings();
  _settingsCache = settings;
  _settingsCacheExpiresAt = Date.now() + SETTINGS_CACHE_TTL_MS;
  return settings;
}

function assertRequiredSettings(settings) {
  const appId = String(settings?.app_id || '').trim();
  const privateKey = String(settings?.private_key || '').replace(/\s+/g, '');
  const publicKey = String(settings?.public_key || '').replace(/\s+/g, '');
  const gateway = String(settings?.gateway || '').trim();
  const notifyUrl = String(settings?.notify_url || '').trim();
  if (!appId || !privateKey || !publicKey || !gateway || !notifyUrl) {
    throw new Error('AliPay settings are incomplete. Configure all fields in Operation Platform.');
  }
  return { appId, privateKey, publicKey, gateway, notifyUrl };
}

// ---------------------------------------------------------------------------
// Key helpers
// ---------------------------------------------------------------------------

function wrapPem(b64, type) {
  const lines = b64.replace(/\s+/g, '').match(/.{1,64}/g) || [];
  return `-----BEGIN ${type}-----\n${lines.join('\n')}\n-----END ${type}-----`;
}

function privateKeyObject(raw) {
  if (!raw) throw new Error('ALIPAY_PRIVATE_KEY is not set');
  // PKCS8 "PRIVATE KEY" is Alipay RSA2 standard; also accept legacy PKCS1 "RSA PRIVATE KEY"
  try {
    return crypto.createPrivateKey({ key: wrapPem(raw, 'PRIVATE KEY'), format: 'pem' });
  } catch {
    return crypto.createPrivateKey({ key: wrapPem(raw, 'RSA PRIVATE KEY'), format: 'pem' });
  }
}

function publicKeyObject(raw) {
  if (!raw) throw new Error('ALIPAY_PUBLIC_KEY is not set');
  return crypto.createPublicKey({ key: wrapPem(raw, 'PUBLIC KEY'), format: 'pem' });
}

// ---------------------------------------------------------------------------
// Signing / verification
// ---------------------------------------------------------------------------

/**
 * Build the string to sign (sorted k=v&…).
 * - **Outgoing API requests** (precreate / query): include `sign_type`; exclude only `sign`
 *   (matches Alipay gateway; see Alipay Java `getSignContent` vs `getSignCheckContentV1`).
 * - **Async notify verification**: exclude both `sign` and `sign_type` (rsaCheckV1 style).
 */
function buildSignString(params, { forNotifyVerify = false } = {}) {
  return Object.keys(params)
    .filter((k) => {
      if (k === 'sign') return false;
      if (forNotifyVerify && k === 'sign_type') return false;
      return params[k] != null && params[k] !== '';
    })
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
}

function signParams(params, privateKeyB64) {
  const str = buildSignString(params, { forNotifyVerify: false });
  const signer = crypto.createSign('SHA256');
  signer.update(str, 'utf8');
  return signer.sign(privateKeyObject(privateKeyB64), 'base64');
}

/**
 * Verify Alipay's async notify signature.
 * @param {Record<string, string>} params  — all POST form fields from Alipay
 * @returns {boolean}
 */
export async function verifyAlipayNotify(params) {
  const sig = String(params.sign || '');
  if (!sig) return false;
  try {
    const settings = assertRequiredSettings(await readAlipaySettings());
    const str = buildSignString(params, { forNotifyVerify: true });
    const verifier = crypto.createVerify('SHA256');
    verifier.update(str, 'utf8');
    return verifier.verify(publicKeyObject(settings.publicKey), sig, 'base64');
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// HTTP request
// ---------------------------------------------------------------------------

/**
 * Authenticated request wrapper for Alipay API (authenticatedRequest pattern).
 * isTokenExpired: not applicable for RSA signature auth (no access token expiry)
 * getValidToken: app_id and keys are validated via assertRequiredSettings
 * Executes an Alipay API method.
 * @param {string} method   — e.g. 'alipay.trade.precreate'
 * @param {object} bizContent
 * @param {object} [extra]  — additional top-level params (e.g. notify_url override)
 * @returns {Promise<object>} — the response object (code must be '10000')
 */
export async function alipayRequest(method, bizContent, extra = {}) {
  const settings = assertRequiredSettings(await readAlipaySettings());

  // Shanghai time YYYY-MM-DD HH:mm:ss
  const timestamp = new Date()
    .toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' })
    .replace('T', ' ');

  const params = {
    app_id: settings.appId,
    method,
    charset: 'utf-8',
    sign_type: 'RSA2',
    timestamp,
    version: '1.0',
    biz_content: JSON.stringify(bizContent),
    ...extra,
  };

  params.sign = signParams(params, settings.privateKey);

  const body = new URLSearchParams(params).toString();

  const maxRetries = 3;
  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await axios.post(settings.gateway, body, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
        timeout: 20000,
      });

      const responseKey = method.replace(/\./g, '_') + '_response';
      const data = response.data?.[responseKey];
      if (!data) throw new Error('Alipay: unexpected response structure');
      const errorCode = String(data.code);
      const isRetryable = errorCode === '20003' || errorCode === '40002' || errorCode === '5000';
      if (errorCode !== '10000') {
        if (isRetryable && attempt < maxRetries) {
          const delay = Math.pow(2, attempt) * 1000;
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
        throw new Error(`Alipay [${data.code}] ${data.sub_msg || data.msg || 'Unknown error'}`);
      }
      return data;
    } catch (error) {
      lastError = error;
      const isNetworkRetryable = error.message.includes('ECONNREFUSED') || error.message.includes('ETIMEDOUT') || error.message.includes('network error');
      if (isNetworkRetryable && attempt < maxRetries) {
        const delay = Math.pow(2, attempt) * 1000;
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

export async function isAlipayConfigured() {
  const { complete } = await assertAlipaySettingsConfigured();
  return complete;
}

/**
 * Create a precreate order (face-to-face payment / QR scan).
 * Returns the QR code URL (alipay://...) that the buyer scans.
 *
 * @param {{ outTradeNo: string, totalAmount: number, subject: string, timeoutExpress?: string }} opts
 * @returns {Promise<string>} qrCode URL
 */
export async function alipayPrecreate({ outTradeNo, totalAmount, subject, timeoutExpress = '30m' }) {
  const settings = assertRequiredSettings(await readAlipaySettings());
  const extra = { notify_url: settings.notifyUrl };

  const data = await alipayRequest(
    'alipay.trade.precreate',
    {
      out_trade_no: outTradeNo,
      total_amount: Number(totalAmount).toFixed(2),
      subject,
      timeout_express: timeoutExpress,
    },
    extra
  );
  return data.qr_code;
}

/**
 * Build a PC website payment URL (alipay.trade.page.pay).
 * The browser should be redirected (window.open) to this URL.
 * Unlike precreate, this is a form-post redirect, not a JSON API.
 *
 * @param {{ outTradeNo: string, totalAmount: number, subject: string, timeoutExpress?: string }} opts
 * @returns {Promise<string>} Full redirect URL
 */
export async function alipayPagePayUrl({ outTradeNo, totalAmount, subject, timeoutExpress = '30m' }) {
  const settings = assertRequiredSettings(await readAlipaySettings());

  const timestamp = new Date()
    .toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' })
    .replace('T', ' ');

  const bizContent = {
    out_trade_no: outTradeNo,
    total_amount: Number(totalAmount).toFixed(2),
    subject,
    timeout_express: timeoutExpress,
    product_code: 'FAST_INSTANT_TRADE_PAY',
    qr_pay_mode: '4',
    qrcode_width: 200,
  };

  const params = {
    app_id: settings.appId,
    method: 'alipay.trade.page.pay',
    charset: 'utf-8',
    sign_type: 'RSA2',
    timestamp,
    version: '1.0',
    biz_content: JSON.stringify(bizContent),
  };

  params.notify_url = settings.notifyUrl;
  params.sign = signParams(params, settings.privateKey);

  const qs = Object.keys(params)
    .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
    .join('&');

  return `${settings.gateway}?${qs}`;
}

/**
 * Query trade status.
 * @param {string} outTradeNo
 * @returns {Promise<{ tradeStatus: string, tradeNo: string|null }>}
 *   tradeStatus: WAIT_BUYER_PAY | TRADE_CLOSED | TRADE_SUCCESS | TRADE_FINISHED
 */
export async function alipayTradeQuery(outTradeNo) {
  const data = await alipayRequest('alipay.trade.query', { out_trade_no: outTradeNo });
  return {
    tradeStatus: data.trade_status,
    tradeNo: data.trade_no || null,
  };
}

export { clearAlipaySettingsCache };
