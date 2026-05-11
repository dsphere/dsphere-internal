import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { stripHtmlCommentStrings } from './stripHtmlComments.js';

jest.mock('./stripHtmlComments.js');

describe('plannerDomStripHtmlComments', () => {
    it('removes standard HTML comments', () => {
        const html = '<p>a<!-- hide -->b</p>';
        const { html: out, stripped } = stripHtmlCommentStrings(html);
        assert.equal(stripped, 1);
        assert.ok(!out.includes('hide'));
        assert.ok(out.includes('a'));
        assert.ok(out.includes('b'));
    });

    it('removes multiline comments', () => {
        const html = '<div><!--\nline1\nline2\n--><span>x</span></div>';
        const { html: out, stripped } = stripHtmlCommentStrings(html);
        assert.equal(stripped, 1);
        assert.ok(!out.includes('line1'));
        assert.ok(out.includes('x'));
    });

    it('handles multiple comments', () => {
        const html = '<!-- one --><p>x</p><!-- two -->';
        const { stripped } = stripHtmlCommentStrings(html);
        assert.equal(stripped, 2);
    });

    it('returns empty string for null input', () => {
        const { html, stripped } = stripHtmlCommentStrings(null);
        assert.equal(stripped, 0);
    });

    it('returns empty string for undefined input', () => {
        const { html, stripped } = stripHtmlCommentStrings(undefined);
        assert.equal(stripped, 0);
    });
});
