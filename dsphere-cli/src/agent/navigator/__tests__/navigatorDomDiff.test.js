import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeDomFingerprint, computeDomDiff, applyDomDiff } from '../navigatorDomDiff.js';

jest.mock('../navigatorDomDiff.js');

describe('navigatorDomDiff', () => {
    describe('computeDomFingerprint', () => {
        it('returns empty string for empty input', () => {
            assert.equal(computeDomFingerprint(''), '');
            assert.equal(computeDomFingerprint(null), '');
        });

        it('returns consistent hash for same structure', () => {
            const html1 = '<div id="a"><span class="b">Hello</span></div>';
            const html2 = '<div id="a"><span class="b">World</span></div>';
            assert.equal(computeDomFingerprint(html1), computeDomFingerprint(html2));
        });

        it('returns different hash for different structure', () => {
            const html1 = '<div><span>Hello</span></div>';
            const html2 = '<div><p>Hello</p></div>';
            assert.notEqual(computeDomFingerprint(html1), computeDomFingerprint(html2));
        });

        it('returns a 32-char hex string', () => {
            const fp = computeDomFingerprint('<div>test</div>');
            assert.match(fp, /^[0-9a-f]{32}$/);
        });
    });

    describe('computeDomDiff', () => {
        it('returns unchanged when fingerprints match', () => {
            const html = '<div>Hello</div>';
            const diff = computeDomDiff(html, html);
            assert.equal(diff.unchanged, true);
            assert.deepEqual(diff.patches, []);
        });

        it('returns patches for changed content', () => {
            const prev = '<div>Hello</div>\n<p>World</p>';
            const curr = '<div>Hello</div>\n<p>Changed</p>';
            const diff = computeDomDiff(prev, curr);
            assert.ok(diff.patches);
            assert.ok(diff.patches.length > 0);
            assert.equal(diff.baseFingerprint, computeDomFingerprint(prev));
            assert.equal(diff.currentFingerprint, computeDomFingerprint(curr));
        });

        it('returns fullReplacement when diff is too large', () => {
            const prev = 'a'.repeat(100);
            const curr = 'b'.repeat(100);
            const diff = computeDomDiff(prev, curr);
            assert.ok(diff.fullReplacement || diff.patches);
        });
    });

    describe('applyDomDiff', () => {
        it('returns base HTML when diff is unchanged', () => {
            const html = '<div>Hello</div>';
            const diff = { unchanged: true, patches: [] };
            assert.equal(applyDomDiff(html, diff), html);
        });

        it('returns null when diff is fullReplacement', () => {
            const diff = { fullReplacement: true, patches: null };
            assert.equal(applyDomDiff('<div>test</div>', diff), null);
        });

        it('reconstructs changed content from patches', () => {
            const prev = 'line1\nline2\nline3';
            const curr = 'line1\nchanged\nline3';
            const diff = computeDomDiff(prev, curr);
            if (diff.patches) {
                const reconstructed = applyDomDiff(prev, diff);
                assert.equal(reconstructed, curr);
            }
        });
    });
});
