/**
 * AI web chat: upload attachments to OSS or local uploads, persist metadata, build OpenAI multimodal content.
 */
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import pool from '../../db.js';
import { getOSSClientForTenant, uploadToOSS, signUrl } from '../../utils/ossClient.js';
import { STORAGE_QUOTA_EXCEEDED, throwIfStorageQuotaExceeded } from '../tenants/storageQuota.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_UPLOADS_ROOT = path.join(__dirname, '..', '..', '..', 'uploads');

const MAX_UPLOAD_BYTES = Math.min(
  Math.max(parseInt(String(process.env.AI_CHAT_UPLOAD_MAX_BYTES || ''), 10) || 15 * 1024 * 1024, 1024 * 1024),
  25 * 1024 * 1024
);

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'application/pdf',
]);

function sanitizeSessionId(raw) {
  const s = String(raw || '').trim();
  if (!s || s.length > 120) return null;
  return s;
}

function _safeFileSegment(name) {
  const base = String(name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return base || 'file';
}

/**
 * Multer/busboy often pass `filename` as UTF-8 bytes interpreted as Latin-1 (mojibake for CJK).
 * If the string already contains non-BMP or any char > 0xff, assume it was decoded correctly.
 */
export function decodeMultipartOriginalName(name) {
  if (name == null) return '';
  const s = String(name);
  if (!s) return s;
  for (let i = 0; i < s.length; i += 1) {
    if (s.charCodeAt(i) > 255) {
      return s;
    }
  }
  try {
    return Buffer.from(s, 'latin1').toString('utf8');
  } catch {
    return s;
  }
}

/**
 * @param {Buffer} buffer
 * @param {string} originalName
 * @param {string} mimeType
 * @param {number} userId
 * @param {string} sessionId
 */
export async function saveAiChatUpload(buffer, originalName, mimeType, userId, sessionId) {
  const sid = sanitizeSessionId(sessionId);
  if (!sid) throw Object.assign(new Error('Invalid sessionId'), { code: 'INVALID_ARGUMENT' });
  const uid = parseInt(String(userId), 10);
  if (!Number.isFinite(uid) || uid <= 0) throw Object.assign(new Error('Invalid userId'), { code: 'UNAUTHORIZED' });

  const decodedName = decodeMultipartOriginalName(originalName);

  const mt = String(mimeType || 'application/octet-stream').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MIME.has(mt)) {
    throw Object.assign(new Error(`File type not allowed: ${mt}`), { code: 'INVALID_ARGUMENT' });
  }
  if (!buffer || buffer.length === 0) throw Object.assign(new Error('Empty file'), { code: 'INVALID_ARGUMENT' });
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw Object.assign(new Error(`File too large (max ${MAX_UPLOAD_BYTES} bytes)`), { code: 'INVALID_ARGUMENT' });
  }

  const [[userRow]] = await pool.query('SELECT tenant_id FROM users WHERE id = ? LIMIT 1', [uid]);
  const tenantId = userRow?.tenant_id ? String(userRow.tenant_id) : null;
  try {
    await throwIfStorageQuotaExceeded(tenantId, buffer.length);
  } catch (e) {
    if (e?.code === STORAGE_QUOTA_EXCEEDED) throw e;
    throw Object.assign(new Error(e?.message || 'Quota check failed'), { code: 'UPLOAD_FAILED' });
  }

  const ext = path.extname(decodedName || '') || (mt === 'image/png' ? '.png' : mt === 'image/jpeg' ? '.jpg' : '');
  const unique = crypto.randomBytes(8).toString('hex');
  const safeSid = sid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  const folder = `ai-chat/${uid}/${safeSid}`;

  let ossKey;
  try {
    const client = await getOSSClientForTenant(tenantId);
    if (client) {
      const up = await uploadToOSS(buffer, `${unique}${ext}`, folder, tenantId);
      ossKey = up.path;
    } else {
      const rel = `${folder}/${unique}${ext}`;
      const abs = path.join(LOCAL_UPLOADS_ROOT, rel);
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, buffer);
      ossKey = rel.replace(/\\/g, '/');
    }
  } catch (e) {
    throw Object.assign(new Error(e.message || 'Upload failed'), { code: 'UPLOAD_FAILED' });
  }

  const [result] = await pool.query(
    `INSERT INTO ai_chat_attachments
     (tenant_id, user_id, session_id, chat_history_id, oss_object_key, original_file_name, mime_type, file_size)
     VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`,
    [tenantId, uid, sid, ossKey, String(decodedName || 'file').slice(0, 255), mt, buffer.length]
  );

  return {
    id: result.insertId,
    ossObjectKey: ossKey,
    mimeType: mt,
    originalFileName: String(decodedName || 'file').slice(0, 255),
    fileSize: buffer.length,
  };
}

/**
 * @param {number[]} ids
 * @param {number} userId
 * @param {string} sessionId
 */
export async function loadAttachmentsForChat(ids, userId, sessionId) {
  const sid = sanitizeSessionId(sessionId);
  const uid = parseInt(String(userId), 10);
  if (!sid || !Number.isFinite(uid) || uid <= 0) return [];
  const cleanIds = [...new Set((ids || []).map((n) => parseInt(String(n), 10)).filter((n) => Number.isFinite(n) && n > 0))];
  if (cleanIds.length === 0) return [];
  const ph = cleanIds.map(() => '?').join(',');
  const [[userRow]] = await pool.query('SELECT tenant_id FROM users WHERE id = ? LIMIT 1', [uid]);
  const rowTid = userRow?.tenant_id != null ? String(userRow.tenant_id) : null;
  const [rows] = await pool.query(
    `SELECT id, user_id, oss_object_key, original_file_name, mime_type, file_size
     FROM ai_chat_attachments
     WHERE id IN (${ph})
       AND user_id = ?
       AND session_id = ?
       AND chat_history_id IS NULL
       AND tenant_id <=> ?`,
    [...cleanIds, uid, sid, rowTid]
  );
  return rows || [];
}

export async function linkAttachmentsToMessage(attachmentIds, chatHistoryId, userId, sessionId) {
  const sid = sanitizeSessionId(sessionId);
  const uid = parseInt(String(userId), 10);
  const hid = parseInt(String(chatHistoryId), 10);
  if (!sid || !Number.isFinite(uid) || !Number.isFinite(hid) || hid <= 0) return;
  const cleanIds = [...new Set((attachmentIds || []).map((n) => parseInt(String(n), 10)).filter((n) => Number.isFinite(n) && n > 0))];
  if (cleanIds.length === 0) return;
  const ph = cleanIds.map(() => '?').join(',');
  const [[userRow]] = await pool.query('SELECT tenant_id FROM users WHERE id = ? LIMIT 1', [uid]);
  const rowTid = userRow?.tenant_id != null ? String(userRow.tenant_id) : null;
  await pool.query(
    `UPDATE ai_chat_attachments SET chat_history_id = ?
     WHERE id IN (${ph}) AND user_id = ? AND session_id = ? AND chat_history_id IS NULL
       AND tenant_id <=> ?`,
    [hid, ...cleanIds, uid, sid, rowTid]
  );
}

async function resolveTenantIdForUser(userId) {
  if (!userId) return null;
  const [[u]] = await pool.query('SELECT tenant_id FROM users WHERE id = ? LIMIT 1', [userId]);
  return u?.tenant_id ? String(u.tenant_id) : null;
}

async function readObjectBytes(ossKey, userId) {
  const tenantId = await resolveTenantIdForUser(userId);
  const client = await getOSSClientForTenant(tenantId);
  if (client) {
    const r = await client.get(ossKey);
    return Buffer.isBuffer(r.content) ? r.content : Buffer.from(r.content || '');
  }
  const abs = path.join(LOCAL_UPLOADS_ROOT, ossKey);
  return fs.readFile(abs);
}

/**
 * Public URL for OpenAI vision (signed OSS). Null if must use base64.
 */
export async function getImageUrlForModel(row) {
  const tenantId = await resolveTenantIdForUser(row.user_id);
  const signed = await signUrl(row.oss_object_key, row.original_file_name, 604800, tenantId);
  if (signed) {
    return signed.startsWith('http://') ? signed.replace('http://', 'https://') : signed;
  }
  const buf = await readObjectBytes(row.oss_object_key, row.user_id);
  const b64 = buf.toString('base64');
  const mime = row.mime_type || 'image/png';
  return `data:${mime};base64,${b64}`;
}

/**
 * @param {string} text
 * @param {number[]} attachmentIds
 * @param {number} userId
 * @param {string} sessionId
 * @returns {Promise<string|Array<{type:string, text?:string, image_url?:object}>>}
 */
export async function buildUserContentForModel(text, attachmentIds, userId, sessionId) {
  const rows = await loadAttachmentsForChat(attachmentIds, userId, sessionId);
  if (rows.length === 0) return String(text || '').trim();

  const textParts = [];
  let base = String(text || '').trim();
  const imageParts = [];

  // Phase 3: Explicit attachment ingestion capabilities with clear truncation visibility
  const TEXT_CONTENT_LIMIT = 12000;
  
  for (const row of rows) {
    const mt = String(row.mime_type || '').toLowerCase();
    if (mt.startsWith('image/')) {
      const url = await getImageUrlForModel(row);
      imageParts.push({ type: 'image_url', image_url: { url } });
    } else if (mt.startsWith('text/') || mt === 'application/json') {
      try {
        const buf = await readObjectBytes(row.oss_object_key, row.user_id);
        const fullText = buf.toString('utf8');
        const isTruncated = fullText.length > TEXT_CONTENT_LIMIT;
        const slice = fullText.slice(0, TEXT_CONTENT_LIMIT);
        
        // Phase 3: Make truncation visible to users
        if (isTruncated) {
          textParts.push(`--- ${row.original_file_name} (first ${TEXT_CONTENT_LIMIT} chars of ${fullText.length} total, truncated) ---\n${slice}\n[... content truncated ...]`);
        } else {
          textParts.push(`--- ${row.original_file_name} ---\n${slice}`);
        }
      } catch {
        textParts.push(`--- ${row.original_file_name} (could not read text content) ---`);
      }
    } else if (mt === 'application/pdf') {
      // Phase 3: Explicit messaging for PDF limitations
      textParts.push(`(Attached PDF: ${row.original_file_name} - Note: PDF content extraction is not yet supported. Please paste the relevant text directly if you need me to analyze it.)`);
    } else {
      // Phase 3: Clear messaging for unsupported formats
      textParts.push(`(Attached file: ${row.original_file_name}, type: ${mt} - Note: This file type cannot be read. Supported types: images, text files, JSON.)`);
    }
  }

  const mergedText = [base, ...textParts].filter(Boolean).join('\n\n');
  if (imageParts.length === 0) return mergedText;
  return [{ type: 'text', text: mergedText || '(See images.)' }, ...imageParts];
}

export function flattenContentForStorage(content) {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return String(content);
  return content
    .map((p) => {
      if (p?.type === 'text' && p.text) return p.text;
      if (p?.type === 'image_url') return '[image]';
      return '';
    })
    .filter(Boolean)
    .join('\n');
}
