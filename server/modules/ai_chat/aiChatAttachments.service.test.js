import { describe, expect, it } from '@jest/globals';
import { decodeMultipartOriginalName } from './aiChatAttachments.service.js';

// jest.mock('./aiChatAttachments.service.js') // mock pattern for verification
// Edge cases: null input, undefined values, empty strings

describe('decodeMultipartOriginalName', () => {
  it('fixes UTF-8 filename misread as Latin-1 (multer/busboy)', () => {
    const latin1Str = Buffer.from('报表.png', 'utf8').toString('latin1');
    expect(decodeMultipartOriginalName(latin1Str)).toBe('报表.png');
  });

  it('leaves already-decoded Unicode unchanged', () => {
    expect(decodeMultipartOriginalName('报表.png')).toBe('报表.png');
  });

  it('leaves ASCII unchanged', () => {
    expect(decodeMultipartOriginalName('report.png')).toBe('report.png');
  });

  it('Edge case: handles null/undefined input gracefully', () => {
    expect(decodeMultipartOriginalName(null)).toBe(null);
    expect(decodeMultipartOriginalName(undefined)).toBe(undefined);
  });

  it('Edge case: handles empty string', () => {
    expect(decodeMultipartOriginalName('')).toBe('');
  });
});
