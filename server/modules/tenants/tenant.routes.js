/**
 * Public tenant routes — no authentication required.
 * Mounted at /api/public/tenants in server/index.js.
 */

import express from 'express';
import { createTenant, isTenantSlugAvailable, assignDefaultAdminRoleToUser } from './tenant.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import { sendEmail } from '../../emailService.js';
import pool from '../../db.js';
import crypto from 'crypto';

const router = express.Router();
let usersPasswordHashColumnAvailability = null;
let usersSaltColumnAvailability = null;
let userGlobalCredentialsTableAvailability = null;
let userGlobalCredentialsTenantIdColumnAvailability = null;
const EMAIL_CI_COLLATION = 'utf8mb4_unicode_ci';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;

const normalizeSlug = (raw) =>
    String(raw || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');

const buildSlugCandidate = (baseSlug, suffix = '') => {
    const base = normalizeSlug(baseSlug);
    const resolvedBase = base && base.length >= 3 ? base : 'workspace';
    const resolvedSuffix = String(suffix || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!resolvedSuffix) return resolvedBase;
    const room = Math.max(3, 50 - (resolvedSuffix.length + 1));
    const trimmedBase = resolvedBase.slice(0, room).replace(/^-|-$/g, '') || 'workspace';
    return `${trimmedBase}-${resolvedSuffix}`.replace(/-+/g, '-').replace(/^-|-$/g, '');
};

const resolveAvailableSlugForSignup = async ({ rawSlug, orgName }) => {
    const source = String(rawSlug || '').trim() ? rawSlug : orgName;
    const firstCandidate = buildSlugCandidate(source);
    const candidates = [firstCandidate];
    for (let i = 0; i < 8; i += 1) {
        const token = crypto.randomBytes(2).toString('hex');
        candidates.push(buildSlugCandidate(source, token));
    }
    for (const candidate of candidates) {
        if (!SLUG_RE.test(candidate)) continue;
         
        const available = await isTenantSlugAvailable(candidate);
        if (available) return candidate;
    }
    throw new Error('Unable to allocate an available workspace slug');
};

const buildSignupSigninUrl = () => {
    const appUrl = String(process.env.APP_URL || '').trim();
    if (appUrl) return `${appUrl.replace(/\/$/, '')}/signin`;
    return 'http://localhost:5173/signin';
};

const hasTable = async (tableName) => {
    try {
        const [rows] = await pool.execute(
            `SELECT 1
               FROM information_schema.TABLES
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = ?
              LIMIT 1`,
            [tableName]
        );
        return rows.length > 0;
    } catch {
        return false;
    }
};

const hasColumn = async (tableName, columnName) => {
    try {
        const [rows] = await pool.execute(
            `SELECT 1
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = ?
                AND COLUMN_NAME = ?
              LIMIT 1`,
            [tableName, columnName]
        );
        return rows.length > 0;
    } catch {
        return false;
    }
};

const usersTableHasPasswordHashColumn = async () => {
    if (typeof usersPasswordHashColumnAvailability === 'boolean') return usersPasswordHashColumnAvailability;
    usersPasswordHashColumnAvailability = await hasColumn('users', 'password_hash');
    return usersPasswordHashColumnAvailability;
};

const usersTableHasSaltColumn = async () => {
    if (typeof usersSaltColumnAvailability === 'boolean') return usersSaltColumnAvailability;
    usersSaltColumnAvailability = await hasColumn('users', 'salt');
    return usersSaltColumnAvailability;
};

const hasUserGlobalCredentialsTable = async () => {
    if (typeof userGlobalCredentialsTableAvailability === 'boolean') return userGlobalCredentialsTableAvailability;
    userGlobalCredentialsTableAvailability = await hasTable('user_global_credentials');
    return userGlobalCredentialsTableAvailability;
};

const userGlobalCredentialsTableHasTenantIdColumn = async () => {
    if (typeof userGlobalCredentialsTenantIdColumnAvailability === 'boolean') {
        return userGlobalCredentialsTenantIdColumnAvailability;
    }
    userGlobalCredentialsTenantIdColumnAvailability = await hasColumn('user_global_credentials', 'tenant_id');
    return userGlobalCredentialsTenantIdColumnAvailability;
};

const hasAnyUserWithEmail = async (email) => {
    const [rows] = await pool.execute(
        `SELECT id
           FROM users
          WHERE email COLLATE ${EMAIL_CI_COLLATION} = (? COLLATE ${EMAIL_CI_COLLATION})
          LIMIT 1`,
        [email]
    );
    return rows.length > 0;
};

/** Check slug availability */
router.get('/check-slug', async (req, res) => {
    const slug = normalizeSlug(req.query.slug);
    if (!slug || !SLUG_RE.test(slug)) {
        return res.json({ available: false, reason: 'invalid_format' });
    }
    const available = await isTenantSlugAvailable(slug);
    return res.json({ available, slug });
});

/**
 * POST /api/public/tenants/signup
 * Body: { orgName, slug, adminEmail, adminName, password? }
 *
 * Creates:
 *   1. Tenant record + AES key shards + trial subscription
 *   2. Admin user row in `users` and `user_global_credentials`
 *   3. Sends welcome / email-verification email
 */
router.post('/signup', async (req, res) => {
    const { orgName, slug: rawSlug, adminEmail, adminName, password } = req.body || {};

    if (!orgName || !adminEmail) {
        return res.status(400).json({ error: 'orgName and adminEmail are required' });
    }

    const email = String(adminEmail || '').toLowerCase().trim();
    if (!email || !email.includes('@')) {
        return res.status(400).json({ error: 'Invalid email address' });
    }

    try {
        const signupEmailAlreadyUsed = await hasAnyUserWithEmail(email);
        if (signupEmailAlreadyUsed) {
            return res.status(409).json({
                error: 'This email is already registered. Ask your tenant admin to add you to a team.'
            });
        }

        const slug = await resolveAvailableSlugForSignup({ rawSlug, orgName });

        // Create tenant
        const tenant = await createTenant({ name: String(orgName).trim(), slug, status: 'trial' });

        // Create admin user
        let passwordHash = null;
        let salt = null;
        const hasPassword = String(password || '').length > 0;
        if (hasPassword) {
            salt = crypto.randomBytes(16).toString('hex');
            passwordHash = crypto
                .createHash('sha256')
                .update(password + salt)
                .digest('hex');
        }

        const adminName_ = String(adminName || adminEmail).trim();
        const [userResult] = await pool.execute(
            `INSERT INTO users (name, email, tenant_id, created_at)
             VALUES (?, ?, ?, NOW())`,
            [adminName_, email, tenant.id]
        );
        const userId = userResult.insertId;

        if (hasPassword) {
            const hasGlobalCredentialsTable = await hasUserGlobalCredentialsTable();
            if (hasGlobalCredentialsTable) {
                const globalCredentialsHasTenantIdColumn = await userGlobalCredentialsTableHasTenantIdColumn();
                if (globalCredentialsHasTenantIdColumn) {
                    await pool.execute(
                        `INSERT INTO user_global_credentials (tenant_id, email, password_hash, salt, created_at, updated_at)
                         VALUES (?, ?, ?, ?, NOW(), NOW())
                         ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), salt = VALUES(salt), updated_at = NOW()`,
                        [tenant.id, email, passwordHash, salt]
                    );
                } else {
                    await pool.execute(
                        `INSERT INTO user_global_credentials (email, password_hash, salt, created_at, updated_at)
                         VALUES (?, ?, ?, NOW(), NOW())
                         ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), salt = VALUES(salt), updated_at = NOW()`,
                        [email, passwordHash, salt]
                    );
                }
            }

            const usersHasPasswordHashColumn = await usersTableHasPasswordHashColumn();
            const usersHasSalt = await usersTableHasSaltColumn();
            if (usersHasPasswordHashColumn && usersHasSalt) {
                await pool.execute(
                    'UPDATE users SET password_hash = ?, salt = ? WHERE id = ?',
                    [passwordHash, salt, userId]
                );
            }
        }

        // Tenant creation guarantees default Admin role exists; now bind it to the signup user.
        await assignDefaultAdminRoleToUser(userId);

        // Send welcome email (best-effort)
        try {
            const signinUrl = buildSignupSigninUrl();
            await sendEmail(
                email,
                'Welcome to DSphere — Your Workspace is Ready',
                `<h2>Welcome, ${adminName_}!</h2>
                 <p>Your DSphere workspace <strong>${tenant.name}</strong> has been created.</p>
                 <p>You can sign in at: <a href="${signinUrl}">${signinUrl}</a></p>
                 <p>Your trial period is 14 days. No credit card required.</p>`
            );
        } catch (emailErr) {
            console.warn('[tenant/signup] Failed to send welcome email:', emailErr?.message);
        }

        return res.status(201).json({
            tenantId: tenant.id,
            slug: tenant.slug,
            name: tenant.name,
            status: tenant.status,
            userId: String(userId),
            message: 'Workspace created successfully'
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        console.error('[tenant/signup] Error:', err);
        return res.status(500).json({ error: 'Failed to create workspace' });
    }
});

export default router;
