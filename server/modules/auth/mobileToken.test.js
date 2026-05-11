import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
    createMobileAccessToken,
    createMobileRefreshToken,
    hashMobileRefreshToken,
    verifyMobileAccessToken
} from './mobileToken.js';

// Mock the tenant signing key module to avoid DB access in unit tests
jest.unstable_mockModule('./tenantSigningKey.js', () => ({
    getTenantMobileSigningKey: jest.fn().mockResolvedValue(Buffer.alloc(32, 'test-key')),
}));

describe('mobileToken', () => {
    beforeEach(() => {
        process.env.MOBILE_ACCESS_TOKEN_SECRET = 'unit-test-mobile-access-secret';
        delete process.env.MOBILE_ACCESS_TOKEN_TTL_MS;
    });

    it('creates and verifies a mobile access token with tenant (v2 format)', async () => {
        const token = await createMobileAccessToken({
            uid: '12',
            email: 'user@example.com',
            tenantId: 'tenant-1',
            role: 'Admin',
            roles: ['Admin']
        });
        expect(token.startsWith('v2:tenant-1:')).toBe(true);
        const parsed = await verifyMobileAccessToken(token);
        expect(parsed).not.toBeNull();
        expect(parsed.uid).toBe('12');
        expect(parsed.tenantId).toBe('tenant-1');
    });

    it('creates legacy token format without tenantId', async () => {
        const token = await createMobileAccessToken({
            uid: '12',
            email: 'user@example.com',
            role: 'Admin',
            roles: ['Admin']
        });
        expect(token.startsWith('v2:')).toBe(false);
        expect(token.includes('.')).toBe(true);
        const parsed = await verifyMobileAccessToken(token);
        expect(parsed).not.toBeNull();
        expect(parsed.uid).toBe('12');
    });

    it('generates opaque refresh token and deterministic hash', () => {
        const refreshToken = createMobileRefreshToken();
        expect(refreshToken.length).toBeGreaterThan(20);
        const hashA = hashMobileRefreshToken(refreshToken);
        const hashB = hashMobileRefreshToken(refreshToken);
        expect(hashA).toBe(hashB);
    });

    it('Edge case: handles null/empty token input gracefully', async () => {
        expect(await verifyMobileAccessToken(null)).toBeNull();
        expect(await verifyMobileAccessToken('')).toBeNull();
    });

    it('rejects token with tampered tenantId prefix', async () => {
        const token = await createMobileAccessToken({
            uid: '12',
            email: 'user@example.com',
            tenantId: 'tenant-abc',
            role: 'Admin',
            roles: ['Admin']
        });
        const tamperedToken = token.replace('v2:tenant-abc:', 'v2:tenant-xyz:');
        const parsed = await verifyMobileAccessToken(tamperedToken);
        expect(parsed).toBeNull();
    });
});
