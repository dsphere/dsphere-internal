import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    computeCacheKey,
    lookupCachedScript,
    writeCachedScript,
    recordScriptOutcome,
    resetExtractionScriptCacheSessionStats,
    getExtractionScriptCacheSessionStats,
    resolveExtractionScriptCacheDir
} from '../extractionScriptCache.js';

jest.mock('../extractionScriptCache.js');

describe('extractionScriptCache', () => {
    let tmpDir = '';

    beforeEach(() => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'escache-'));
        resetExtractionScriptCacheSessionStats();
    });

    afterEach(() => {
        if (tmpDir && fs.existsSync(tmpDir)) {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    it('computeCacheKey is deterministic', () => {
        const fp = {
            urlPatternKey: 'a.test|/p',
            goalHash: 'abc',
            layoutFingerprint: 'deadbeef'
        };
        assert.equal(computeCacheKey(fp), computeCacheKey(fp));
    });

    it('writeCachedScript then lookupCachedScript returns script', () => {
        const fingerprint = {
            urlPatternKey: 'a.test|/p',
            layoutFingerprint: 'layoutlayoutlayoutlayoutlayout01',
            markdownSignature: 'mdsig',
            markdownSigTokens: ['h1:intro', 'h2:details'],
            goalHash: '0123456789abcdef'
        };
        writeCachedScript(
            { fingerprint, script: 'return { columns: ["A"], rows: [[1]] };', columns: ['A'] },
            tmpDir
        );
        const hit = lookupCachedScript(fingerprint, tmpDir);
        assert.ok(hit);
        assert.equal(hit.script.includes('columns'), true);
        assert.equal(hit.fromFuzzy, false);
        const stats = getExtractionScriptCacheSessionStats();
        assert.ok(stats.writes >= 1);
        assert.ok(stats.hits >= 1);
    });

    it('recordScriptOutcome increments consecutiveFailures and lookup skips after threshold', () => {
        const fingerprint = {
            urlPatternKey: 'b.test|/q',
            layoutFingerprint: '22222222222222222222222222222222',
            markdownSignature: 'x',
            markdownSigTokens: ['h1:a'],
            goalHash: 'fedcba9876543210'
        };
        writeCachedScript({ fingerprint, script: 'body', columns: [] }, tmpDir);
        const key = computeCacheKey(fingerprint);
        recordScriptOutcome(key, false, tmpDir);
        recordScriptOutcome(key, false, tmpDir);
        recordScriptOutcome(key, false, tmpDir);
        const miss = lookupCachedScript(fingerprint, tmpDir);
        assert.equal(miss, null);
    });

    it('fuzzy lookup matches same url+goal with similar markdown tokens', () => {
        const baseFp = {
            urlPatternKey: 'c.test|/detail',
            layoutFingerprint: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            markdownSignature: 'sig1',
            markdownSigTokens: ['h1:title', 'h2:info', 'h3:contact'],
            goalHash: '1111111111111111'
        };
        writeCachedScript({ fingerprint: baseFp, script: 'fuzzy-script', columns: ['X'] }, tmpDir);

        const lookupFp = {
            urlPatternKey: 'c.test|/detail',
            layoutFingerprint: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
            markdownSignature: 'sig2',
            markdownSigTokens: ['h1:title', 'h2:info', 'h3:contact'],
            goalHash: '1111111111111111'
        };
        const hit = lookupCachedScript(lookupFp, tmpDir);
        assert.ok(hit);
        assert.equal(hit.script, 'fuzzy-script');
        assert.equal(hit.fromFuzzy, true);
    });

    it('resolveExtractionScriptCacheDir is under .dsphere/.memory', () => {
        const d = resolveExtractionScriptCacheDir(tmpDir);
        assert.ok(d.includes('.dsphere'));
        assert.ok(d.includes('.memory'));
        assert.ok(d.endsWith('extraction-script-cache'));
    });
});
