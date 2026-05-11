export class BaseAdapter {
    constructor(config = {}) {
        this.name = config.name || 'base';
        this.baseURL = config.baseURL;
        this.apiKey = config.apiKey;
        this.timeout = config.timeout || 30000;
        this.maxRetries = config.maxRetries || 2;
    }

    supports(_model) {
        throw new Error('supports() must be implemented by subclass');
    }

    async send(_request) {
        throw new Error('send() must be implemented by subclass');
    }

    async *stream(_request) {
        throw new Error('stream() must be implemented by subclass');
    }

    normalizeUsage(rawUsage) {
        if (!rawUsage) {
            return {
                inputTokens: 0,
                outputTokens: 0,
                totalTokens: 0,
            };
        }

        return {
            inputTokens: rawUsage.prompt_tokens || rawUsage.input_tokens || 0,
            outputTokens: rawUsage.completion_tokens || rawUsage.output_tokens || 0,
            totalTokens: rawUsage.total_tokens || 
                (rawUsage.prompt_tokens || rawUsage.input_tokens || 0) + 
                (rawUsage.completion_tokens || rawUsage.output_tokens || 0),
        };
    }

    normalizeResponse(rawResponse) {
        const choice = rawResponse.choices?.[0];
        
        return {
            id: rawResponse.id,
            model: rawResponse.model,
            content: choice?.message?.content || '',
            role: choice?.message?.role || 'assistant',
            finishReason: choice?.finish_reason,
            toolCalls: choice?.message?.tool_calls,
            usage: rawResponse.usage,
        };
    }

    handleError(error) {
        const normalizedError = new Error(error.message || 'Unknown adapter error');
        normalizedError.code = error.code || 'ADAPTER_ERROR';
        normalizedError.status = error.status || error.statusCode;
        normalizedError.provider = this.name;
        
        if (error.response?.data) {
            normalizedError.providerError = error.response.data;
        }
        
        return normalizedError;
    }

    isRetryableError(error) {
        const retryableCodes = ['ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED'];
        const retryableStatuses = [429, 500, 502, 503, 504];
        
        if (retryableCodes.includes(error.code)) return true;
        if (retryableStatuses.includes(error.status)) return true;
        
        return false;
    }
}

export default BaseAdapter;
