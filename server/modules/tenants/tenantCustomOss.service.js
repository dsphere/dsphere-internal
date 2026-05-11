/**
 * Tenant BYOK (custom) Aliyun OSS — stored in tenant_custom_oss_storage with v1 ciphertext (tenant AES key).
 */

import prisma from '../../utils/prisma.js';
import { encrypt, decrypt } from '../../encryption.js';

export const TENANT_CUSTOM_OSS_SETTING_KEYS = [
    'oss_region',
    'oss_endpoint',
    'oss_bucket',
    'oss_access_key_id',
    'oss_access_key_secret',
];

const SECRET_PLACEHOLDER = '******';

/**
 * Overlay custom OSS fields onto the settings object returned to the client.
 * @param {Record<string, string>} settings
 * @param {string} tenantId
 */
export async function mergeTenantCustomOssIntoSettings(settings, tenantId) {
    const row = await prisma.tenant_custom_oss_storage.findUnique({
        where: { tenant_id: tenantId },
    });
    if (!row) return;

    settings.oss_region = row.region;
    settings.oss_endpoint = row.endpoint ?? '';
    settings.oss_bucket = row.bucket;
    settings.oss_access_key_id = await decrypt(row.access_key_id_ciphertext, tenantId);
    settings.oss_access_key_secret = await decrypt(row.access_key_secret_ciphertext, tenantId);
}

/**
 * Persist custom OSS from a settings save payload. Skips when storage mode is platform (keeps BYOK row for switching back).
 * Removes merged keys from `payload` so they are not written to system_settings.
 * @param {string} tenantId
 * @param {Record<string, unknown>} payload — mutated: custom OSS keys stripped
 * @param {string} nextMode — normalized oss_storage_mode for this save
 */
export async function upsertTenantCustomOssFromSavePayload(tenantId, payload, nextMode) {
    const patch = {};
    for (const k of TENANT_CUSTOM_OSS_SETTING_KEYS) {
        if (Object.prototype.hasOwnProperty.call(payload, k)) {
            patch[k] = payload[k];
            delete payload[k];
        }
    }
    if (Object.keys(patch).length === 0) return;

    if (String(nextMode || 'custom').trim().toLowerCase() === 'platform') {
        return;
    }

    const existing = await prisma.tenant_custom_oss_storage.findUnique({
        where: { tenant_id: tenantId },
    });

    const region =
        patch.oss_region !== undefined
            ? String(patch.oss_region || '').trim() || 'oss-cn-hangzhou'
            : (existing?.region || 'oss-cn-hangzhou');

    const endpoint =
        patch.oss_endpoint !== undefined
            ? (String(patch.oss_endpoint || '').trim() === '' ? null : String(patch.oss_endpoint).trim())
            : (existing?.endpoint ?? null);

    const bucket =
        patch.oss_bucket !== undefined
            ? String(patch.oss_bucket || '').trim()
            : (existing?.bucket || '');

    if (!bucket) {
        if (existing) {
            await prisma.tenant_custom_oss_storage.delete({ where: { tenant_id: tenantId } });
        }
        return;
    }

    let akCipher = existing?.access_key_id_ciphertext;
    let skCipher = existing?.access_key_secret_ciphertext;

    if (patch.oss_access_key_id !== undefined) {
        const v = String(patch.oss_access_key_id || '').trim();
        if (v && v !== SECRET_PLACEHOLDER) {
            akCipher = await encrypt(v, tenantId);
        }
    }
    if (patch.oss_access_key_secret !== undefined) {
        const v = String(patch.oss_access_key_secret || '').trim();
        if (v && v !== SECRET_PLACEHOLDER) {
            skCipher = await encrypt(v, tenantId);
        }
    }

    if (!akCipher || !skCipher) {
        const err = new Error(
            'Custom OSS storage requires access key id and secret. Enter your Alibaba Cloud OSS keys or clear the bucket name.'
        );
        err.code = 'INVALID_CUSTOM_OSS';
        throw err;
    }

    await prisma.tenant_custom_oss_storage.upsert({
        where: { tenant_id: tenantId },
        create: {
            tenant_id: tenantId,
            region,
            endpoint,
            bucket,
            access_key_id_ciphertext: akCipher,
            access_key_secret_ciphertext: skCipher,
        },
        update: {
            region,
            endpoint,
            bucket,
            access_key_id_ciphertext: akCipher,
            access_key_secret_ciphertext: skCipher,
        },
    });
}
