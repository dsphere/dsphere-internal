import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildUrlPattern,
    generalizePathSegment,
    buildLayoutFingerprint,
    buildMarkdownSignature,
    computeMarkdownSimilarity,
    buildPageFingerprint,
    buildRawContentLayoutFingerprint,
    buildLocalFileFingerprint
} from '../pageFingerprint.js';

jest.mock('../pageFingerprint.js');

describe('pageFingerprint', () => {
    it('generalizePathSegment maps numeric and uuid segments', () => {
        assert.equal(generalizePathSegment('123'), ':num');
        assert.equal(generalizePathSegment('550e8400-e29b-41d4-a716-446655440000'), ':uuid');
        assert.equal(generalizePathSegment('Exhibitors'), 'exhibitors');
    });

    it('buildUrlPattern ignores query values and sorts param names', () => {
        const a = buildUrlPattern('https://Expo.example/Exhibitors/Detail?id=1&page=2');
        const b = buildUrlPattern('https://expo.example/Exhibitors/Detail?page=9&id=99');
        assert.equal(a, b);
        assert.ok(a.includes('expo.example'));
        assert.ok(a.includes('id,page'));
    });

    it('buildUrlPattern generalizes embedded slug ids in detail pages', () => {
        const a = buildUrlPattern(
            'https://www.in-cosmetics.com/global/en-gb/exhibitor-directory/'
            + 'exhibitor-details.axenoll%203d%20printing%20gmbh.org-eb44a3c5-d203-45de-bcd2-25b3916b8207.html'
        );
        const b = buildUrlPattern(
            'https://www.in-cosmetics.com/global/en-gb/exhibitor-directory/'
            + 'exhibitor-details.technature.org-59bd3c1d-3816-4f01-9c82-ddac9a044e1f.html'
        );
        assert.equal(a, b);
        assert.ok(a.includes('exhibitor-details-:uuid.html'));
    });

    it('buildLayoutFingerprint is stable for same section skeleton', () => {
        const json = {
            sections: [
                { type: 'heading', tag: 'h1', children: [] },
                { type: 'paragraph', tag: 'p', children: [] }
            ],
            metadata: { blocksDetected: 5, collectionsDetected: 0 }
        };
        const p = { profile: 'balanced' };
        assert.equal(buildLayoutFingerprint(json, p), buildLayoutFingerprint(json, p));
    });

    it('buildMarkdownSignature changes when heading structure changes', () => {
        const a = buildMarkdownSignature('# Title\n\n## Sub\n\n- a\n');
        const b = buildMarkdownSignature('# Other\n\n## Sub\n\n- a\n');
        assert.notEqual(a.signature, b.signature);
        assert.ok(a.tokens.length > 0);
    });

    it('computeMarkdownSimilarity is 1 for identical token lists', () => {
        const t = ['h1:foo', 'h2:bar'];
        assert.equal(computeMarkdownSimilarity(t, t), 1);
    });

    it('buildPageFingerprint aggregates keys', () => {
        const fp = buildPageFingerprint(
            'https://x.test/items/42',
            {
                markdown: '# A\n## B\n',
                json: { sections: [{ type: 'heading', tag: 'h1' }], metadata: { blocksDetected: 2, collectionsDetected: 0 } },
                metadata: { profile: 'balanced' }
            },
            'Extract all names'
        );
        assert.ok(fp.urlPatternKey);
        assert.ok(fp.layoutFingerprint.length > 0);
        assert.ok(fp.markdownSignature.length > 0);
        assert.ok(fp.goalHash.length > 0);
    });

    it('buildRawContentLayoutFingerprint is deterministic for identical content', () => {
        const md = '# Title\n\n## Section 1\n\n- item a\n- item b\n\n## Section 2\n\n| A | B |\n|---|---|\n| 1 | 2 |\n';
        const a = buildRawContentLayoutFingerprint(md, 'markdown');
        const b = buildRawContentLayoutFingerprint(md, 'markdown');
        assert.equal(a, b);
        assert.equal(a.length, 32);
    });

    it('buildRawContentLayoutFingerprint changes with different content type', () => {
        const text = '# Title\nsome content\n';
        const md = buildRawContentLayoutFingerprint(text, 'markdown');
        const txt = buildRawContentLayoutFingerprint(text, 'text');
        assert.notEqual(md, txt);
    });

    it('buildRawContentLayoutFingerprint changes with structural differences', () => {
        const small = '# A\n\n- item\n';
        const large = Array.from({ length: 300 }, (_, i) => `## Entity ${i}\n\n- field: value\n`).join('\n');
        const a = buildRawContentLayoutFingerprint(small, 'markdown');
        const b = buildRawContentLayoutFingerprint(large, 'markdown');
        assert.notEqual(a, b);
    });

    it('buildLocalFileFingerprint produces stable keys for non-HTML files', () => {
        const content = '# Exhibitors\n\n## Company A\n\n- Website: https://a.test\n\n## Company B\n\n- Website: https://b.test\n';
        const goal = 'Extract all exhibitor names and websites';
        const a = buildLocalFileFingerprint('/data/exhibitors.md', content, 'markdown', null, goal);
        const b = buildLocalFileFingerprint('/data/exhibitors.md', content, 'markdown', null, goal);
        assert.deepEqual(a, b);
        assert.ok(a.urlPatternKey.length > 0);
        assert.equal(a.layoutFingerprint.length, 32);
        assert.equal(a.goalHash.length, 16);
        assert.ok(a.markdownSigTokens.length > 0);
    });

    it('buildLocalFileFingerprint delegates to buildPageFingerprint for HTML with compiled result', () => {
        const compiled = {
            markdown: '# Page\n',
            json: { sections: [{ type: 'heading', tag: 'h1' }], metadata: { blocksDetected: 1 } },
            metadata: { profile: 'balanced' }
        };
        const fp = buildLocalFileFingerprint('/data/page.html', '<html></html>', 'html', compiled, 'Extract data');
        const expected = buildPageFingerprint('file:////data/page.html', compiled, 'Extract data');
        assert.equal(fp.layoutFingerprint, expected.layoutFingerprint);
        assert.equal(fp.goalHash, expected.goalHash);
        assert.equal(fp.markdownSignature, expected.markdownSignature);
    });

    it('buildLocalFileFingerprint without compiled result uses raw content fingerprint', () => {
        const htmlContent = '<html><body>test</body></html>';
        const withCompiled = buildLocalFileFingerprint('/x.html', htmlContent, 'html', { markdown: '# Test', json: {}, metadata: {} }, 'goal');
        const withoutCompiled = buildLocalFileFingerprint('/x.html', htmlContent, 'html', null, 'goal');
        assert.notEqual(withCompiled.layoutFingerprint, withoutCompiled.layoutFingerprint);
    });

    it('buildLocalFileFingerprint goal change produces different goalHash', () => {
        const content = '# Data\n## Row 1\n';
        const a = buildLocalFileFingerprint('/f.md', content, 'markdown', null, 'Extract names');
        const b = buildLocalFileFingerprint('/f.md', content, 'markdown', null, 'Extract emails');
        assert.notEqual(a.goalHash, b.goalHash);
        assert.equal(a.layoutFingerprint, b.layoutFingerprint);
    });
});
