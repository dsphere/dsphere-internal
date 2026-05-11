import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createSessionCookieToken, verifySessionCookieToken } from './sessionCookie.js';

// Mock the tenant signing key module to avoid DB access in unit tests
jest.unstable_mockModule('./tenantSigningKey.js', () => ({
    getTenantSessionSigningKey: jest.fn().mockResolvedValue(Buffer.alloc(32, 'test-key')),
}));

describe('createSessionCookieToken', () => {
    beforeEach(() => {
        process.env.AUTH_SESSION_SECRET = 'unit-test-session-secret';
    });

    it('ignores huge pageAccess so the token stays small enough for Set-Cookie', async () => {
        const hugePageAccess = Array.from({ length: 800 }, (_, i) => `API_FAKE_${i}_READ`);
        const token = await createSessionCookieToken({
            id: '42',
            email: 'u@example.com',
            name: 'Test User',
            role: 'Admin',
            roles: ['Admin'],
            tenantId: 'test-tenant-id',
            pageAccess: hugePageAccess
        });
        expect(token.length).toBeLessThan(4096);
        const parsed = await verifySessionCookieToken(token);
        expect(parsed).not.toBeNull();
        expect(parsed.uid).toBe('42');
        expect(Array.isArray(parsed.pageAccess)).toBe(true);
        expect(parsed.pageAccess.length).toBe(0);
    });

    it('creates v2 token format with tenantId prefix when tenant is provided', async () => {
        const token = await createSessionCookieToken({
            id: '42',
            email: 'u@example.com',
            name: 'Test User',
            role: 'Admin',
            roles: ['Admin'],
            tenantId: 'test-tenant-id'
        });
        expect(token.startsWith('v2:test-tenant-id:')).toBe(true);
    });

    it('creates legacy token format without tenantId prefix when tenant is not provided', async () => {
        const token = await createSessionCookieToken({
            id: '42',
            email: 'u@example.com',
            name: 'Test User',
            role: 'Admin',
            roles: ['Admin']
        });
        expect(token.startsWith('v2:')).toBe(false);
        expect(token.includes('.')).toBe(true);
    });

    it('Edge case: handles null/empty token verification gracefully', async () => {
        expect(await verifySessionCookieToken(null)).toBeNull();
        expect(await verifySessionCookieToken('')).toBeNull();
    });

    it('verifies v2 token and extracts correct tenantId', async () => {
        const token = await createSessionCookieToken({
            id: '42',
            email: 'u@example.com',
            name: 'Test User',
            tenantId: 'tenant-abc'
        });
        const parsed = await verifySessionCookieToken(token);
        expect(parsed).not.toBeNull();
        expect(parsed.uid).toBe('42');
        expect(parsed.tenantId).toBe('tenant-abc');
    });

    it('rejects token with tampered tenantId prefix', async () => {
        const token = await createSessionCookieToken({
            id: '42',
            email: 'u@example.com',
            name: 'Test User',
            tenantId: 'tenant-abc'
        });
        const tamperedToken = token.replace('v2:tenant-abc:', 'v2:tenant-xyz:');
        const parsed = await verifySessionCookieToken(tamperedToken);
        expect(parsed).toBeNull();
    });
});
