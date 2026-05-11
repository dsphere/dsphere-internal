import { describe, it, expect, beforeEach } from '@jest/globals';
import { ModelAllowlistPolicy } from '../policies/modelAllowlistPolicy.js';
import { RateLimitPolicy } from '../policies/rateLimitPolicy.js';
import { MaxTokensPolicy } from '../policies/maxTokensPolicy.js';

describe('Policy Engine', () => {
    describe('ModelAllowlistPolicy', () => {
        it('should allow models in the allowlist', async () => {
            const policy = new ModelAllowlistPolicy({
                allowedModels: ['gpt-4o', 'gpt-3.5-turbo'],
                mode: 'allowlist',
            });

            const result = await policy.check({ model: 'gpt-4o' }, {});
            expect(result.allowed).toBe(true);
        });

        it('should deny models not in the allowlist', async () => {
            const policy = new ModelAllowlistPolicy({
                allowedModels: ['gpt-4o'],
                mode: 'allowlist',
            });

            const result = await policy.check({ model: 'claude-3' }, {});
            expect(result.allowed).toBe(false);
            expect(result.reason).toContain('not in the allowed list');
        });

        it('should allow patterns in allowlist', async () => {
            const policy = new ModelAllowlistPolicy({
                allowPatterns: ['^gpt-.*'],
                mode: 'allowlist',
            });

            const result = await policy.check({ model: 'gpt-4o-mini' }, {});
            expect(result.allowed).toBe(true);
        });

        it('should block models in blocklist mode', async () => {
            const policy = new ModelAllowlistPolicy({
                blockedModels: ['gpt-4'],
                mode: 'blocklist',
            });

            const result = await policy.check({ model: 'gpt-4' }, {});
            expect(result.allowed).toBe(false);
        });

        it('should allow models not in blocklist', async () => {
            const policy = new ModelAllowlistPolicy({
                blockedModels: ['gpt-4'],
                mode: 'blocklist',
            });

            const result = await policy.check({ model: 'gpt-4o' }, {});
            expect(result.allowed).toBe(true);
        });
    });

    describe('RateLimitPolicy', () => {
        beforeEach(() => {
            RateLimitPolicy.clearStore();
        });

        it('should allow requests within limit', async () => {
            const policy = new RateLimitPolicy({
                maxRequests: 5,
                windowMs: 60000,
                scope: 'user',
            });

            const context = { tenantId: 'tenant-1', userId: 'user-1' };
            
            for (let i = 0; i < 5; i++) {
                const result = await policy.check({}, context);
                expect(result.allowed).toBe(true);
            }
        });

        it('should block requests exceeding limit', async () => {
            const policy = new RateLimitPolicy({
                maxRequests: 2,
                windowMs: 60000,
                scope: 'user',
            });

            const context = { tenantId: 'tenant-1', userId: 'user-1' };
            
            await policy.check({}, context);
            await policy.check({}, context);
            const result = await policy.check({}, context);
            
            expect(result.allowed).toBe(false);
            expect(result.reason).toContain('Rate limit exceeded');
        });

        it('should track different users separately', async () => {
            const policy = new RateLimitPolicy({
                maxRequests: 1,
                windowMs: 60000,
                scope: 'user',
            });

            const result1 = await policy.check({}, { tenantId: 'tenant-1', userId: 'user-1' });
            const result2 = await policy.check({}, { tenantId: 'tenant-1', userId: 'user-2' });
            
            expect(result1.allowed).toBe(true);
            expect(result2.allowed).toBe(true);
        });
    });

    describe('MaxTokensPolicy', () => {
        it('should allow requests within token limits', async () => {
            const policy = new MaxTokensPolicy({
                maxOutputTokens: 4096,
            });

            const result = await policy.check({ max_tokens: 2000 }, {});
            expect(result.allowed).toBe(true);
        });

        it('should deny requests exceeding output token limit', async () => {
            const policy = new MaxTokensPolicy({
                maxOutputTokens: 4096,
            });

            const result = await policy.check({ max_tokens: 5000 }, {});
            expect(result.allowed).toBe(false);
            expect(result.reason).toContain('exceeds limit');
        });

        it('should use model-specific limits when available', async () => {
            const policy = new MaxTokensPolicy({
                maxOutputTokens: 4096,
                modelLimits: {
                    'gpt-4o-mini': { maxOutputTokens: 2048 },
                },
            });

            const result = await policy.check(
                { model: 'gpt-4o-mini', max_tokens: 3000 },
                {}
            );
            expect(result.allowed).toBe(false);
        });

        it('should allow when no limits are set', async () => {
            const policy = new MaxTokensPolicy({});

            const result = await policy.check({ max_tokens: 10000 }, {});
            expect(result.allowed).toBe(true);
        });
    });
});
