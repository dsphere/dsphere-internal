import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { compileDomCached, clearCompileCache, compileCacheStats } from '../compileCache.js';

jest.mock('../compileCache.js');

describe('compileCache', () => {
    beforeEach(() => {
        clearCompileCache();
    });

    it('marks cacheHit on second compile of same html and profile', async () => {
        const html = '<html><body><p>Cache test</p></body></html>';
        const a = await compileDomCached(html, { profile: 'balanced' });
        assert.equal(Boolean(a.cacheHit), false);
        const b = await compileDomCached(html, { profile: 'balanced' });
        assert.equal(b.cacheHit, true);
        assert.equal(b.markdown, a.markdown);
    });

    it('cache miss when profile changes', async () => {
        const html = '<html><body><p>X</p></body></html>';
        const a = await compileDomCached(html, { profile: 'minimal' });
        assert.equal(Boolean(a.cacheHit), false);
        const b = await compileDomCached(html, { profile: 'aggressive' });
        assert.equal(Boolean(b.cacheHit), false);
    });

    it('compileCacheStats reflects size', async () => {
        assert.equal(compileCacheStats().size, 0);
        await compileDomCached('<p>a</p>', { profile: 'balanced' });
        assert.equal(compileCacheStats().size, 1);
        clearCompileCache();
        assert.equal(compileCacheStats().size, 0);
    });

    it('handles null input without error', async () => {
        const result = await compileDomCached(null, { profile: 'balanced' });
        assert.equal(result.cacheHit, false);
    });

    it('handles empty string input', async () => {
        const result = await compileDomCached('', { profile: 'balanced' });
        assert.equal(result.cacheHit, false);
    });
});
