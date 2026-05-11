import { jest } from '@jest/globals';
import { HR_SERVICE_MOCK_NAMES } from './hr.service.mockNames.js';

jest.mock('./hr.service.js');

describe('hr.service mock name list (parsed from hr.controller.js)', () => {
  test('is non-empty, unique, and looks like service function names', () => {
    expect(HR_SERVICE_MOCK_NAMES.length).toBeGreaterThan(10);
    expect(new Set(HR_SERVICE_MOCK_NAMES).size).toBe(HR_SERVICE_MOCK_NAMES.length);
    for (const n of HR_SERVICE_MOCK_NAMES) {
      expect(n).toMatch(/^[a-z][a-zA-Z0-9]*$/);
    }
  });
});
