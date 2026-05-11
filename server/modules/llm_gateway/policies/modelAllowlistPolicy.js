import { BasePolicy } from './basePolicy.js';

export class ModelAllowlistPolicy extends BasePolicy {
    constructor(config = {}) {
        super(config);
        this.type = 'model_allowlist';
        this.allowedModels = config.allowedModels || [];
        this.blockedModels = config.blockedModels || [];
        this.allowPatterns = (config.allowPatterns || []).map(p => new RegExp(p, 'i'));
        this.blockPatterns = (config.blockPatterns || []).map(p => new RegExp(p, 'i'));
        this.mode = config.mode || 'allowlist';
    }

    async check(request, _context) {
        const model = request.model?.toLowerCase();
        
        if (!model) {
            return this.deny('Model is required');
        }

        if (this.mode === 'blocklist') {
            return this.checkBlocklist(model);
        }
        
        return this.checkAllowlist(model);
    }

    checkAllowlist(model) {
        if (this.allowedModels.length === 0 && this.allowPatterns.length === 0) {
            return this.allow();
        }

        const exactMatch = this.allowedModels.some(m => m.toLowerCase() === model);
        if (exactMatch) {
            return this.allow();
        }

        const patternMatch = this.allowPatterns.some(p => p.test(model));
        if (patternMatch) {
            return this.allow();
        }

        return this.deny(`Model '${model}' is not in the allowed list`);
    }

    checkBlocklist(model) {
        const exactBlocked = this.blockedModels.some(m => m.toLowerCase() === model);
        if (exactBlocked) {
            return this.deny(`Model '${model}' is blocked`);
        }

        const patternBlocked = this.blockPatterns.some(p => p.test(model));
        if (patternBlocked) {
            return this.deny(`Model '${model}' matches a blocked pattern`);
        }

        return this.allow();
    }
}

export default ModelAllowlistPolicy;
