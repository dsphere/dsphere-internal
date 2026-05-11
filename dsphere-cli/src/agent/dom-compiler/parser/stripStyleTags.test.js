import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { stripHtmlStyleTagStrings } from './stripStyleTags.js';

jest.mock('./stripStyleTags.js');

describe('stripHtmlStyleTagStrings', () => {
    it('removes multiline .svg-inline--fa-style rules inside <style>', () => {
        const css = `.svg-inline--fa {
  display: inline-block;
  font-size: inherit;
  height: 1em;
  overflow: visible;
  vertical-align: -0.125em;
}`;
        const html = `<html><body><p id="x">Hi</p><style type="text/css">${css}</style><p>Bye</p></body></html>`;
        const { html: out, stripped } = stripHtmlStyleTagStrings(html);
        assert.equal(stripped, 1);
        assert.ok(!out.includes('svg-inline--fa'));
        assert.ok(!out.includes('<style'));
        assert.ok(out.includes('Hi'));
        assert.ok(out.includes('Bye'));
    });

    it('does not remove angle brackets inside normal text', () => {
        const html = '<p>if (a &lt; b) show &lt;style&gt; docs</p>';
        const { html: out, stripped } = stripHtmlStyleTagStrings(html);
        assert.equal(stripped, 0);
        assert.equal(out, html);
    });

    it('handles null input without throwing', () => {
        const { html, stripped } = stripHtmlStyleTagStrings(null);
        assert.equal(stripped, 0);
    });
});
