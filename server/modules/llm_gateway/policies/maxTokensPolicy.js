import { BasePolicy } from './basePolicy.js';

export class MaxTokensPolicy extends BasePolicy {
    constructor(config = {}) {
        super(config);
        this.type = 'max_tokens';
        this.maxInputTokens = config.maxInputTokens || null;
        this.maxOutputTokens = config.maxOutputTokens || null;
        this.maxTotalTokens = config.maxTotalTokens || null;
        this.modelLimits = config.modelLimits || {};
    }

    async check(request, context) {
        const requestedMaxTokens = request.max_tokens;
        const model = request.model?.toLowerCase();

        const limits = this.getModelLimits(model);

        if (limits.maxOutputTokens && requestedMaxTokens) {
            if (requestedMaxTokens > limits.maxOutputTokens) {
                return this.deny(
                    `Requested max_tokens (${requestedMaxTokens}) exceeds limit (${limits.maxOutputTokens})`
                );
            }
        }

        if (limits.maxInputTokens && context.estimatedInputTokens) {
            if (context.estimatedInputTokens > limits.maxInputTokens) {
                return this.deny(
                    `Estimated input tokens (${context.estimatedInputTokens}) exceeds limit (${limits.maxInputTokens})`
                );
            }
        }

        if (limits.maxTotalTokens) {
            const estimatedTotal = (context.estimatedInputTokens || 0) + (requestedMaxTokens || 0);
            if (estimatedTotal > limits.maxTotalTokens) {
                return this.deny(
                    `Estimated total tokens (${estimatedTotal}) exceeds limit (${limits.maxTotalTokens})`
                );
            }
        }

        return this.allow();
    }

    getModelLimits(model) {
        if (model && this.modelLimits[model]) {
            return {
                maxInputTokens: this.modelLimits[model].maxInputTokens || this.maxInputTokens,
                maxOutputTokens: this.modelLimits[model].maxOutputTokens || this.maxOutputTokens,
                maxTotalTokens: this.modelLimits[model].maxTotalTokens || this.maxTotalTokens,
            };
        }

        return {
            maxInputTokens: this.maxInputTokens,
            maxOutputTokens: this.maxOutputTokens,
            maxTotalTokens: this.maxTotalTokens,
        };
    }
}

export default MaxTokensPolicy;
