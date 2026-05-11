import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pruneEmptyPlannerTagsCheerio } from './pruneEmptyTags.js';

jest.mock('./pruneEmptyTags.js');

describe('plannerDomPruneEmptyTags', () => {
    it('removes nested empty wrappers and keeps real text', async () => {
        const cheerio = await import('cheerio');
        const $ = cheerio.load(
            '<html><body><div><span> </span></div><p id="x">Hi</p></body></html>',
            { decodeEntities: false }
        );
        const n = pruneEmptyPlannerTagsCheerio($);
        assert.ok(n >= 1);
        const html = $.root().html() || '';
        assert.ok(!html.includes('<div'));
        assert.ok(html.includes('Hi'));
        assert.ok(html.includes('id="x"') || html.includes("id='x'"));
    });

    it('keeps paragraph that only wraps a br (void is substantive)', async () => {
        const cheerio = await import('cheerio');
        const $ = cheerio.load('<body><p><br></p></body>', { decodeEntities: false });
        pruneEmptyPlannerTagsCheerio($);
        const html = $.root().html() || '';
        assert.ok(html.includes('<p'));
        assert.ok(html.includes('<br'));
    });

    it('does not prune table cells that only contain whitespace', async () => {
        const cheerio = await import('cheerio');
        const $ = cheerio.load(
            '<body><table><tr><td> </td><td>A</td></tr></table></body>',
            { decodeEntities: false }
        );
        pruneEmptyPlannerTagsCheerio($);
        const html = $.root().html() || '';
        assert.ok(html.includes('<table'));
        assert.ok(html.includes('<td'));
        assert.ok(html.includes('A'));
    });

    it('keeps anchor with href but no text', async () => {
        const cheerio = await import('cheerio');
        const $ = cheerio.load('<body><a href="https://ex.test"></a></body>', { decodeEntities: false });
        pruneEmptyPlannerTagsCheerio($);
        const html = $.root().html() || '';
        assert.ok(html.includes('href='));
        assert.ok(html.includes('<a'));
    });

    it('removes anchor with no href, id, or name', async () => {
        const cheerio = await import('cheerio');
        const $ = cheerio.load('<body><a></a><p>x</p></body>', { decodeEntities: false });
        pruneEmptyPlannerTagsCheerio($);
        const html = $.root().html() || '';
        assert.ok(!html.includes('<a'));
        assert.ok(html.includes('x'));
    });
});
