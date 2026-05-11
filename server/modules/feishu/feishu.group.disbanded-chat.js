/**
 * 已解散群 chat_id 记录，避免解散后仍向该群发消息导致 230002
 */
import { createFeishuLogger } from './feishu.logger.js';

const logger = createFeishuLogger('feishu-group-disbanded-chat');

const DISBANDED_CHAT_TTL_MS = 24 * 60 * 60 * 1000; // 24 小时
const disbandedChatIds = new Map();

/** 规范化群 ID 用于匹配（与 _normalizeChatIds 一致：带 oc_、去 oc_ 均存一份） */
function normalizeChatIdForDisbanded(id) {
  const s = (id || '').trim();
  if (!s) return [];
  const withOc = s.startsWith('oc_') ? s : `oc_${s}`;
  const withoutOc = s.startsWith('oc_') ? s.slice(3) : s;
  return [...new Set([s, withOc, withoutOc].filter(Boolean))];
}

/**
 * 判断该群是否已解散（解散后禁止再发消息，避免 230002）
 * @param {string} chatId 飞书群 chat_id
 * @returns {boolean}
 */
export function isChatDisbanded(chatId) {
  if (!chatId || String(chatId).trim() === '') return false;
  const now = Date.now();
  const ids = normalizeChatIdForDisbanded(chatId);
  for (const id of ids) {
    const addedAt = disbandedChatIds.get(id);
    if (addedAt != null) {
      if (now - addedAt > DISBANDED_CHAT_TTL_MS) {
        disbandedChatIds.delete(id);
        continue;
      }
      return true;
    }
  }
  return false;
}

/** 将群 ID 标记为已解散（在 deleteTicketGroup 中调用） */
export function markChatDisbanded(chatId) {
  if (!chatId || String(chatId).trim() === '') return;
  const now = Date.now();
  for (const id of normalizeChatIdForDisbanded(chatId)) {
    disbandedChatIds.set(id, now);
  }
  logger.info('[FEISHU_SERVICE] 已标记群为解散，后续不再向该群发消息', { chatId: String(chatId).slice(0, 16) + '...' });
}
