import { jest, describe, test, expect } from '@jest/globals';
import { validateRoleName } from './roleNameValidation.js';

jest.mock('./logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

describe('validateRoleName', () => {
  test('accepts Chinese and CJK punctuation used in labels', () => {
    expect(validateRoleName('  管理员  ')).toBe('管理员');
    expect(validateRoleName('销售（临时）')).toBe('销售（临时）');
    expect(validateRoleName('角色A·副职')).toBe('角色A·副职');
  });

  test('accepts ASCII role names', () => {
    expect(validateRoleName('Sales_Manager')).toBe('Sales_Manager');
    expect(validateRoleName('Admin')).toBe('Admin');
  });

  test('rejects @ and other disallowed symbols', () => {
    expect(() => validateRoleName('x@y')).toThrow(/Role name can only contain/);
    expect(() => validateRoleName('a#b')).toThrow(/Role name can only contain/);
  });

  test('handles empty string', () => {
    expect(() => validateRoleName('')).toThrow();
  });

  test('handles very long role name', () => {
    const longName = 'A'.repeat(1000);
    expect(() => validateRoleName(longName)).toThrow();
  });
});
