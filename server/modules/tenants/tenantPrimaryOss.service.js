/**
 * Primary Aliyun OSS client for a tenant: platform catalog bucket vs custom BYOK row.
 * Custom credentials live in tenant_custom_oss_storage (tenant AES key); mode in tenant_oss_settings.
 */

import OSS from 'ali-oss';
import pool from '../../db.js';
import prisma from '../../utils/prisma.js';
import { decrypt } from '../../encryption.js';

const OSS_CLIENT_OPTIONS = {
    secure: true,
    timeout: '120s',
    retryMax: 2,
};

/**
 * @param {string|null|undefined} tenantId
 * @returns {Promise<import('ali-oss')|null>}
 */
export async function getOSSClientForTenant(tenantId) {
    const tid = tenantId != null && String(tenantId).trim() !== '' ? String(tenantId).trim() : null;
    if (!tid) return null;

    const o = await prisma.tenant_oss_settings.findUnique({
        where: { tenant_id: tid },
        select: { oss_storage_mode: true, oss_platform_bucket_id: true },
    });
    const settings = {
        oss_storage_mode: o?.oss_storage_mode,
        oss_platform_bucket_id: o?.oss_platform_bucket_id,
    };

    const mode = String(settings.oss_storage_mode || 'custom').trim().toLowerCase();

    if (mode === 'platform') {
        const rawId = settings.oss_platform_bucket_id;
        const bucketId = rawId != null && String(rawId).trim() !== '' ? Number(String(rawId).trim()) : NaN;
        if (!Number.isFinite(bucketId) || bucketId <= 0) return null;

        const [brows] = await pool.execute(
            `SELECT id, region, endpoint, bucket, access_key_id_ciphertext, access_key_secret_ciphertext
             FROM platform_oss_buckets
             WHERE id = ? AND is_enabled = 1
             LIMIT 1`,
            [bucketId]
        );
        const b = brows[0];
        if (!b) return null;

        const accessKeyId = await decrypt(b.access_key_id_ciphertext, null);
        const accessKeySecret = await decrypt(b.access_key_secret_ciphertext, null);
        if (!accessKeyId || !accessKeySecret || !b.bucket) return null;

        const config = {
            region: b.region || 'oss-cn-hangzhou',
            accessKeyId,
            accessKeySecret,
            bucket: b.bucket,
            ...OSS_CLIENT_OPTIONS,
        };
        if (b.endpoint && String(b.endpoint).trim()) {
            config.endpoint = String(b.endpoint).trim();
        }
        return new OSS(config);
    }

    const [crows] = await pool.execute(
        `SELECT region, endpoint, bucket, access_key_id_ciphertext, access_key_secret_ciphertext
         FROM tenant_custom_oss_storage
         WHERE tenant_id = ?
         LIMIT 1`,
        [tid]
    );
    const c = crows[0];
    if (!c) return null;

    const accessKeyId = await decrypt(c.access_key_id_ciphertext, tid);
    const accessKeySecret = await decrypt(c.access_key_secret_ciphertext, tid);
    const bucket = c.bucket;
    if (!bucket || !accessKeyId || !accessKeySecret) return null;

    const config = {
        region: c.region || 'oss-cn-hangzhou',
        accessKeyId,
        accessKeySecret,
        bucket,
        ...OSS_CLIENT_OPTIONS,
    };
    if (c.endpoint && String(c.endpoint).trim()) {
        config.endpoint = String(c.endpoint).trim();
    }
    return new OSS(config);
}

/**
 * Whether subscription storage quota applies (platform-managed OSS only).
 * @param {string|null|undefined} tenantId
 * @returns {Promise<boolean>}
 */
export async function tenantUsesPlatformOssForPrimaryStorage(tenantId) {
    const tid = tenantId != null && String(tenantId).trim() !== '' ? String(tenantId).trim() : null;
    if (!tid) return false;

    const o = await prisma.tenant_oss_settings.findUnique({
        where: { tenant_id: tid },
        select: { oss_storage_mode: true, oss_platform_bucket_id: true },
    });
    const settings = {
        oss_storage_mode: o?.oss_storage_mode,
        oss_platform_bucket_id: o?.oss_platform_bucket_id,
    };
    if (String(settings.oss_storage_mode || '').trim().toLowerCase() !== 'platform') return false;
    const rawId = settings.oss_platform_bucket_id;
    const bucketId = rawId != null && String(rawId).trim() !== '' ? Number(String(rawId).trim()) : NaN;
    if (!Number.isFinite(bucketId) || bucketId <= 0) return false;

    const [brows] = await pool.execute(
        'SELECT id FROM platform_oss_buckets WHERE id = ? AND is_enabled = 1 LIMIT 1',
        [bucketId]
    );
    return Boolean(brows[0]);
}
