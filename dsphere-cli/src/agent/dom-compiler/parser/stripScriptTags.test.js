import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { stripHtmlScriptTagStrings } from './stripScriptTags.js';

jest.mock('./stripScriptTags.js');

describe('stripHtmlScriptTagStrings', () => {
    it('removes script blocks and preserves surrounding markup', () => {
        const html = '<html><body><p>a</p><script type="text/javascript">alert(1)</script><p>b</p></body></html>';
        const { html: out, stripped } = stripHtmlScriptTagStrings(html);
        assert.equal(stripped, 1);
        assert.ok(!out.toLowerCase().includes('<script'));
        assert.ok(!out.includes('alert'));
        assert.ok(out.includes('a'));
        assert.ok(out.includes('b'));
    });

    it('does not touch script-like text in elements', () => {
        const html = '<p>use &lt;script&gt; in docs</p>';
        const { html: out, stripped } = stripHtmlScriptTagStrings(html);
        assert.equal(stripped, 0);
        assert.equal(out, html);
    });

    it('handles null input without throwing', () => {
        const { html, stripped } = stripHtmlScriptTagStrings(null);
        assert.equal(stripped, 0);
    });
});
