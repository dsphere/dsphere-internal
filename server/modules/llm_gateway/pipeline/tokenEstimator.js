const CHARS_PER_TOKEN = {
    gpt: 4,
    claude: 3.5,
    default: 4,
};

const MODEL_TOKEN_LIMITS = {
    'gpt-4': { input: 8192, output: 4096 },
    'gpt-4-turbo': { input: 128000, output: 4096 },
    'gpt-4o': { input: 128000, output: 16384 },
    'gpt-4o-mini': { input: 128000, output: 16384 },
    'gpt-3.5-turbo': { input: 16385, output: 4096 },
    'claude-3-opus': { input: 200000, output: 4096 },
    'claude-3-sonnet': { input: 200000, output: 4096 },
    'claude-3-haiku': { input: 200000, output: 4096 },
    'claude-4-opus': { input: 200000, output: 8192 },
    'claude-4-sonnet': { input: 200000, output: 8192 },
    default: { input: 8192, output: 4096 },
};

export class TokenEstimator {
    constructor(options = {}) {
        this.charsPerToken = options.charsPerToken || CHARS_PER_TOKEN;
        this.modelLimits = options.modelLimits || MODEL_TOKEN_LIMITS;
    }

    estimateTokens(content, model = 'default') {
        if (!content) return 0;
        
        const text = typeof content === 'string' ? content : JSON.stringify(content);
        const charsPerToken = this.getCharsPerToken(model);
        
        return Math.ceil(text.length / charsPerToken);
    }

    estimateMessagesTokens(messages, model = 'default') {
        if (!messages || !Array.isArray(messages)) return 0;

        let total = 0;
        
        for (const message of messages) {
            total += 4;

            if (message.content) {
                total += this.estimateTokens(message.content, model);
            }
            
            if (message.name) {
                total += this.estimateTokens(message.name, model);
            }

            if (message.tool_calls) {
                for (const toolCall of message.tool_calls) {
                    total += this.estimateTokens(toolCall.function?.name || '', model);
                    total += this.estimateTokens(toolCall.function?.arguments || '', model);
                }
            }
        }

        total += 2;

        return total;
    }

    estimateToolsTokens(tools, model = 'default') {
        if (!tools || !Array.isArray(tools)) return 0;

        let total = 0;

        for (const tool of tools) {
            if (tool.type === 'function' && tool.function) {
                total += this.estimateTokens(tool.function.name || '', model);
                total += this.estimateTokens(tool.function.description || '', model);
                total += this.estimateTokens(JSON.stringify(tool.function.parameters || {}), model);
            }
        }

        return total;
    }

    estimateRequestTokens(request, model = null) {
        const modelName = model || request.model || 'default';
        
        let total = 0;

        total += this.estimateMessagesTokens(request.messages, modelName);

        if (request.tools) {
            total += this.estimateToolsTokens(request.tools, modelName);
        }

        if (request.system) {
            total += this.estimateTokens(request.system, modelName);
        }

        return total;
    }

    getCharsPerToken(model) {
        if (!model) return this.charsPerToken.default;
        
        const modelLower = model.toLowerCase();
        
        if (modelLower.includes('claude')) {
            return this.charsPerToken.claude;
        }
        if (modelLower.includes('gpt')) {
            return this.charsPerToken.gpt;
        }
        
        return this.charsPerToken.default;
    }

    getModelLimits(model) {
        if (!model) return this.modelLimits.default;
        
        const modelLower = model.toLowerCase();
        
        for (const [key, limits] of Object.entries(this.modelLimits)) {
            if (key !== 'default' && modelLower.includes(key)) {
                return limits;
            }
        }
        
        return this.modelLimits.default;
    }

    validateTokenLimits(request) {
        const model = request.model;
        const limits = this.getModelLimits(model);
        const estimatedInput = this.estimateRequestTokens(request, model);
        const requestedOutput = request.max_tokens || limits.output;
        
        const result = {
            valid: true,
            estimatedInputTokens: estimatedInput,
            requestedOutputTokens: requestedOutput,
            inputLimit: limits.input,
            outputLimit: limits.output,
            warnings: [],
            errors: [],
        };

        if (estimatedInput > limits.input) {
            result.valid = false;
            result.errors.push(
                `Estimated input tokens (${estimatedInput}) exceeds model limit (${limits.input})`
            );
        }

        if (requestedOutput > limits.output) {
            result.valid = false;
            result.errors.push(
                `Requested output tokens (${requestedOutput}) exceeds model limit (${limits.output})`
            );
        }

        if (estimatedInput > limits.input * 0.9) {
            result.warnings.push(
                `Input tokens (${estimatedInput}) approaching model limit (${limits.input})`
            );
        }

        return result;
    }

    estimateCost(inputTokens, outputTokens, model) {
        const pricing = this.getModelPricing(model);
        
        const inputCost = (inputTokens / 1_000_000) * pricing.input;
        const outputCost = (outputTokens / 1_000_000) * pricing.output;
        
        return {
            inputCost,
            outputCost,
            totalCost: inputCost + outputCost,
            currency: 'USD',
        };
    }

    getModelPricing(model) {
        const pricing = {
            'gpt-4o': { input: 2.50, output: 10.00 },
            'gpt-4o-mini': { input: 0.15, output: 0.60 },
            'gpt-4-turbo': { input: 10.00, output: 30.00 },
            'gpt-4': { input: 30.00, output: 60.00 },
            'gpt-3.5-turbo': { input: 0.50, output: 1.50 },
            'claude-3-opus': { input: 15.00, output: 75.00 },
            'claude-3-sonnet': { input: 3.00, output: 15.00 },
            'claude-3-haiku': { input: 0.25, output: 1.25 },
            'claude-4-opus': { input: 15.00, output: 75.00 },
            'claude-4-sonnet': { input: 3.00, output: 15.00 },
            default: { input: 1.00, output: 3.00 },
        };

        if (!model) return pricing.default;
        
        const modelLower = model.toLowerCase();
        
        for (const [key, price] of Object.entries(pricing)) {
            if (key !== 'default' && modelLower.includes(key)) {
                return price;
            }
        }
        
        return pricing.default;
    }
}

export const tokenEstimator = new TokenEstimator();
export default tokenEstimator;
