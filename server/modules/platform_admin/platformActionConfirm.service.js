import crypto from 'crypto';
import pool from '../../db.js';
import { sendEmail } from '../../emailService.js';
import { decryptEmail } from '../operation_platform/opPlatformCrypto.js';

const CODE_TTL_MS = 10 * 60 * 1000;

const generateCode = () => String(crypto.randomInt(100000, 999999));

const timingSafeEqual = (a, b) => {
    const sA = String(a);
    const sB = String(b);
    if (sA.length !== sB.length) return false;
    const bufA = Buffer.from(sA, 'utf8');
    const bufB = Buffer.from(sB, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * @param {number} opUserId
 * @param {import('mysql2/promise').Pool} [db]
 */
const getOpUserRow = async (opUserId, db = pool) => {
    const [rows] = await db.query(
        'SELECT `id`, `email_encrypted`, `display_name`, `status` FROM `operation_platform_users` WHERE `id` = ? LIMIT 1',
        [opUserId]
    );
    return rows[0] || null;
};

/**
 * Replace any pending code for the same (user, action, target) with a new one and send email.
 * @param {{ opUserId: number, actionKind: 'delete'|'plan_write', targetType: string, targetId: string, purposeLabel: string }} params
 */
export const sendActionConfirmationCode = async ({ opUserId, actionKind, targetType, targetId, purposeLabel }) => {
    const user = await getOpUserRow(opUserId);
    if (!user || user.status !== 'active') {
        const e = new Error('Operation user not found');
        e.statusCode = 400;
        throw e;
    }
    const email = await decryptEmail(user.email_encrypted);
    if (!email) {
        const e = new Error('Cannot send confirmation email');
        e.statusCode = 500;
        throw e;
    }

    const code = generateCode();
    const expiresAt = new Date(Date.now() + CODE_TTL_MS);

    const conn = await pool.getConnection();
    try {
        await conn.query(
            `DELETE FROM operation_platform_action_confirm_codes
             WHERE op_user_id = ? AND action_kind = ? AND target_type = ? AND target_id = ?`,
            [opUserId, actionKind, targetType, String(targetId)]
        );
        const remainingUses = actionKind === 'plan_write' ? 3 : 1;
        await conn.query(
            `INSERT INTO operation_platform_action_confirm_codes
             (op_user_id, action_kind, target_type, target_id, code, remaining_uses, expires_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [opUserId, actionKind, targetType, String(targetId), code, remainingUses, expiresAt]
        );
    } finally {
        conn.release();
    }

    const displayName = String(user.display_name || '').trim() || 'Admin';
    const safePurpose = String(purposeLabel || 'Confirm this action');
    const html = `
<div style="font-family: Inter, Segoe UI, Roboto, sans-serif; max-width: 480px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e5e7eb;">
  <div style="background: #0f172a; padding: 16px 20px;">
    <span style="color: white; font-size: 15px; font-weight: 600;">DSphere Operation Platform</span>
  </div>
  <div style="padding: 24px 20px;">
    <p style="margin: 0 0 8px 0; color: #374151; font-size: 14px;">Hi ${displayName},</p>
    <p style="margin: 0 0 20px 0; color: #374151; font-size: 14px;">${safePurpose}</p>
    <div style="background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; text-align: center; margin-bottom: 16px;">
      <span style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #111827; font-variant-numeric: tabular-nums;">${code}</span>
    </div>
    <p style="margin: 0; color: #6b7280; font-size: 12px;">This code expires in 10 minutes. Do not share it.</p>
  </div>
</div>`;
    try {
        await sendEmail(
            email,
            'DSphere — Operation platform confirmation code',
            html
        );
    } catch (err) {
        console.error('[platformActionConfirm] sendEmail failed', err);
        const e = new Error('Failed to send confirmation email');
        e.statusCode = 500;
        throw e;
    }
    return { ok: true };
};

/**
 * @param {number} opUserId
 * @param {'delete'|'plan_write'} actionKind
 * @param {string} targetType
 * @param {string} targetId
 * @param {string|undefined} codeFromRequest
 * @param {import('mysql2/promise').Pool|import('mysql2/promise').PoolConnection} [db]
 */
export const assertValidAndConsumeActionCode = async (opUserId, actionKind, targetType, targetId, codeFromRequest, db = pool) => {
    const code = String(codeFromRequest || '').trim();
    if (!/^\d{6}$/.test(code)) {
        const e = new Error('A valid 6-digit confirmation code is required (header X-OP-Action-Code).');
        e.statusCode = 400;
        e.code = 'ACTION_CODE_REQUIRED';
        throw e;
    }
    const [rows] = await db.query(
        `SELECT id, code, expires_at, remaining_uses FROM operation_platform_action_confirm_codes
         WHERE op_user_id = ? AND action_kind = ? AND target_type = ? AND target_id = ?
         ORDER BY id DESC LIMIT 1`,
        [opUserId, actionKind, targetType, String(targetId)]
    );
    if (!rows.length) {
        const e = new Error('No pending confirmation. Request a new code and try again.');
        e.statusCode = 400;
        e.code = 'ACTION_CODE_NOT_FOUND';
        throw e;
    }
    const row = rows[0];
    if (new Date(row.expires_at) < new Date()) {
        await db.query('DELETE FROM operation_platform_action_confirm_codes WHERE id = ?', [row.id]);
        const e = new Error('Confirmation code has expired. Request a new code.');
        e.statusCode = 400;
        e.code = 'ACTION_CODE_EXPIRED';
        throw e;
    }
    if (!timingSafeEqual(String(row.code), code)) {
        const e = new Error('Invalid confirmation code.');
        e.statusCode = 400;
        e.code = 'ACTION_CODE_INVALID';
        throw e;
    }
    const remaining = Math.max(0, Number(row.remaining_uses != null ? row.remaining_uses : 1) || 0);
    if (remaining > 1) {
        await db.query(
            'UPDATE operation_platform_action_confirm_codes SET remaining_uses = ? WHERE id = ?',
            [remaining - 1, row.id]
        );
    } else {
        await db.query('DELETE FROM operation_platform_action_confirm_codes WHERE id = ?', [row.id]);
    }
};

export const getActionCodeFromRequest = (req) =>
    String(req.get('X-OP-Action-Code') || req.headers['x-op-action-code'] || '').trim();
