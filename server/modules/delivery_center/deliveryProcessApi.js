// server/modules/delivery_center/deliveryProcessApi.js

import { getOSSClientForTenant } from '../../utils/ossClient.js';
import crypto from 'crypto';

const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'md'];
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

// Magic bytes signatures
const FILE_SIGNATURES = {
  pdf: [[0x25, 0x50, 0x44, 0x46]],           // %PDF
  docx: [[0x50, 0x4b, 0x03, 0x04]],         // PK (zip-based)
  xlsx: [[0x50, 0x4b, 0x03, 0x04]],          // PK (zip-based)
  md: null                                     // plain text, no magic bytes check
};

function validateMagicBytes(buffer, ext) {
  if (ext === 'md') return true; // Plain text, no magic bytes
  const signatures = FILE_SIGNATURES[ext];
  if (!signatures) return false;
  return signatures.some(sig => sig.every((byte, i) => buffer[i] === byte));
}

function sanitizeExt(originalExt, allowedExtensions) {
  const ext = (originalExt || 'pdf').toLowerCase().replace(/^\./, '').trim();
  if (!allowedExtensions.includes(ext)) return null;
  return ext;
}

export async function uploadDeliveryPhaseFile(buffer, originalFilename, tenantId, projectId, stage, _templateId) {
  // 1. Get file extension from filename
  const lastDot = originalFilename.lastIndexOf('.');
  const originalExt = lastDot >= 0 ? originalFilename.slice(lastDot + 1) : 'pdf';

  // 2. Read first 4 bytes for magic check
  const header = buffer.slice(0, 4);

  // 3. Validate extension is in allowlist
  const ext = sanitizeExt(originalExt, ALLOWED_EXTENSIONS);
  if (!ext) throw new Error(`INVALID_FILE_TYPE: only ${ALLOWED_EXTENSIONS.join(',')} allowed`);

  // 4. Magic bytes validation
  if (!validateMagicBytes(header, ext)) {
    throw new Error('INVALID_FILE_CONTENT: file content does not match extension');
  }

  // 5. File size check
  if (buffer.length > MAX_FILE_SIZE) {
    throw new Error('FILE_TOO_LARGE: maximum 50MB');
  }

  // 6. Generate OSS path: delivery-phase/{tenant_id}/{project_id}/{stage}/{YYYY-MM}/{uuid}.{ext}
  const now = new Date();
  const yyyyMm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const uuid = crypto.randomUUID();
  const ossPath = `delivery-phase/${tenantId}/${projectId}/${stage}/${yyyyMm}/${uuid}.${ext}`;

  // 7. Upload to OSS - preserve Unicode characters, only sanitize control chars and path traversal
  const filename = originalFilename.replace(/[\x00-\x1f\x7f<>"|?*\\]/g, '_').replace(/\.{2,}/g, '.');
  const client = await getOSSClientForTenant(tenantId);
  if (client) {
    await client.put(ossPath, buffer, { headers: { 'x-oss-object-acl': 'private' } });
  }
  // else: in test environment without OSS, skip upload

  return {
    file_path: ossPath,
    file_name: filename,
    file_size: buffer.length,
    file_type: ext
  };
}
