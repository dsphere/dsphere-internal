import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getOSSClientForTenant, signUrl } from '../utils/ossClient.js';
import { reportErrorToSystemLog } from '../utils/reportErrorToSystemLog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');

const MIME_TYPES = {
    'pdf': 'application/pdf',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'gif': 'image/gif',
    'webp': 'image/webp',
    'txt': 'text/plain',
    'webm': 'audio/webm',
    'mp3': 'audio/mpeg',
    'wav': 'audio/wav',
    'ogg': 'audio/ogg',
    'm4a': 'audio/mp4',
    'mp4': 'video/mp4',
    'doc': 'application/msword',
    'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'xls': 'application/vnd.ms-excel',
    'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'zip': 'application/zip',
    'rar': 'application/x-rar-compressed'
};

const router = express.Router();

/** Default TTL for OSS signed URL (private bucket read). Override with OSS_SIGNED_URL_EXPIRES_SECONDS. */
const SIGNED_URL_EXPIRES_SECONDS = Math.min(
    Math.max(Number(process.env.OSS_SIGNED_URL_EXPIRES_SECONDS) || 3600, 60),
    604800
);

// Backward-compatible shared asset folders created before tenant-prefixed keys.
// Keep this list narrow to avoid cross-tenant private file exposure.
const LEGACY_SHARED_PREFIXES = [
    'avatars/',
    'product-logos/',
    'logos/',
    'activity-images/',
    'browser-workflow-screenshots/',
    'project-documents/',
    // CRM marketing library uploads (see customerMarketingDoc.service.js); proxy still requires auth + tenant middleware.
    'customer-marketing-docs/',
    'hr-asset-certificates/',
    'hr-asset-purchase-contracts/',
    'hr-asset-reports/',
    'prd_documents/',
    // Web CLI relay artifacts (code agent responses, etc.); requires auth.
    'web-cli-relay-artifacts/'
];

/**
 * @param {unknown} raw
 * @returns {string|null}
 */
function normalizeOssFileKey(raw) {
    const s = String(raw ?? '').trim();
    if (!s || s.length > 4096) return null;
    if (s.includes('..')) return null;
    return s.replace(/^\/+/, '');
}

// Proxy route for private OSS: default redirect to temporary signed URL; optional stream-through for fetch clients.
// Usage: GET /api/oss/proxy?key=folder/filename.ext[&name=display.ext][&stream=1]
router.get('/proxy', async (req, res) => {
    try {
        const fileKey = normalizeOssFileKey(req.query.key);
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;

        if (!fileKey) {
            return res.status(400).json({ error: 'Missing or invalid file key' });
        }
        // Check tenant scope: direct tenant-id prefix or delivery-phase/{tenantId}/... pattern
        const inTenantScope = tenantId
            ? fileKey.startsWith(`${tenantId}/`) || fileKey.startsWith(`delivery-phase/${tenantId}/`)
            : false;
        const inLegacySharedScope = LEGACY_SHARED_PREFIXES.some((prefix) => fileKey.startsWith(prefix));
        if (!inTenantScope && !inLegacySharedScope) {
            if (!tenantId) {
                return res.status(403).json({ error: 'Tenant context is required' });
            }
            return res.status(403).json({ error: 'Access denied' });
        }

        const forceStream =
            req.query.stream === '1' ||
            req.query.stream === 'true' ||
            String(req.query.mode || '').toLowerCase() === 'stream';
        const forceDownload =
            req.query.download === '1' || req.query.download === 'true';
        const displayName = req.query.name ? String(req.query.name) : fileKey.split('/').pop();

        const ext = fileKey.split('.').pop().toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const fileName = encodeURIComponent(fileKey.split('/').pop());

        const jsonMode =
            req.query.json === '1' || req.query.json === 'true';

        const disposition = forceDownload ? 'attachment' : 'inline';

        const client = await getOSSClientForTenant(tenantId);
        if (client && !forceStream) {
            const signed = await signUrl(fileKey, displayName, SIGNED_URL_EXPIRES_SECONDS, tenantId, disposition);
            if (signed) {
                const url = signed.startsWith('http://') ? signed.replace('http://', 'https://') : signed;
                if (jsonMode) {
                    return res.json({ url });
                }
                return res.redirect(302, url);
            }
            // If jsonMode is requested but no signed URL, return error (can't stream for external preview)
            if (jsonMode) {
                return res.status(500).json({ error: 'Failed to generate signed URL' });
            }
        }

        if (client) {
            const result = await client.getStream(fileKey);
            res.setHeader('Content-Type', contentType);
            res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}"`);
            result.stream.pipe(res);
            return;
        }

        // Local storage fallback
        const localPath = path.join(LOCAL_UPLOADS_DIR, fileKey);
        if (!fs.existsSync(localPath)) {
            return res.status(404).json({ error: 'File not found' });
        }
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', `${disposition}; filename="${fileName}"`);
        fs.createReadStream(localPath).pipe(res);

    } catch (error) {
        
        console.warn('[OSS Proxy] Error:', error);

        if (error.code === 'NoSuchKey') {
            return res.status(404).json({ error: 'File not found' });
        }
        reportErrorToSystemLog(error, req);
        res.status(500).json({ error: 'Failed to access file' });
    }
});

export default router;
