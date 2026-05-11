import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

// Mock the tenant key service
const mockGetTenantAesKey = jest.fn();
const mockHkdfDeriveSubKey = jest.fn();

jest.unstable_mockModule('../tenant_keys/tenantKeyService.js', () => ({
    getTenantAesKey: mockGetTenantAesKey,
    hkdfDeriveSubKey: mockHkdfDeriveSubKey,
}));

const {
    getTenantSessionSigningKey,
    getTenantMobileSigningKey,
    clearSigningKeyCache,
    evictTenantSigningKeys,
} = await import('./tenantSigningKey.js');

describe('tenantSigningKey', () => {
    const MOCK_MASTER_KEY = Buffer.alloc(32, 'a');
    const MOCK_DERIVED_KEY = Buffer.alloc(32, 'b');

    beforeEach(() => {
        clearSigningKeyCache();
        mockGetTenantAesKey.mockReset();
        mockHkdfDeriveSubKey.mockReset();
        mockGetTenantAesKey.mockResolvedValue(MOCK_MASTER_KEY);
        mockHkdfDeriveSubKey.mockReturnValue(MOCK_DERIVED_KEY);
    });

    afterEach(() => {
        clearSigningKeyCache();
    });

    describe('getTenantSessionSigningKey', () => {
        it('derives signing key from tenant master key with correct purpose', async () => {
            const key = await getTenantSessionSigningKey('tenant-123');

            expect(mockGetTenantAesKey).toHaveBeenCalledWith('tenant-123');
            expect(mockHkdfDeriveSubKey).toHaveBeenCalledWith(MOCK_MASTER_KEY, 'session-signing-v1');
            expect(key).toBe(MOCK_DERIVED_KEY);
        });

        it('caches the derived key', async () => {
            await getTenantSessionSigningKey('tenant-123');
            await getTenantSessionSigningKey('tenant-123');

            expect(mockGetTenantAesKey).toHaveBeenCalledTimes(1);
            expect(mockHkdfDeriveSubKey).toHaveBeenCalledTimes(1);
        });

        it('uses different cache entries for different tenants', async () => {
            await getTenantSessionSigningKey('tenant-A');
            await getTenantSessionSigningKey('tenant-B');

            expect(mockGetTenantAesKey).toHaveBeenCalledTimes(2);
            expect(mockGetTenantAesKey).toHaveBeenNthCalledWith(1, 'tenant-A');
            expect(mockGetTenantAesKey).toHaveBeenNthCalledWith(2, 'tenant-B');
        });

        it('throws error if tenantId is not provided', async () => {
            await expect(getTenantSessionSigningKey(null)).rejects.toThrow(
                'tenantId is required for tenant signing key derivation'
            );
            await expect(getTenantSessionSigningKey('')).rejects.toThrow(
                'tenantId is required for tenant signing key derivation'
            );
            await expect(getTenantSessionSigningKey(undefined)).rejects.toThrow(
                'tenantId is required for tenant signing key derivation'
            );
        });
    });

    describe('getTenantMobileSigningKey', () => {
        it('derives signing key with mobile-signing-v1 purpose', async () => {
            await getTenantMobileSigningKey('tenant-123');

            expect(mockHkdfDeriveSubKey).toHaveBeenCalledWith(MOCK_MASTER_KEY, 'mobile-signing-v1');
        });

        it('uses separate cache from session signing key', async () => {
            await getTenantSessionSigningKey('tenant-123');
            await getTenantMobileSigningKey('tenant-123');

            // Should derive twice - once for session, once for mobile
            expect(mockGetTenantAesKey).toHaveBeenCalledTimes(2);
            expect(mockHkdfDeriveSubKey).toHaveBeenCalledTimes(2);
        });
    });

    describe('clearSigningKeyCache', () => {
        it('clears all cached keys', async () => {
            await getTenantSessionSigningKey('tenant-A');
            await getTenantMobileSigningKey('tenant-A');
            clearSigningKeyCache();
            await getTenantSessionSigningKey('tenant-A');

            // After clear, should derive again
            expect(mockGetTenantAesKey).toHaveBeenCalledTimes(3);
        });
    });

    describe('evictTenantSigningKeys', () => {
        it('evicts only keys for the specified tenant', async () => {
            await getTenantSessionSigningKey('tenant-A');
            await getTenantSessionSigningKey('tenant-B');

            evictTenantSigningKeys('tenant-A');

            await getTenantSessionSigningKey('tenant-A');
            await getTenantSessionSigningKey('tenant-B');

            // tenant-A should be re-derived, tenant-B should come from cache
            expect(mockGetTenantAesKey).toHaveBeenCalledTimes(3);
        });
    });
});
