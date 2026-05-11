/**
 * Operation Platform Auth Middleware
 *
 * attachOpPlatformAuth  – reads op_platform_session cookie, validates it,
 *                         confirms user is still active in DB, sets req.opPlatformUser.
 * requireOpPlatformAuth – rejects 401 if req.opPlatformUser is missing.
 * requireOpPlatformAdmin – rejects 401/403 if user is not an active admin.
 */

import pool from '../../db.js';
import {
    parseCookieHeader,
    verifyOpPlatformSessionToken,
    getOpPlatformCookieName,
} from './opPlatformSession.js';

/**
 * Parse the op_platform_session cookie and attach req.opPlatformUser.
 * Never throws — unauthenticated requests simply have no req.opPlatformUser.
 */
export const attachOpPlatformAuth = async (req, _res, next) => {
    try {
        const cookies = parseCookieHeader(req.headers.cookie);
        const token = cookies[getOpPlatformCookieName()];
        if (!token) return next();

        const session = verifyOpPlatformSessionToken(token);
        if (!session) return next();

        const [rows] = await pool.execute(
            'SELECT `id`, `email_encrypted`, `display_name`, `is_admin`, `status` FROM `operation_platform_users` WHERE `id` = ? LIMIT 1',
            [String(session.uid)]
        );
        if (!rows.length || rows[0].status !== 'active') return next();

        const u = rows[0];
        req.opPlatformUser = {
            id: u.id,
            emailEncrypted: u.email_encrypted,
            displayName: u.display_name || '',
            isAdmin: Boolean(u.is_admin),
        };
    } catch {
        // Never crash request pipeline on auth errors
    }
    return next();
};

export const requireOpPlatformAuth = (req, res, next) => {
    if (!req.opPlatformUser) {
        return res.status(401).json({ error: 'Operation platform authentication required' });
    }
    return next();
};

export const requireOpPlatformAdmin = (req, res, next) => {
    if (!req.opPlatformUser) {
        return res.status(401).json({ error: 'Operation platform authentication required' });
    }
    if (!req.opPlatformUser.isAdmin) {
        return res.status(403).json({ error: 'Operation platform admin access required' });
    }
    return next();
};
