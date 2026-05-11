import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    isOversizedDataImageSrc,
    srcsetHasOversizedDataImage,
    utf8ByteLength
} from './largeDataImage.js';

jest.mock('./largeDataImage.js');

describe('plannerDomLargeDataImage', () => {
    it('flags data:image URLs at or above threshold', () => {
        const prefix = 'data:image/png;base64,';
        const min = 50;
        const small = prefix + 'a'.repeat(10);
        const big = prefix + 'b'.repeat(Math.max(0, min - utf8ByteLength(prefix) + 1));
        assert.ok(!isOversizedDataImageSrc(small, min));
        assert.ok(isOversizedDataImageSrc(big, min));
    });

    it('ignores non-data and normal https src', () => {
        assert.ok(!isOversizedDataImageSrc('https://x/y.png', 10));
        assert.ok(!isOversizedDataImageSrc('/rel.png', 10));
        assert.ok(!isOversizedDataImageSrc('', 10));
    });

    it('srcset: detects oversized data URL among candidates', () => {
        const min = 40;
        const prefix = 'data:image/png;base64,';
        const big = prefix + 'c'.repeat(min);
        const set = `https://ok/s.png 1x, ${big} 2x`;
        assert.ok(srcsetHasOversizedDataImage(set, min));
        assert.ok(!srcsetHasOversizedDataImage('https://a/a.png 1x, /b.png 2x', min));
    });

    it('handles null src gracefully', () => {
        assert.ok(!isOversizedDataImageSrc(null, 50));
    });

    it('handles undefined src gracefully', () => {
        assert.ok(!isOversizedDataImageSrc(undefined, 50));
    });
});
