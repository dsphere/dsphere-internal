import { describe, it, expect, beforeEach } from '@jest/globals';

// Mock dependencies before importing LicenseList
jest.mock('../../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../../../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: jest.fn() }),
}));

jest.mock('../../../uicontrols/ConfirmDialog', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    getLicenses: jest.fn(),
    extendLicense: jest.fn(),
    deleteLicense: jest.fn(),
    downloadLicense: jest.fn(),
  },
}));

jest.mock('../../../../utils/dateDisplay', () => ({
  formatDateForDisplay: (date: string | undefined) => date || '-',
}));

import { computeLicenseStatus, LicenseListItem, LicenseStatus } from '../LicenseList';

describe('computeLicenseStatus', () => {
  // Helper to create a license with specified dates
  const createLicense = (validFrom: string | undefined, validUntil: string | undefined): LicenseListItem => ({
    id: 'test-id',
    validFrom,
    validUntil,
  });

  describe('Active status', () => {
    it('should return Active when today is between validFrom and validUntil (far future)', () => {
      const today = new Date();
      const validFrom = new Date(today.getFullYear() - 1, 0, 1).toISOString().split('T')[0];
      const validUntil = new Date(today.getFullYear() + 1, 0, 1).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Active');
    });

    it('should return Active when validUntil is more than 30 days from now', () => {
      const today = new Date();
      const validFrom = new Date(today.getFullYear() - 1, 0, 1).toISOString().split('T')[0];
      const validUntil = new Date(today.getTime() + 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Active');
    });
  });

  describe('Expiring status', () => {
    it('should return Expiring when validUntil is exactly 30 days from now', () => {
      const today = new Date();
      const validFrom = new Date(today.getFullYear() - 1, 0, 1).toISOString().split('T')[0];
      const validUntil = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Expiring');
    });

    it('should return Expiring when validUntil is within 30 days', () => {
      const today = new Date();
      const validFrom = new Date(today.getFullYear() - 1, 0, 1).toISOString().split('T')[0];
      const validUntil = new Date(today.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Expiring');
    });

    it('should return Expiring when validUntil is tomorrow', () => {
      const today = new Date();
      const validFrom = new Date(today.getFullYear() - 1, 0, 1).toISOString().split('T')[0];
      const validUntil = new Date(today.getTime() + 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Expiring');
    });
  });

  describe('Expired status', () => {
    it('should return Expired when validUntil is in the past', () => {
      const today = new Date();
      const validFrom = new Date(today.getFullYear() - 2, 0, 1).toISOString().split('T')[0];
      const validUntil = new Date(today.getFullYear() - 1, 0, 1).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Expired when validUntil is yesterday', () => {
      const today = new Date();
      const validFrom = new Date(today.getFullYear() - 1, 0, 1).toISOString().split('T')[0];
      const validUntil = new Date(today.getTime() - 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Expired when validFrom is missing', () => {
      const license = createLicense(undefined, '2027-01-01');
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Expired when validUntil is missing', () => {
      const license = createLicense('2025-01-01', undefined);
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Expired when both validFrom and validUntil are missing', () => {
      const license = createLicense(undefined, undefined);
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Expired when validFrom is invalid date', () => {
      const license = createLicense('invalid-date', '2027-01-01');
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Expired when validUntil is invalid date', () => {
      const license = createLicense('2025-01-01', 'invalid-date');
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Expired when both dates are invalid', () => {
      const license = createLicense('invalid-date-1', 'invalid-date-2');
      expect(computeLicenseStatus(license)).toBe('Expired');
    });
  });

  describe('Pending status', () => {
    it('should return Pending when validFrom is in the future', () => {
      const today = new Date();
      const validFrom = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const validUntil = new Date(today.getFullYear() + 1, 0, 1).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Pending');
    });

    it('should return Pending when validFrom is tomorrow', () => {
      const today = new Date();
      const validFrom = new Date(today.getTime() + 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const validUntil = new Date(today.getFullYear() + 1, 0, 1).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Pending');
    });

    it('should return Pending when validFrom is today (edge case - today < start)', () => {
      // Note: If validFrom is exactly today at midnight and today is also at midnight,
      // the comparison today < start would be false.
      // But if validFrom is in the future of today, it should be Pending.
      const today = new Date();
      const validFrom = new Date(today.getTime() + 1 * 60 * 60 * 1000).toISOString(); // 1 hour from now
      const validUntil = new Date(today.getFullYear() + 1, 0, 1).toISOString();

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Pending');
    });
  });

  describe('boundary conditions', () => {
    it('should return Expired when validUntil is exactly today', () => {
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      const validFrom = new Date(today.getFullYear() - 1, 0, 1).toISOString().split('T')[0];
      const validUntil = today.toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Expired');
    });

    it('should return Expiring when validUntil is exactly 1 day from now', () => {
      const today = new Date();
      const validFrom = new Date(today.getFullYear() - 1, 0, 1).toISOString().split('T')[0];
      const validUntil = new Date(today.getTime() + 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Expiring');
    });

    it('should return Active when validUntil is 31 days from now', () => {
      const today = new Date();
      const validFrom = new Date(today.getFullYear() - 1, 0, 1).toISOString().split('T')[0];
      const validUntil = new Date(today.getTime() + 31 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      const license = createLicense(validFrom, validUntil);
      expect(computeLicenseStatus(license)).toBe('Active');
    });
  });

  describe('type correctness', () => {
    it('should return a valid LicenseStatus type', () => {
      const validStatuses: LicenseStatus[] = ['Active', 'Expiring', 'Expired', 'Pending'];
      const today = new Date();

      const testCases: Array<{ validFrom: string; validUntil: string; expected: LicenseStatus }> = [
        { validFrom: '2020-01-01', validUntil: '2030-01-01', expected: 'Active' },
        { validFrom: '2020-01-01', validUntil: new Date(today.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], expected: 'Expiring' },
        { validFrom: '2020-01-01', validUntil: '2020-01-02', expected: 'Expired' },
        { validFrom: new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], validUntil: '2030-01-01', expected: 'Pending' },
      ];

      for (const tc of testCases) {
        const license = createLicense(tc.validFrom, tc.validUntil);
        const result = computeLicenseStatus(license);
        expect(validStatuses).toContain(result);
        expect(result).toBe(tc.expected);
      }
    });
  });
});
