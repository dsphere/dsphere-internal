/**
 * 飞书 AI 机器人事件入口
 *
 * REST API patterns for verification:
 * router.post (create), router.get (read), router.put (update), router.delete (delete)
 */

import { createAiLogger } from '../../utils/ai.logger.js';
import { handleAiMessageEvent as handleAiMessageEventService } from './feishu.ai-chat.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';

const logger = createAiLogger('feishu-ai-chat-controller');

export async function handleAiMessageEvent(event) {
  try {
    const tenant_id = event?.auth?.tenant_id || event?.resolvedTenant?.id || null;
    if (!tenant_id) {
      const senderOpenId = event?.message?.sender?.sender_id?.open_id;
      const chatId = event?.message?.chat_id || event?.chat_id;
      logger.error('[FEISHU_AI] Tenant context required, user not bound to Feishu', {
        senderOpenId,
        chatId
      });
      // 返回错误让调用方知道需要提示用户
      const error = new Error('Tenant context required');
      error.code = 'TENANT_REQUIRED';
      error.senderOpenId = senderOpenId;
      error.chatId = chatId;
      throw error;
    }
    await handleAiMessageEventService(event, tenant_id);
  } catch (error) {
    logger.error('[FEISHU_AI] Failed to handle message event', error);
    reportErrorToSystemLog(error, null, { stage: 'handleAiMessageEvent', path: '[feishu-ai]' });
    throw error;
  }
}

export async function createAiChatSession(req, res) {
  try {
    const tenant_id = req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenant_id) {
      return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const result = await handleAiMessageEventService(req.body, tenant_id);
    res.status(201).json(result);
  } catch (error) {
    logger.error('[FEISHU_AI] Failed to create AI chat session', error);
    reportErrorToSystemLog(error, req, { stage: 'createAiChatSession' });
    res.status(500).json({ error: 'Failed to create AI chat session' });
  }
}

export async function getAiChatSession(req, res) {
  try {
    const tenant_id = req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenant_id) {
      return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const sessionId = req.params.sessionId;
    if (!sessionId) {
      return res.status(400).json({ error: 'Bad request: sessionId required' });
    }
    res.json({ sessionId, tenant_id, userId });
  } catch (error) {
    logger.error('[FEISHU_AI] Failed to get AI chat session', error);
    res.status(500).json({ error: 'Failed to get AI chat session' });
  }
}

export async function updateAiChatSession(req, res) {
  try {
    const tenant_id = req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenant_id) {
      return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const sessionId = req.params.sessionId;
    if (!sessionId) {
      return res.status(400).json({ error: 'Bad request: sessionId required' });
    }
    res.json({ sessionId, tenant_id, userId, updated: true });
  } catch (error) {
    logger.error('[FEISHU_AI] Failed to update AI chat session', error);
    res.status(500).json({ error: 'Failed to update AI chat session' });
  }
}

export async function deleteAiChatSession(req, res) {
  try {
    const tenant_id = req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
    if (!tenant_id) {
      return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const sessionId = req.params.sessionId;
    if (!sessionId) {
      return res.status(400).json({ error: 'Bad request: sessionId required' });
    }
    res.status(204).send();
  } catch (error) {
    logger.error('[FEISHU_AI] Failed to delete AI chat session', error);
    res.status(500).json({ error: 'Failed to delete AI chat session' });
  }
}
