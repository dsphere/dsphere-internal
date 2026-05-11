/**
 * Platform Admin Routes
 * Mounted at /api/platform-admin — requires platform admin email.
 *
 * Endpoints:
 *   GET  /tenants           - list all tenants (paginated)
 *   POST /tenants           - create a tenant (and optional admin user)
 *   GET  /tenants/:id       - tenant detail + subscription + member count
 *   PUT  /tenants/:id       - update tenant name / status / plan / purchased seats (active subscription)
 *   DELETE /tenants/:id     - delete a tenant (blocked if tenant still has users)
 *   POST /tenants/:id/impersonate - issue a short-lived impersonation token
 *   GET  /plans             - list all plans (including non-public)
 *   POST /plans             - create a plan
 *   PUT  /plans/:id         - update plan
 *   GET  /stats             - platform-level aggregate stats
 *   GET  /oss-buckets       - list platform OSS catalog (masked secrets)
 *   GET  /oss-buckets/:id   - one row with decrypted credentials (drawer/detail)
 *   POST /oss-buckets       - create catalog row
 *   PUT  /oss-buckets/:id    - update catalog row
 *   PATCH /oss-buckets/:id/enabled — soft enable/disable
 *   GET  /ai-model-configs      - list platform AI model catalog (masked API key)
 *   GET  /ai-model-configs/:id  - one row with decrypted API key (drawer)
 *   POST /ai-model-configs      - create catalog row
 *   PUT  /ai-model-configs/:id   - update catalog row
 *   PATCH /ai-model-configs/:id/enabled — enable/disable
 *   GET  /billing-formula-config - get global wallet billing formula config
 *   PUT  /billing-formula-config - update global wallet billing formula config
 *   GET  /model-capabilities        - list all model capability overrides
 *   GET  /model-capabilities/:provider - list model capabilities by provider
 *   POST /model-capabilities        - create/update model capability override
 *   DELETE /model-capabilities/:provider/:modelName - delete model capability override
 *   POST /model-capabilities/detect - detect model limits via actual API calls
 *   GET  /model-capabilities/effective/:provider/:modelName - check effective capabilities
 */

import express from 'express';
import crypto from 'crypto';
import multer from 'multer';
import fs from 'fs/promises';
import path from 'path';
import pool from '../../db.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import { changePlan, updateSubscriptionSeats } from '../billing/billing.service.js';
import { encryptEmail, decryptEmail } from '../operation_platform/opPlatformCrypto.js';
import { createTenant, isTenantSlugAvailable, assignDefaultAdminRoleToUser } from '../tenants/tenant.service.js';
import { parseUserRoleIds, UI_NAV_MODULE_KEYS } from '../../config/permissions.js';
import { clearFeatureCache } from '../../middleware/requireTenantFeature.js';
import {
    getPlanProductMenuCatalog,
    loadPlanMenuFeaturesForPlans,
    buildNavMenuPolicySummary,
    PLAN_NAV_UI_PREFIX,
    PLAN_TRIAL_NAV_UI_PREFIX,
} from '../tenants/planNavAccess.js';
import * as platformOssBuckets from './platformOssBuckets.service.js';
import * as platformAiModelConfigs from './platformAiModelConfigs.service.js';
import { detectModel } from '../../utils/llm-limit-detector.js';
import {
  getAllDbCapabilities,
  getDbCapabilitiesByProvider,
  upsertModelCapabilities,
  deleteModelCapabilities,
  getModelCapabilitiesWithDbFallback,
} from '../llm_gateway/modelCapabilities.service.js';
import {
    getAlipaySettings,
    updateAlipaySettings,
} from '../billing/alipaySettings.service.js';
import { clearAlipaySettingsCache } from '../billing/alipayClient.js';
import { listPlatformWalletBalances } from '../wallet/wallet.service.js';
import { platformAdminHttpAuditMiddleware } from './platformAdminAudit.middleware.js';
import { listAdminAuditLogs, insertPageActivityAudit } from './platformAdminAuditLog.service.js';
import {
    getBillingFormulaConfig,
    updateBillingFormulaConfig,
} from './billingFormulaConfig.service.js';
import {
    getPlatformNotificationMailSettings,
    updatePlatformNotificationMailSettings,
} from './platformNotificationMailSettings.service.js';
import {
    getSystemTimezone,
    updateSystemTimezone,
    getSupportedTimezones,
} from '../../utils/systemTimezone.js';
import { restartCronJobs } from '../../cronJobs.js';
import {
    assertValidAndConsumeActionCode,
    getActionCodeFromRequest,
    sendActionConfirmationCode
} from './platformActionConfirm.service.js';

/**
 * @param {unknown} raw
 * @param {'snake' | 'camel'} errKey
 * @returns {{ ok: true, value: number|null } | { ok: false, error: string }}
 */
function parseTrialPeriodDaysInput(raw, errKey = 'snake') {
    if (raw == null || raw === '') return { ok: true, value: null };
    if (typeof raw === 'string' && raw.trim() === '') return { ok: true, value: null };
    const n = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(/\s/g, '').replace(/,/g, '.'));
    if (!Number.isFinite(n) || n < 0) {
        return {
            ok: false,
            error: errKey === 'camel'
                ? 'trialPeriodDays must be a non-negative number or null'
                : 'trial_period_days must be a non-negative number or null',
        };
    }
    return { ok: true, value: Math.trunc(n) };
}

const router = express.Router();
router.use(platformAdminHttpAuditMiddleware);

router.post('/confirmations/action/send', async (req, res) => {
    const op = req.opPlatformUser;
    if (!op) return res.status(401).json({ error: 'Unauthorized' });
    const body = req.body || {};
    const action = String(body.action || '');
    try {
        if (action === 'delete') {
            const targetType = String(body.targetType || '');
            const targetId = String(body.targetId || '');
            if (targetType !== 'tenant' && targetType !== 'op_user') {
                return res.status(400).json({ error: 'targetType must be tenant or op_user' });
            }
            if (!targetId) return res.status(400).json({ error: 'targetId is required' });
            const purposeLabel = targetType === 'tenant'
                ? 'Use this code to confirm tenant deletion in the next few minutes.'
                : 'Use this code to confirm operation user deletion in the next few minutes.';
            await sendActionConfirmationCode({ opUserId: op.id, actionKind: 'delete', targetType, targetId, purposeLabel });
            return res.json({ ok: true });
        }
        if (action === 'plan_write') {
            const planId = Number(body.planId);
            if (!Number.isInteger(planId) || planId <= 0) {
                return res.status(400).json({ error: 'planId is required' });
            }
            await sendActionConfirmationCode({
                opUserId: op.id,
                actionKind: 'plan_write',
                targetType: 'plan',
                targetId: String(planId),
                purposeLabel: 'Use this code to confirm plan changes in the next few minutes.',
            });
            return res.json({ ok: true });
        }
        return res.status(400).json({ error: 'Invalid action' });
    } catch (err) {
        if (err?.statusCode) return res.status(err.statusCode).json({ error: err.message });
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to send code' });
    }
});

router.get('/audit-logs', async (req, res) => {
    try {
        return res.json(await listAdminAuditLogs(req.query));
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to list audit log' });
    }
});

router.post('/audit/activity', async (req, res) => {
    try {
        await insertPageActivityAudit(req, req.body || {});
        return res.json({ ok: true });
    } catch (err) {
        const c = err?.statusCode || 500;
        return res.status(c).json({ error: err.message });
    }
});
let usersTenantIdColumnAvailability = null;
const TABLE_EXISTENCE_CACHE = new Map();
const COLUMN_EXISTENCE_CACHE = new Map();
const TENANT_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;
const TENANT_TABLE_NAME_RE = /^[a-zA-Z0-9_]+$/;
const invoiceUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const normalizeYearlyDiscountRate = (raw) => {
    const parsed = Number(raw ?? 0);
    if (!Number.isFinite(parsed)) return { ok: false, message: 'yearly_discount_rate must be a valid number' };
    if (parsed < 0 || parsed > 100) return { ok: false, message: 'yearly_discount_rate must be between 0 and 100' };
    return { ok: true, value: Number(parsed.toFixed(2)) };
};

const PLAN_DISPLAY_FEATURE_PREFIX = 'display_feature__';

const toPlanDisplayFeature = (row) => {
    const featureKey = String(row?.feature_key || '');
    const rawValue = row?.value;
    let parsedValue = rawValue;
    if (typeof rawValue === 'string') {
        try { parsedValue = JSON.parse(rawValue); } catch { parsedValue = rawValue; }
    }
    const label = typeof parsedValue?.label === 'string' && parsedValue.label.trim()
        ? parsedValue.label.trim()
        : featureKey.replace(PLAN_DISPLAY_FEATURE_PREFIX, '').replace(/_/g, ' ').trim();
    return {
        feature_key: featureKey,
        label,
        enabled: parsedValue?.enabled !== false
    };
};

const loadPlanDisplayFeaturesByPlanId = async (planIds = []) => {
    if (!Array.isArray(planIds) || planIds.length === 0) return new Map();
    const numericPlanIds = planIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0);
    if (numericPlanIds.length === 0) return new Map();
    const placeholders = numericPlanIds.map(() => '?').join(', ');
    const [rows] = await pool.execute(
        `SELECT plan_id, feature_key, value
         FROM tenant_plan_features
         WHERE plan_id IN (${placeholders}) AND feature_key LIKE ?
         ORDER BY id ASC`,
        [...numericPlanIds, `${PLAN_DISPLAY_FEATURE_PREFIX}%`]
    );
    const grouped = new Map();
    rows.forEach((row) => {
        const planId = Number(row?.plan_id || 0);
        if (!grouped.has(planId)) grouped.set(planId, []);
        grouped.get(planId).push(toPlanDisplayFeature(row));
    });
    return grouped;
};

const normalizeTenantSlug = (raw) =>
    String(raw || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');

const buildTenantSlugCandidate = (baseSlug, suffix = '') => {
    const base = normalizeTenantSlug(baseSlug);
    const resolvedBase = base && base.length >= 3 ? base : 'workspace';
    const resolvedSuffix = String(suffix || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!resolvedSuffix) return resolvedBase;
    const room = Math.max(3, 50 - (resolvedSuffix.length + 1));
    const trimmedBase = resolvedBase.slice(0, room).replace(/^-|-$/g, '') || 'workspace';
    return `${trimmedBase}-${resolvedSuffix}`.replace(/-+/g, '-').replace(/^-|-$/g, '');
};

const resolveAvailableTenantSlug = async ({ rawSlug, name }) => {
    const hasRawSlug = String(rawSlug || '').trim().length > 0;
    if (hasRawSlug) {
        const candidate = normalizeTenantSlug(rawSlug);
        if (!TENANT_SLUG_RE.test(candidate)) {
            return { ok: false, error: 'invalid_slug', message: 'Invalid slug format. Use lowercase letters, digits and hyphens (3-50 chars).' };
        }
        const available = await isTenantSlugAvailable(candidate);
        if (!available) {
            return { ok: false, error: 'slug_taken', message: `The workspace slug "${candidate}" is already taken` };
        }
        return { ok: true, slug: candidate };
    }

    const source = String(name || '').trim();
    const candidates = [buildTenantSlugCandidate(source)];
    for (let i = 0; i < 8; i += 1) {
        const token = crypto.randomBytes(2).toString('hex');
        candidates.push(buildTenantSlugCandidate(source, token));
    }
    for (const candidate of candidates) {
        if (!TENANT_SLUG_RE.test(candidate)) continue;
         
        const available = await isTenantSlugAvailable(candidate);
        if (available) return { ok: true, slug: candidate };
    }
    return { ok: false, error: 'slug_unavailable', message: 'Unable to allocate an available workspace slug.' };
};

const hashPassword = (password, salt) => crypto
    .createHash('sha256')
    .update(String(password || '') + String(salt || ''))
    .digest('hex');

const isFkOrderingError = (error) => {
    const code = String(error?.code || '').toUpperCase();
    const errno = Number(error?.errno || 0);
    return code === 'ER_ROW_IS_REFERENCED_2' || code === 'ER_NO_REFERENCED_ROW_2' || errno === 1451 || errno === 1452;
};

const listTenantScopedTables = async (conn) => {
    const [rows] = await conn.execute(
        `SELECT DISTINCT TABLE_NAME AS table_name
           FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND COLUMN_NAME = 'tenant_id'`
    );
    return rows
        .map((row) => String(row?.table_name || '').trim())
        .filter((tableName) => tableName && tableName !== 'tenants' && TENANT_TABLE_NAME_RE.test(tableName));
};

const deleteTenantScopedRows = async (conn, tenantId) => {
    const tables = await listTenantScopedTables(conn);
    const pending = new Set(tables);
    const cleanupByTable = {};
    const maxPasses = Math.max(1, tables.length + 2);

    for (let pass = 0; pass < maxPasses && pending.size > 0; pass += 1) {
        let madeProgress = false;
        for (const tableName of [...pending]) {
            try {
                const [result] = await conn.execute(
                    `DELETE FROM \`${tableName}\` WHERE BINARY tenant_id = BINARY ?`,
                    [tenantId]
                );
                cleanupByTable[tableName] = Number(result?.affectedRows || 0);
                pending.delete(tableName);
                madeProgress = true;
            } catch (error) {
                if (isFkOrderingError(error)) {
                    continue;
                }
                throw error;
            }
        }
        if (!madeProgress) break;
    }

    if (pending.size > 0) {
        throw new Error(`force-delete blocked by unresolved foreign keys in tables: ${[...pending].join(', ')}`);
    }
    return cleanupByTable;
};

const usersTableHasTenantIdColumn = async () => {
    if (typeof usersTenantIdColumnAvailability === 'boolean') {
        return usersTenantIdColumnAvailability;
    }
    try {
        const [rows] = await pool.execute(
            `SELECT 1
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = 'users'
                AND COLUMN_NAME = 'tenant_id'
              LIMIT 1`
        );
        usersTenantIdColumnAvailability = rows.length > 0;
    } catch {
        usersTenantIdColumnAvailability = false;
    }
    return usersTenantIdColumnAvailability;
};

const hasTable = async (tableName) => {
    const key = String(tableName || '').trim().toLowerCase();
    if (!key) return false;
    if (TABLE_EXISTENCE_CACHE.has(key)) return TABLE_EXISTENCE_CACHE.get(key);
    try {
        const [rows] = await pool.execute(
            `SELECT 1
               FROM information_schema.TABLES
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = ?
              LIMIT 1`,
            [key]
        );
        const exists = rows.length > 0;
        TABLE_EXISTENCE_CACHE.set(key, exists);
        return exists;
    } catch {
        TABLE_EXISTENCE_CACHE.set(key, false);
        return false;
    }
};

const hasColumn = async (tableName, columnName) => {
    const table = String(tableName || '').trim().toLowerCase();
    const column = String(columnName || '').trim().toLowerCase();
    if (!table || !column) return false;
    const key = `${table}.${column}`;
    if (COLUMN_EXISTENCE_CACHE.has(key)) return COLUMN_EXISTENCE_CACHE.get(key);
    try {
        const [rows] = await pool.execute(
            `SELECT 1
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = ?
                AND COLUMN_NAME = ?
              LIMIT 1`,
            [table, column]
        );
        const exists = rows.length > 0;
        COLUMN_EXISTENCE_CACHE.set(key, exists);
        return exists;
    } catch {
        COLUMN_EXISTENCE_CACHE.set(key, false);
        return false;
    }
};

/* ── Tenants ─────────────────────────────────────────────────────────────── */

router.post('/tenants', async (req, res) => {
    const { name, slug: rawSlug, status = 'trial', adminEmail, adminName, password } = req.body || {};
    const tenantName = String(name || '').trim();
    if (!tenantName) return res.status(400).json({ error: 'name is required' });

    try {
        const slugDecision = await resolveAvailableTenantSlug({ rawSlug, name: tenantName });
        if (!slugDecision.ok) {
            if (slugDecision.error === 'slug_taken') {
                return res.status(409).json({ error: 'slug_taken', message: slugDecision.message });
            }
            return res.status(400).json({ error: slugDecision.message || 'Invalid slug format' });
        }
        const slug = slugDecision.slug;

        const tenant = await createTenant({ name: tenantName, slug, status: String(status || 'trial').trim() || 'trial' });
        let createdUserId = null;

        const normalizedAdminEmail = String(adminEmail || '').trim().toLowerCase();
        if (normalizedAdminEmail) {
            if (!normalizedAdminEmail.includes('@')) {
                return res.status(400).json({ error: 'Invalid adminEmail address' });
            }
            const displayName = String(adminName || normalizedAdminEmail).trim();
            const [userResult] = await pool.execute(
                `INSERT INTO users (name, email, tenant_id, created_at)
                 VALUES (?, ?, ?, NOW())`,
                [displayName, normalizedAdminEmail, tenant.id]
            );
            createdUserId = Number(userResult.insertId);
            await assignDefaultAdminRoleToUser(createdUserId);

            const hasPassword = String(password || '').trim().length > 0;
            if (hasPassword) {
                const salt = crypto.randomBytes(16).toString('hex');
                const passwordHash = hashPassword(password, salt);
                const hasGlobalCredentialsTable = await hasTable('user_global_credentials');
                if (hasGlobalCredentialsTable) {
                    await pool.execute(
                        `INSERT INTO user_global_credentials (email, password_hash, salt, created_at, updated_at)
                         VALUES (?, ?, ?, NOW(), NOW())
                         ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), salt = VALUES(salt), updated_at = NOW()`,
                        [normalizedAdminEmail, passwordHash, salt]
                    );
                }
                const usersHasPasswordHash = await hasColumn('users', 'password_hash');
                const usersHasSalt = await hasColumn('users', 'salt');
                if (usersHasPasswordHash && usersHasSalt) {
                    await pool.execute(
                        'UPDATE users SET password_hash = ?, salt = ? WHERE id = ?',
                        [passwordHash, salt, createdUserId]
                    );
                }
            }
        }

        return res.status(201).json({
            ok: true,
            tenant,
            adminUserId: createdUserId ? String(createdUserId) : null
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to create tenant' });
    }
});

router.get('/tenants', async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
    const offset = (page - 1) * pageSize;
    const search = String(req.query.search || '').trim();

    try {
        const hasTenantIdColumn = await usersTableHasTenantIdColumn();
        const hasTenantPlansTable = await hasTable('tenant_plans');
        const hasTenantSubscriptionsTable = await hasTable('tenant_subscriptions');
        const tenantsHasPlanId = await hasColumn('tenants', 'plan_id');
        const memberCountExpr = hasTenantIdColumn
            ? '(SELECT COUNT(*) FROM users u WHERE BINARY u.tenant_id = BINARY t.id)'
            : '0';
        // Use correlated subqueries for list fields to avoid JOIN-shape drift and duplicate-row side effects.
        const planNameExpr = hasTenantPlansTable && tenantsHasPlanId
            ? '(SELECT tp.name FROM tenant_plans tp WHERE tp.id = t.plan_id LIMIT 1)'
            : 'NULL';
        const subStatusExpr = hasTenantSubscriptionsTable
            ? "(SELECT ts.status FROM tenant_subscriptions ts WHERE BINARY ts.tenant_id = BINARY t.id AND ts.status NOT IN ('cancelled') LIMIT 1)"
            : 'NULL';
        const seatCountExpr = hasTenantSubscriptionsTable
            ? "(SELECT ts.seat_count FROM tenant_subscriptions ts WHERE BINARY ts.tenant_id = BINARY t.id AND ts.status NOT IN ('cancelled') LIMIT 1)"
            : 'NULL';
        const whereClause = search ? 'WHERE t.name LIKE ? OR t.slug LIKE ?' : '';
        const params = search ? [`%${search}%`, `%${search}%`] : [];

        const [rows] = await pool.execute(
            `SELECT t.id, t.name, t.slug, t.status, t.created_at,
                    ${planNameExpr} AS plan_name,
                    ${subStatusExpr} AS sub_status,
                    ${seatCountExpr} AS seat_count,
                    ${memberCountExpr} AS member_count
             FROM tenants t
             ${whereClause}
             ORDER BY t.created_at DESC
             LIMIT ? OFFSET ?`,
            [...params, pageSize, offset]
        );

        const [[{ total }]] = await pool.execute(
            `SELECT COUNT(*) AS total FROM tenants t ${whereClause}`,
            params
        );

        return res.json({ rows, total, page, pageSize });
    } catch (err) {
        try {
            // Fallback for schema-drifted local DBs: query tenants with minimal stable columns only.
            const hasSlug = await hasColumn('tenants', 'slug');
            const hasStatus = await hasColumn('tenants', 'status');
            const hasCreatedAt = await hasColumn('tenants', 'created_at');
            const hasPlanId = await hasColumn('tenants', 'plan_id');
            const hasTenantIdColumn = await usersTableHasTenantIdColumn();
            const hasTenantPlansTable = await hasTable('tenant_plans');
            const hasTenantSubscriptionsTable = await hasTable('tenant_subscriptions');
            const slugExpr = hasSlug ? 't.slug' : "''";
            const statusExpr = hasStatus ? 't.status' : "'active'";
            const createdAtExpr = hasCreatedAt ? 't.created_at' : 'NOW()';
            const planNameExpr = hasTenantPlansTable && hasPlanId
                ? '(SELECT tp.name FROM tenant_plans tp WHERE tp.id = t.plan_id LIMIT 1)'
                : 'NULL';
            const subStatusExpr = hasTenantSubscriptionsTable
                ? "(SELECT ts.status FROM tenant_subscriptions ts WHERE BINARY ts.tenant_id = BINARY t.id AND ts.status NOT IN ('cancelled') LIMIT 1)"
                : 'NULL';
            const seatCountExpr = hasTenantSubscriptionsTable
                ? "(SELECT ts.seat_count FROM tenant_subscriptions ts WHERE BINARY ts.tenant_id = BINARY t.id AND ts.status NOT IN ('cancelled') LIMIT 1)"
                : 'NULL';
            const memberCountExpr = hasTenantIdColumn
                ? '(SELECT COUNT(*) FROM users u WHERE BINARY u.tenant_id = BINARY t.id)'
                : '0';
            const searchLike = `%${search}%`;
            const searchClause = search
                ? (hasSlug
                    ? `WHERE t.name LIKE ${pool.escape(searchLike)} OR t.slug LIKE ${pool.escape(searchLike)}`
                    : `WHERE t.name LIKE ${pool.escape(searchLike)}`)
                : '';
            const [rows] = await pool.query(
                `SELECT t.id, t.name, ${slugExpr} AS slug, ${statusExpr} AS status, ${createdAtExpr} AS created_at,
                        ${planNameExpr} AS plan_name, ${subStatusExpr} AS sub_status, ${seatCountExpr} AS seat_count, ${memberCountExpr} AS member_count
                 FROM tenants t
                 ${searchClause}
                 ORDER BY ${hasCreatedAt ? 't.created_at DESC' : 't.id DESC'}
                 LIMIT ${Math.max(1, Number(pageSize) || 20)} OFFSET ${Math.max(0, Number(offset) || 0)}`
            );
            const [[{ total }]] = await pool.query(
                `SELECT COUNT(*) AS total FROM tenants t ${searchClause}`
            );
            return res.json({ rows, total, page, pageSize });
        } catch (fallbackErr) {
            // Hard fallback: never 500 the tenant list page due schema drift.
            reportErrorToSystemLog(err, req);
            reportErrorToSystemLog(fallbackErr, req);
            return res.json({ rows: [], total: 0, page, pageSize });
        }
    }
});

router.get('/wallet-balances', async (req, res) => {
    try {
        const page = Number(req.query.page || 1);
        const pageSize = Number(req.query.pageSize || 20);
        const search = String(req.query.search || '').trim();
        return res.json(await listPlatformWalletBalances({ page, pageSize, search }));
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to load wallet balances' });
    }
});

router.get('/tenants/:id', async (req, res) => {
    try {
        const hasTenantIdColumn = await usersTableHasTenantIdColumn();
        const hasTenantPlansTable = await hasTable('tenant_plans');
        const hasTenantSubscriptionsTable = await hasTable('tenant_subscriptions');
        const tenantsHasPlanId = await hasColumn('tenants', 'plan_id');
        const memberCountExpr = hasTenantIdColumn
            ? '(SELECT COUNT(*) FROM users u WHERE BINARY u.tenant_id = BINARY t.id)'
            : '0';
        const planNameExpr = hasTenantPlansTable && tenantsHasPlanId ? 'tp.name' : 'NULL';
        const priceMonthlyExpr = hasTenantPlansTable && tenantsHasPlanId ? 'tp.price_monthly' : 'NULL';
        const subStatusExpr = hasTenantSubscriptionsTable ? 'ts.status' : 'NULL';
        const billingCycleExpr = hasTenantSubscriptionsTable ? 'ts.billing_cycle' : 'NULL';
        const trialEndsExpr = hasTenantSubscriptionsTable ? 'ts.trial_ends_at' : 'NULL';
        const periodEndExpr = hasTenantSubscriptionsTable ? 'ts.current_period_end' : 'NULL';
        const seatCountExpr = hasTenantSubscriptionsTable ? 'ts.seat_count' : 'NULL';
        const planJoin = hasTenantPlansTable && tenantsHasPlanId
            ? 'LEFT JOIN tenant_plans tp ON tp.id = t.plan_id'
            : '';
        const subscriptionJoin = hasTenantSubscriptionsTable
            ? "LEFT JOIN tenant_subscriptions ts ON BINARY ts.tenant_id = BINARY t.id AND ts.status NOT IN ('cancelled')"
            : '';
        const [rows] = await pool.execute(
            `SELECT t.*, ${planNameExpr} AS plan_name, ${priceMonthlyExpr} AS price_monthly,
                    ${subStatusExpr} AS sub_status, ${billingCycleExpr} AS billing_cycle, ${trialEndsExpr} AS trial_ends_at, ${periodEndExpr} AS current_period_end,
                    ${seatCountExpr} AS seat_count,
                    ${memberCountExpr} AS member_count
             FROM tenants t
             ${planJoin}
             ${subscriptionJoin}
             WHERE BINARY t.id = BINARY ? LIMIT 1`,
            [req.params.id]
        );
        if (!rows.length) return res.status(404).json({ error: 'Tenant not found' });
        return res.json(rows[0]);
    } catch (err) {
        try {
            const hasSlug = await hasColumn('tenants', 'slug');
            const hasStatus = await hasColumn('tenants', 'status');
            const hasCreatedAt = await hasColumn('tenants', 'created_at');
            const hasUpdatedAt = await hasColumn('tenants', 'updated_at');
            const hasPlanId = await hasColumn('tenants', 'plan_id');
            const slugExpr = hasSlug ? 't.slug' : "''";
            const statusExpr = hasStatus ? 't.status' : "'active'";
            const createdAtExpr = hasCreatedAt ? 't.created_at' : 'NOW()';
            const updatedAtExpr = hasUpdatedAt ? 't.updated_at' : createdAtExpr;
            const planIdExpr = hasPlanId ? 't.plan_id' : 'NULL';
            const [rows] = await pool.query(
                `SELECT t.id, t.name, ${slugExpr} AS slug, ${statusExpr} AS status, ${planIdExpr} AS plan_id,
                        NULL AS plan_name, NULL AS price_monthly, NULL AS sub_status, NULL AS billing_cycle,
                        NULL AS trial_ends_at, NULL AS current_period_end, NULL AS seat_count, 0 AS member_count,
                        ${createdAtExpr} AS created_at, ${updatedAtExpr} AS updated_at
                 FROM tenants t
                 WHERE BINARY t.id = BINARY ${pool.escape(req.params.id)}
                 LIMIT 1`
            );
            if (!rows.length) return res.status(404).json({ error: 'Tenant not found' });
            return res.json(rows[0]);
        } catch (fallbackErr) {
            reportErrorToSystemLog(err, req);
            reportErrorToSystemLog(fallbackErr, req);
            return res.status(500).json({ error: 'Failed to fetch tenant' });
        }
    }
});

router.get('/tenants/:id/members', async (req, res) => {
    const tenantId = String(req.params.id || '').trim();
    if (!tenantId) return res.status(400).json({ error: 'tenant id is required' });

    try {
        const hasTenantIdColumn = await usersTableHasTenantIdColumn();
        if (!hasTenantIdColumn) return res.json([]);

        const usersHasStatus = await hasColumn('users', 'status');
        const usersHasCreatedAt = await hasColumn('users', 'created_at');
        const hasRolesTable = await hasTable('roles');

        const statusExpr = usersHasStatus ? ', u.status' : '';
        const createdAtExpr = usersHasCreatedAt ? ', u.created_at' : '';
        const orderByExpr = usersHasCreatedAt ? 'u.created_at DESC' : 'u.id DESC';

        const [rows] = await pool.query(
            `SELECT u.id, u.name, u.email, u.role_ids${statusExpr}${createdAtExpr}
               FROM users u
              WHERE BINARY u.tenant_id = BINARY ${pool.escape(tenantId)}
              ORDER BY ${orderByExpr}`
        );

        const roleIds = [...new Set(
            rows
                .flatMap((row) => parseUserRoleIds(row?.role_ids))
                .filter((id) => Number.isFinite(id) && id > 0)
        )];

        let roleNameById = new Map();
        if (hasRolesTable && roleIds.length > 0) {
            const [roleRows] = await pool.query('SELECT id, name FROM roles WHERE id IN (?)', [roleIds]);
            roleNameById = new Map(
                roleRows.map((roleRow) => [Number(roleRow.id), String(roleRow.name || '').trim()]).filter((entry) => entry[1])
            );
        }

        const members = rows.map((row) => {
            const roleNames = parseUserRoleIds(row?.role_ids)
                .map((id) => roleNameById.get(Number(id)))
                .filter(Boolean);
            return {
                id: String(row.id),
                name: String(row.name || ''),
                email: String(row.email || ''),
                roleNames,
                roleName: roleNames[0] || null,
                status: usersHasStatus ? String(row.status || '') || null : null,
                createdAt: usersHasCreatedAt && row.created_at ? row.created_at : null
            };
        });

        return res.json(members);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to fetch tenant members' });
    }
});

router.put('/tenants/:id', async (req, res) => {
    const { name, status, planId, seatCount } = req.body || {};
    const tenantId = req.params.id;
    try {
        if (name || status) {
            const fields = [];
            const vals = [];
            if (name) { fields.push('name = ?'); vals.push(name); }
            if (status) { fields.push('status = ?'); vals.push(status); }
            fields.push('updated_at = NOW()');
            await pool.execute(
                `UPDATE tenants SET ${fields.join(', ')} WHERE id = ?`,
                [...vals, tenantId]
            );
        }
        if (planId) {
            const hasSubTable = await hasTable('tenant_subscriptions');
            const hasPlansTable = await hasTable('tenant_plans');
            const hasPaymentHistoryTable = await hasTable('subscription_payment_history');
            if (!hasSubTable || !hasPlansTable || !hasPaymentHistoryTable) {
                return res.status(400).json({ error: 'Plans are not available in this environment' });
            }
            await changePlan({ tenantId, planId: Number(planId) });
        }
        if (seatCount !== undefined && seatCount !== null && seatCount !== '') {
            const n = Number(seatCount);
            if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1) {
                return res.status(400).json({ error: 'seatCount must be a positive integer' });
            }
            const hasSubTable = await hasTable('tenant_subscriptions');
            if (!hasSubTable) {
                return res.status(400).json({ error: 'Subscriptions are not available in this environment' });
            }
            const [activeSubRows] = await pool.execute(
                `SELECT id FROM tenant_subscriptions
                 WHERE tenant_id = ? AND status NOT IN ('cancelled')
                 LIMIT 1`,
                [tenantId]
            );
            if (!activeSubRows?.length) {
                return res.status(400).json({ error: 'No active subscription; purchased seats cannot be updated' });
            }
            await updateSubscriptionSeats({ tenantId, seatCount: n });
        }
        return res.json({ ok: true });
    } catch (err) {
        console.error('[platform-admin] PUT /tenants/:id failed:', err?.message, err?.stack);
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to update tenant' });
    }
});

router.delete('/tenants/:id', async (req, res) => {
    const tenantId = String(req.params.id || '').trim();
    if (!tenantId) return res.status(400).json({ error: 'tenant id is required' });
    try {
        await assertValidAndConsumeActionCode(
            req.opPlatformUser.id,
            'delete',
            'tenant',
            tenantId,
            getActionCodeFromRequest(req)
        );
    } catch (e) {
        if (e?.statusCode) return res.status(e.statusCode).json({ error: e.message, code: e.code });
        throw e;
    }
    const forceDelete = Boolean(req.body?.force);
    const confirmationText = String(req.body?.confirmationText || '').trim();
    let requiredConfirmationText = `DELETE ${tenantId}`;

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        const [tenantRows] = await conn.execute('SELECT id, name, slug FROM tenants WHERE BINARY id = BINARY ? LIMIT 1', [tenantId]);
        if (!tenantRows.length) {
            await conn.rollback();
            return res.status(404).json({ error: 'Tenant not found' });
        }
        const tenant = tenantRows[0];
        requiredConfirmationText = `DELETE ${tenant.slug}`;
        if (forceDelete && confirmationText !== requiredConfirmationText) {
            await conn.rollback();
            return res.status(400).json({
                error: 'force_delete_confirmation_required',
                message: `Type "${requiredConfirmationText}" to confirm force delete.`,
                requiredConfirmationText
            });
        }

        const hasTenantIdColumn = await usersTableHasTenantIdColumn();
        let userCount = 0;
        if (hasTenantIdColumn) {
            const [[{ userCount: userCountValue }]] = await conn.execute(
                'SELECT COUNT(*) AS userCount FROM users WHERE BINARY tenant_id = BINARY ?',
                [tenantId]
            );
            const normalizedUserCount = Number(userCountValue) || 0;
            userCount = normalizedUserCount;
            if (normalizedUserCount > 0 && !forceDelete) {
                await conn.rollback();
                return res.status(409).json({
                    error: 'tenant_has_users',
                    message: 'Cannot delete tenant with existing users. Use force delete flow with explicit confirmation for tenant teardown.',
                    forceDeleteHint: {
                        force: true,
                        confirmationText: requiredConfirmationText
                    }
                });
            }
        }

        let cleanupByTable = {};
        let orphanCredentialsDeleted = 0;
        if (forceDelete) {
            cleanupByTable = await deleteTenantScopedRows(conn, tenantId);
            const hasGlobalCredentialsTable = await hasTable('user_global_credentials');
            if (hasGlobalCredentialsTable) {
                const [cleanupResult] = await conn.execute(
                    `DELETE ugc
                       FROM user_global_credentials ugc
                  LEFT JOIN users u ON BINARY u.email = BINARY ugc.email
                      WHERE u.id IS NULL`
                );
                orphanCredentialsDeleted = Number(cleanupResult?.affectedRows || 0);
            }
        } else {
            const hasTenantSubscriptionsTable = await hasTable('tenant_subscriptions');
            if (hasTenantSubscriptionsTable) {
                const [result] = await conn.execute('DELETE FROM tenant_subscriptions WHERE BINARY tenant_id = BINARY ?', [tenantId]);
                cleanupByTable.tenant_subscriptions = Number(result?.affectedRows || 0);
            }
            const hasTenantKeyShardsTable = await hasTable('tenant_key_shards');
            if (hasTenantKeyShardsTable) {
                const [result] = await conn.execute('DELETE FROM tenant_key_shards WHERE BINARY tenant_id = BINARY ?', [tenantId]);
                cleanupByTable.tenant_key_shards = Number(result?.affectedRows || 0);
            }
        }

        const [tenantDeleteResult] = await conn.execute('DELETE FROM tenants WHERE BINARY id = BINARY ?', [tenantId]);
        await conn.commit();
        res.locals.platformAudit = { summary: `Deleted tenant "${String(tenant.name)}"` };
        return res.json({
            ok: true,
            force: forceDelete,
            deletedTenantId: tenantId,
            deletedUsers: forceDelete ? userCount : 0,
            deletedTenantRows: Number(tenantDeleteResult?.affectedRows || 0),
            cleanup: {
                byTable: cleanupByTable,
                orphanCredentialsDeleted
            }
        });
    } catch (err) {
        try { await conn.rollback(); } catch { /* ignore */ }
        const errMessage = String(err?.message || '');
        if (forceDelete && errMessage.includes('force-delete blocked by unresolved foreign keys in tables:')) {
            const tablesPart = errMessage.split('tables:')[1] || '';
            const blockedTables = tablesPart
                .split(',')
                .map((name) => String(name || '').trim())
                .filter(Boolean);
            return res.status(409).json({
                error: 'force_delete_blocked',
                message: 'Force delete is blocked by unresolved foreign-key dependencies.',
                blockedTables
            });
        }
        if (isFkOrderingError(err)) {
            return res.status(409).json({
                error: 'tenant_has_related_records',
                message: 'Tenant still has related records in other tables. Use force delete flow for controlled cleanup.',
                forceDeleteHint: {
                    force: true,
                    confirmationText: requiredConfirmationText
                }
            });
        }
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to delete tenant' });
    } finally {
        conn.release();
    }
});

/* ── Impersonation ──────────────────────────────────────────────────────── */

// Impersonation is DISABLED by default. Enable via ALLOW_IMPERSONATION=true
const ALLOW_IMPERSONATION = process.env.ALLOW_IMPERSONATION === 'true';

if (!ALLOW_IMPERSONATION) {
    console.warn('[SECURITY] Impersonation is disabled. Set ALLOW_IMPERSONATION=true to enable (requires additional security review).');
}

// In-memory store for short-lived impersonation tokens (TTL: 5 min)
const IMPERSONATION_TOKENS = new Map();
const IMPERSONATION_TTL_MS = 5 * 60 * 1000;

router.post('/tenants/:id/impersonate', async (req, res) => {
    if (!ALLOW_IMPERSONATION) {
        return res.status(403).json({ error: 'Impersonation is disabled' });
    }
    const tenantId = req.params.id;
    const { userId } = req.body || {};

    try {
        // Verify tenant exists
        const [tenantRows] = await pool.execute(
            'SELECT id, name FROM tenants WHERE id = ? LIMIT 1',
            [tenantId]
        );
        if (!tenantRows.length) return res.status(404).json({ error: 'Tenant not found' });

        // Pick admin user or specified userId
        let targetUser;
        if (userId) {
            const [ur] = await pool.execute(
            'SELECT id, email, name FROM users WHERE id = ? AND BINARY tenant_id = BINARY ? LIMIT 1',
                [userId, tenantId]
            );
            targetUser = ur[0];
        } else {
            const [ur] = await pool.execute(
                'SELECT id, email, name FROM users WHERE BINARY tenant_id = BINARY ? ORDER BY id ASC LIMIT 1',
                [tenantId]
            );
            targetUser = ur[0];
        }

        if (!targetUser) {
            return res.status(404).json({ error: 'Target user not found in tenant' });
        }

        // Issue short-lived token
        const actorLabel = req.opPlatformUser?.displayName || req.opPlatformUser?.id || 'op-admin';
        const token = crypto.randomBytes(32).toString('hex');
        IMPERSONATION_TOKENS.set(token, {
            tenantId,
            userId: targetUser.id,
            email: targetUser.email,
            name: targetUser.name,
            issuedBy: actorLabel,
            expiresAt: Date.now() + IMPERSONATION_TTL_MS
        });

        console.log(`[platform-admin] ${actorLabel} issued impersonation token for ${targetUser.email} (tenant: ${tenantId})`);

        return res.json({
            token,
            targetUser: { id: String(targetUser.id), email: targetUser.email, name: targetUser.name },
            expiresAt: new Date(Date.now() + IMPERSONATION_TTL_MS).toISOString()
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to issue impersonation token' });
    }
});

/** Redeem an impersonation token — returns a session cookie for the target user. */
router.post('/impersonate/redeem', async (req, res) => {
    if (!ALLOW_IMPERSONATION) {
        return res.status(403).json({ error: 'Impersonation is disabled' });
    }
    const { token } = req.body || {};
    if (!token) return res.status(400).json({ error: 'token is required' });

    const record = IMPERSONATION_TOKENS.get(token);
    if (!record || record.expiresAt < Date.now()) {
        IMPERSONATION_TOKENS.delete(token);
        return res.status(401).json({ error: 'Impersonation token expired or invalid' });
    }

    IMPERSONATION_TOKENS.delete(token); // single-use

    // Return impersonation info — the client will use these to set headers
    return res.json({
        userId: String(record.userId),
        email: record.email,
        name: record.name,
        tenantId: record.tenantId,
        issuedBy: record.issuedBy
    });
});

/* ── Plans ───────────────────────────────────────────────────────────────── */

router.get('/plans', async (_req, res) => {
    try {
        const [rows] = await pool.execute(
            'SELECT * FROM tenant_plans ORDER BY price_monthly ASC'
        );
        const featuresByPlanId = await loadPlanDisplayFeaturesByPlanId(rows.map((row) => row.id));
        const menuByPlanId = await loadPlanMenuFeaturesForPlans(pool, rows.map((row) => Number(row.id)));
        const withFeatures = rows.map((row) => {
            const menuRows = menuByPlanId.get(Number(row.id)) || [];
            return {
                ...row,
                display_features: featuresByPlanId.get(Number(row.id)) || [],
                nav_menu_policy: buildNavMenuPolicySummary(menuRows),
            };
        });
        return res.json(withFeatures);
    } catch {
        return res.status(500).json({ error: 'Failed to fetch plans' });
    }
});

/** Nav catalog for Plan drawer — Product Menu tab (UI_NAV_* keys + labels). */
router.get('/client-nav-catalog', async (_req, res) => {
    try {
        return res.json({ keys: getPlanProductMenuCatalog() });
    } catch (err) {
        reportErrorToSystemLog(err, _req);
        return res.status(500).json({ error: 'Failed to load nav catalog' });
    }
});

function normalizePlanMaxMembersInput(raw) {
    if (raw === undefined) return { ok: true, value: undefined };
    if (raw === null || raw === '') return { ok: true, value: null };
    const n = Number(raw);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
        return { ok: false, message: 'max_members must be a non-negative integer, null, or omitted' };
    }
    return { ok: true, value: n };
}

function normalizeIncludedStorageGb(raw) {
    if (raw === undefined) return { ok: true, value: undefined };
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) {
        return { ok: false, message: 'included_storage_gb must be a non-negative number' };
    }
    return { ok: true, value: n };
}

router.post('/plans', async (req, res) => {
    const {
        name, price_monthly = 0, price_yearly = 0, max_members = null,
        unit_price_monthly = 0, unit_price_yearly = 0,
        storage_unit_price_monthly = 0, storage_unit_price_yearly = 0,
        yearly_discount_rate = 0, description = null, is_public = true,
        included_storage_gb = 0,
    } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name is required' });
    const discount = normalizeYearlyDiscountRate(yearly_discount_rate);
    if (!discount.ok) return res.status(400).json({ error: discount.message });
    const maxMemParsed = normalizePlanMaxMembersInput(max_members);
    if (!maxMemParsed.ok) return res.status(400).json({ error: maxMemParsed.message });
    const incGb = normalizeIncludedStorageGb(included_storage_gb);
    if (!incGb.ok) return res.status(400).json({ error: incGb.message });
    try {
        const normalizedMaxMembers = maxMemParsed.value === undefined ? null : maxMemParsed.value;
        const incVal = incGb.value === undefined ? 0 : incGb.value;
        const [result] = await pool.execute(
            `INSERT INTO tenant_plans
             (name, price_monthly, price_yearly, max_members, unit_price_monthly, unit_price_yearly,
              storage_unit_price_monthly, storage_unit_price_yearly, yearly_discount_rate, description, is_public,
              included_storage_gb)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [name, price_monthly, price_yearly, normalizedMaxMembers,
             unit_price_monthly, unit_price_yearly,
             storage_unit_price_monthly, storage_unit_price_yearly,
             discount.value, description, is_public ? 1 : 0, incVal]
        );
        return res.status(201).json({ id: result.insertId, name });
    } catch (err) {
        if (String(err?.code || '').toUpperCase() === 'ER_DUP_ENTRY') {
            return res.status(409).json({ error: 'A plan with this name already exists' });
        }
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to create plan' });
    }
});

router.put('/plans/:id', async (req, res) => {
    const planIdRow = Number(req.params.id);
    if (!Number.isInteger(planIdRow) || planIdRow <= 0) {
        return res.status(400).json({ error: 'Invalid plan id' });
    }
    const {
        name, price_monthly, price_yearly, max_members, unit_price_monthly, unit_price_yearly,
        storage_unit_price_monthly, storage_unit_price_yearly,
        yearly_discount_rate, description, is_public, trial_period_days, trial_features_description,
        included_storage_gb,
    } = req.body || {};
    const fields = [];
    const vals = [];
    if (name !== undefined) { fields.push('name = ?'); vals.push(name); }
    if (price_monthly !== undefined) { fields.push('price_monthly = ?'); vals.push(price_monthly); }
    if (price_yearly !== undefined) { fields.push('price_yearly = ?'); vals.push(price_yearly); }
    if (max_members !== undefined) {
        const maxMemParsed = normalizePlanMaxMembersInput(max_members);
        if (!maxMemParsed.ok) return res.status(400).json({ error: maxMemParsed.message });
        fields.push('max_members = ?');
        vals.push(maxMemParsed.value);
    }
    if (unit_price_monthly !== undefined) { fields.push('unit_price_monthly = ?'); vals.push(unit_price_monthly); }
    if (unit_price_yearly !== undefined) { fields.push('unit_price_yearly = ?'); vals.push(unit_price_yearly); }
    if (storage_unit_price_monthly !== undefined) { fields.push('storage_unit_price_monthly = ?'); vals.push(storage_unit_price_monthly); }
    if (storage_unit_price_yearly !== undefined) { fields.push('storage_unit_price_yearly = ?'); vals.push(storage_unit_price_yearly); }
    if (yearly_discount_rate !== undefined) {
        const discount = normalizeYearlyDiscountRate(yearly_discount_rate);
        if (!discount.ok) return res.status(400).json({ error: discount.message });
        fields.push('yearly_discount_rate = ?');
        vals.push(discount.value);
    }
    if (description !== undefined) { fields.push('description = ?'); vals.push(description); }
    if (is_public !== undefined) { fields.push('is_public = ?'); vals.push(is_public ? 1 : 0); }
    if (trial_period_days !== undefined) {
        const parsed = parseTrialPeriodDaysInput(trial_period_days, 'snake');
        if (!parsed.ok) return res.status(400).json({ error: parsed.error });
        fields.push('trial_period_days = ?'); vals.push(parsed.value);
    }
    if (trial_features_description !== undefined) {
        fields.push('trial_features_description = ?'); vals.push(trial_features_description);
    }
    if (included_storage_gb !== undefined) {
        const incGb = normalizeIncludedStorageGb(included_storage_gb);
        if (!incGb.ok) return res.status(400).json({ error: incGb.message });
        fields.push('included_storage_gb = ?'); vals.push(incGb.value);
    }
    if (!fields.length) {
        // Allow no-op (e.g. client only needed to burn an OTP step or duplicate save) without 400 noise.
        res.locals.platformAudit = { summary: 'Updated plan (no row fields changed)' };
        return res.json({ ok: true, noop: true });
    }
    fields.push('updated_at = NOW()');
    try {
        await pool.execute(`UPDATE tenant_plans SET ${fields.join(', ')} WHERE id = ?`, [...vals, planIdRow]);
        res.locals.platformAudit = { summary: 'Updated plan' };
        return res.json({ ok: true });
    } catch (err) {
        if (String(err?.code || '').toUpperCase() === 'ER_DUP_ENTRY') {
            return res.status(409).json({ error: 'A plan with this name already exists' });
        }
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to update plan' });
    }
});

router.put('/plans/:id/features', async (req, res) => {
    const planId = Number(req.params.id);
    if (!Number.isInteger(planId) || planId <= 0) return res.status(400).json({ error: 'Invalid plan id' });
    const rawFeatures = Array.isArray(req.body?.displayFeatures) ? req.body.displayFeatures : [];
    const displayFeatures = rawFeatures
        .map((item, idx) => {
            const rawKey = String(item?.feature_key || '').trim();
            const label = String(item?.label || '').trim();
            const enabled = item?.enabled !== false;
            const fallbackKey = `${Date.now()}_${idx}`;
            const keyBody = rawKey.replace(PLAN_DISPLAY_FEATURE_PREFIX, '').trim().replace(/[^a-zA-Z0-9_]/g, '_');
            const normalizedKey = `${PLAN_DISPLAY_FEATURE_PREFIX}${(keyBody || fallbackKey).slice(0, 88)}_${idx}`;
            return { feature_key: normalizedKey, label: label.slice(0, 120), enabled };
        })
        .filter((item) => item.label.length > 0);

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        await conn.execute(
            `DELETE FROM tenant_plan_features
             WHERE plan_id = ? AND feature_key LIKE ?`,
            [planId, `${PLAN_DISPLAY_FEATURE_PREFIX}%`]
        );
        for (const feature of displayFeatures) {
             
            await conn.execute(
                `INSERT INTO tenant_plan_features (plan_id, feature_key, value, created_at, updated_at)
                 VALUES (?, ?, ?, NOW(), NOW())`,
                [planId, feature.feature_key, JSON.stringify({ label: feature.label, enabled: feature.enabled })]
            );
        }
        await conn.commit();
        res.locals.platformAudit = { summary: 'Updated plan features' };
        return res.json({ ok: true });
    } catch (err) {
        await conn.rollback();
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to update plan features' });
    } finally {
        conn.release();
    }
});

/**
 * Product Menu policy — nav_ui:* / trial_nav_ui:* rows + optional trial metadata on tenant_plans.
 * Body: { restricted: boolean, includedNavKeys: string[], trialNavKeys: string[],
 *         trialPeriodDays?: number|null, trialFeaturesDescription?: string|null }
 */
router.put('/plans/:id/menu-policy', async (req, res) => {
    const planId = Number(req.params.id);
    if (!Number.isInteger(planId) || planId <= 0) return res.status(400).json({ error: 'Invalid plan id' });

    const {
        restricted: rawRestricted,
        includedNavKeys = [],
        trialNavKeys = [],
        trialPeriodDays,
        trialFeaturesDescription,
    } = req.body || {};

    /** JSON may omit `restricted` (undefined), or send 0/1 from loose clients; only true/false are valid nav policy modes. */
    const bodyKeys = Object.keys(req.body || {});
    const hasRestrictedKey = Object.prototype.hasOwnProperty.call(req.body || {}, 'restricted');
    let restricted;
    if (rawRestricted === true || rawRestricted === 1) {
        restricted = true;
    } else if (rawRestricted === false || rawRestricted === 0 || rawRestricted === null) {
        restricted = false;
    } else if (rawRestricted === undefined) {
        return res.status(400).json({
            error: 'restricted is required (boolean). Client must send JSON with restricted: true or false.',
            code: 'MENU_POLICY_RESTRICTED_OMITTED',
            hint: 'A value of undefined is omitted in JSON — ensure you send explicit booleans, not undefined.',
            requestBody: { hasRestrictedKey, topLevelKeys: bodyKeys },
        });
    } else {
        return res.status(400).json({
            error: 'restricted must be a boolean (or 0/1).',
            code: 'MENU_POLICY_RESTRICTED_INVALID',
            receivedType: rawRestricted === null ? 'null' : typeof rawRestricted,
            requestBody: { hasRestrictedKey, topLevelKeys: bodyKeys },
        });
    }

    const allowed = new Set(UI_NAV_MODULE_KEYS);
    const incList = Array.isArray(includedNavKeys) ? includedNavKeys : [];
    const trialList = Array.isArray(trialNavKeys) ? trialNavKeys : [];
    for (const k of incList) {
        if (!allowed.has(String(k))) return res.status(400).json({ error: `Invalid includedNavKeys entry: ${k}` });
    }
    for (const k of trialList) {
        if (!allowed.has(String(k))) return res.status(400).json({ error: `Invalid trialNavKeys entry: ${k}` });
    }

    const incSet = new Set(incList.map(String));
    const trialSet = new Set(trialList.map(String));

    const trialParsed = parseTrialPeriodDaysInput(trialPeriodDays, 'camel');
    if (!trialParsed.ok) return res.status(400).json({ error: trialParsed.error });
    const trialDaysVal = trialParsed.value;

    const descVal = trialFeaturesDescription === undefined ? null : trialFeaturesDescription;

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        await conn.execute(
            `UPDATE tenant_plans SET trial_period_days = ?, trial_features_description = ?, updated_at = NOW() WHERE id = ?`,
            [trialDaysVal, descVal, planId]
        );

        await conn.execute(
            `DELETE FROM tenant_plan_features
             WHERE plan_id = ?
               AND (feature_key LIKE ? OR feature_key LIKE ?)`,
            [planId, `${PLAN_NAV_UI_PREFIX}%`, `${PLAN_TRIAL_NAV_UI_PREFIX}%`]
        );

        if (restricted) {
            for (const key of UI_NAV_MODULE_KEYS) {
                const navVal = incSet.has(key);
                const trialVal = trialSet.has(key);
                 
                await conn.execute(
                    `INSERT INTO tenant_plan_features (plan_id, feature_key, value, created_at, updated_at)
                     VALUES (?, ?, ?, NOW(), NOW())`,
                    [planId, `${PLAN_NAV_UI_PREFIX}${key}`, JSON.stringify(navVal)]
                );
                 
                await conn.execute(
                    `INSERT INTO tenant_plan_features (plan_id, feature_key, value, created_at, updated_at)
                     VALUES (?, ?, ?, NOW(), NOW())`,
                    [planId, `${PLAN_TRIAL_NAV_UI_PREFIX}${key}`, JSON.stringify(trialVal)]
                );
            }
        }

        await conn.commit();
        clearFeatureCache();
        res.locals.platformAudit = { summary: 'Updated plan menu policy' };
        return res.json({ ok: true });
    } catch (err) {
        await conn.rollback();
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to update plan menu policy' });
    } finally {
        conn.release();
    }
});

router.get('/invoices', async (_req, res) => {
    try {
        const [rows] = await pool.execute(
            `SELECT sir.id, sir.tenant_id, t.name AS tenant_name, sir.subscription_id,
                    sir.purchase_id, sir.wallet_topup_order_id,
                    sir.invoice_title, sir.tax_number, sir.amount_snapshot, sir.notes,
                    sir.status, sir.invoice_file_name, sir.rejected_reason,
                    sir.handled_by, sir.handled_at, sir.created_at, sir.updated_at
             FROM subscription_invoice_requests sir
             LEFT JOIN tenants t ON t.id = sir.tenant_id
             ORDER BY sir.created_at DESC`
        );
        return res.json(rows);
    } catch (err) {
        reportErrorToSystemLog(err, _req);
        return res.status(500).json({ error: 'Failed to fetch invoice requests' });
    }
});

router.patch('/invoices/:id', async (req, res) => {
    const { status, rejectedReason, handledBy } = req.body || {};
    const allowed = ['approved', 'issued', 'rejected', 'void'];
    if (!status || !allowed.includes(status)) {
        return res.status(400).json({ error: `status must be one of: ${allowed.join(', ')}` });
    }
    try {
        await pool.execute(
            `UPDATE subscription_invoice_requests
             SET status = ?, rejected_reason = ?, handled_by = ?, handled_at = NOW(), updated_at = NOW()
             WHERE id = ?`,
            [status, rejectedReason || null, handledBy || null, req.params.id]
        );
        return res.json({ ok: true });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to update invoice request' });
    }
});

router.post('/invoices/:id/upload', async (req, res) => {
    return invoiceUpload.single('file')(req, res, async (uploadErr) => {
        if (uploadErr) {
            return res.status(400).json({ error: uploadErr.message || 'Invalid upload payload' });
        }
        const file = req.file;
        if (!file) return res.status(400).json({ error: 'file is required' });
        try {
            const originalName = String(file.originalname || 'invoice-file').trim() || 'invoice-file';
            const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
            const uniqueName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}_${safeName}`;
            const uploadDir = path.resolve(process.cwd(), 'uploads', 'invoices');
            await fs.mkdir(uploadDir, { recursive: true });
            const fullPath = path.join(uploadDir, uniqueName);
            await fs.writeFile(fullPath, file.buffer);

            const handledBy = String(req.opPlatformUser?.id || '').trim() || null;
            await pool.execute(
                `UPDATE subscription_invoice_requests
                 SET invoice_file_key = ?, invoice_file_name = ?, status = 'issued',
                     handled_by = COALESCE(?, handled_by), handled_at = NOW(), updated_at = NOW()
                 WHERE id = ?`,
                [uniqueName, originalName, handledBy, req.params.id]
            );
            return res.json({ ok: true });
        } catch (err) {
            reportErrorToSystemLog(err, req);
            return res.status(500).json({ error: 'Failed to attach invoice file' });
        }
    });
});

/* ── Platform Stats ─────────────────────────────────────────────────────── */

router.get('/stats', async (_req, res) => {
    try {
        const [[{ total_tenants }]] = await pool.execute('SELECT COUNT(*) AS total_tenants FROM tenants');
        const [[{ active_tenants }]] = await pool.execute("SELECT COUNT(*) AS active_tenants FROM tenants WHERE status = 'active'");
        const [[{ trial_tenants }]] = await pool.execute("SELECT COUNT(*) AS trial_tenants FROM tenants WHERE status = 'trial'");
        const [[{ total_users }]] = await pool.execute('SELECT COUNT(*) AS total_users FROM users');

        return res.json({ total_tenants, active_tenants, trial_tenants, total_users });
    } catch (err) {
        reportErrorToSystemLog(err, _req);
        return res.status(500).json({ error: 'Failed to fetch stats' });
    }
});

/* ── Operation Platform User Management ─────────────────────────────────── */

/**
 * GET /op-users
 * List all operation platform users (emails decrypted for display).
 */
router.get('/op-users', async (req, res) => {
    try {
        const [rows] = await pool.execute(
            'SELECT `id`, `email_encrypted`, `display_name`, `is_admin`, `status`, `created_at` FROM `operation_platform_users` ORDER BY `created_at` ASC'
        );
        const users = await Promise.all(
            rows.map(async (u) => ({
                id: u.id,
                email: await decryptEmail(u.email_encrypted),
                displayName: u.display_name || '',
                isAdmin: Boolean(u.is_admin),
                status: u.status,
                createdAt: u.created_at,
            }))
        );
        return res.json(users);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to list operation platform users' });
    }
});

/**
 * POST /op-users
 * Create a new operation platform user.
 * Body: { email, displayName?, isAdmin? }
 */
router.post('/op-users', async (req, res) => {
    const rawEmail = String(req.body?.email || '').trim();
    const displayName = String(req.body?.displayName || '').trim() || null;
    const isAdmin = Boolean(req.body?.isAdmin);

    if (!rawEmail) return res.status(400).json({ error: 'email is required' });

    try {
        const emailEncrypted = await encryptEmail(rawEmail);
        const [existing] = await pool.execute(
            'SELECT `id` FROM `operation_platform_users` WHERE `email_encrypted` = ? LIMIT 1',
            [emailEncrypted]
        );
        if (existing.length) {
            return res.status(409).json({ error: 'A user with this email already exists' });
        }
        const [result] = await pool.execute(
            'INSERT INTO `operation_platform_users` (`email_encrypted`, `display_name`, `is_admin`, `status`) VALUES (?, ?, ?, ?)',
            [emailEncrypted, displayName, isAdmin ? 1 : 0, 'active']
        );
        return res.status(201).json({ id: result.insertId, ok: true });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to create operation platform user' });
    }
});

/**
 * PUT /op-users/:id
 * Update displayName, isAdmin, or status for an op platform user.
 * Cannot demote the last active admin.
 */
router.put('/op-users/:id', async (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId)) return res.status(400).json({ error: 'Invalid user id' });

    const { displayName, isAdmin, status } = req.body || {};
    const fields = [];
    const vals = [];

    if (displayName !== undefined) {
        fields.push('`display_name` = ?');
        vals.push(String(displayName || '').trim() || null);
    }
    if (isAdmin !== undefined) {
        // Guard: do not allow removing admin from the last active admin
        if (!isAdmin) {
            const [[{ adminCount }]] = await pool.execute(
                'SELECT COUNT(*) AS adminCount FROM `operation_platform_users` WHERE `is_admin` = 1 AND `status` = ? AND `id` != ?',
                ['active', userId]
            );
            if (Number(adminCount) === 0) {
                return res.status(400).json({ error: 'Cannot demote the last active admin' });
            }
        }
        fields.push('`is_admin` = ?');
        vals.push(isAdmin ? 1 : 0);
    }
    if (status !== undefined) {
        if (!['active', 'inactive'].includes(status)) {
            return res.status(400).json({ error: 'status must be active or inactive' });
        }
        // Guard: do not deactivate last active admin
        if (status === 'inactive') {
            const [[{ adminCount }]] = await pool.execute(
                'SELECT COUNT(*) AS adminCount FROM `operation_platform_users` WHERE `is_admin` = 1 AND `status` = ? AND `id` != ?',
                ['active', userId]
            );
            if (Number(adminCount) === 0) {
                return res.status(400).json({ error: 'Cannot deactivate the last active admin' });
            }
        }
        fields.push('`status` = ?');
        vals.push(status);
    }

    if (!fields.length) return res.status(400).json({ error: 'No fields to update' });
    fields.push('`updated_at` = NOW()');

    try {
        const [result] = await pool.execute(
            `UPDATE \`operation_platform_users\` SET ${fields.join(', ')} WHERE \`id\` = ?`,
            [...vals, userId]
        );
        if (!result.affectedRows) return res.status(404).json({ error: 'User not found' });
        return res.json({ ok: true });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to update operation platform user' });
    }
});

/**
 * DELETE /op-users/:id
 * Remove an op platform user. Cannot delete the last active admin.
 */
router.delete('/op-users/:id', async (req, res) => {
    const userId = Number(req.params.id);
    if (!Number.isFinite(userId)) return res.status(400).json({ error: 'Invalid user id' });
    try {
        await assertValidAndConsumeActionCode(
            req.opPlatformUser.id,
            'delete',
            'op_user',
            String(userId),
            getActionCodeFromRequest(req)
        );
    } catch (e) {
        if (e?.statusCode) return res.status(e.statusCode).json({ error: e.message, code: e.code });
        throw e;
    }

    try {
        const [rows] = await pool.execute(
            'SELECT `is_admin`, `status` FROM `operation_platform_users` WHERE `id` = ? LIMIT 1',
            [userId]
        );
        if (!rows.length) return res.status(404).json({ error: 'User not found' });

        const target = rows[0];
        if (target.is_admin && target.status === 'active') {
            const [[{ adminCount }]] = await pool.execute(
                'SELECT COUNT(*) AS adminCount FROM `operation_platform_users` WHERE `is_admin` = 1 AND `status` = ? AND `id` != ?',
                ['active', userId]
            );
            if (Number(adminCount) === 0) {
                return res.status(400).json({ error: 'Cannot delete the last active admin' });
            }
        }

        await pool.execute('DELETE FROM `operation_platform_login_codes` WHERE `email_encrypted` = (SELECT `email_encrypted` FROM `operation_platform_users` WHERE `id` = ?)', [userId]);
        await pool.execute('DELETE FROM `operation_platform_users` WHERE `id` = ?', [userId]);
        res.locals.platformAudit = { summary: 'Deleted operation platform user' };
        return res.json({ ok: true });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to delete operation platform user' });
    }
});

/**
 * GET /oss-buckets — list platform OSS catalog (secrets masked).
 */
router.get('/oss-buckets', async (req, res) => {
    try {
        const rows = await platformOssBuckets.listPlatformOssBucketsForAdmin();
        return res.json(rows);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to list OSS buckets' });
    }
});

/**
 * GET /oss-buckets/:id — single row with decrypted Access Key Id / Secret (Operation Platform only).
 */
router.get('/oss-buckets/:id', async (req, res) => {
    try {
        const row = await platformOssBuckets.getPlatformOssBucketByIdWithSecrets(req.params.id);
        if (!row) return res.status(404).json({ error: 'Bucket not found' });
        return res.json(row);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to load OSS bucket' });
    }
});

/**
 * POST /oss-buckets — create catalog row.
 */
router.post('/oss-buckets', async (req, res) => {
    try {
        const row = await platformOssBuckets.createPlatformOssBucket(req.body || {});
        return res.status(201).json(row);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        const msg = err?.message || 'Failed to create OSS bucket';
        if (msg.includes('required')) return res.status(400).json({ error: msg });
        return res.status(500).json({ error: msg });
    }
});

/**
 * PUT /oss-buckets/:id — update row (secrets unchanged when body sends ******).
 */
router.put('/oss-buckets/:id', async (req, res) => {
    try {
        const row = await platformOssBuckets.updatePlatformOssBucket(req.params.id, req.body || {});
        if (!row) return res.status(404).json({ error: 'Bucket not found' });
        return res.json(row);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        const msg = err?.message || 'Failed to update OSS bucket';
        if (msg === 'Bucket not found') return res.status(404).json({ error: msg });
        if (msg.includes('cannot be empty') || msg.includes('Invalid id')) return res.status(400).json({ error: msg });
        return res.status(500).json({ error: msg });
    }
});

/**
 * PATCH /oss-buckets/:id/enabled — soft enable/disable (keeps tenant references valid).
 */
router.patch('/oss-buckets/:id/enabled', async (req, res) => {
    try {
        const isEnabled = req.body?.is_enabled !== false && req.body?.is_enabled !== 0;
        const row = await platformOssBuckets.setPlatformOssBucketEnabled(req.params.id, isEnabled);
        if (!row) return res.status(404).json({ error: 'Bucket not found' });
        return res.json(row);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        const msg = err?.message || 'Failed to update OSS bucket';
        if (msg === 'Bucket not found') return res.status(404).json({ error: msg });
        return res.status(500).json({ error: msg });
    }
});

/**
 * GET /ai-model-configs — list platform AI model catalog (API key masked).
 */
router.get('/ai-model-configs', async (req, res) => {
    try {
        const rows = await platformAiModelConfigs.listPlatformAiModelConfigsForAdmin();
        return res.json(rows);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to list AI model configs' });
    }
});

/**
 * GET /ai-model-configs/:id — single row with decrypted API key.
 */
router.get('/ai-model-configs/:id', async (req, res) => {
    try {
        const row = await platformAiModelConfigs.getPlatformAiModelConfigByIdWithSecrets(req.params.id);
        if (!row) return res.status(404).json({ error: 'Model not found' });
        return res.json(row);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to load AI model config' });
    }
});

/**
 * POST /ai-model-configs — create catalog row.
 */
router.post('/ai-model-configs', async (req, res) => {
    try {
        const row = await platformAiModelConfigs.createPlatformAiModelConfig(req.body || {});
        return res.status(201).json(row);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        const msg = err?.message || 'Failed to create AI model config';
        if (msg.includes('required')) return res.status(400).json({ error: msg });
        if (err?.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'A model with this provider and model name already exists' });
        return res.status(500).json({ error: msg });
    }
});

/**
 * PUT /ai-model-configs/:id
 */
router.put('/ai-model-configs/:id', async (req, res) => {
    try {
        const row = await platformAiModelConfigs.updatePlatformAiModelConfig(req.params.id, req.body || {});
        if (!row) return res.status(404).json({ error: 'Model not found' });
        return res.json(row);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        const msg = err?.message || 'Failed to update AI model config';
        if (msg === 'Model not found') return res.status(404).json({ error: msg });
        if (msg.includes('cannot be empty') || msg.includes('Invalid id')) return res.status(400).json({ error: msg });
        if (err?.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'A model with this provider and model name already exists' });
        return res.status(500).json({ error: msg });
    }
});

/**
 * PATCH /ai-model-configs/:id/enabled
 */
router.patch('/ai-model-configs/:id/enabled', async (req, res) => {
    try {
        const isEnabled = req.body?.is_enabled !== false && req.body?.is_enabled !== 0;
        const row = await platformAiModelConfigs.setPlatformAiModelConfigEnabled(req.params.id, isEnabled);
        if (!row) return res.status(404).json({ error: 'Model not found' });
        return res.json(row);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        const msg = err?.message || 'Failed to update AI model config';
        if (msg === 'Model not found') return res.status(404).json({ error: msg });
        return res.status(500).json({ error: msg });
    }
});

/**
 * GET /billing-formula-config
 */
router.get('/billing-formula-config', async (req, res) => {
    try {
        return res.json(await getBillingFormulaConfig());
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to load billing formula config' });
    }
});

/**
 * PUT /billing-formula-config
 */
router.put('/billing-formula-config', async (req, res) => {
    try {
        return res.json(await updateBillingFormulaConfig(req.body || {}));
    } catch (err) {
        reportErrorToSystemLog(err, req);
        const msg = err?.message || 'Failed to update billing formula config';
        if (msg.includes('markup_multiplier') || msg.includes('minimum_charge_credits') || msg.includes('rounding_strategy')) {
            return res.status(400).json({ error: msg });
        }
        return res.status(500).json({ error: msg });
    }
});

router.get('/notification-mail-settings', async (req, res) => {
    try {
        return res.json(await getPlatformNotificationMailSettings());
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to load notification mail settings' });
    }
});

router.put('/notification-mail-settings', async (req, res) => {
    try {
        return res.json(await updatePlatformNotificationMailSettings(req.body || {}));
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to save notification mail settings' });
    }
});

/**
 * GET /system-timezone — get current system timezone
 */
router.get('/system-timezone', async (req, res) => {
    try {
        return res.json({
            timezone: getSystemTimezone(),
            supported: getSupportedTimezones(),
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to load system timezone' });
    }
});

/**
 * PUT /system-timezone — update system timezone
 * Body: { timezone: string (IANA format) }
 */
router.put('/system-timezone', async (req, res) => {
    try {
        const { timezone } = req.body || {};
        if (!timezone) {
            return res.status(400).json({ error: 'timezone is required' });
        }

        // Update timezone first (atomic with validation)
        await updateSystemTimezone(timezone);

        // Try to restart cron jobs (non-blocking for partial failure)
        let cronRestartError = null;
        try {
            await restartCronJobs();
        } catch (cronErr) {
            cronRestartError = cronErr.message;
            console.error('[system-timezone] Cron restart failed after timezone update:', cronErr.message);
            // Note: Timezone was already updated; next server restart will use correct timezone for cron
        }

        return res.json({
            timezone: getSystemTimezone(),
            supported: getSupportedTimezones(),
            cronRestartError,  // Inform client of partial failure
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: err.message || 'Failed to update system timezone' });
    }
});

/**
 * GET /alipay-settings — fetch platform AliPay integration settings.
 * app_id / private_key / public_key are decrypted server-side for operation admins only.
 */
router.get('/alipay-settings', async (req, res) => {
    try {
        const settings = await getAlipaySettings();
        return res.json(settings);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ error: 'Failed to load AliPay settings' });
    }
});

/**
 * PUT /alipay-settings — save platform AliPay integration settings.
 * Sensitive values are encrypted using platform-level global AES key.
 */
router.put('/alipay-settings', async (req, res) => {
    try {
        const saved = await updateAlipaySettings(req.body || {});
        clearAlipaySettingsCache();
        return res.json(saved);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        const msg = String(err?.message || 'Failed to save AliPay settings');
        if (msg.includes('required') || msg.includes('https://')) {
            return res.status(400).json({ error: msg });
        }
        return res.status(500).json({ error: msg });
    }
});

/**
 * GET /model-capabilities — list all model capability overrides
 */
router.get('/model-capabilities', async (req, res) => {
    try {
        const capabilities = await getAllDbCapabilities();
        return res.json({
            code: 0,
            data: capabilities,
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ code: 1, error: 'Failed to fetch model capabilities', detail: err.message });
    }
});

/**
 * GET /model-capabilities/:provider — list model capabilities by provider
 */
router.get('/model-capabilities/:provider', async (req, res) => {
    try {
        const capabilities = await getDbCapabilitiesByProvider(req.params.provider);
        return res.json({
            code: 0,
            data: capabilities,
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ code: 1, error: 'Failed to fetch provider model capabilities', detail: err.message });
    }
});

/**
 * POST /model-capabilities — create/update model capability override
 */
router.post('/model-capabilities', async (req, res) => {
    try {
        const {
            provider,
            model_name,
            context_window_tokens,
            max_input_tokens,
            max_output_tokens,
            max_thinking_tokens,
            tpm,
            rpm,
            max_context_turns,
            supports_temperature_zero,
            requires_max_tokens,
            supports_multiple_system_msgs,
            model_name_normalization,
            supports_tools,
            requires_tools_fallback,
        } = req.body || {};

        if (!provider || !model_name) {
            return res.status(400).json({ code: 1, error: 'provider and model_name are required' });
        }

        const result = await upsertModelCapabilities({
            provider,
            model_name,
            context_window_tokens,
            max_input_tokens,
            max_output_tokens,
            max_thinking_tokens,
            tpm,
            rpm,
            max_context_turns,
            supports_temperature_zero,
            requires_max_tokens,
            supports_multiple_system_msgs,
            model_name_normalization,
            supports_tools,
            requires_tools_fallback,
        });

        return res.json({
            code: 0,
            data: result,
            message: 'Model capabilities saved successfully',
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ code: 1, error: 'Failed to save model capabilities', detail: err.message });
    }
});

/**
 * DELETE /model-capabilities/:provider/:modelName — delete model capability override
 */
router.delete('/model-capabilities/:provider/:modelName', async (req, res) => {
    try {
        const { provider, modelName } = req.params;
        const deleted = await deleteModelCapabilities(provider, modelName);

        if (!deleted) {
            return res.status(404).json({ code: 1, error: 'Model capabilities not found' });
        }

        return res.json({
            code: 0,
            message: 'Model capabilities deleted, will revert to hardcoded defaults',
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ code: 1, error: 'Failed to delete model capabilities', detail: err.message });
    }
});

/**
 * POST /model-capabilities/detect — detect model limits via actual API calls
 * Body: { provider, modelName, apiKey, baseUrl }
 */
router.post('/model-capabilities/detect', async (req, res) => {
    try {
        const { provider, modelName, apiKey, baseUrl } = req.body || {};

        if (!provider || !modelName) {
            return res.status(400).json({ code: 1, error: 'provider and modelName are required' });
        }

        const supportedProviders = ['deepseek', 'qwen', 'tongyi', 'kimi', 'moonshot', 'glm', 'zhipu', 'doubao', 'volcengine', 'minimax'];
        if (!supportedProviders.includes(String(provider).toLowerCase())) {
            return res.status(400).json({ code: 1, error: `Unsupported provider: ${provider}` });
        }

        console.log(`[model-capabilities/detect] starting detection: provider=${provider}, modelName=${modelName}, baseUrl=${baseUrl}`);

        // 设置超时 (120秒)
        const timeoutMs = 120000;
        const timeoutPromise = new Promise((resolve) => {
            setTimeout(() => resolve({ error: 'Detection timeout (120s)' }), timeoutMs);
        });

        const detectionPromise = detectModel({ provider, modelName, apiKey, baseUrl });

        const result = await Promise.race([detectionPromise, timeoutPromise]);

        console.log(`[model-capabilities/detect] detection complete:`, JSON.stringify(result).substring(0, 200));

        if (!result || result.error) {
            return res.status(500).json({ code: 1, error: 'Detection failed', detail: result?.error || 'Unknown error' });
        }

        return res.json({ code: 0, data: result });
    } catch (err) {
        console.error(`[model-capabilities/detect] error: ${err.message}`);
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ code: 1, error: 'Detection error', detail: err.message });
    }
});

/**
 * GET /model-capabilities/effective/:provider/:modelName — check effective capabilities
 */
router.get('/model-capabilities/effective/:provider/:modelName', async (req, res) => {
    try {
        const { provider, modelName } = req.params;
        const capabilities = await getModelCapabilitiesWithDbFallback(modelName, provider);
        return res.json({
            code: 0,
            data: {
                provider,
                modelName,
                capabilities,
            },
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        return res.status(500).json({ code: 1, error: 'Failed to fetch effective capabilities', detail: err.message });
    }
});

/* ── AI Memory Admin ────────────────────────────────────────────────────── */

import {
    getAdminMemoryStats,
    listAdminMemoryEntries,
    clearAdminMemory,
    clearLowConfidenceMemory,
} from './aiMemoryAdmin.controller.js';

router.get('/ai/memory/stats', getAdminMemoryStats);
router.get('/ai/memory', listAdminMemoryEntries);
router.delete('/ai/memory', clearAdminMemory);
router.delete('/ai/memory/low-confidence', clearLowConfidenceMemory);

export default router;
