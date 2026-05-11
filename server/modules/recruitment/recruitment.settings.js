import prisma from '../../utils/prisma.js';
import { encryptApiKey as encrypt, decryptApiKey as decrypt } from '../../utils/apiKeyEncryption.js';
import imaps from 'imap-simple';
import { startRecruitmentMailMonitor, stopRecruitmentMailMonitor } from './recruitment.service.js';

let recruitmentSettingsHasTenantIdColumnCache = null;
const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

/**
 * Used by background jobs (no HTTP tenant). Prefer DEFAULT_TENANT_ID env; else first tenants row.
 */
export async function resolveDefaultTenantIdForBackgroundJobs() {
    const fromEnv = String(process.env.DEFAULT_TENANT_ID || '').trim();
    if (fromEnv) {
        return fromEnv;
    }
    try {
        const row = await prisma.tenants.findFirst({
            orderBy: { created_at: 'asc' },
            select: { id: true }
        });
        return row?.id ? String(row.id).trim() : null;
    } catch (e) {
        console.warn('[RecruitmentSettings] Could not resolve default tenant:', e?.message || e);
        return null;
    }
}

const defaultRecruitmentSettingsShape = () => ({
    mail_monitor_enabled: false,
    imap_host: '',
    imap_port: 993,
    imap_user: '',
    imap_password: '',
    imap_tls: true
});

/**
 * Startup / cron: tenant-scoped settings when recruitment_settings has tenant_id; safe without request context.
 */
export async function getSettingsForBackgroundJobs() {
    if (!await recruitmentSettingsHasTenantIdColumn()) {
        return defaultRecruitmentSettingsShape();
    }
    const tid = await resolveDefaultTenantIdForBackgroundJobs();
    if (!tid) {
        console.warn(
            '[RecruitmentSettings] recruitment_settings is tenant-scoped but no DEFAULT_TENANT_ID or tenants row; monitor stays off.'
        );
        return defaultRecruitmentSettingsShape();
    }
    return getSettings(tid);
}

const recruitmentSettingsHasTenantIdColumn = async () => {
    if (typeof recruitmentSettingsHasTenantIdColumnCache === 'boolean') {
        return recruitmentSettingsHasTenantIdColumnCache;
    }
    const rows = await prisma.$queryRawUnsafe(
        `SELECT 1
           FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE()
            AND TABLE_NAME = 'recruitment_settings'
            AND COLUMN_NAME = 'tenant_id'
          LIMIT 1`
    );
    recruitmentSettingsHasTenantIdColumnCache = Array.isArray(rows) && rows.length > 0;
    return recruitmentSettingsHasTenantIdColumnCache;
};

export const getSettings = async (tenantId = null) => {
    if (!await recruitmentSettingsHasTenantIdColumn()) {
        return defaultRecruitmentSettingsShape();
    }
    const tid = requireTenantId(tenantId);
    const rows = await prisma.$queryRawUnsafe(
        'SELECT * FROM recruitment_settings WHERE tenant_id = ? ORDER BY id DESC LIMIT 1',
        tid
    );
    const settings = rows?.[0] || null;

    if (!settings) {
        // Return default settings if none exist
        return {
            mail_monitor_enabled: false,
            imap_host: '',
            imap_port: 993,
            imap_user: '',
            imap_password: '',
            imap_tls: true
        };
    }

    // Decrypt password if it exists
    const decryptedPassword = settings.imap_password ? await decrypt(settings.imap_password) : '';

    return {
        ...settings,
        imap_password: decryptedPassword
    };
};

export const updateSettings = async (data, tenantId = null) => {
    const tid = requireTenantId(tenantId);
    if (!await recruitmentSettingsHasTenantIdColumn()) {
        const err = new Error('Recruitment settings are not tenant-scoped in current schema');
        err.code = 'TENANT_SCHEMA_REQUIRED';
        throw err;
    }
    // Frontend sends 'is_active' but we need to sync it with 'mail_monitor_enabled'
    // Use is_active as the source of truth for the monitor toggle
    const monitorEnabled = data.is_active !== undefined ? data.is_active : data.mail_monitor_enabled;

    const { imap_host, imap_port, imap_user, imap_password, imap_tls, max_emails_per_cycle, folder_config } = data;

    // Encrypt password if provided
    const encryptedPassword = imap_password ? await encrypt(imap_password) : undefined;

    // Check if settings exist
    const existingRows = await prisma.$queryRawUnsafe(
        'SELECT * FROM recruitment_settings WHERE tenant_id = ? ORDER BY id DESC LIMIT 1',
        tid
    );
    const existing = existingRows?.[0] || null;

    // Prepare update data - only include password if it was provided
    const updateData = {
        is_active: monitorEnabled,
        mail_monitor_enabled: monitorEnabled, // Keep both fields in sync
        imap_host,
        imap_port,
        imap_user,
        imap_tls,
        max_emails_per_cycle: max_emails_per_cycle || 20,
        folder_config: folder_config || [],
        updated_at: new Date()
    };

    // Only include password if it was provided
    if (encryptedPassword !== undefined) {
        updateData.imap_password = encryptedPassword;
    }

    let settings;
    if (existing) {
        const updateCols = Object.keys(updateData);
        await prisma.$executeRawUnsafe(
            `UPDATE recruitment_settings
                SET ${updateCols.map((c) => `\`${c}\` = ?`).join(', ')}
              WHERE id = ? AND tenant_id = ?`,
            ...updateCols.map((c) => updateData[c]),
            existing.id,
            tid
        );
        const rows = await prisma.$queryRawUnsafe(
            'SELECT * FROM recruitment_settings WHERE id = ? LIMIT 1',
            existing.id
        );
        settings = rows?.[0] || null;
    } else {
        const insertRow = {
            ...updateData,
            tenant_id: tid,
            imap_password: encryptedPassword || ''
        };
        const cols = Object.keys(insertRow);
        await prisma.$executeRawUnsafe(
            `INSERT INTO recruitment_settings (${cols.map((c) => `\`${c}\``).join(', ')})
             VALUES (${cols.map(() => '?').join(', ')})`,
            ...cols.map((c) => insertRow[c])
        );
        const rows = await prisma.$queryRawUnsafe(
            'SELECT * FROM recruitment_settings WHERE id = LAST_INSERT_ID() LIMIT 1'
        );
        settings = rows?.[0] || null;
    }

    // Start or stop monitor based on the enabled flag
    if (monitorEnabled) {
        console.log('[RecruitmentSettings] Mail monitor enabled, starting...');
        startRecruitmentMailMonitor();
    } else {
        console.log('[RecruitmentSettings] Mail monitor disabled, stopping...');
        stopRecruitmentMailMonitor();
    }

    // Return settings with decrypted password
    return {
        ...settings,
        imap_password: imap_password || ''
    };
};

export const testConnection = async (data) => {
    const { imap_host, imap_port, imap_user, imap_password, imap_tls } = data;

    const config = {
        imap: {
            user: imap_user,
            password: imap_password,
            host: imap_host,
            port: imap_port,
            tls: imap_tls,
            tlsOptions: { rejectUnauthorized: false },
            authTimeout: 10000
        }
    };

    try {
        const connection = await imaps.connect(config);
        await connection.end();
        return { success: true, message: 'Connection successful' };
    } catch (error) {
        throw new Error(`Connection failed: ${error.message}`);
    }
};
