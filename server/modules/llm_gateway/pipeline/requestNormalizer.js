export class RequestNormalizer {
    normalize(request) {
        const normalized = {
            model: this.normalizeModel(request.model),
            messages: this.normalizeMessages(request.messages),
            stream: Boolean(request.stream),
            metadata: this.normalizeMetadata(request.metadata),
        };

        if (request.prompt && !request.messages?.length) {
            normalized.messages = [{
                role: 'user',
                content: request.prompt,
            }];
        }

        if (request.temperature !== undefined) {
            normalized.temperature = this.normalizeTemperature(request.temperature);
        }

        if (request.max_tokens !== undefined) {
            normalized.max_tokens = this.normalizeMaxTokens(request.max_tokens);
        }

        if (request.tools?.length > 0) {
            normalized.tools = this.normalizeTools(request.tools);
        }

        if (request.tool_choice) {
            normalized.tool_choice = request.tool_choice;
        }

        if (request.top_p !== undefined) {
            normalized.top_p = Math.max(0, Math.min(1, request.top_p));
        }

        if (request.frequency_penalty !== undefined) {
            normalized.frequency_penalty = Math.max(-2, Math.min(2, request.frequency_penalty));
        }

        if (request.presence_penalty !== undefined) {
            normalized.presence_penalty = Math.max(-2, Math.min(2, request.presence_penalty));
        }

        if (request.stop) {
            normalized.stop = Array.isArray(request.stop) ? request.stop : [request.stop];
        }

        if (request.response_format) {
            normalized.response_format = request.response_format;
        }

        return normalized;
    }

    normalizeModel(model) {
        if (!model || typeof model !== 'string') {
            throw new Error('Model is required and must be a string');
        }
        return model.trim();
    }

    normalizeMessages(messages) {
        if (!messages || !Array.isArray(messages)) {
            return [];
        }

        return messages.map((msg, index) => {
            if (!msg.role) {
                throw new Error(`Message at index ${index} is missing role`);
            }

            const normalizedMsg = {
                role: this.normalizeRole(msg.role),
                content: this.normalizeContent(msg.content),
            };

            if (msg.name) {
                normalizedMsg.name = msg.name;
            }

            if (msg.tool_calls) {
                normalizedMsg.tool_calls = msg.tool_calls;
            }

            if (msg.tool_call_id) {
                normalizedMsg.tool_call_id = msg.tool_call_id;
            }

            return normalizedMsg;
        });
    }

    normalizeRole(role) {
        const validRoles = ['system', 'user', 'assistant', 'tool'];
        const normalized = String(role).toLowerCase().trim();
        
        if (!validRoles.includes(normalized)) {
            throw new Error(`Invalid role: ${role}. Must be one of: ${validRoles.join(', ')}`);
        }
        
        return normalized;
    }

    normalizeContent(content) {
        if (content === null || content === undefined) {
            return '';
        }
        
        if (typeof content === 'string') {
            return content;
        }
        
        if (Array.isArray(content)) {
            return content;
        }
        
        return JSON.stringify(content);
    }

    normalizeTemperature(temperature) {
        const temp = Number(temperature);
        if (isNaN(temp)) return 1;
        return Math.max(0, Math.min(2, temp));
    }

    normalizeMaxTokens(maxTokens) {
        const tokens = parseInt(maxTokens, 10);
        if (isNaN(tokens) || tokens <= 0) return undefined;
        return tokens;
    }

    normalizeTools(tools) {
        if (!Array.isArray(tools)) return [];

        return tools.map(tool => {
            if (tool.type === 'function' && tool.function) {
                return {
                    type: 'function',
                    function: {
                        name: tool.function.name,
                        description: tool.function.description,
                        parameters: tool.function.parameters || { type: 'object', properties: {} },
                    },
                };
            }
            return tool;
        });
    }

    normalizeMetadata(metadata) {
        if (!metadata || typeof metadata !== 'object') {
            return {};
        }

        return {
            tenantId: metadata.tenantId || null,
            userId: metadata.userId || null,
            requestId: metadata.requestId || null,
            operation: metadata.operation || null,
            pageContext: metadata.pageContext || null,
            ...metadata,
        };
    }

    extractTextContent(messages) {
        if (!messages || !Array.isArray(messages)) return '';
        
        return messages
            .map(msg => {
                if (typeof msg.content === 'string') {
                    return msg.content;
                }
                if (Array.isArray(msg.content)) {
                    return msg.content
                        .filter(c => c.type === 'text')
                        .map(c => c.text)
                        .join('\n');
                }
                return '';
            })
            .join('\n');
    }
}

export const requestNormalizer = new RequestNormalizer();
export default requestNormalizer;
