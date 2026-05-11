import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
    lookupDomFragment,
    storeDomFragment,
    hasDomFragment,
    clearDomFragmentCache,
    buildFragmentCacheKey,
    getDomFragmentCacheStats,
    resetDomFragmentCacheStats,
    flushDomFragmentCacheToDisk,
    loadDomFragmentCacheFromDisk,
    _testInternals
} from '../domFragmentCache.js';

jest.mock('../domFragmentCache.js');

const { FragmentLruCache } = _testInternals;

describe('domFragmentCache', () => {
    beforeEach(() => {
        clearDomFragmentCache();
        resetDomFragmentCacheStats();
    });

    it('store and lookup round-trip', () => {
        const fragment = { cleanedHtml: '<p>hi</p>', llmMarkdownText: 'hi', domCompilerJson: null };
        storeDomFragment('abc123', 'goal1', fragment);
        const result = lookupDomFragment('abc123', 'goal1');
        assert.deepEqual(result, fragment);
        assert.equal(getDomFragmentCacheStats().hits, 1);
    });

    it('returns null for missing entries', () => {
        const result = lookupDomFragment('nonexistent', 'nope');
        assert.equal(result, null);
        assert.equal(getDomFragmentCacheStats().misses, 1);
    });

    it('hasDomFragment checks presence', () => {
        storeDomFragment('key1', 'goal1', { test: true });
        assert.equal(hasDomFragment('key1', 'goal1'), true);
        assert.equal(hasDomFragment('key1', 'goal2'), false);
    });

    it('buildFragmentCacheKey produces deterministic keys', () => {
        const k1 = buildFragmentCacheKey('dom1', 'goal1');
        const k2 = buildFragmentCacheKey('dom1', 'goal1');
        assert.equal(k1, k2);
        const k3 = buildFragmentCacheKey('dom2', 'goal1');
        assert.notEqual(k1, k3);
    });

    it('clearDomFragmentCache empties the cache', () => {
        storeDomFragment('a', 'b', { x: 1 });
        clearDomFragmentCache();
        assert.equal(lookupDomFragment('a', 'b'), null);
    });

    describe('FragmentLruCache', () => {
        it('evicts oldest when maxEntries is reached', () => {
            const cache = new FragmentLruCache({ maxEntries: 2, ttlMs: 0 });
            cache.set('a', { val: 1 });
            cache.set('b', { val: 2 });
            cache.set('c', { val: 3 });
            assert.equal(cache.get('a'), null);
            assert.deepEqual(cache.get('b'), { val: 2 });
            assert.deepEqual(cache.get('c'), { val: 3 });
        });

        it('rejects entries exceeding maxEntryBytes', () => {
            const cache = new FragmentLruCache({ maxEntries: 10, ttlMs: 0, maxEntryBytes: 1024 });
            const big = { data: 'x'.repeat(2000) };
            cache.set('big', big);
            assert.equal(cache.size, 0);
        });

        it('evicts entries past TTL', () => {
            const cache = new FragmentLruCache({ maxEntries: 10, ttlMs: 1 });
            cache.set('k', { val: 1 });
            const delay = (ms) => new Promise((r) => setTimeout(r, ms));
            return delay(10).then(() => {
                assert.equal(cache.get('k'), null);
            });
        });
    });

    describe('disk persistence', () => {
        it('round-trips flush and load', () => {
            const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-df-'));
            storeDomFragment('persist1', 'goal1', { cleanedHtml: '<p>test</p>' });
            flushDomFragmentCacheToDisk(tmp);
            clearDomFragmentCache();
            assert.equal(lookupDomFragment('persist1', 'goal1'), null);
            loadDomFragmentCacheFromDisk(tmp);
            const result = lookupDomFragment('persist1', 'goal1');
            assert.deepEqual(result, { cleanedHtml: '<p>test</p>' });
        });

        it('load is safe on missing directory', () => {
            assert.doesNotThrow(() => loadDomFragmentCacheFromDisk('/nonexistent/path'));
        });

        it('flush is safe with empty workspaceDir', () => {
            assert.doesNotThrow(() => flushDomFragmentCacheToDisk(''));
        });
    });
});
