import OSS from 'ali-oss';
import dotenv from 'dotenv';
import pool from '../db.js';
import prisma from '../utils/prisma.js';
import { decrypt } from '../encryption.js';
import { getOSSClientForTenant } from '../modules/tenants/tenantPrimaryOss.service.js';

dotenv.config();

export { getOSSClientForTenant };

/**
 * @deprecated Pass tenantId — use getOSSClientForTenant(tenantId)
 */
export const getOSSClient = async (tenantId) => getOSSClientForTenant(tenantId);

/**
 * Get Temp OSS client instance for temporary file storage
 * Uses temp_oss_* settings with encryption support (tenant-scoped rows).
 */
export const getTempOSSClient = async (tenantId = null) => {
    try {
        let tid = tenantId != null && String(tenantId).trim() !== '' ? String(tenantId).trim() : null;
        if (!tid) {
            const [trows] = await pool.query(
                'SELECT `tenant_id` FROM `tenant_oss_settings` WHERE `tenant_id` IS NOT NULL LIMIT 1'
            );
            tid = trows[0]?.tenant_id ? String(trows[0].tenant_id) : null;
        }
        if (!tid) return null;

        const row = await prisma.tenant_oss_settings.findUnique({
            where: { tenant_id: tid },
        });
        if (!row) {
            return null;
        }
        const settings = {
            temp_oss_access_key_id: row.temp_oss_access_key_id
                ? await decrypt(row.temp_oss_access_key_id, tid)
                : '',
            temp_oss_access_key_secret: row.temp_oss_access_key_secret
                ? await decrypt(row.temp_oss_access_key_secret, tid)
                : '',
            temp_oss_bucket: row.temp_oss_bucket,
            temp_oss_region: row.temp_oss_region,
            temp_oss_endpoint: row.temp_oss_endpoint,
        };

        if (!settings.temp_oss_access_key_id ||
            !settings.temp_oss_access_key_secret ||
            !settings.temp_oss_bucket) {
            return null;
        }

        const config = {
            accessKeyId: settings.temp_oss_access_key_id,
            accessKeySecret: settings.temp_oss_access_key_secret,
            bucket: settings.temp_oss_bucket,
            region: settings.temp_oss_region || 'oss-cn-hangzhou',
            secure: true
        };

        if (settings.temp_oss_endpoint) {
            config.endpoint = settings.temp_oss_endpoint;
        }

        return new OSS(config);
    } catch (error) {
        console.error("Failed to fetch Temp OSS settings from DB", error.message);
        return null;
    }
};

/**
 * Check bucket ACL for debugging
 */
export const checkBucketACL = async (tenantId) => {
    try {
        const client = await getOSSClientForTenant(tenantId);

        if (!client) {
            console.log('[OSS Debug] OSS client not configured');
            return null;
        }

        console.log('[OSS Debug] OSS Client Configuration:', {
            region: client.options.region,
            bucket: client.options.bucket,
            secure: client.options.secure
        });

        try {
            console.log('[OSS Debug] Checking bucket info...');
            const bucketInfo = await client.getBucketInfo();
            console.log('[OSS Debug] Bucket Info:', JSON.stringify(bucketInfo, null, 2));
        } catch (infoError) {
            console.error('[OSS Debug] Error getting bucket info:', {
                code: infoError.code,
                message: infoError.message,
                status: infoError.status
            });
        }

        console.log('[OSS Debug] Checking bucket ACL...');
        const result = await client.getBucketACL();
        console.log('[OSS Debug] Raw ACL result:', JSON.stringify(result, null, 2));

        if (result) {
            console.log('[OSS Debug] Bucket ACL:', result.acl || 'N/A');
            console.log('[OSS Debug] Bucket Owner:', result.owner || 'N/A');
            console.log('[OSS Debug] Access Control List:', result.accessControlList || 'N/A');
        }

        return result;
    } catch (error) {
        console.error('[OSS Debug] Error checking bucket ACL:', error.message);
        return null;
    }
};

/**
 * Upload buffer to OSS
 * @param {Buffer} buffer
 * @param {string} filename
 * @param {string} folder
 * @param {string} tenantId
 */
export const uploadToOSS = async (buffer, filename, folder = 'email-attachments', tenantId = null) => {
    const client = await getOSSClientForTenant(tenantId);

    if (!client) {
        // In test environments without OSS configured, return a fake path
        // This allows integration tests to proceed without actual OSS
        if (process.env.NODE_ENV === 'test') {
            const sanitizedFolder = folder.replace(/[^a-zA-Z0-9-_/]/g, '');
            const ext = filename.substring(filename.lastIndexOf('.'));
            const name = filename.substring(0, filename.lastIndexOf('.')).replace(/[^a-zA-Z0-9-_]/g, '');
            const fakePath = `${sanitizedFolder}/${Date.now()}-${name}${ext}`;
            return {
                url: `https://fake-oss.test/${fakePath}`,
                path: fakePath
            };
        }
        throw new Error('OSS client not configured. Please configure Aliyun OSS in Settings (Storage).');
    }

    const sanitizedFolder = folder.replace(/[^a-zA-Z0-9-_/]/g, '');
    const ext = filename.substring(filename.lastIndexOf('.'));
    const name = filename.substring(0, filename.lastIndexOf('.')).replace(/[^a-zA-Z0-9-_]/g, '');

    const ossPath = `${sanitizedFolder}/${Date.now()}-${name}${ext}`;

    try {
        console.log(`Uploading to OSS: ${ossPath}`);

        const options = {
            headers: {
                'x-oss-object-acl': 'private'
            }
        };

        const result = await client.put(ossPath, buffer, options);

        let url = result.url;
        if (url && url.startsWith('http://')) {
            url = url.replace('http://', 'https://');
        }

        console.log(`Successfully uploaded to OSS: ${url}`);
        return {
            url,
            path: ossPath
        };
    } catch (error) {
        console.error('Error uploading to OSS:', error);
        throw new Error(`Failed to upload to OSS: ${error.message}`);
    }
};

export const uploadToTempOSS = async (buffer, filename, tenantId = null) => {
    const client = await getTempOSSClient(tenantId);

    if (!client) {
        throw new Error('Temp OSS not configured. Please configure Temp OSS settings in Expense Settings.');
    }

    const timestamp = Date.now();
    const key = `invoices/${timestamp}_${filename}`;

    try {
        console.log(`[TempOSS] Uploading file: ${key}`);

        const options = {
            headers: {
                'x-oss-object-acl': 'public-read'
            }
        };

        const result = await client.put(key, buffer, options);

        let url = result.url;
        if (url && url.startsWith('http://')) {
            url = url.replace('http://', 'https://');
        }

        console.log(`[TempOSS] Upload successful: ${url}`);

        return {
            url,
            key,
            name: result.name
        };
    } catch (error) {
        console.error('[TempOSS] Upload failed:', error);
        throw new Error(`Failed to upload file to Temp OSS: ${error.message}`);
    }
};

export const deleteFromTempOSS = async (key, tenantId = null) => {
    try {
        const client = await getTempOSSClient(tenantId);

        if (!client) {
            console.warn('[TempOSS] Client not configured, skipping delete');
            return;
        }

        console.log(`[TempOSS] Deleting file: ${key}`);

        await client.delete(key);

        console.log(`[TempOSS] Delete successful: ${key}`);
    } catch (error) {
        console.error('[TempOSS] Delete failed:', error);
    }
};

export const isTempOSSConfigured = async (tenantId = null) => {
    const client = await getTempOSSClient(tenantId);
    return client !== null;
};

/**
 * @param {string} path
 * @param {string|null} filename
 * @param {number} expires
 * @param {string|null} tenantId
 * @param {'inline'|'attachment'} disposition - Content-Disposition type; use 'attachment' to force download
 */
export const signUrl = async (path, filename = null, expires = 3600, tenantId = null, disposition = 'inline') => {
    try {
        const client = await getOSSClientForTenant(tenantId);
        if (!client) return null;

        const options = {
            expires: expires
        };

        const disp = disposition === 'attachment' ? 'attachment' : 'inline';
        if (filename || path) {
            const name = filename || path.split('/').pop();
            const encodedName = encodeURIComponent(name);
            // RFC 5987: filename* for non-ASCII, fallback filename for ASCII-only
            options.response = {
                'content-disposition': `${disp}; filename="${encodedName}"; filename*=utf-8''${encodedName}`
            };
        } else {
            options.response = {
                'content-disposition': disp
            };
        }

        return client.signatureUrl(path, options);
    } catch (error) {
        console.error('Error signing OSS URL:', error.message);
        return null;
    }
};
