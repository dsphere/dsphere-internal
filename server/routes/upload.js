import express from 'express';
import multer from 'multer';
import dotenv from 'dotenv';
import pool from '../db.js';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { extractPDFText } from '../utils/pdfExtractor.js';
import { createAsyncJob, getAsyncJob, runAsyncJob } from '../utils/asyncJobStore.js';
import { reportErrorToSystemLog } from '../utils/reportErrorToSystemLog.js';
import { requireAuthenticatedActor } from '../middleware/pageAccess.js';
import {
    STORAGE_QUOTA_EXCEEDED,
    throwIfStorageQuotaExceeded,
} from '../modules/tenants/storageQuota.service.js';
import { getOSSClientForTenant } from '../modules/tenants/tenantPrimaryOss.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');
// import { parseInvoice } from '../services/invoiceParser.js'; // Disabled for now

dotenv.config();

const router = express.Router();
router.use(requireAuthenticatedActor);
const getTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500MB
const OSS_PUT_RETRY_MAX = 3;
const OSS_RETRY_BASE_DELAY_MS = 700;
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_SIZE }
});
const textExtractableExt = new Set(['.pdf', '.docx', '.txt', '.md', '.markdown']);

const sanitizePathSegment = (segment) => {
    const safe = String(segment || '')
        .trim()
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/_{2,}/g, '_');
    return safe || 'file';
};

const normalizeStoragePath = (inputPath) => {
    if (!inputPath) return '';
    const parts = String(inputPath)
        .replace(/\\/g, '/')
        .split('/')
        .map((part) => part.trim())
        .filter((part) => part && part !== '.' && part !== '..')
        .map(sanitizePathSegment);
    return parts.join('/');
};

const extractTextFromBuffer = async (buffer, ext) => {
    if (!buffer || !ext) return '';
    if (ext === '.pdf') return (await extractPDFText(buffer)).trim();
    if (ext === '.docx') {
        try {
            const mammothModule = await import('mammoth');
            const mammoth = mammothModule.default || mammothModule;
            const result = await mammoth.extractRawText({ buffer });
            return (result.value || '').trim();
        } catch (e) {
            reportErrorToSystemLog(e, null, { path: '[upload]', stage: 'extractTextFromBuffer' });
            console.error('DOCX text extraction failed:', e);
            return '';
        }
    }
    if (ext === '.txt' || ext === '.md' || ext === '.markdown') {
        return buffer.toString('utf-8').trim();
    }
    return '';
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isTransientOssError = (error) => {
    if (!error) return false;
    const message = String(error?.message || '').toLowerCase();
    const code = String(error?.code || '').toUpperCase();
    const status = Number(error?.status ?? NaN);
    if (status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504) return true;
    if (status === -1) return true;
    if (code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT' || code === 'EPIPE' || code === 'ENETUNREACH') return true;
    return (
        message.includes('econnreset')
        || message.includes('socket hang up')
        || message.includes('socket timeout')
        || message.includes('read econnreset')
        || message.includes('timed out')
    );
};

const putObjectWithRetry = async (client, filename, file) => {
    let lastError = null;
    for (let attempt = 1; attempt <= OSS_PUT_RETRY_MAX; attempt += 1) {
        try {
            await client.put(filename, file.buffer, {
                mime: file.mimetype,
                headers: {
                    'Content-Type': file.mimetype,
                    'x-oss-object-acl': 'private'
                }
            });
            if (attempt > 1) {
                console.log(`[Upload] OSS put succeeded after retry #${attempt - 1}: ${filename}`);
            }
            return;
        } catch (error) {
            lastError = error;
            const transient = isTransientOssError(error);
            if (!transient || attempt >= OSS_PUT_RETRY_MAX) break;
            const waitMs = OSS_RETRY_BASE_DELAY_MS * (2 ** (attempt - 1));
            console.warn(`[Upload] OSS put transient failure (attempt ${attempt}/${OSS_PUT_RETRY_MAX}) for ${filename}: ${error?.message || error}. Retrying in ${waitMs}ms...`);
            await sleep(waitMs);
        }
    }
    throw lastError;
};

router.post('/', (req, res, next) => {
    upload.single('file')(req, res, (err) => {
        if (err instanceof multer.MulterError) {
            if (err.code === 'LIMIT_FILE_SIZE') {
                return res.status(413).json({ error: `File too large. Maximum size is ${MAX_FILE_SIZE / (1024 * 1024)}MB` });
            }
            return res.status(400).json({ error: `Upload error: ${err.message}` });
        }
        if (err) return res.status(500).json({ error: 'Upload failed', details: err.message });
        next();
    });
}, async (req, res) => {
    try {
        const file = req.file;
        if (!file) return res.status(400).json({ error: 'No file uploaded' });

        console.log('[Upload] File received:', file.originalname);
        console.log('[Upload] Folder:', req.body.folder);

        // Calculate MD5
        const md5Hash = crypto.createHash('md5').update(file.buffer).digest('hex');

        const storagePathInput = String(req.body.storagePath || '').trim();
        const normalizedStoragePath = normalizeStoragePath(storagePathInput);
        const tenantId = getTenantId(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context is required' });
        }

        try {
            await throwIfStorageQuotaExceeded(tenantId, file.buffer.length);
        } catch (e) {
            if (e?.code === STORAGE_QUOTA_EXCEEDED) {
                return res.status(403).json({
                    error: e.message || 'Storage quota exceeded',
                    code: STORAGE_QUOTA_EXCEEDED,
                });
            }
            throw e;
        }

        let folder = req.body.folder || 'uploads';
        folder = sanitizePathSegment(folder);

        const fileExt = path.extname(file.originalname) || '';
        let name = path.basename(file.originalname, fileExt).replace(/[^a-zA-Z0-9-_]/g, '');
        // Fallback to 'file' if name is empty after sanitization
        if (!name || name.trim() === '') {
            name = 'file';
        }
        const generatedFilename = `${tenantId}/${folder}/${Date.now()}-${name}${fileExt}`;
        let filename = normalizedStoragePath || generatedFilename;
        if (!path.extname(filename)) {
            filename = `${filename}${fileExt}`;
        }
        if (!filename.startsWith(`${tenantId}/`)) {
            return res.status(403).json({ error: 'storagePath must stay within tenant scope' });
        }

        const client = await getOSSClientForTenant(tenantId);

        let url, filePath, ossUrl;

        if (client) {
            // --- OSS Upload ---
            console.log(`[Upload] Uploading to OSS: ${filename}`);
            await putObjectWithRetry(client, filename, file);

            const signedUrl = client.signatureUrl(filename, {
                expires: 604800,
                method: 'GET',
                response: { 'content-disposition': 'inline' }
            });
            url = signedUrl.startsWith('http://') ? signedUrl.replace('http://', 'https://') : signedUrl;
            filePath = filename;
            const bucket = client.options.bucket;
            const region = client.options.region;
            ossUrl = `https://${bucket}.${region}.aliyuncs.com/${filename}`;
        } else {
            // --- Local Storage Fallback ---
            console.log(`[Upload] OSS not configured, using local storage: ${filename}`);
            const localDir = path.join(LOCAL_UPLOADS_DIR, path.dirname(filename));
            if (!fs.existsSync(localDir)) {
                fs.mkdirSync(localDir, { recursive: true });
            }
            const localPath = path.join(LOCAL_UPLOADS_DIR, filename);
            fs.writeFileSync(localPath, file.buffer);

            filePath = filename;
            url = `/uploads/${filename}`;
            ossUrl = url;
            console.log(`[Upload] Saved locally: ${localPath}`);
        }

        let parsedData = {};
        let extractionJob = null;

        // Auto-parsing logic for invoices - DISABLED FOR NOW
        const extractedExt = fileExt.toLowerCase();
        const shouldExtractAsync = req.query.extractTextAsync === 'true' && textExtractableExt.has(extractedExt);
        if (shouldExtractAsync) {
            extractionJob = createAsyncJob('upload_text_extraction', {
                fileName: file.originalname,
                filePath
            }, {
                traceId: req.requestId || null
            });
            setTimeout(async () => {
                await runAsyncJob(extractionJob.id, async ({ setProgress }) => {
                    setProgress(25);
                    const extractedText = await extractTextFromBuffer(file.buffer, extractedExt);
                    setProgress(95);
                    return {
                        textLength: extractedText.length,
                        preview: extractedText.slice(0, 2000)
                    };
                });
            }, 0);
        }

        // Files are stored in OSS, parsing logic will be adjusted later
        // if (req.query.parseInvoice === 'true' && file.mimetype === 'application/pdf') {
        //     // Pass the permanent URL to the parser so it can be included in the result
        //     parsedData = await parseInvoice(file.buffer, file.originalname, url);
        // }

        // If this is for a ticket attachment, save to database
        const ticketId = req.body.ticketId;
        const userId = req.headers['x-user-id'];

        let attachmentId = null;
        if (ticketId) {
            const [ticketRows] = await pool.query(
                `SELECT id FROM tickets WHERE id = ? AND tenant_id = ? LIMIT 1`,
                [ticketId, tenantId]
            );
            if (!Array.isArray(ticketRows) || ticketRows.length === 0) {
                return res.status(404).json({ error: 'Ticket not found' });
            }
            const [result] = await pool.query(
                `INSERT INTO ticket_attachments 
                (ticket_id, file_name, file_path, file_size, file_type, uploaded_by) 
                VALUES (?, ?, ?, ?, ?, ?)`,
                [ticketId, file.originalname, filePath, file.size, file.mimetype, userId]
            );
            attachmentId = result.insertId;
        }

        res.json({
            url: url,
            filePath: filePath,
            ossUrl: ossUrl,  // Permanent OSS URL for database storage
            fileName: file.originalname,
            fileSize: file.size,
            fileType: file.mimetype,
            md5: md5Hash,
            id: attachmentId || `temp-${Date.now()}`,
            parsed: parsedData,
            extractionJobId: extractionJob?.id || null
        });

        console.log('[Upload] Returned filePath:', filePath);
        console.log('[Upload] Returned URL:', url);
        console.log('[Upload] Returned ossUrl:', ossUrl);
    } catch (err) {
        reportErrorToSystemLog(err, req);
        console.error("Upload Error:", err);
        res.status(500).json({ error: 'Upload failed', details: err.message });
    }
});

router.get('/jobs/:jobId', async (req, res) => {
    try {
        const job = getAsyncJob(req.params.jobId);
        if (!job) return res.status(404).json({ error: 'Job not found' });
        res.json(job);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('Failed to fetch upload async job status:', error);
        res.status(500).json({ error: 'Failed to fetch async job status' });
    }
});

console.log('[Upload Route] Module loaded with debug logging enabled');

export default router;
