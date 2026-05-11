/**
 * MiniMax Adapter
 *
 * Encapsulates MiniMax-specific logic:
 * - System message deduplication (MiniMax requires exactly 1 system message)
 * - Context window truncation (max 6 turns)
 * - Options sanitization (no temperature=0, requires max_tokens)
 * - Detailed error handling with rich logging
 */

import { GenericOpenAICompatibleAdapter } from './genericOpenAICompatibleAdapter.js';
import { getModelCapabilities } from '../providerCapabilities.js';

const logger = {
  info: (msg, meta) => console.info(`[MiniMax Adapter] ${msg}`, meta || ''),
  warn: (msg, meta) => console.warn(`[MiniMax Adapter] ${msg}`, meta || ''),
  error: (msg, meta) => console.error(`[MiniMax Adapter] ${msg}`, meta || ''),
};

export class MinimaxAdapter extends GenericOpenAICompatibleAdapter {
  constructor(config = {}) {
    super({ ...config, name: 'minimax' });
    this.provider = 'minimax';
  }

  /**
   * Check if this adapter supports the given model
   */
  supports(model) {
    if (!model) return false;
    const modelLower = String(model).toLowerCase();
    return modelLower.includes('minimax') || modelLower.includes('abab');
  }

  /**
   * Preprocess messages and options before sending
   * @param {Array} messages
   * @param {Object} options
   * @param {string} [modelName] - specific model name for model-level capability overrides
   */
  preprocess(messages, options = {}, modelName = null) {
    const caps = getModelCapabilities(modelName, this.provider);

    // 1. Deduplicate system messages if needed
    let processedMessages = messages;
    if (!caps.supportsMultipleSystemMessages) {
      processedMessages = this.deduplicateSystemMessages(messages);
    }

    // 2. Truncate context window if needed (use model-specific or provider default)
    const maxTurns = caps.maxContextTurns;
    processedMessages = this.truncateContextWindow(processedMessages, maxTurns);

    // 3. Sanitize options
    const sanitizedOptions = this.sanitizeOptions(options, modelName);

    return { messages: processedMessages, options: sanitizedOptions };
  }

  /**
   * Deduplicate system messages - MiniMax requires exactly 1 system message
   * Merges multiple system messages into one
   */
  deduplicateSystemMessages(messages) {
    if (!Array.isArray(messages)) return messages;

    const systemMsgIndices = [];
    for (let i = 0; i < messages.length; i++) {
      if (messages[i]?.role === 'system') {
        systemMsgIndices.push(i);
      }
    }

    if (systemMsgIndices.length <= 1) {
      return messages; // No deduplication needed
    }

    logger.warn('MiniMax: deduplicating system messages', {
      originalCount: systemMsgIndices.length,
      indices: systemMsgIndices,
    });

    // Merge all system messages into one
    const mergedContent = systemMsgIndices
      .map(i => String(messages[i]?.content || ''))
      .join('\n\n');

    const result = [...messages];
    const keptIndex = systemMsgIndices[0];
    result[keptIndex] = { role: 'system', content: mergedContent };

    // Remove other system messages (in reverse order to maintain indices)
    for (let i = systemMsgIndices.length - 1; i > 0; i--) {
      result.splice(systemMsgIndices[i], 1);
    }

    return result;
  }

  /**
   * Truncate context window - keep system messages + last N turns
   */
  truncateContextWindow(messages, maxTurns) {
    if (!Array.isArray(messages)) return messages;

    const systemMessages = messages.filter(m => m.role === 'system');
    const nonSystemMessages = messages.filter(m => m.role !== 'system');

    if (nonSystemMessages.length <= maxTurns) {
      return messages; // No truncation needed
    }

    logger.info('MiniMax: truncating context window', {
      originalTurns: nonSystemMessages.length,
      maxTurns,
      keepingSystemMessages: systemMessages.length,
    });

    // Keep system messages + last N turns
    return [
      ...systemMessages,
      ...nonSystemMessages.slice(-maxTurns),
    ];
  }

  /**
   * Sanitize model options for MiniMax
   * - Remove temperature=0 (MiniMax rejects this)
   * - Ensure max_tokens is set
   */
  sanitizeOptions(options = {}, modelName = null) {
    const result = { ...options };
    const caps = getModelCapabilities(modelName, this.provider);

    // MiniMax rejects temperature=0
    if (!caps.supportsTemperatureZero && Number(result.temperature) === 0) {
      logger.warn('MiniMax: removing temperature=0 (not supported)');
      delete result.temperature;
    }

    // MiniMax requires max_tokens
    if (caps.requiresMaxTokens && (result.max_tokens == null || result.max_tokens === '')) {
      logger.info('MiniMax: setting default max_tokens=4096 (required)');
      result.max_tokens = 4096;
    }

    return result;
  }

  /**
   * Send request with MiniMax-specific preprocessing
   */
  async send(request) {
    try {
      const { messages: processedMessages, options: processedOptions } = this.preprocess(
        request.messages || [],
        {
          temperature: request.temperature,
          max_tokens: request.max_tokens,
          top_p: request.top_p,
          frequency_penalty: request.frequency_penalty,
          presence_penalty: request.presence_penalty,
        }
      );

      logger.info('MiniMax: sending request', {
        originalMessageCount: request.messages?.length || 0,
        processedMessageCount: processedMessages.length,
        model: request.model,
        hasTemperature: processedOptions.temperature !== undefined,
        max_tokens: processedOptions.max_tokens,
      });

      const result = await this.openaiAdapter.send({
        ...request,
        messages: processedMessages,
        ...processedOptions,
      });

      logger.info('MiniMax: received response', {
        model: request.model,
        contentLength: result.content?.length || 0,
      });

      return result;
    } catch (error) {
      throw this.handleProviderError(error, request);
    }
  }

  /**
   * Handle MiniMax-specific errors with detailed logging
   */
  handleProviderError(error, request) {
    const errorMessage = String(
      error?.error?.message ||
      error?.message ||
      ''
    );

    const isMiniMaxError = errorMessage.includes('(2013)') ||
                           errorMessage.includes('invalid chat setting') ||
                           errorMessage.includes('context window');

    if (isMiniMaxError) {
      logger.error('MiniMax: provider-specific error', {
        provider: 'minimax',
        model: request?.model,
        errorCode: errorMessage.includes('(2013)') ? '2013' : 'unknown',
        errorType: errorMessage.includes('invalid chat setting')
          ? 'invalid_chat_setting'
          : errorMessage.includes('context window')
            ? 'context_window_exceeded'
            : 'unknown',
        errorMessage,
        requestId: request?.metadata?.requestId,
        hasTemperature0: request?.temperature === 0,
        hasMaxTokens: request?.max_tokens != null,
        messageCount: request?.messages?.length,
      });

      // Build detailed error for upstream
      const detailedError = new Error(
        `[MiniMax] Provider error: ${errorMessage}. ` +
        `Model: ${request?.model}, ` +
        `Temperature: ${request?.temperature}, ` +
        `MaxTokens: ${request?.max_tokens}, ` +
        `RequestId: ${request?.metadata?.requestId}`
      );
      detailedError.code = 'MINIMAX_PROVIDER_ERROR';
      detailedError.status = error?.status || 400;
      detailedError.provider = 'minimax';
      detailedError.originalError = error;

      return detailedError;
    }

    // Non-MiniMax-specific error, still log and wrap
    logger.error('MiniMax: unexpected error', {
      provider: 'minimax',
      model: request?.model,
      errorMessage,
      errorCode: error?.code,
      status: error?.status,
      requestId: request?.metadata?.requestId,
    });

    return error;
  }

  /**
   * Stream request with MiniMax-specific preprocessing
   */
  async *stream(request) {
    try {
      const { messages: processedMessages, options: processedOptions } = this.preprocess(
        request.messages || [],
        {
          temperature: request.temperature,
          max_tokens: request.max_tokens,
        }
      );

      logger.info('MiniMax: streaming request', {
        model: request.model,
        messageCount: processedMessages.length,
      });

      yield* this.openaiAdapter.stream({
        ...request,
        messages: processedMessages,
        ...processedOptions,
      });
    } catch (error) {
      throw this.handleProviderError(error, request);
    }
  }
}

export default MinimaxAdapter;
