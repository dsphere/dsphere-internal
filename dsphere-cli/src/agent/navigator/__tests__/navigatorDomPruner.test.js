import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pruneForNavigator, computeStructureFingerprint } from '../navigatorDomPruner.js';

jest.mock('../navigatorDomPruner.js');

describe('navigatorDomPruner', () => {
    describe('pruneForNavigator', () => {
        it('returns empty for empty input', () => {
            const result = pruneForNavigator('');
            assert.equal(result.pruned, '');
            assert.equal(result.stats.inputBytes, 0);
        });

        it('preserves interactive elements', () => {
            const html = '<html><body><a href="/test">Link</a><button>Click</button><input type="text" /></body></html>';
            const result = pruneForNavigator(html);
            assert.ok(result.pruned.includes('<a'));
            assert.ok(result.pruned.includes('<button'));
            assert.ok(result.pruned.includes('<input'));
        });

        it('strips script and style tags', () => {
            const html = '<html><body><script>alert(1)</script><style>.x{}</style><p>Visible</p></body></html>';
            const result = pruneForNavigator(html);
            assert.ok(!result.pruned.includes('<script'));
            assert.ok(!result.pruned.includes('<style'));
            assert.ok(result.pruned.includes('Visible'));
        });

        it('strips hidden elements', () => {
            const html = '<html><body><div style="display:none">Hidden</div><div>Visible</div></body></html>';
            const result = pruneForNavigator(html);
            assert.ok(!result.pruned.includes('Hidden'));
            assert.ok(result.pruned.includes('Visible'));
        });

        it('strips data-* attributes', () => {
            const html = '<html><body><div data-testid="foo" data-custom="bar" id="keep">Text</div></body></html>';
            const result = pruneForNavigator(html);
            assert.ok(!result.pruned.includes('data-testid'));
            assert.ok(!result.pruned.includes('data-custom'));
            assert.ok(result.pruned.includes('id="keep"'));
        });

        it('collapses long list items', () => {
            const items = Array.from({ length: 10 }, (_, i) => `<li>Item ${i}</li>`).join('');
            const html = `<html><body><ul>${items}</ul></body></html>`;
            const result = pruneForNavigator(html);
            assert.ok(result.pruned.includes('more items'));
            assert.ok(result.stats.elementsStripped > 0);
        });

        it('truncates long text blocks', () => {
            const longText = 'x'.repeat(500);
            const html = `<html><body><p>${longText}</p></body></html>`;
            const result = pruneForNavigator(html);
            assert.ok(result.pruned.length < html.length);
        });

        it('produces smaller output than input for complex pages', () => {
            const rows = Array.from({ length: 50 }, (_, i) =>
                `<tr><td>Row ${i}</td><td>${'x'.repeat(200)}</td></tr>`
            ).join('');
            const html = `<html><body><table><tbody>${rows}</tbody></table><script>var x = 1;</script></body></html>`;
            const result = pruneForNavigator(html);
            assert.ok(result.stats.outputBytes < result.stats.inputBytes);
        });
    });

    describe('computeStructureFingerprint', () => {
        it('returns consistent fingerprint for same structure', () => {
            const fp1 = computeStructureFingerprint('<div><a href="/a">Link 1</a></div>');
            const fp2 = computeStructureFingerprint('<div><a href="/a">Link 2</a></div>');
            assert.equal(fp1, fp2);
        });

        it('returns 32-char hex string', () => {
            const fp = computeStructureFingerprint('<div>test</div>');
            assert.match(fp, /^[0-9a-f]{32}$/);
        });
    });
});
