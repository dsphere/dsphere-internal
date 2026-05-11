/**
 * Tenant Service — create and manage tenant records.
 * Wraps tenant creation (with key shard provisioning) in a single transaction.
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';
import { generateAndStoreTenantKey } from '../tenant_keys/tenantKeyService.js';
import { buildAdminFullPermissionSet } from '../../config/permissions.js';

const ADMIN_ROLE_CANDIDATES = ['Admin', 'admin', '管理员'];
let rolesTenantIdColumnAvailability = null;
let rolesDisplayNameColumnAvailability = null;
let usersRoleIdColumnAvailability = null;
let usersRoleIdsColumnAvailability = null;
let usersRoleColumnAvailability = null;

const rolesTableHasTenantIdColumn = async (db) => {
    if (typeof rolesTenantIdColumnAvailability === 'boolean') {
        return rolesTenantIdColumnAvailability;
    }
    try {
        const [rows] = await db.execute(
            `SELECT 1
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = 'roles'
                AND COLUMN_NAME = 'tenant_id'
              LIMIT 1`
        );
        rolesTenantIdColumnAvailability = rows.length > 0;
    } catch {
        rolesTenantIdColumnAvailability = false;
    }
    return rolesTenantIdColumnAvailability;
};

const usersTableHasRoleIdColumn = async (db) => {
    if (typeof usersRoleIdColumnAvailability === 'boolean') {
        return usersRoleIdColumnAvailability;
    }
    try {
        const [rows] = await db.execute(
            `SELECT 1
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = 'users'
                AND COLUMN_NAME = 'role_id'
              LIMIT 1`
        );
        usersRoleIdColumnAvailability = rows.length > 0;
    } catch {
        usersRoleIdColumnAvailability = false;
    }
    return usersRoleIdColumnAvailability;
};

const usersTableHasRoleIdsColumn = async (db) => {
    if (typeof usersRoleIdsColumnAvailability === 'boolean') {
        return usersRoleIdsColumnAvailability;
    }
    try {
        const [rows] = await db.execute(
            `SELECT 1
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = 'users'
                AND COLUMN_NAME = 'role_ids'
              LIMIT 1`
        );
        usersRoleIdsColumnAvailability = rows.length > 0;
    } catch {
        usersRoleIdsColumnAvailability = false;
    }
    return usersRoleIdsColumnAvailability;
};

const usersTableHasRoleColumn = async (db) => {
    if (typeof usersRoleColumnAvailability === 'boolean') {
        return usersRoleColumnAvailability;
    }
    try {
        const [rows] = await db.execute(
            `SELECT 1
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = 'users'
                AND COLUMN_NAME = 'role'
              LIMIT 1`
        );
        usersRoleColumnAvailability = rows.length > 0;
    } catch {
        usersRoleColumnAvailability = false;
    }
    return usersRoleColumnAvailability;
};

const rolesTableHasDisplayNameColumn = async (db) => {
    if (typeof rolesDisplayNameColumnAvailability === 'boolean') {
        return rolesDisplayNameColumnAvailability;
    }
    try {
        const [rows] = await db.execute(
            `SELECT 1
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = 'roles'
                AND COLUMN_NAME = 'display_name'
              LIMIT 1`
        );
        rolesDisplayNameColumnAvailability = rows.length > 0;
    } catch {
        rolesDisplayNameColumnAvailability = false;
    }
    return rolesDisplayNameColumnAvailability;
};

const buildTenantAdminRoleName = (tenantId) => {
    const suffix = String(tenantId || '').trim().slice(0, 8) || 'tenant';
    return `Admin (${suffix})`;
};

/**
 * Ensure the default Admin role exists and always carries the latest full-access permission catalog.
 * Note: roles are global in this schema; tenant isolation is still enforced by users.tenant_id + tenant guards.
 *
 * @param {string|null} [tenantId]
 * @param {import('mysql2/promise').PoolConnection} [conn]
 * @returns {Promise<number>} canonical Admin role id
 */
export async function ensureDefaultAdminRole(tenantId = null, conn = null) {
    const db = conn || pool;
    const permissionsJson = JSON.stringify(buildAdminFullPermissionSet());
    const hasTenantIdColumn = await rolesTableHasTenantIdColumn(db);
    const hasDisplayNameColumn = await rolesTableHasDisplayNameColumn(db);
    let rows = [];
    if (hasTenantIdColumn && tenantId) {
        const query = hasDisplayNameColumn
            ? 'SELECT id, name FROM roles WHERE tenant_id = ? AND (name IN (?, ?, ?) OR display_name IN (?, ?, ?)) ORDER BY id ASC LIMIT 1'
            : 'SELECT id, name FROM roles WHERE tenant_id = ? AND name IN (?, ?, ?) ORDER BY id ASC LIMIT 1';
        const params = hasDisplayNameColumn
            ? [tenantId, ...ADMIN_ROLE_CANDIDATES, ...ADMIN_ROLE_CANDIDATES]
            : [tenantId, ...ADMIN_ROLE_CANDIDATES];
        const [tenantRows] = await db.execute(query, params);
        rows = tenantRows;
    } else {
        const [globalRows] = await db.execute(
            'SELECT id, name FROM roles WHERE name IN (?, ?, ?) ORDER BY id ASC LIMIT 1',
            ADMIN_ROLE_CANDIDATES
        );
        rows = globalRows;
    }
    if (rows.length > 0) {
        const roleId = Number(rows[0].id);
        await db.execute(
            'UPDATE roles SET permissions = ?, updated_at = NOW() WHERE id = ?',
            [permissionsJson, roleId]
        );
        return roleId;
    }
    let inserted;
    if (hasTenantIdColumn && tenantId) {
        const roleName = buildTenantAdminRoleName(tenantId);
        try {
            if (hasDisplayNameColumn) {
                [inserted] = await db.execute(
                    `INSERT INTO roles (name, display_name, description, permissions, tenant_id, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
                    [roleName, 'Admin', 'Full-access administrator role', permissionsJson, tenantId]
                );
            } else {
                [inserted] = await db.execute(
                    `INSERT INTO roles (name, description, permissions, tenant_id, created_at, updated_at)
                     VALUES (?, ?, ?, ?, NOW(), NOW())`,
                    [roleName, 'Full-access administrator role', permissionsJson, tenantId]
                );
            }
        } catch (error) {
            const isDuplicateName = String(error?.code || '').toUpperCase() === 'ER_DUP_ENTRY';
            if (!isDuplicateName) throw error;
            const [existingRows] = await db.execute(
                'SELECT id FROM roles WHERE name = ? LIMIT 1',
                [roleName]
            );
            if (existingRows.length > 0) {
                const existingRoleId = Number(existingRows[0].id);
                await db.execute(
                    'UPDATE roles SET tenant_id = ?, permissions = ?, updated_at = NOW() WHERE id = ?',
                    [tenantId, permissionsJson, existingRoleId]
                );
                return existingRoleId;
            }
            throw error;
        }
    } else {
        [inserted] = await db.execute(
            `INSERT INTO roles (name, description, permissions, created_at, updated_at)
             VALUES (?, ?, ?, NOW(), NOW())`,
            ['Admin', 'Full-access administrator role', permissionsJson]
        );
    }
    return Number(inserted.insertId);
}

/**
 * Assign the canonical default Admin role to a user.
 *
 * @param {number|string} userId
 * @param {import('mysql2/promise').PoolConnection} [conn]
 * @returns {Promise<number>} canonical Admin role id
 */
export async function assignDefaultAdminRoleToUser(userId, conn = null) {
    const db = conn || pool;
    const normalizedUserId = Number(userId);
    if (!Number.isFinite(normalizedUserId) || normalizedUserId <= 0) {
        throw new Error('userId is required');
    }
    const [userRows] = await db.execute(
        'SELECT tenant_id FROM users WHERE id = ? LIMIT 1',
        [normalizedUserId]
    );
    const userTenantId = userRows.length ? String(userRows[0]?.tenant_id || '').trim() : '';
    const adminRoleId = await ensureDefaultAdminRole(userTenantId || null, conn);
    const hasRoleIdColumn = await usersTableHasRoleIdColumn(db);
    const hasRoleIdsColumn = await usersTableHasRoleIdsColumn(db);
    const hasRoleColumn = await usersTableHasRoleColumn(db);
    let adminRoleName = 'Admin';
    if (hasRoleColumn) {
        const [roleRows] = await db.execute('SELECT name FROM roles WHERE id = ? LIMIT 1', [adminRoleId]);
        if (roleRows.length > 0) {
            adminRoleName = String(roleRows[0]?.name || '').trim() || 'Admin';
        }
    }
    // Pre-migration: only role_id. Post-migration: role_ids only (role_id dropped). Transition: both.
    if (hasRoleIdsColumn && hasRoleIdColumn) {
        if (hasRoleColumn) {
            await db.execute(
                'UPDATE users SET role_ids = ?, role_id = ?, role = ? WHERE id = ?',
                [JSON.stringify([adminRoleId]), adminRoleId, adminRoleName, normalizedUserId]
            );
        } else {
            await db.execute(
                'UPDATE users SET role_ids = ?, role_id = ? WHERE id = ?',
                [JSON.stringify([adminRoleId]), adminRoleId, normalizedUserId]
            );
        }
    } else if (hasRoleIdsColumn) {
        if (hasRoleColumn) {
            await db.execute(
                'UPDATE users SET role_ids = ?, role = ? WHERE id = ?',
                [JSON.stringify([adminRoleId]), adminRoleName, normalizedUserId]
            );
        } else {
            await db.execute(
                'UPDATE users SET role_ids = ? WHERE id = ?',
                [JSON.stringify([adminRoleId]), normalizedUserId]
            );
        }
    } else if (hasRoleIdColumn) {
        if (hasRoleColumn) {
            await db.execute(
                'UPDATE users SET role_id = ?, role = ? WHERE id = ?',
                [adminRoleId, adminRoleName, normalizedUserId]
            );
        } else {
            await db.execute('UPDATE users SET role_id = ? WHERE id = ?', [adminRoleId, normalizedUserId]);
        }
    } else if (hasRoleColumn) {
        await db.execute('UPDATE users SET role = ? WHERE id = ?', [adminRoleName, normalizedUserId]);
    }
    return adminRoleId;
}

/**
 * Create a new tenant with:
 *   - A random UUID id
 *   - Generated AES key shards (shard_1 stored in tenants, shard_2 in tenant_key_shards)
 *   - An initial trial subscription linked to the free plan (if it exists)
 *
 * @param {{ name: string, slug: string, status?: string }} options
 * @returns {Promise<{ id: string, name: string, slug: string, status: string }>}
 */
export async function createTenant({ name, slug, status = 'trial' }) {
    const id = randomUUID();
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        // Insert tenant row with placeholder key_shard_1 = empty hex (generateAndStoreTenantKey will fill it)
        await conn.execute(
            `INSERT INTO tenants (id, name, slug, status, key_shard_1, key_rotation_version, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 0, NOW(), NOW())`,
            [id, name, slug, status, '0'.repeat(64)]
        );

        // Generate and store AES key shards
        await generateAndStoreTenantKey(id, conn, 0);

        // Link to free plan if available
        const [planRows] = await conn.execute(
            "SELECT id, trial_period_days FROM tenant_plans WHERE name = 'free' LIMIT 1"
        );
        const planId = planRows.length ? planRows[0].id : null;
        const trialDaysRaw = planRows.length ? planRows[0].trial_period_days : null;
        const trialDays = Number(trialDaysRaw);
        const hasTrialWindow = Boolean(
            planId && Number.isFinite(trialDays) && trialDays > 0
        );
        const trialEndsAt = hasTrialWindow
            ? new Date(Date.now() + trialDays * 86400000)
            : null;
        const subscriptionStatus = hasTrialWindow ? 'trial' : 'active';

        if (planId) {
            await conn.execute(
                'UPDATE tenants SET plan_id = ? WHERE id = ?',
                [planId, id]
            );
        }

        const subscriptionId = randomUUID();
        if (planId) {
            await conn.execute(
                `INSERT INTO tenant_subscriptions (id, tenant_id, plan_id, status, billing_cycle, trial_ends_at, created_at, updated_at)
                 VALUES (?, ?, ?, ?, 'monthly', ?, NOW(), NOW())`,
                [subscriptionId, id, planId, subscriptionStatus, trialEndsAt]
            );
        }

        // Keep canonical Admin role in sync for this tenant whenever it is provisioned.
        await ensureDefaultAdminRole(id, conn);

        await conn.commit();

        return { id, name, slug, status };
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}

/**
 * Check if a slug is available.
 * @param {string} slug
 * @returns {Promise<boolean>}
 */
export async function isTenantSlugAvailable(slug) {
    const [rows] = await pool.execute(
        'SELECT id FROM tenants WHERE slug = ? LIMIT 1',
        [slug]
    );
    return rows.length === 0;
}

/**
 * Fetch a tenant by id.
 * @param {string} id
 */
export async function getTenantById(id) {
    const [rows] = await pool.execute(
        'SELECT id, name, slug, status, plan_id, created_at FROM tenants WHERE id = ? LIMIT 1',
        [id]
    );
    return rows.length ? rows[0] : null;
}
