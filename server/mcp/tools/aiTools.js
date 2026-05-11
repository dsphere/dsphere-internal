import { z } from 'zod';
import { apiClient } from '../apiClient.js';
import { checkRateLimit } from '../rateLimiter.js';

function stripApiKeys(models) {
  if (!Array.isArray(models)) return models;
  return models.map(({ api_key, apiKey, ...rest }) => rest);
}

// --- Read tools ---

export function registerAiReadTools(server) {
  server.tool(
    'list_ai_models',
    '列出系统中可用的 AI 模型配置（不含密钥）',
    {},
    async () => {
      checkRateLimit('read');
      const models = await apiClient.get('/api/ai-config');
      const safe = stripApiKeys(models);
      const lines = safe.map((m) =>
        `- ${m.provider}/${m.model_name} | active: ${m.is_active ? 'yes' : 'no'}${m.base_url ? ` | url: ${m.base_url}` : ''}`
      );
      return { content: [{ type: 'text', text: lines.join('\n') || 'No AI models configured.' }] };
    }
  );

  server.tool(
    'get_chat_history',
    '获取某个 AI 对话会话的历史消息',
    {
      session_id: z.string().describe('会话ID'),
      limit: z.number().default(50).describe('最大返回条数'),
    },
    async (params) => {
      checkRateLimit('read');
      const query = new URLSearchParams();
      query.set('session_id', params.session_id);
      query.set('limit', String(params.limit));

      const history = await apiClient.get(`/api/ai/history?${query}`);
      if (!Array.isArray(history) || history.length === 0) {
        return { content: [{ type: 'text', text: 'No messages in this session.' }] };
      }
      const lines = history.map((m) => `[${m.role}] ${m.content}`);
      return { content: [{ type: 'text', text: lines.join('\n\n') }] };
    }
  );
}

// --- Write tools ---

export function registerAiWriteTools(server) {
  server.tool(
    'ai_chat',
    '向系统 AI 发送消息并获取回复，支持指定模型和会话上下文',
    {
      message: z.string().describe('用户消息内容'),
      session_id: z.string().optional().describe('会话ID，用于多轮对话上下文'),
      provider: z.string().optional().describe('指定AI提供商（可选，默认使用激活模型）'),
      model_name: z.string().optional().describe('指定模型名（可选）'),
    },
    async (params) => {
      checkRateLimit('ai');
      const body = {
        messages: [{ role: 'user', content: params.message }],
        sessionId: params.session_id,
        provider: params.provider,
        modelName: params.model_name,
      };
      const result = await apiClient.post('/api/ai/chat', body);
      const modelInfo = result.provider ? ` (${result.provider}/${result.modelName || ''})` : '';
      return { content: [{ type: 'text', text: `${result.content || '(empty response)'}${modelInfo}` }] };
    }
  );
}
