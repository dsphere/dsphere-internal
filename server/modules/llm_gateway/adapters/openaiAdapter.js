import OpenAI from 'openai';
import { BaseAdapter } from './baseAdapter.js';

export class OpenAIAdapter extends BaseAdapter {
    constructor(config = {}) {
        super({ ...config, name: 'openai' });
        this.client = null;
        this.modelPatterns = [
            /^gpt-/i,
            /^o1/i,
            /^o3/i,
            /^text-/i,
            /^davinci/i,
            /^curie/i,
            /^babbage/i,
            /^ada/i,
        ];
    }

    getClient(config = {}) {
        const baseURL = config.baseURL || this.baseURL || 'https://api.openai.com/v1';
        const apiKey = config.apiKey || this.apiKey;
        
        return new OpenAI({
            baseURL,
            apiKey,
            timeout: config.timeout || this.timeout,
            maxRetries: config.maxRetries || this.maxRetries,
        });
    }

    supports(model) {
        if (!model) return false;
        return this.modelPatterns.some(pattern => pattern.test(model));
    }

    async send(request) {
        const client = this.getClient(request.config);
        
        try {
            const completionBody = this.buildCompletionBody(request);
            const response = await client.chat.completions.create(completionBody);
            return this.normalizeResponse(response);
        } catch (error) {
            throw this.handleError(error);
        }
    }

    async *stream(request) {
        const client = this.getClient(request.config);
        
        try {
            const completionBody = this.buildCompletionBody(request);
            completionBody.stream = true;
            
            const stream = await client.chat.completions.create(completionBody);
            
            for await (const chunk of stream) {
                const delta = chunk.choices?.[0]?.delta;
                
                yield {
                    id: chunk.id,
                    model: chunk.model,
                    content: delta?.content || '',
                    role: delta?.role,
                    toolCalls: delta?.tool_calls,
                    finishReason: chunk.choices?.[0]?.finish_reason,
                    usage: chunk.usage,
                };
            }
        } catch (error) {
            throw this.handleError(error);
        }
    }

    buildCompletionBody(request) {
        const body = {
            model: request.model,
            messages: request.messages || [],
        };

        if (request.temperature !== undefined) {
            body.temperature = request.temperature;
        }
        
        if (request.max_tokens !== undefined) {
            body.max_tokens = request.max_tokens;
        }
        
        if (request.tools && request.tools.length > 0) {
            body.tools = request.tools;
        }
        
        if (request.tool_choice) {
            body.tool_choice = request.tool_choice;
        }

        if (request.top_p !== undefined) {
            body.top_p = request.top_p;
        }

        if (request.frequency_penalty !== undefined) {
            body.frequency_penalty = request.frequency_penalty;
        }

        if (request.presence_penalty !== undefined) {
            body.presence_penalty = request.presence_penalty;
        }

        if (request.stop) {
            body.stop = request.stop;
        }

        if (request.response_format) {
            body.response_format = request.response_format;
        }

        return body;
    }

    handleError(error) {
        const normalizedError = super.handleError(error);
        
        if (error instanceof OpenAI.APIError) {
            normalizedError.status = error.status;
            normalizedError.code = error.code || 'OPENAI_API_ERROR';
            
            if (error.status === 401) {
                normalizedError.code = 'AUTHENTICATION_ERROR';
            } else if (error.status === 429) {
                normalizedError.code = 'RATE_LIMIT_ERROR';
            } else if (error.status === 400) {
                normalizedError.code = 'INVALID_REQUEST_ERROR';
            }
        }
        
        return normalizedError;
    }
}

export default OpenAIAdapter;
