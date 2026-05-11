/**
 * CLI WebSocket bridge: forward a natural-language message to the same in-app AI assistant
 * stack as POST /api/ai/chat (web_ai_chat module + Skills / tools).
 */
import pool from '../../../db.js';
import { randomUUID } from 'crypto';
import { chatWithTools } from '../../../utils/aiChatService.js';
import * as aiCallAuditService from '../../audit/aiCallAudit.service.js';
import { resolveTenantIdFromUserId } from '../../../utils/tenantScope.js';

const { logChatTurn } = aiCallAuditService;

const normalizeUserId = (value) => {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? String(n) : null;
};

/**
 * @param {object} payload
 * @param {string} [payload.userId] - Required signed-in user id (numeric string)
 * @param {string} [payload.message] - Single user message (if messages omitted)
 * @param {Array} [payload.messages] - OpenAI-style messages (optional; overrides message)
 * @param {string} [payload.sessionId] - Optional chat_history session key
 * @param {string} [payload.pageContext] - Optional page context (same semantics as HTTP API)
 * @param {string} [payload.provider] - Optional model provider override
 * @param {string} [payload.modelName] - Optional model name override
 * @param {string} [payload.userName] - Optional display name for tools/audit
 * @param {string} [payload.useModule] - Optional module key for model assignment
 */
export const internalAppAssistantChat = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    if (!userId) {
        throw new Error('userId is required');
    }

    let messages = Array.isArray(payload?.messages) ? [...payload.messages] : null;
    const rawMessage = String(payload?.message ?? '').trim();
    if (!messages || messages.length === 0) {
        if (!rawMessage) {
            throw new Error('message or messages is required');
        }
        messages = [{ role: 'user', content: rawMessage }];
    }

    const sessionId = payload?.sessionId ? String(payload.sessionId).trim() : undefined;
    const pageContext = payload?.pageContext != null ? String(payload.pageContext) : undefined;

    const finalMessages = [...messages];
    if (pageContext && finalMessages.length > 0) {
        const lastMsgIndex = finalMessages.length - 1;
        const lastMsg = { ...finalMessages[lastMsgIndex] };
        if (lastMsg.role === 'user') {
            const base = typeof lastMsg.content === 'string' ? lastMsg.content : String(lastMsg.content ?? '');
            lastMsg.content = `[Context from active page]:\n${pageContext}\n\n[User Query]:\n${base}`;
            finalMessages[lastMsgIndex] = lastMsg;
        }
    }

    let userName = String(payload?.userName || '').trim();
    if (!userName) {
        const [rows] = await pool.query('SELECT name FROM users WHERE id = ? LIMIT 1', [userId]);
        userName = rows?.[0]?.name ? String(rows[0].name) : 'DSphere User';
    }

    const requestId = randomUUID();
    const startedAt = Date.now();
    const caller = { userId, userName, source: 'cli_ws' };
    const tenantId = await resolveTenantIdFromUserId(userId);

    const lastUserMsg = finalMessages.slice().reverse().find((m) => m?.role === 'user');
    const userInput = (lastUserMsg && typeof lastUserMsg.content === 'string')
        ? lastUserMsg.content
        : rawMessage;

    try {
        const result = await chatWithTools({
            messages: finalMessages,
            sessionId,
            provider: payload?.provider,
            modelName: payload?.modelName,
            tenantId,
            caller,
            operation: 'web_chat',
            useModule: payload?.useModule,
            requestId,
        });

        await logChatTurn({
            requestId,
            userId: caller.userId,
            userName: caller.userName,
            source: 'cli_ws',
            sessionOrTraceId: sessionId || undefined,
            durationMs: Date.now() - startedAt,
            resultStatus: 'ok',
            userInput: userInput || undefined,
            aiOutput: result.content || '',
        }).catch(() => {});

        return {
            role: 'assistant',
            content: result.content,
            provider: result.provider,
            modelName: result.modelName,
            requestId,
        };
    } catch (error) {
        await logChatTurn({
            requestId,
            userId: caller.userId,
            userName: caller.userName,
            source: 'cli_ws',
            sessionOrTraceId: sessionId || undefined,
            durationMs: Date.now() - startedAt,
            resultStatus: 'INTERNAL_ERROR',
            userInput: userInput || undefined,
            aiOutput: null,
        }).catch(() => {});
        throw error;
    }
};
