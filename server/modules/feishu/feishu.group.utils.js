import path from 'path';
import { fileURLToPath } from 'url';
import { IMAGE_CONTENT_TYPE_TO_EXT } from './feishu.group.constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** 工单附件本地目录（无 OSS 时） */
export const LOCAL_UPLOADS_DIR = path.join(__dirname, '..', '..', '..', 'uploads');

export function sanitizePathSegment(segment) {
  const safe = String(segment || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_');
  return safe || 'file';
}

export function normalizeContentType(contentType) {
  return String(contentType || '').split(';')[0].trim().toLowerCase();
}

export function inferImageExt(contentType) {
  const normalized = normalizeContentType(contentType);
  return IMAGE_CONTENT_TYPE_TO_EXT[normalized] || null;
}

/** 按 UTF-8 字节长度截断字符串，保证结果不超过 maxBytes；截断时避免在多字节字符中间切断（去掉末尾可能产生的） */
export function truncateByUtf8Bytes(str, maxBytes, suffix = '') {
  if (!str || typeof str !== 'string') return '';
  const suffixBytes = Buffer.byteLength(suffix, 'utf8');
  if (suffixBytes >= maxBytes) return suffix.slice(0, 1);
  const maxContent = maxBytes - suffixBytes;
  const buf = Buffer.from(str, 'utf8');
  if (buf.length <= maxContent) return str;
  let truncated = buf.slice(0, maxContent).toString('utf8');
  truncated = truncated.replace(/\uFFFD+$/, '');
  return truncated + suffix;
}

/** 按东八区（中国时间）格式化时间，用于跟进/进度等展示 */
export function formatChinaTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
}

/** 判断是否为单聊（p2p / private），仅依赖 chat_type 字段 */
export function isP2PChat(event) {
  const msg = event?.message;
  const chatType = String(msg?.chat_type ?? event?.chat_type ?? '').trim().toLowerCase();
  return chatType === 'p2p' || chatType === 'private';
}
