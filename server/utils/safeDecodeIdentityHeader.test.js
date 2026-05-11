import { jest, describe, expect, it } from '@jest/globals';
import { safeDecodeIdentityHeader } from './safeDecodeIdentityHeader.js';

jest.mock('./logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

describe('safeDecodeIdentityHeader', () => {
    it('decodes percent-encoded UTF-8', () => {
        expect(safeDecodeIdentityHeader(encodeURIComponent('许祺'))).toBe('许祺');
        expect(safeDecodeIdentityHeader('User%20Name')).toBe('User Name');
    });

    it('returns plain strings when decode is not applicable', () => {
        expect(safeDecodeIdentityHeader('Alice')).toBe('Alice');
    });

    it('handles empty string', () => {
        expect(safeDecodeIdentityHeader('')).toBe('');
    });

    it('handles null gracefully', () => {
        expect(safeDecodeIdentityHeader(null)).toBeNull();
    });

    it('handles malformed percent encoding', () => {
        expect(safeDecodeIdentityHeader('%ZZ')).toBe('%ZZ');
    });
});
