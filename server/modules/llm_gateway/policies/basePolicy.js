export class BasePolicy {
    constructor(config = {}) {
        this.id = config.id;
        this.name = config.name || 'Unnamed Policy';
        this.priority = config.priority || 0;
        this.type = 'base';
    }

    async check(_request, _context) {
        throw new Error('check() must be implemented by subclass');
    }

    allow() {
        return { allowed: true };
    }

    deny(reason) {
        return {
            allowed: false,
            reason,
            policyId: this.id,
            policyName: this.name,
        };
    }
}

export default BasePolicy;
