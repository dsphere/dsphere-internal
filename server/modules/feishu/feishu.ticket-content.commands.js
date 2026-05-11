/**
 * 飞书群：工单内容 / 跟进记录 / 所有跟进记录 — 固定指令解析与文本组装
 * 见 document-prd/modules/tickets/architecture.md、prd.md
 */

import { htmlToMarkdown } from './feishu.client.js';
import prisma from '../../utils/prisma.js';
import { denormalizeStatus } from '../../utils/enumNormalizer.js';

/** 单条文本消息建议上限（UTF-8 字节），与 PRD §4 一致 */
export const FEISHU_TICKET_TEXT_MESSAGE_MAX_BYTES = 15000;

function formatChinaTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
}

/**
 * 将长文本按 UTF-8 字节切分为多条（不在多字节字符中间切断）
 * @param {string} str
 * @param {number} maxBytes
 * @returns {string[]}
 */
export function splitUtf8TextIntoChunks(str, maxBytes = FEISHU_TICKET_TEXT_MESSAGE_MAX_BYTES) {
  if (!str || typeof str !== 'string') return [''];
  const parts = [];
  let remaining = str;
  while (remaining.length > 0) {
    if (Buffer.byteLength(remaining, 'utf8') <= maxBytes) {
      parts.push(remaining);
      break;
    }
    let low = 0;
    let high = remaining.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      const prefix = remaining.slice(0, mid);
      if (Buffer.byteLength(prefix, 'utf8') <= maxBytes) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }
    const chunk = remaining.slice(0, low);
    if (!chunk) {
      parts.push(remaining.slice(0, 1));
      remaining = remaining.slice(1);
      continue;
    }
    parts.push(chunk);
    remaining = remaining.slice(low);
  }
  return parts.length ? parts : [''];
}

const STATUS_TEXT = {
  Open: '🆕 待处理',
  In_Progress: '🔄 处理中',
  Pending_Customer: '⏳ 等待客户',
  Paused: '⏸ 已暂停',
  Resolved: '✅ 已解决',
  Closed: '🏁 已关闭'
};

/**
 * 整段 trim 后仅一行非空内容时识别为固定指令（避免「跟进记录」与「跟进」扩展冲突）
 * @param {string} text
 * @returns {'ticket_body'|'followups_5'|'followups_all'|null}
 */
export function parseTicketContentCommand(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return null;
  const lines = trimmed.split(/\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 1) return null;
  const cmd = lines[0];
  if (cmd === '工单内容' || cmd === '工单全文') return 'ticket_body';
  if (cmd === '跟进记录') return 'followups_5';
  if (cmd === '所有跟进记录') return 'followups_all';
  return null;
}

/**
 * HTML → 飞书安全纯文本（图片占位，避免 ![]() 触发飞书 11310）
 * @param {string} html
 */
export function stripHtmlForFeishu(html) {
  if (!html || typeof html !== 'string') return '';
  const normalized = String(html)
    .replace(/<figure\b[\s\S]*?<\/figure>/gi, '\n（图片）\n')
    .replace(/<img\b[^>]*>/gi, '（图片）');
  let markdown = htmlToMarkdown(normalized).trim().replace(/\n{3,}/g, '\n\n') || '';
  markdown = markdown.replace(/!\[[^\]]*]\([^)]*\)/g, '（图片）');
  return markdown;
}

/**
 * 将站内相对路径补全为可点击绝对 URL（描述/评论内图片）
 * @param {string} baseUrl 无尾部 /
 */
export function absolutizeUrlsInText(text, baseUrl) {
  if (!text || !baseUrl) return text || '';
  const base = String(baseUrl).replace(/\/$/, '');
  return text.replace(/(^|[\s"'(])\/(api\/[^\s"'<>)]*)/g, (_, p1, path) => `${p1}${base}/${path}`);
}

function formatTicketEventForFeishu(event) {
  const type = String(event.event_type || '');
  const _actor = event.users?.name || '系统';
  let payload = event.payload;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      payload = {};
    }
  }
  if (!payload || typeof payload !== 'object') payload = {};

  const statusLine = (from, to) => {
    const a = from ? denormalizeStatus(String(from)) : '';
    const b = to ? denormalizeStatus(String(to)) : '';
    if (a && b) return `${a} → ${b}`;
    return b || a || '';
  };

  switch (type) {
    case 'Created':
      return `工单已创建${payload.title ? `：${payload.title}` : ''}（状态：${statusLine(null, payload.status || payload.toStatus || '') || '—'}）`;
    case 'StatusChanged':
    case 'Reopened': {
      const line = statusLine(payload.fromStatus, payload.toStatus);
      const reason = payload.reason ? ` 原因：${payload.reason}` : '';
      return `${type === 'Reopened' ? '工单重新打开' : '状态变更'}${line ? `：${line}` : ''}${reason}`;
    }
    case 'AssignmentChanged': {
      const from = payload.fromAssignedTo != null ? `#${payload.fromAssignedTo}` : '未分配';
      const to = payload.toAssignedTo != null ? `#${payload.toAssignedTo}` : '未分配';
      return `负责人变更：${from} → ${to}${payload.reason ? `（${payload.reason}）` : ''}`;
    }
    case 'PriorityChanged':
      return `优先级变更${payload.updates ? `（${String(payload.updates)}）` : ''}`;
    case 'AttachmentAdded':
      return `上传附件：${payload.fileName || '文件'}`;
    case 'CommentAdded':
      return '新增评论（与下方评论列表对应，已省略重复展示）';
    case 'Updated': {
      const keys = Array.isArray(payload.updates) ? payload.updates.join(', ') : '';
      if (payload.reason) return `更新工单${keys ? `（${keys}）` : ''}，暂停原因：${payload.reason}`;
      if (payload.close) return '更新工单（结案相关）';
      return `更新工单${keys ? `：${keys}` : ''}`;
    }
    default:
      return `${type}${Object.keys(payload).length ? ` ${JSON.stringify(payload)}` : ''}`;
  }
}

/**
 * 合并评论与系统事件（排除 CommentAdded，避免与 ticket_comments 重复）
 * @param {number} ticketId
 * @param {{ limit?: number|null }} [options]
 * @returns {Promise<{ items: Array<{ kind: string, at: Date, title: string, body: string }>, totalMerged: number }>}
 */
export async function buildTicketFollowupTimeline(ticketId, options = {}) {
  const tid = parseInt(ticketId, 10);
  if (!Number.isFinite(tid) || tid <= 0) {
    return { items: [], totalMerged: 0 };
  }
  const limit = options.limit != null ? options.limit : null;

  const [comments, events] = await Promise.all([
    prisma.ticket_comments.findMany({
      where: { ticket_id: tid },
      orderBy: { created_at: 'desc' },
      include: { users: { select: { name: true } } }
    }),
    prisma.ticket_events.findMany({
      where: { ticket_id: tid },
      orderBy: { created_at: 'desc' },
      include: { users: { select: { name: true } } }
    })
  ]);

  const filteredEvents = events.filter((e) => e.event_type !== 'CommentAdded');

  const mapped = [];

  for (const c of comments) {
    const at = c.created_at;
    const name = c.users?.name || '用户';
    const body = stripHtmlForFeishu(c.content) || '（无内容）';
    mapped.push({
      kind: 'comment',
      at,
      title: `【评论】${formatChinaTime(at)} ${name}`,
      body
    });
  }
  for (const e of filteredEvents) {
    const at = e.created_at;
    const line = formatTicketEventForFeishu(e);
    mapped.push({
      kind: 'event',
      at,
      title: `【事件】${formatChinaTime(at)} ${e.event_type || 'Event'}`,
      body: line
    });
  }

  mapped.sort((a, b) => new Date(b.at) - new Date(a.at));
  const totalMerged = mapped.length;
  const sliced = limit != null && limit > 0 ? mapped.slice(0, limit) : mapped;
  return { items: sliced, totalMerged };
}

/**
 * @param {object} ticket prisma row + relations
 * @param {string} baseUrl
 */
export function formatTicketBodyMessage(ticket, baseUrl) {
  const statusText = STATUS_TEXT[ticket.status] || denormalizeStatus(String(ticket.status || ''));
  const customer = ticket.customers?.company_name || '—';
  const assigned = ticket.users_tickets_assigned_toTousers?.name || '未分配';
  const createdBy = ticket.users_tickets_created_byTousers?.name || '—';
  const createdAt = ticket.created_at ? formatChinaTime(ticket.created_at) : '—';

  const descPlain = stripHtmlForFeishu(ticket.description || '');
  const descOut = absolutizeUrlsInText(descPlain, baseUrl);

  const lines = [
    `📋 工单 #${ticket.id}`,
    `标题：${ticket.title || '—'}`,
    `状态：${statusText}`,
    `优先级：${ticket.priority || '—'}`,
    `客户：${customer}`,
    `负责人：${assigned}`,
    `创建人：${createdBy}`,
    `创建时间：${createdAt}`,
    '',
    '—— 描述 ——',
    descOut || '（无描述）'
  ];
  return lines.join('\n');
}

/**
 * @param {Array<{ title: string, body: string }>} items
 */
export function formatFollowupListMessage(items) {
  if (!items.length) return '暂无跟进记录（无评论与系统事件）。';
  return items
    .map((it) => `${it.title}\n${it.body}`)
    .join('\n\n━━━━━━━━━━━━━━━━\n\n');
}

/**
 * 组装完整回复文本（可能需再 split）
 * @param {'ticket_body'|'followups_5'|'followups_all'} commandType
 */
export async function buildTicketContentCommandText(ticketId, commandType, baseUrl) {
  const tid = parseInt(ticketId, 10);
  if (!Number.isFinite(tid) || tid <= 0) throw new Error('invalid ticket id');

  if (commandType === 'ticket_body') {
    const ticket = await prisma.tickets.findUnique({
      where: { id: tid },
      include: {
        customers: { select: { company_name: true } },
        users_tickets_assigned_toTousers: { select: { name: true } },
        users_tickets_created_byTousers: { select: { name: true } }
      }
    });
    if (!ticket) throw new Error('ticket not found');
    return formatTicketBodyMessage(ticket, baseUrl);
  }

  const limit = commandType === 'followups_5' ? 5 : null;
  const { items, totalMerged } = await buildTicketFollowupTimeline(tid, { limit });
  const header =
    commandType === 'followups_5'
      ? `📌 工单 #${tid} 最近跟进（共 ${Math.min(5, totalMerged)} 条 / 合并时间线共 ${totalMerged} 条，时间倒序）\n\n`
      : `📌 工单 #${tid} 全部跟进（共 ${totalMerged} 条，时间倒序）\n\n`;
  const body = formatFollowupListMessage(items);
  const ticketUrl = `${String(baseUrl).replace(/\/$/, '')}/tickets/${tid}`;
  const footer = `\n\n🔗 ${ticketUrl}`;
  return header + body + footer;
}

/**
 * 生成待发送的文本块（已按字节切分）
 */
export async function buildTicketContentCommandChunks(ticketId, commandType, baseUrl) {
  const raw = await buildTicketContentCommandText(ticketId, commandType, baseUrl);
  const chunks = splitUtf8TextIntoChunks(raw, FEISHU_TICKET_TEXT_MESSAGE_MAX_BYTES);
  return { chunks };
}
