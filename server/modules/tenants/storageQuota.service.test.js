import { jest } from '@jest/globals';

const mockExecute = jest.fn();
const mockGetSummary = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({
    default: {
        execute: mockExecute,
    },
}));

jest.unstable_mockModule('./storageUsage.service.js', () => ({
    getTenantStorageUsageSummary: mockGetSummary,
}));

const mockTenantUsesPlatformOss = jest.fn().mockResolvedValue(true);

jest.unstable_mockModule('./tenantPrimaryOss.service.js', () => ({
    tenantUsesPlatformOssForPrimaryStorage: mockTenantUsesPlatformOss,
}));

const {
    assertStorageHeadroom,
    throwIfStorageQuotaExceeded,
    STORAGE_QUOTA_EXCEEDED,
} = await import('./storageQuota.service.js');

describe('storageQuota.service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockTenantUsesPlatformOss.mockResolvedValue(true);
    });

    describe('assertStorageHeadroom', () => {
        test('returns ok when tenant has unlimited quota (totalQuotaGb <= 0)', async () => {
            mockGetSummary.mockResolvedValue({ totalBytes: '5000000000', categories: [] });
            mockExecute.mockResolvedValueOnce([
                [
                    {
                        seat_count: 1,
                        storage_per_seat_gb: 0,
                        included_storage_gb: 0,
                    },
                ],
            ]);

            const r = await assertStorageHeadroom('tenant-1', 999999999);
            expect(r).toEqual({ ok: true });
        });

        test('returns ok:false with STORAGE_QUOTA_EXCEEDED when upload would exceed cap', async () => {
            mockGetSummary.mockResolvedValue({ totalBytes: '900000000', categories: [] });
            mockExecute.mockResolvedValueOnce([
                [
                    {
                        seat_count: 1,
                        storage_per_seat_gb: 1,
                        included_storage_gb: 0,
                    },
                ],
            ]);

            const r = await assertStorageHeadroom('tenant-1', 101 * 1024 * 1024);
            expect(r.ok).toBe(false);
            expect(r.code).toBe(STORAGE_QUOTA_EXCEEDED);
        });

        test('returns ok:false when already at cap (no additional bytes)', async () => {
            mockGetSummary.mockResolvedValue({ totalBytes: '1000000000', categories: [] });
            mockExecute.mockResolvedValueOnce([
                [
                    {
                        seat_count: 1,
                        storage_per_seat_gb: 1,
                        included_storage_gb: 0,
                    },
                ],
            ]);

            const r = await assertStorageHeadroom('tenant-1', 1);
            expect(r.ok).toBe(false);
            expect(r.code).toBe(STORAGE_QUOTA_EXCEEDED);
        });

        test('returns ok when not using platform OSS (BYOK) even if over plan cap', async () => {
            mockTenantUsesPlatformOss.mockResolvedValue(false);
            mockGetSummary.mockResolvedValue({ totalBytes: '9000000000000', categories: [] });
            const r = await assertStorageHeadroom('tenant-1', 101 * 1024 * 1024);
            expect(r).toEqual({ ok: true });
        });
    });

    describe('throwIfStorageQuotaExceeded', () => {
        test('throws with code STORAGE_QUOTA_EXCEEDED when over quota', async () => {
            mockGetSummary.mockResolvedValue({ totalBytes: '1000000000', categories: [] });
            mockExecute.mockResolvedValueOnce([
                [
                    {
                        seat_count: 1,
                        storage_per_seat_gb: 1,
                        included_storage_gb: 0,
                    },
                ],
            ]);

            await expect(throwIfStorageQuotaExceeded('tenant-1', 100)).rejects.toMatchObject({
                code: STORAGE_QUOTA_EXCEEDED,
            });
        });
    });
});
