import { BasePolicy } from './basePolicy.js';

const rateLimitStore = new Map();

export class RateLimitPolicy extends BasePolicy {
    constructor(config = {}) {
        super(config);
        this.type = 'rate_limit';
        this.maxRequests = config.maxRequests || 100;
        this.windowMs = config.windowMs || 60000;
        this.scope = config.scope || 'user';
        this.keyPrefix = config.keyPrefix || 'ratelimit';
    }

    async check(request, context) {
        const key = this.getKey(context);
        const now = Date.now();
        
        let record = rateLimitStore.get(key);
        
        if (!record || now - record.windowStart >= this.windowMs) {
            record = {
                count: 0,
                windowStart: now,
            };
        }

        record.count++;

        if (record.count > this.maxRequests) {
            const resetTime = record.windowStart + this.windowMs;
            const retryAfter = Math.ceil((resetTime - now) / 1000);
            
            return this.deny(
                `Rate limit exceeded. Max ${this.maxRequests} requests per ${this.windowMs / 1000}s. Retry after ${retryAfter}s.`
            );
        }

        rateLimitStore.set(key, record);
        
        return this.allow();
    }

    getKey(context) {
        const { tenantId, userId } = context;
        
        switch (this.scope) {
            case 'tenant':
                return `${this.keyPrefix}:tenant:${tenantId}`;
            case 'user':
            default:
                return `${this.keyPrefix}:user:${tenantId}:${userId}`;
        }
    }

    static clearStore() {
        rateLimitStore.clear();
    }

    static cleanupExpired(maxAgeMs = 300000) {
        const now = Date.now();
        for (const [key, record] of rateLimitStore) {
            if (now - record.windowStart > maxAgeMs) {
                rateLimitStore.delete(key);
            }
        }
    }
}

setInterval(() => {
    RateLimitPolicy.cleanupExpired();
}, 60000);

export default RateLimitPolicy;
