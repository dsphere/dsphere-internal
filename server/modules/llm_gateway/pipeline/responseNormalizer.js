export class ResponseNormalizer {
    normalize(response, _provider = 'openai') {
        const normalized = {
            id: response.id,
            model: response.model,
            content: this.extractContent(response),
            role: response.role || 'assistant',
            finishReason: this.normalizeFinishReason(response.finishReason || response.finish_reason),
            usage: this.normalizeUsage(response.usage),
            metadata: response.metadata || {},
        };

        if (response.toolCalls || response.tool_calls) {
            normalized.toolCalls = this.normalizeToolCalls(response.toolCalls || response.tool_calls);
        }

        return normalized;
    }

    extractContent(response) {
        if (response.content !== undefined) {
            return response.content;
        }

        if (response.choices?.[0]?.message?.content !== undefined) {
            return response.choices[0].message.content;
        }

        if (response.choices?.[0]?.text !== undefined) {
            return response.choices[0].text;
        }

        return '';
    }

    normalizeFinishReason(finishReason) {
        if (!finishReason) return null;

        const reasonMap = {
            'stop': 'stop',
            'end_turn': 'stop',
            'length': 'length',
            'max_tokens': 'length',
            'tool_calls': 'tool_calls',
            'tool_use': 'tool_calls',
            'function_call': 'tool_calls',
            'content_filter': 'content_filter',
        };

        return reasonMap[finishReason] || finishReason;
    }

    normalizeUsage(usage) {
        if (!usage) {
            return {
                inputTokens: 0,
                outputTokens: 0,
                totalTokens: 0,
            };
        }

        const inputTokens = usage.prompt_tokens || usage.input_tokens || usage.inputTokens || 0;
        const outputTokens = usage.completion_tokens || usage.output_tokens || usage.outputTokens || 0;
        const totalTokens = usage.total_tokens || usage.totalTokens || (inputTokens + outputTokens);

        return {
            inputTokens,
            outputTokens,
            totalTokens,
        };
    }

    normalizeToolCalls(toolCalls) {
        if (!toolCalls || !Array.isArray(toolCalls)) return undefined;

        return toolCalls.map(tc => ({
            id: tc.id,
            type: 'function',
            function: {
                name: tc.function?.name || tc.name,
                arguments: typeof tc.function?.arguments === 'string' 
                    ? tc.function.arguments 
                    : JSON.stringify(tc.function?.arguments || tc.input || {}),
            },
        }));
    }

    normalizeStreamChunk(chunk, _provider = 'openai') {
        const normalized = {
            id: chunk.id,
            model: chunk.model,
            content: '',
            finishReason: null,
            usage: null,
        };

        if (chunk.content !== undefined) {
            normalized.content = chunk.content;
        } else if (chunk.choices?.[0]?.delta?.content !== undefined) {
            normalized.content = chunk.choices[0].delta.content;
        }

        if (chunk.finishReason || chunk.choices?.[0]?.finish_reason) {
            normalized.finishReason = this.normalizeFinishReason(
                chunk.finishReason || chunk.choices?.[0]?.finish_reason
            );
        }

        if (chunk.usage) {
            normalized.usage = this.normalizeUsage(chunk.usage);
        }

        if (chunk.toolCalls || chunk.choices?.[0]?.delta?.tool_calls) {
            normalized.toolCalls = chunk.toolCalls || chunk.choices[0].delta.tool_calls;
        }

        return normalized;
    }

    mergeStreamChunks(chunks) {
        const merged = {
            id: null,
            model: null,
            content: '',
            role: 'assistant',
            finishReason: null,
            toolCalls: [],
            usage: {
                inputTokens: 0,
                outputTokens: 0,
                totalTokens: 0,
            },
        };

        for (const chunk of chunks) {
            if (chunk.id && !merged.id) {
                merged.id = chunk.id;
            }
            if (chunk.model && !merged.model) {
                merged.model = chunk.model;
            }
            if (chunk.content) {
                merged.content += chunk.content;
            }
            if (chunk.finishReason) {
                merged.finishReason = chunk.finishReason;
            }
            if (chunk.toolCalls?.length) {
                merged.toolCalls.push(...chunk.toolCalls);
            }
            if (chunk.usage) {
                merged.usage = chunk.usage;
            }
        }

        if (merged.toolCalls.length === 0) {
            delete merged.toolCalls;
        }

        return merged;
    }
}

export const responseNormalizer = new ResponseNormalizer();
export default responseNormalizer;
