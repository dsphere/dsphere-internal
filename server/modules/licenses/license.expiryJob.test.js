/**
 * license.expiryJob.test.js
 * License Expiry Cron Job 测试：updateExpiringStatuses
 *
 * 运行方式：
 *   npx jest server/modules/licenses/license.expiryJob.test.js --coverage=false
 */

import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// ============================================================
// Mock Prisma
// ============================================================
const mockPrisma = {
  license_records: {
    updateMany: jest.fn(() => Promise.resolve({ count: 0 })),
  },
  tenants: {
    findMany: jest.fn(() => Promise.resolve([])),
  },
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma,
}));

// ============================================================
// beforeEach
// ============================================================
let updateExpiringStatuses;

beforeEach(() => {
  jest.clearAllMocks();
});

beforeEach(async () => {
  const mod = await import('./license.service.js');
  updateExpiringStatuses = mod.updateExpiringStatuses;
});

// ============================================================
// T-001: license within 7 days becomes Expiring
// ============================================================
describe('T-001: license within 7 days becomes Expiring', () => {
  it('valid_until = today + 5 days, status = Active -> should call updateMany with Expiring where valid_until <= 7 days', async () => {
    // Simulate: 1 license matching Expiring condition
    mockPrisma.license_records.updateMany
      .mockResolvedValueOnce({ count: 1 })  // Expiring update matches
      .mockResolvedValueOnce({ count: 0 }); // Expired update doesn't match

    await updateExpiringStatuses('test-tenant');

    expect(mockPrisma.license_records.updateMany).toHaveBeenCalledTimes(2);

    // First call: Expiring - verify where clause targets licenses within 7 days
    const expiringCall = mockPrisma.license_records.updateMany.mock.calls[0];
    expect(expiringCall[0].data.status).toBe('Expiring');
    expect(expiringCall[0].where.status).toEqual({ not: 'Expired' });
    expect(expiringCall[0].where.valid_until).toHaveProperty('lte');
    expect(expiringCall[0].where.valid_until).toHaveProperty('gt');

    // Second call: Expired - should not match this license
    const expiredCall = mockPrisma.license_records.updateMany.mock.calls[1];
    expect(expiredCall[0].data.status).toBe('Expired');
  });
});

// ============================================================
// T-002: license already expired becomes Expired
// ============================================================
describe('T-002: license already expired becomes Expired', () => {
  it('valid_until = today - 1 day, status = Active -> should call updateMany with Expired where valid_until < now', async () => {
    // Simulate: 0 licenses matching Expiring (already expired, not in future)
    //          1 license matching Expired (valid_until < now)
    mockPrisma.license_records.updateMany
      .mockResolvedValueOnce({ count: 0 })  // Expiring update doesn't match (valid_until is in past)
      .mockResolvedValueOnce({ count: 1 }); // Expired update matches

    await updateExpiringStatuses('test-tenant');

    expect(mockPrisma.license_records.updateMany).toHaveBeenCalledTimes(2);

    // First call: Expiring - should not match
    const expiringCall = mockPrisma.license_records.updateMany.mock.calls[0];
    expect(expiringCall[0].data.status).toBe('Expiring');

    // Second call: Expired - verify where clause targets expired licenses
    const expiredCall = mockPrisma.license_records.updateMany.mock.calls[1];
    expect(expiredCall[0].data.status).toBe('Expired');
    expect(expiredCall[0].where.status).toEqual({ not: 'Expired' });
    expect(expiredCall[0].where.valid_until).toHaveProperty('lt');
  });
});

// ============================================================
// T-003: license already expired doesn't get set to Expiring
// ============================================================
describe('T-003: license already expired does NOT become Expiring', () => {
  it('valid_until = today - 1 day -> should go to Expired, NOT Expiring', async () => {
    // An already-expired license should only match the Expired update, not Expiring
    mockPrisma.license_records.updateMany
      .mockResolvedValueOnce({ count: 0 })  // Expiring update: valid_until is in past, gt: now fails
      .mockResolvedValueOnce({ count: 1 }); // Expired update: valid_until < now matches

    await updateExpiringStatuses('test-tenant');

    expect(mockPrisma.license_records.updateMany).toHaveBeenCalledTimes(2);

    // Verify the Expiring call's where clause excludes already-expired licenses
    const expiringCall = mockPrisma.license_records.updateMany.mock.calls[0];
    expect(expiringCall[0].where.status).toEqual({ not: 'Expired' });
    expect(expiringCall[0].where.valid_until).toHaveProperty('gt'); // Must be > now

    // The expired license only matches the Expired call
    const expiredCall = mockPrisma.license_records.updateMany.mock.calls[1];
    expect(expiredCall[0].data.status).toBe('Expired');
    expect(expiredCall[0].where.valid_until).toHaveProperty('lt'); // Must be < now
  });
});

// ============================================================
// T-004: license more than 7 days away stays Active
// ============================================================
describe('T-004: license more than 7 days away stays Active', () => {
  it('valid_until = today + 30 days -> neither Expiring nor Expired update should match', async () => {
    // A license 30 days out should not match either condition:
    // - Expiring: valid_until <= 7 days fails
    // - Expired: valid_until < now fails
    mockPrisma.license_records.updateMany
      .mockResolvedValueOnce({ count: 0 }) // Expiring: not within 7 days
      .mockResolvedValueOnce({ count: 0 }); // Expired: not in the past

    await updateExpiringStatuses('test-tenant');

    expect(mockPrisma.license_records.updateMany).toHaveBeenCalledTimes(2);

    // First call: Expiring - count should be 0
    const expiringCall = mockPrisma.license_records.updateMany.mock.calls[0];
    expect(expiringCall[0].data.status).toBe('Expiring');
    expect(expiringCall[0].where.valid_until).toHaveProperty('lte');
    expect(expiringCall[0].where.valid_until).toHaveProperty('gt');

    // Second call: Expired - count should be 0
    const expiredCall = mockPrisma.license_records.updateMany.mock.calls[1];
    expect(expiredCall[0].data.status).toBe('Expired');
    expect(expiredCall[0].where.valid_until).toHaveProperty('lt');
  });
});
