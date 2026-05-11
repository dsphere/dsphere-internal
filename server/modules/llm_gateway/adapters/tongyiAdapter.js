/**
 * Tongyi/Qianwen Adapter
 *
 * Encapsulates Tongyi-specific logic:
 * - Detailed error handling when tools parameter is not supported
 * - NO silent fallback - all errors are logged and thrown with details
 *
 * Note: Tongyi may return MultiModalParameters errors when tools are not supported.
 * Instead of silently falling back to no-tools mode, we log detailed error and throw.
 */

import { BaseAdapter } from './baseAdapter.js';
import { OpenAIAdapter } from './openaiAdapter.js';

const logger = {
  info: (msg, meta) => console.info(`[Tongyi Adapter] ${msg}`, meta || ''),
  warn: (msg, meta) => console.warn(`[Tongyi Adapter] ${msg}`, meta || ''),
  error: (msg, meta) => console.error(`[Tongyi Adapter] ${msg}`, meta || ''),
};

export class TongyiAdapter extends BaseAdapter {
  constructor(config = {}) {
    super({ ...config, name: 'tongyi' });
    this.provider = 'tongyi';
    this.openaiAdapter = new OpenAIAdapter(config);
  }

  /**
   * Check if this adapter supports the given model
   */
  supports(model) {
    if (!model) return false;
    const modelLower = String(model).toLowerCase();
    return modelLower.includes('qwen') ||
           modelLower.includes('tongyi') ||
           modelLower.includes('dashscope');
  }

  /**
   * Send request with Tongyi-specific error handling
   *
   * IMPORTANT: NO FALLBACK - if tools parameter is not supported, throw detailed error
   */
  async send(request) {
    try {
      logger.info('Tongyi: sending request', {
        model: request.model,
        hasTools: request.tools && request.tools.length > 0,
        toolCount: request.tools?.length || 0,
        requestId: request.metadata?.requestId,
      });

      const result = await this.openaiAdapter.send(request);

      logger.info('Tongyi: received response', {
        model: request.model,
        contentLength: result.content?.length || 0,
      });

      return result;
    } catch (error) {
      throw this.handleProviderError(error, request);
    }
  }

  /**
   * Handle Tongyi-specific errors with detailed logging
   *
   * NO FALLBACK - throws detailed error instead of silently retrying without tools
   */
  handleProviderError(error, request) {
    const errorMessage = String(
      error?.error?.message ||
      error?.message ||
      ''
    );

    const isMultiModalParametersError = errorMessage.includes('MultiModalParameters');
    const isToolsNotSupportedError = errorMessage.includes('does not support') &&
                                     errorMessage.includes('tools');

    if (isMultiModalParametersError || isToolsNotSupportedError) {
      logger.error('Tongyi: tools parameter not supported by provider', {
        provider: 'tongyi',
        model: request?.model,
        errorMessage,
        errorCode: 'TOOLS_NOT_SUPPORTED',
        hasTools: request?.tools && request.tools.length > 0,
        toolCount: request?.tools?.length || 0,
        requestId: request?.metadata?.requestId,
        tenantId: request?.metadata?.tenantId,
        userId: request?.metadata?.userId,
        operation: request?.metadata?.operation,
        // Log tool names for debugging
        tools: request?.tools?.map(t => t.function?.name || t.name) || [],
      });

      // Build detailed error for upstream - NO FALLBACK
      const toolNames = request?.tools?.map(t => t.function?.name || t.name).join(', ') || 'none';
      const detailedError = new Error(
        `[Tongyi] Tools parameter not supported for model ${request?.model}. ` +
        `Error: ${errorMessage}. ` +
        `Requested tools: ${toolNames}. ` +
        `RequestId: ${request?.metadata?.requestId}. ` +
        `Please check model configuration or remove tools from request.`
      );
      detailedError.code = 'TOOLS_NOT_SUPPORTED';
      detailedError.status = error?.status || 400;
      detailedError.provider = 'tongyi';
      detailedError.originalError = error;
      detailedError.details = {
        model: request?.model,
        toolCount: request?.tools?.length || 0,
        tools: request?.tools?.map(t => t.function?.name || t.name) || [],
        requestId: request?.metadata?.requestId,
      };

      return detailedError;
    }

    // Other Tongyi-specific errors
    logger.error('Tongyi: provider error', {
      provider: 'tongyi',
      model: request?.model,
      errorMessage,
      errorCode: error?.code,
      status: error?.status,
      requestId: request?.metadata?.requestId,
      hasTools: request?.tools && request.tools.length > 0,
    });

    // Wrap other errors with context
    const wrappedError = new Error(
      `[Tongyi] Error: ${errorMessage}. Model: ${request?.model}, RequestId: ${request?.metadata?.requestId}`
    );
    wrappedError.code = error?.code || 'TONGYI_ERROR';
    wrappedError.status = error?.status || 500;
    wrappedError.provider = 'tongyi';
    wrappedError.originalError = error;

    return wrappedError;
  }

  /**
   * Stream request with Tongyi-specific error handling
   */
  async *stream(request) {
    try {
      logger.info('Tongyi: streaming request', {
        model: request.model,
        hasTools: request.tools && request.tools.length > 0,
        requestId: request.metadata?.requestId,
      });

      yield* this.openaiAdapter.stream(request);
    } catch (error) {
      throw this.handleProviderError(error, request);
    }
  }
}

export default TongyiAdapter;
