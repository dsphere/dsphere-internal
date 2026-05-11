import { BaseAdapter } from './baseAdapter.js';

let AnthropicSDK = null;
let sdkLoadAttempted = false;

async function loadAnthropicSDK() {
    if (sdkLoadAttempted) return AnthropicSDK;
    sdkLoadAttempted = true;
    try {
        // eslint-disable-next-line import/no-unresolved
        const module = await import('@anthropic-ai/sdk');
        AnthropicSDK = module.default;
    } catch {
        AnthropicSDK = null;
    }
    return AnthropicSDK;
}

export class AnthropicAdapter extends BaseAdapter {
    constructor(config = {}) {
        super({ ...config, name: 'anthropic' });
        this.client = null;
        this.modelPatterns = [
            /^claude-/i,
        ];
    }

    async getClient(config = {}) {
        const Anthropic = await loadAnthropicSDK();
        if (!Anthropic) {
            throw new Error('Anthropic SDK is not installed. Run: npm install @anthropic-ai/sdk');
        }
        
        const apiKey = config.apiKey || this.apiKey;
        const baseURL = config.baseURL || this.baseURL;
        
        const clientConfig = { apiKey };
        if (baseURL) {
            clientConfig.baseURL = baseURL;
        }
        
        return new Anthropic(clientConfig);
    }

    supports(model) {
        if (!model) return false;
        return this.modelPatterns.some(pattern => pattern.test(model));
    }

    async send(request) {
        const client = await this.getClient(request.config);
        
        try {
            const messageBody = this.buildMessageBody(request);
            const response = await client.messages.create(messageBody);
            return this.normalizeAnthropicResponse(response);
        } catch (error) {
            throw this.handleError(error);
        }
    }

    async *stream(request) {
        const client = await this.getClient(request.config);
        
        try {
            const messageBody = this.buildMessageBody(request);
            
            const stream = await client.messages.stream(messageBody);
            
            for await (const event of stream) {
                if (event.type === 'content_block_delta') {
                    yield {
                        content: event.delta?.text || '',
                        type: 'content_block_delta',
                    };
                } else if (event.type === 'message_delta') {
                    yield {
                        finishReason: event.delta?.stop_reason,
                        usage: event.usage ? {
                            outputTokens: event.usage.output_tokens,
                        } : undefined,
                        type: 'message_delta',
                    };
                } else if (event.type === 'message_start') {
                    yield {
                        id: event.message?.id,
                        model: event.message?.model,
                        usage: event.message?.usage ? {
                            inputTokens: event.message.usage.input_tokens,
                        } : undefined,
                        type: 'message_start',
                    };
                }
            }
        } catch (error) {
            throw this.handleError(error);
        }
    }

    buildMessageBody(request) {
        const messages = this.convertMessages(request.messages || []);
        const systemMessage = this.extractSystemMessage(request.messages || []);
        
        const body = {
            model: request.model,
            messages,
            max_tokens: request.max_tokens || 4096,
        };

        if (systemMessage) {
            body.system = systemMessage;
        }

        if (request.temperature !== undefined) {
            body.temperature = request.temperature;
        }

        if (request.tools && request.tools.length > 0) {
            body.tools = this.convertTools(request.tools);
        }

        if (request.top_p !== undefined) {
            body.top_p = request.top_p;
        }

        if (request.stop) {
            body.stop_sequences = Array.isArray(request.stop) ? request.stop : [request.stop];
        }

        return body;
    }

    convertMessages(messages) {
        return messages
            .filter(m => m.role !== 'system')
            .map(m => ({
                role: m.role === 'assistant' ? 'assistant' : 'user',
                content: m.content,
            }));
    }

    extractSystemMessage(messages) {
        const systemMsg = messages.find(m => m.role === 'system');
        return systemMsg?.content || null;
    }

    convertTools(tools) {
        return tools.map(tool => {
            if (tool.type === 'function') {
                return {
                    name: tool.function.name,
                    description: tool.function.description,
                    input_schema: tool.function.parameters,
                };
            }
            return tool;
        });
    }

    normalizeAnthropicResponse(response) {
        const textContent = response.content?.find(c => c.type === 'text');
        const toolUse = response.content?.filter(c => c.type === 'tool_use');
        
        return {
            id: response.id,
            model: response.model,
            content: textContent?.text || '',
            role: 'assistant',
            finishReason: response.stop_reason,
            toolCalls: toolUse?.length > 0 ? toolUse.map(t => ({
                id: t.id,
                type: 'function',
                function: {
                    name: t.name,
                    arguments: JSON.stringify(t.input),
                },
            })) : undefined,
            usage: response.usage,
        };
    }

    normalizeUsage(rawUsage) {
        if (!rawUsage) {
            return {
                inputTokens: 0,
                outputTokens: 0,
                totalTokens: 0,
            };
        }

        const inputTokens = rawUsage.input_tokens || 0;
        const outputTokens = rawUsage.output_tokens || 0;

        return {
            inputTokens,
            outputTokens,
            totalTokens: inputTokens + outputTokens,
        };
    }

    handleError(error) {
        const normalizedError = super.handleError(error);
        
        if (AnthropicSDK && error instanceof AnthropicSDK.APIError) {
            normalizedError.status = error.status;
            normalizedError.code = error.error?.type || 'ANTHROPIC_API_ERROR';
            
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

export default AnthropicAdapter;
