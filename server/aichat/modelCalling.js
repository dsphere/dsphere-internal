/**
 * AI Model Calling - handles calling AI models with messages, tools, and streaming.
 */

import OpenAI from 'openai';
import { getModelCapabilities } from '../modules/llm_gateway/providerCapabilities.js';
import { getAdapter } from '../modules/llm_gateway/adapters/sharedAdapterRegistry.js';
import { createAiLogger } from './logger.js';
import {
  normalizeModelNameForProvider,
  rethrowWithConnectionHint,
  sanitizeModelOptionsForProvider,
} from './modelUtils.js';

const logger = createAiLogger('model-calling');

const MAX_TOOL_CALLS_PER_CONVERSATION = 30;

function normalizeTokenValue(...candidates) {
  for (const value of candidates) {
    const num = Number(value);
    if (Number.isFinite(num) && num >= 0) {
      return Math.floor(num);
    }
  }
  return 0;
}

export function normalizeCompletionUsage(usage) {
  const promptTokens = normalizeTokenValue(
    usage?.prompt_tokens,
    usage?.input_tokens,
    usage?.promptTokens,
    usage?.inputTokens
  );
  const completionTokens = normalizeTokenValue(
    usage?.completion_tokens,
    usage?.output_tokens,
    usage?.completionTokens,
    usage?.outputTokens
  );
  const totalTokens = normalizeTokenValue(
    usage?.total_tokens,
    usage?.totalTokens,
    promptTokens + completionTokens
  );
  return {
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: totalTokens,
  };
}

function addCompletionUsage(acc, usage) {
  const next = normalizeCompletionUsage(usage);
  return {
    prompt_tokens: Number(acc?.prompt_tokens || 0) + next.prompt_tokens,
    completion_tokens: Number(acc?.completion_tokens || 0) + next.completion_tokens,
    total_tokens: Number(acc?.total_tokens || 0) + next.total_tokens,
  };
}

function isMinimaxInvalidChatSettingError(provider, error) {
  const normalizedProvider = String(provider || '').trim().toLowerCase();
  if (normalizedProvider !== 'minimax') return false;
  const message = String(
    error?.error?.message ||
    error?.message ||
    ''
  ).toLowerCase();
  return message.includes('invalid chat setting') || message.includes('(2013)');
}

function isMinimaxContextWindowExceededError(error) {
  const message = String(
    error?.error?.message ||
    error?.message ||
    ''
  ).toLowerCase();
  return message.includes('context window') && message.includes('(2013)');
}

function truncateConversationForContextWindow(messages, keepCount = 6) {
  if (!messages || messages.length <= keepCount) {
    return messages;
  }
  const systemPrompt = messages[0];
  const rest = messages.slice(1);
  const toRemove = rest.length - (keepCount - 1);
  if (toRemove <= 0) {
    return messages;
  }
  const truncatedRest = rest.slice(toRemove);
  return [systemPrompt, ...truncatedRest];
}

function buildMinimaxUnsupportedChatResponse({
  returnMetadata = false,
  aiModel = {},
  modelName = '',
  usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
} = {}) {
  const content =
    '当前 MiniMax 模型配置不支持聊天参数（invalid chat setting 2013），已跳过本次模型调用。请在设置中切换到兼容模型，或检查 MiniMax 的 base URL / model 名称 / 参数兼容性。';
  if (!returnMetadata) {
    return content;
  }
  return {
    content,
    usage: normalizeCompletionUsage(usage),
    provider: aiModel.provider,
    modelName,
    modelSource: aiModel._source || 'custom',
    platformModelConfigId: aiModel.platformModelConfigId || null,
    billingInputCreditsPer1mTokens: Number(aiModel.billingInputCreditsPer1mTokens || 0),
    billingOutputCreditsPer1mTokens: Number(aiModel.billingOutputCreditsPer1mTokens || 0),
    toolCalls: [],
    toolCallCount: 0,
  };
}

function _sanitizeModelOptionsWithCapabilities(modelName, provider, modelOptions = {}) {
  if (!modelOptions || typeof modelOptions !== 'object') return {};
  const nextOptions = { ...modelOptions };
  const caps = getModelCapabilities(modelName, provider);

  if (!caps.supportsTemperatureZero && Number(nextOptions.temperature) === 0) {
    logger.debug('Provider does not support temperature=0, removing', { provider });
    delete nextOptions.temperature;
  }
  if (caps.requiresMaxTokens && (nextOptions.max_tokens == null || nextOptions.max_tokens === '')) {
    logger.debug('Provider requires max_tokens, setting default', { provider, max_tokens: 4096 });
    nextOptions.max_tokens = 4096;
  }

  if (caps.maxThinkingTokens && caps.maxThinkingTokens > 0) {
    const thinkingBudget = Math.floor(caps.maxThinkingTokens * 0.9);
    if (provider === 'deepseek') {
      nextOptions.thinking = {
        type: 'enabled',
        budget_tokens: thinkingBudget,
      };
    }
    logger.debug('AI: thinking budget set', { provider, modelName, maxThinkingTokens: caps.maxThinkingTokens, thinkingBudget });
  }

  return nextOptions;
}

/**
 * Call AI model with messages.
 * @param {Object} aiModel - AI model configuration from getActiveAiModel()
 * @param {Array} messages - Array of message objects with role and content
 * @param {Object} options - Optional parameters (temperature, max_tokens, etc.)
 * @returns {Promise<string>} AI response content
 */
export async function callAiModel(aiModel, messages, options = {}) {
  const {
    _meta = {},
    requestTimeoutMs,
    maxRetries: sdkMaxRetries,
    returnMetadata = false,
    ...modelOptions
  } = options || {};

  const resolvedModelName = normalizeModelNameForProvider(aiModel.provider, aiModel.modelName);
  const adapter = getAdapter(aiModel.provider);

  if (adapter) {
    const startedAt = Date.now();
    try {
      const result = await adapter.send({
        model: resolvedModelName,
        messages,
        config: {
          apiKey: aiModel.apiKey,
          baseURL: aiModel.baseURL,
        },
        ...modelOptions,
        metadata: {
          operation: _meta?.operation || 'generic_completion',
          requestId: _meta?.requestId,
          tenantId: _meta?.tenantId,
          userId: _meta?.userId,
        },
      });

      logger.debug('AI: completion_success', {
        operation: _meta.operation || 'generic_completion',
        provider: aiModel.provider,
        modelName: resolvedModelName,
        requestId: _meta.requestId || null,
        latencyMs: Date.now() - startedAt
      });

      if (!returnMetadata) {
        return result.content;
      }
      return {
        content: result.content,
        usage: result.usage,
        provider: aiModel.provider,
        modelName: resolvedModelName,
        modelSource: aiModel._source || 'custom',
        platformModelConfigId: aiModel.platformModelConfigId || null,
        billingInputCreditsPer1mTokens: Number(aiModel.billingInputCreditsPer1mTokens || 0),
        billingOutputCreditsPer1mTokens: Number(aiModel.billingOutputCreditsPer1mTokens || 0),
      };
    } catch (error) {
      logger.error('AI: callAiModel adapter error', {
        provider: aiModel.provider,
        modelName: resolvedModelName,
        error: error.message,
      });
      throw error;
    }
  }

  const openai = new OpenAI({
    baseURL: aiModel.baseURL,
    apiKey: aiModel.apiKey,
  });
  const safeModelOptions = sanitizeModelOptionsForProvider(aiModel?.modelName, aiModel?.provider, modelOptions);
  const completionBody = {
    messages,
    model: resolvedModelName,
    ...safeModelOptions
  };
  const requestOpts = {};
  if (Number.isFinite(requestTimeoutMs) && requestTimeoutMs > 0) {
    requestOpts.timeout = Math.min(Math.floor(requestTimeoutMs), 3_600_000);
  }
  if (sdkMaxRetries !== undefined && sdkMaxRetries !== null) {
    const mr = Math.floor(Number(sdkMaxRetries));
    if (Number.isFinite(mr)) {
      requestOpts.maxRetries = Math.max(0, Math.min(10, mr));
    }
  }
  const startedAt = Date.now();
  try {
    const completion = Object.keys(requestOpts).length > 0
      ? await openai.chat.completions.create(completionBody, requestOpts)
      : await openai.chat.completions.create(completionBody);
    logger.debug('AI: completion_success', {
      operation: _meta.operation || 'generic_completion',
      provider: aiModel.provider,
      modelName: resolvedModelName,
      requestId: _meta.requestId || null,
      latencyMs: Date.now() - startedAt
    });
    const content = completion.choices[0].message.content;
    if (!returnMetadata) {
      return content;
    }
    return {
      content,
      usage: normalizeCompletionUsage(completion.usage),
      provider: aiModel.provider,
      modelName: resolvedModelName,
      modelSource: aiModel._source || 'custom',
      platformModelConfigId: aiModel.platformModelConfigId || null,
      billingInputCreditsPer1mTokens: Number(aiModel.billingInputCreditsPer1mTokens || 0),
      billingOutputCreditsPer1mTokens: Number(aiModel.billingOutputCreditsPer1mTokens || 0),
    };
  } catch (error) {
    logger.error('AI completion failed', {
      operation: _meta.operation || 'generic_completion',
      provider: aiModel.provider,
      modelName: resolvedModelName,
      requestId: _meta.requestId || null,
      latencyMs: Date.now() - startedAt,
      error: error?.message,
      stack: error?.stack
    });
    throw rethrowWithConnectionHint(error);
  }
}

/**
 * Streaming variant: yields partial text chunks via an async generator.
 * @param {Object} aiModel
 * @param {Array} messages
 * @param {Object} options
 * @returns {AsyncGenerator<string, void, unknown>}
 */
export async function* callAiModelStream(aiModel, messages, options = {}) {
  const {
    _meta = {},
    requestTimeoutMs,
    maxRetries: sdkMaxRetries,
    ...modelOptions
  } = options || {};
  const openai = new OpenAI({
    baseURL: aiModel.baseURL,
    apiKey: aiModel.apiKey,
  });
  const resolvedModelName = normalizeModelNameForProvider(aiModel.provider, aiModel.modelName);
  const safeModelOptions = sanitizeModelOptionsForProvider(aiModel?.modelName, aiModel?.provider, modelOptions);
  const completionBody = {
    messages,
    model: resolvedModelName,
    stream: true,
    ...safeModelOptions
  };
  const requestOpts = {};
  if (Number.isFinite(requestTimeoutMs) && requestTimeoutMs > 0) {
    requestOpts.timeout = Math.min(Math.floor(requestTimeoutMs), 3_600_000);
  }
  if (sdkMaxRetries !== undefined && sdkMaxRetries !== null) {
    const mr = Math.floor(Number(sdkMaxRetries));
    if (Number.isFinite(mr)) requestOpts.maxRetries = Math.max(0, Math.min(10, mr));
  }
  const stream = Object.keys(requestOpts).length > 0
    ? await openai.chat.completions.create(completionBody, requestOpts)
    : await openai.chat.completions.create(completionBody);
  for await (const chunk of stream) {
    const delta = chunk.choices?.[0]?.delta?.content;
    if (delta) yield delta;
  }
}

/**
 * Call AI model with function calling (tool use) support.
 * @param {Object} aiModel - AI model configuration
 * @param {Array} messages - message array
 * @param {Array} tools - OpenAI tools array (function definitions)
 * @param {Function} executeToolFn - async (toolName, args) => string
 * @param {Object} options - optional params (temperature, max_tokens, _meta)
 * @returns {Promise<string>} final assistant text response
 */
export async function callAiModelWithTools(aiModel, messages, tools, executeToolFn, options = {}) {
  const {
    _meta = {},
    requestTimeoutMs,
    maxRetries: sdkMaxRetries,
    returnMetadata = false,
    onToolProgress,
    ...modelOptions
  } = options || {};
  const caps = getModelCapabilities(aiModel.modelName, aiModel.provider);
  const MAX_TOOL_ROUNDS = caps.maxToolRounds || 5;
  let totalToolCalls = 0;
  let totalUsage = normalizeCompletionUsage();
  const executedToolCalls = [];
  const openai = new OpenAI({
    baseURL: aiModel.baseURL,
    apiKey: aiModel.apiKey,
  });
  const resolvedModelName = normalizeModelNameForProvider(aiModel.provider, aiModel.modelName);

  let conversationMessages;
  const adapter = getAdapter(aiModel.provider);
  let nextModelOptions = modelOptions;
  if (adapter && adapter.preprocess) {
    const { messages: processedMessages, options: processedOptions } = adapter.preprocess(messages, modelOptions, aiModel.modelName);
    conversationMessages = processedMessages;
    nextModelOptions = { ...modelOptions, ...processedOptions };
  } else {
    conversationMessages = [...messages];
    if (aiModel.provider === 'minimax') {
      const systemMsgIndices = conversationMessages.reduce((acc, m, i) => {
        if (m?.role === 'system') acc.push(i);
        return acc;
      }, []);
      if (systemMsgIndices.length > 1) {
        const mergedContent = systemMsgIndices.map(i => String(conversationMessages[i]?.content || '')).join('\n\n');
        const keptIndex = systemMsgIndices[0];
        conversationMessages[keptIndex] = { role: 'system', content: mergedContent };
        for (let i = systemMsgIndices.length - 1; i > 0; i--) {
          conversationMessages.splice(systemMsgIndices[i], 1);
        }
        logger.warn('AI: merged duplicate system messages for MiniMax', {
          originalCount: systemMsgIndices.length,
          operation: _meta?.operation || 'tool_calling',
        });
      }
    }
  }
  const startedAt = Date.now();
  const requestOpts = {};
  if (Number.isFinite(requestTimeoutMs) && requestTimeoutMs > 0) {
    requestOpts.timeout = Math.min(Math.floor(requestTimeoutMs), 3_600_000);
  }
  if (sdkMaxRetries !== undefined && sdkMaxRetries !== null) {
    const mr = Math.floor(Number(sdkMaxRetries));
    if (Number.isFinite(mr)) {
      requestOpts.maxRetries = Math.max(0, Math.min(10, mr));
    }
  }

  const TOOL_NAME_RE = /^[a-zA-Z0-9_-]+$/;
  const needsSanitize = tools?.some(t => t?.function?.name && !TOOL_NAME_RE.test(t.function.name));
  const sanitizedNameMap = new Map();
  const originalNameMap = new Map();
  const apiTools = needsSanitize
    ? tools.map(t => {
        const orig = t?.function?.name;
        if (!orig || TOOL_NAME_RE.test(orig)) return t;
        const safe = orig.replace(/\./g, '__');
        sanitizedNameMap.set(orig, safe);
        originalNameMap.set(safe, orig);
        return { ...t, function: { ...t.function, name: safe } };
      })
    : tools;

  const safeModelOptions = (!adapter) ? sanitizeModelOptionsForProvider(aiModel?.modelName, aiModel?.provider, nextModelOptions) : nextModelOptions;
  const emitToolProgress = async (payload) => {
    if (typeof onToolProgress !== 'function') return;
    try {
      await onToolProgress(payload);
    } catch {
      // Non-fatal
    }
  };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const completionBody = {
      messages: conversationMessages,
      model: resolvedModelName,
      ...(apiTools?.length > 0 ? { tools: apiTools } : {}),
      ...safeModelOptions,
    };

    let completion;
    try {
      logger.info('AI: model request', {
        operation: _meta?.operation || 'tool_calling',
        provider: aiModel.provider,
        modelName: resolvedModelName,
        round,
        baseURL: aiModel.baseURL,
        modelOptionsOriginal: modelOptions,
        safeModelOptions,
        completionBodyKeys: Object.keys(completionBody),
        messagesCount: conversationMessages.length,
        messagesRoles: conversationMessages.map(m => m.role),
        hasTools: !!completionBody.tools,
        toolCount: completionBody.tools?.length,
        bodyPreview: {
          model: completionBody.model,
          max_tokens: completionBody.max_tokens,
          temperature: completionBody.temperature,
          tools: completionBody.tools?.map(t => t.function?.name || t.function?.description || 'unknown'),
        },
      });
      completion = Object.keys(requestOpts).length > 0
        ? await openai.chat.completions.create(completionBody, requestOpts)
        : await openai.chat.completions.create(completionBody);
    } catch (error) {
      if (round > 0 && isMinimaxContextWindowExceededError(error)) {
        logger.warn('AI: minimax context window exceeded in round > 0, truncating history and retrying', {
          operation: _meta.operation || 'tool_calling',
          provider: aiModel.provider,
          modelName: resolvedModelName,
          round,
          latencyMs: Date.now() - startedAt,
          error: error?.message,
          originalMessagesCount: conversationMessages.length,
        });

        const truncatedMessages = truncateConversationForContextWindow(conversationMessages, 6);
        logger.info('AI: truncated conversation', {
          operation: _meta.operation || 'tool_calling',
          originalMessagesCount: conversationMessages.length,
          truncatedMessagesCount: truncatedMessages.length,
        });

        const truncatedCompletionBody = {
          ...completionBody,
          messages: truncatedMessages,
        };

        try {
          completion = Object.keys(requestOpts).length > 0
            ? await openai.chat.completions.create(truncatedCompletionBody, requestOpts)
            : await openai.chat.completions.create(truncatedCompletionBody);
          conversationMessages.length = 0;
          conversationMessages.push(...truncatedMessages);
        } catch (truncatedError) {
          logger.error('AI: minimax retry with truncated history failed, falling back to no tools', {
            operation: _meta.operation || 'tool_calling',
            provider: aiModel.provider,
            modelName: resolvedModelName,
            latencyMs: Date.now() - startedAt,
            error: truncatedError?.message,
          });
          const noToolsCompletionBody = {
            ...completionBody,
            messages: conversationMessages,
          };
          delete noToolsCompletionBody.tools;
          try {
            completion = Object.keys(requestOpts).length > 0
              ? await openai.chat.completions.create(noToolsCompletionBody, requestOpts)
              : await openai.chat.completions.create(noToolsCompletionBody);
            logger.warn('AI: minimax fallback to no-tools succeeded', {
              operation: _meta.operation || 'tool_calling',
              provider: aiModel.provider,
              modelName: resolvedModelName,
              latencyMs: Date.now() - startedAt,
            });
          } catch (noToolsError) {
            throw rethrowWithConnectionHint(noToolsError);
          }
        }
      } else if (round === 0 && apiTools?.length > 0 && isMinimaxInvalidChatSettingError(aiModel?.provider, error)) {
        logger.warn('AI: minimax tool-calling unsupported settings, retrying without tools', {
          operation: _meta.operation || 'tool_calling',
          provider: aiModel.provider,
          modelName: resolvedModelName,
          latencyMs: Date.now() - startedAt,
          error: error?.message,
        });
        const plainCompletionBody = {
          messages: conversationMessages,
          model: resolvedModelName,
          ...safeModelOptions,
        };
        try {
          completion = Object.keys(requestOpts).length > 0
            ? await openai.chat.completions.create(plainCompletionBody, requestOpts)
            : await openai.chat.completions.create(plainCompletionBody);
        } catch (fallbackError) {
          if (isMinimaxInvalidChatSettingError(aiModel?.provider, fallbackError)) {
            logger.warn('AI: minimax fallback disabled after repeated invalid chat setting (2013)', {
              operation: _meta.operation || 'tool_calling',
              provider: aiModel.provider,
              modelName: resolvedModelName,
              latencyMs: Date.now() - startedAt,
              error: fallbackError?.message,
            });
            return buildMinimaxUnsupportedChatResponse({
              returnMetadata,
              aiModel,
              modelName: resolvedModelName,
              usage: totalUsage,
            });
          }
          logger.error('AI minimax plain-chat fallback failed', {
            operation: _meta.operation || 'tool_calling',
            provider: aiModel.provider,
            modelName: resolvedModelName,
            latencyMs: Date.now() - startedAt,
            error: fallbackError?.message,
            stack: fallbackError?.stack,
          });
          throw rethrowWithConnectionHint(fallbackError);
        }
      } else {
        logger.error('AI tool-calling completion failed', {
          operation: _meta.operation || 'tool_calling',
          provider: aiModel.provider,
          modelName: resolvedModelName,
          round,
          latencyMs: Date.now() - startedAt,
          error: error?.message,
          errorStatus: error?.status,
          errorType: error?.type,
          errorCode: error?.code,
          stack: error?.stack
        });
        throw rethrowWithConnectionHint(error);
      }
    }

    const choice = completion.choices[0];
    totalUsage = addCompletionUsage(totalUsage, completion.usage);
    const assistantMessage = choice.message;

    conversationMessages.push(assistantMessage);

    const rawContent = String(assistantMessage.content || '');
    const sanitized = rawContent
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/^\s+|\s+$/g, '');

    const errorMatch = sanitized.match(/^(minimax|openai|anthropic|gemini)[\s:_]([^:\n]+)/i);
    if (errorMatch) {
      const errorCode = errorMatch[2].trim();
      logger.error('AI model returned error code', {
        operation: _meta.operation || 'tool_calling',
        provider: aiModel.provider,
        modelName: resolvedModelName,
        errorCode,
        rawContent: rawContent.slice(0, 500),
      });
      const error = new Error(`AI 模型返回错误: ${errorCode}`);
      error.code = 'AI_MODEL_ERROR';
      error.details = sanitized;
      throw error;
    }

    if (choice.finish_reason !== 'tool_calls' || !assistantMessage.tool_calls?.length) {
      if (/<invoke\s+name=/i.test(sanitized) && assistantMessage.tool_calls?.length === 0) {
        logger.warn('AI: model returned tool call XML but no parsed tool_calls', {
          operation: _meta.operation || 'tool_calling',
          provider: aiModel.provider,
          modelName: resolvedModelName,
          contentPreview: sanitized.slice(0, 200),
        });
      }

      logger.info('AI: tool_calling_complete', {
        operation: _meta.operation || 'tool_calling',
        provider: aiModel.provider,
        modelName: resolvedModelName,
        rounds: round + 1,
        latencyMs: Date.now() - startedAt,
      });
      if (!returnMetadata) {
        return sanitized;
      }
      return {
        content: sanitized,
        usage: totalUsage,
        provider: aiModel.provider,
        modelName: resolvedModelName,
        modelSource: aiModel._source || 'custom',
        platformModelConfigId: aiModel.platformModelConfigId || null,
        billingInputCreditsPer1mTokens: Number(aiModel.billingInputCreditsPer1mTokens || 0),
        billingOutputCreditsPer1mTokens: Number(aiModel.billingOutputCreditsPer1mTokens || 0),
        toolCalls: executedToolCalls,
        toolCallCount: executedToolCalls.length,
      };
    }

    for (const toolCall of assistantMessage.tool_calls) {
      if (totalToolCalls >= MAX_TOOL_CALLS_PER_CONVERSATION) {
        logger.warn('Tool calls per conversation limit exceeded', { max: MAX_TOOL_CALLS_PER_CONVERSATION, operation: _meta.operation });
        conversationMessages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: '工具调用次数已达上限，请简化请求。',
        });
        await emitToolProgress({
          phase: 'limit',
          toolName: 'tool_call_limit',
          round: round + 1,
          ok: false,
          summary: '工具调用次数已达上限，请简化请求。',
        });
        continue;
      }
      totalToolCalls += 1;
      const fnName = originalNameMap.get(toolCall.function.name) || toolCall.function.name;
      let fnArgs = {};
      try {
        fnArgs = JSON.parse(toolCall.function.arguments || '{}');
      } catch { /* use empty args */ }
      await emitToolProgress({
        phase: 'start',
        toolName: fnName,
        round: round + 1,
        args: fnArgs,
      });

      logger.info('AI: tool_call_execution', {
        operation: _meta.operation || 'tool_calling',
        provider: aiModel.provider,
        modelName: resolvedModelName,
        round: round + 1,
        toolName: fnName,
        toolArgs: JSON.stringify(fnArgs).slice(0, 500),
      });

      let toolResult;
      let toolOk = true;
      try {
        toolResult = await executeToolFn(fnName, fnArgs);
      } catch (error) {
        const errMsg = error?.message ?? String(error);
        const errCode = error?.code ?? 'INTERNAL_ERROR';
        toolResult = `工具执行失败: ${errMsg}`;
        toolOk = false;
        logger.error('Tool execution failed', {
          toolName: fnName,
          round,
          code: errCode,
          message: errMsg,
          stack: error?.stack ? error.stack.split('\n').slice(0, 6).join('\n') : undefined,
        });
      }
      const normalizedToolResult = String(toolResult || '');
      if (
        normalizedToolResult.startsWith('错误:') ||
        normalizedToolResult.startsWith('工具执行失败:')
      ) {
        toolOk = false;
      }
      executedToolCalls.push({
        name: fnName,
        ok: toolOk,
        round: round + 1,
      });

      let compressedToolResult = normalizedToolResult;
      if (normalizedToolResult.length > 2000) {
        try {
          const parsed = JSON.parse(normalizedToolResult);
          if (Array.isArray(parsed)) {
            compressedToolResult = `[${parsed.length} 条记录]`;
          } else if (typeof parsed === 'object' && parsed !== null) {
            const keys = Object.keys(parsed).slice(0, 5);
            compressedToolResult = `{${keys.join(', ')}...}`;
          } else {
            compressedToolResult = normalizedToolResult.slice(0, 500) + '...[已截断]';
          }
        } catch {
          compressedToolResult = normalizedToolResult.slice(0, 500) + '...[已截断]';
        }
      }
      conversationMessages.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content: compressedToolResult,
      });
      await emitToolProgress({
        phase: 'result',
        toolName: fnName,
        round: round + 1,
        ok: toolOk,
        summary: compressedToolResult,
      });
    }
  }

  logger.warn('Tool calling loop exhausted max rounds', {
    operation: _meta.operation || 'tool_calling',
    maxRounds: MAX_TOOL_ROUNDS,
  });
  const lastAssistant = conversationMessages.filter(m => m.role === 'assistant').pop();
  const fallbackContent = lastAssistant?.content || '工具调用轮次已用尽，请简化你的请求。';
  if (!returnMetadata) {
    return fallbackContent;
  }
  return {
    content: fallbackContent,
    usage: totalUsage,
    provider: aiModel.provider,
    modelName: resolvedModelName,
    modelSource: aiModel._source || 'custom',
    platformModelConfigId: aiModel.platformModelConfigId || null,
    billingInputCreditsPer1mTokens: Number(aiModel.billingInputCreditsPer1mTokens || 0),
    billingOutputCreditsPer1mTokens: Number(aiModel.billingOutputCreditsPer1mTokens || 0),
    toolCalls: executedToolCalls,
    toolCallCount: executedToolCalls.length,
  };
}

/**
 * Call AI model and parse JSON response.
 * @param {Object} aiModel - AI model configuration from getActiveAiModel()
 * @param {Array} messages - Array of message objects with role and content
 * @param {Object} options - Optional parameters (temperature, max_tokens, etc.)
 * @returns {Promise<Object>} Parsed JSON object from AI response
 * @throws {Error} If response is not valid JSON
 */
export async function callAiModelForJson(aiModel, messages, options = {}) {
  const { returnMetadata = false, ...restOptions } = options || {};
  const response = await callAiModel(aiModel, messages, {
    ...restOptions,
    returnMetadata,
  });
  const responseText = returnMetadata ? String(response?.content || '') : String(response || '');

  let jsonStr = responseText.trim();

  if (jsonStr.startsWith('```json')) {
    jsonStr = jsonStr.replace(/```json\n?/g, '').replace(/```\n?/g, '');
  } else if (jsonStr.startsWith('```')) {
    jsonStr = jsonStr.replace(/```\n?/g, '');
  }

  try {
    const parsed = JSON.parse(jsonStr);
    if (!returnMetadata) {
      return parsed;
    }
    return {
      data: parsed,
      content: responseText,
      usage: response?.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      provider: response?.provider || aiModel?.provider,
      modelName: response?.modelName || aiModel?.modelName,
      modelSource: response?.modelSource || aiModel?._source || 'custom',
      platformModelConfigId: response?.platformModelConfigId || aiModel?.platformModelConfigId || null,
      billingInputCreditsPer1mTokens:
        response?.billingInputCreditsPer1mTokens ?? aiModel?.billingInputCreditsPer1mTokens ?? 0,
      billingOutputCreditsPer1mTokens:
        response?.billingOutputCreditsPer1mTokens ?? aiModel?.billingOutputCreditsPer1mTokens ?? 0,
    };
  } catch (error) {
    throw new Error(`Failed to parse AI response as JSON: ${error.message}`);
  }
}
