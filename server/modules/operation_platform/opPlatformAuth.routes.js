/**
 * Operation Platform Auth Routes
 * Mounted at /api/operation-platform-auth (no session guards — public endpoints).
 *
 * POST /send-code     – look up user by encrypted email, send 6-digit OTP
 * POST /verify-code   – verify OTP, issue op_platform_session cookie
 * GET  /me            – return current authenticated op platform user
 * POST /logout        – clear op_platform_session cookie
 */

import express from 'express';
import crypto from 'crypto';
import pool from '../../db.js';
import { sendEmail } from '../../emailService.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import { createLogger } from '../../utils/logger.js';
import { encryptEmail, normalizeEmail } from './opPlatformCrypto.js';

const logger = createLogger('OP_PLATFORM_AUTH');
import {
    createOpPlatformSessionToken,
    buildOpPlatformSetCookieValue,
    buildOpPlatformClearCookieValue,
} from './opPlatformSession.js';
import {
    attachOpPlatformAuth,
    requireOpPlatformAuth,
} from './opPlatformAuth.middleware.js';

const router = express.Router();

const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function generateCode() {
    // 6-digit numeric code
    return String(crypto.randomInt(100000, 999999));
}

// ── POST /send-code ──────────────────────────────────────────────────────────

router.post('/send-code', async (req, res) => {
    const rawEmail = String(req.body?.email || '').trim();
    if (!rawEmail) return res.status(400).json({ error: 'email is required' });

    try {
        const emailEncrypted = await encryptEmail(rawEmail);
        const normalizedEmail = normalizeEmail(rawEmail);

        // Look up user — silently succeed if not found to prevent email enumeration
        const [userRows] = await pool.execute(
            'SELECT `id`, `display_name`, `status` FROM `operation_platform_users` WHERE `email_encrypted` = ? LIMIT 1',
            [emailEncrypted]
        );
        if (!userRows.length || userRows[0].status !== 'active') {
            return res.json({ ok: true });
        }

        const code = generateCode();
        const expiresAt = new Date(Date.now() + CODE_TTL_MS);

        await pool.execute(
            `INSERT INTO operation_platform_login_codes (email_encrypted, code, expires_at)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE code = VALUES(code), expires_at = VALUES(expires_at)`,
            [emailEncrypted, code, expiresAt]
        );

        const displayName = userRows[0].display_name || 'Admin';
        const html = `
<div style="font-family: Inter, Segoe UI, Roboto, sans-serif; max-width: 480px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e5e7eb; overflow: hidden;">
  <div style="background: #0f172a; padding: 20px 24px; display: flex; align-items: center; gap: 12px;">
    <div style="width: 32px; height: 32px; background: #2563eb; border-radius: 8px; display: flex; align-items: center; justify-content: center;">
      <span style="color: white; font-size: 16px; font-weight: bold;">D</span>
    </div>
    <span style="color: white; font-size: 16px; font-weight: 600;">DSphere Operation Platform</span>
  </div>
  <div style="padding: 32px 24px;">
    <p style="margin: 0 0 8px 0; color: #374151; font-size: 14px;">Hi ${displayName},</p>
    <p style="margin: 0 0 24px 0; color: #374151; font-size: 14px;">Your login verification code is:</p>
    <div style="background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; text-align: center; margin-bottom: 24px;">
      <span style="font-size: 36px; font-weight: 700; letter-spacing: 10px; color: #111827; font-variant-numeric: tabular-nums;">${code}</span>
    </div>
    <p style="margin: 0; color: #6b7280; font-size: 12px;">This code expires in 10 minutes. Do not share it with anyone.</p>
  </div>
</div>`;

        await sendEmail(normalizedEmail, 'Operation Platform Login Code', html);

        logger.info('Login code sent', { email: normalizedEmail, code });

        return res.json({ ok: true });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to send verification code' });
    }
});

// ── POST /verify-code ────────────────────────────────────────────────────────

router.post('/verify-code', async (req, res) => {
    const rawEmail = String(req.body?.email || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!rawEmail || !code) {
        return res.status(400).json({ error: 'email and code are required' });
    }

    try {
        const emailEncrypted = await encryptEmail(rawEmail);

        const [codeRows] = await pool.execute(
            'SELECT `code`, `expires_at` FROM `operation_platform_login_codes` WHERE `email_encrypted` = ? LIMIT 1',
            [emailEncrypted]
        );
        if (!codeRows.length) {
            return res.status(401).json({ error: 'Invalid or expired code' });
        }

        const record = codeRows[0];
        if (new Date(record.expires_at) <= new Date()) {
            await pool.execute(
                'DELETE FROM `operation_platform_login_codes` WHERE `email_encrypted` = ?',
                [emailEncrypted]
            );
            return res.status(401).json({ error: 'Invalid or expired code' });
        }

        if (record.code !== code) {
            return res.status(401).json({ error: 'Invalid or expired code' });
        }

        // Consume code (single-use)
        await pool.execute(
            'DELETE FROM `operation_platform_login_codes` WHERE `email_encrypted` = ?',
            [emailEncrypted]
        );

        // Fetch user
        const [userRows] = await pool.execute(
            'SELECT `id`, `email_encrypted`, `display_name`, `is_admin`, `status` FROM `operation_platform_users` WHERE `email_encrypted` = ? LIMIT 1',
            [emailEncrypted]
        );
        if (!userRows.length || userRows[0].status !== 'active') {
            return res.status(403).json({ error: 'Account not authorized' });
        }

        const user = userRows[0];
        const token = createOpPlatformSessionToken({
            id: user.id,
            emailEncrypted: user.email_encrypted,
            displayName: user.display_name || '',
            isAdmin: Boolean(user.is_admin),
        });

        res.setHeader('Set-Cookie', buildOpPlatformSetCookieValue(token));
        return res.json({
            ok: true,
            user: {
                id: user.id,
                displayName: user.display_name || '',
                isAdmin: Boolean(user.is_admin),
            },
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to verify code' });
    }
});

// ── GET /me ──────────────────────────────────────────────────────────────────

router.get('/me', attachOpPlatformAuth, requireOpPlatformAuth, (req, res) => {
    const { id, displayName, isAdmin } = req.opPlatformUser;
    return res.json({ id, displayName, isAdmin });
});

// ── POST /logout ─────────────────────────────────────────────────────────────

router.post('/logout', (_req, res) => {
    res.setHeader('Set-Cookie', buildOpPlatformClearCookieValue());
    return res.json({ ok: true });
});

// ── PUT /op-password ──────────────────────────────────────────────────────────

router.put('/op-password', attachOpPlatformAuth, async (req, res) => {
    const { password } = req.body;

    if (!password) return res.status(400).json({ error: 'Password is required' });
    if (String(password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    try {
        if (!req.opPlatformUser) {
            return res.status(401).json({ error: 'Not authenticated' });
        }

        const userId = req.opPlatformUser.id;
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = crypto.createHash('sha256').update(String(password) + salt).digest('hex');

        await pool.query(
            'UPDATE operation_platform_users SET password_hash = ?, salt = ? WHERE id = ?',
            [hash, salt, userId]
        );

        logger.info('Password changed', { userId });
        return res.json({ message: 'Password updated successfully' });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to update password' });
    }
});

export default router;
