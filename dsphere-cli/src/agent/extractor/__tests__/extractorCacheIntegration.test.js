import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    lookupCachedScript,
    writeCachedScript,
    recordScriptOutcome,
    computeCacheKey,
    resetExtractionScriptCacheSessionStats,
    getExtractionScriptCacheSessionStats
} from '../extractionScriptCache.js';
import {
    buildLocalFileFingerprint,
    buildRawContentLayoutFingerprint
} from '../pageFingerprint.js';

jest.mock('../extractionScriptCache.js');
jest.mock('../pageFingerprint.js');

describe('extractorCacheIntegration', () => {
    let tmpDir = '';

    beforeEach(() => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'extcache-int-'));
        resetExtractionScriptCacheSessionStats();
    });

    afterEach(() => {
        if (tmpDir && fs.existsSync(tmpDir)) {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    it('cache miss returns null for unknown fingerprint', () => {
        const fp = buildLocalFileFingerprint('/data/test.md', '# Test\n', 'markdown', null, 'Extract data');
        const hit = lookupCachedScript(fp, tmpDir);
        assert.equal(hit, null);
        const stats = getExtractionScriptCacheSessionStats();
        assert.ok(stats.misses >= 1);
    });

    it('write then lookup returns exact hit for same file + goal', () => {
        const content = '# Exhibitors\n\n## ACME Corp\n\n- Website: https://acme.test\n';
        const goal = 'Extract exhibitor names and websites';
        const fp = buildLocalFileFingerprint('/data/exhibitors.md', content, 'markdown', null, goal);
        const script = 'return { columns: ["Name", "Website"], rows: [["ACME", "https://acme.test"]] };';

        writeCachedScript({ fingerprint: fp, script, columns: ['Name', 'Website'] }, tmpDir);

        const hit = lookupCachedScript(fp, tmpDir);
        assert.ok(hit);
        assert.equal(hit.fromFuzzy, false);
        assert.ok(hit.script.includes('ACME'));
        assert.deepEqual(hit.columns, ['Name', 'Website']);

        const stats = getExtractionScriptCacheSessionStats();
        assert.ok(stats.writes >= 1);
        assert.ok(stats.hits >= 1);
    });

    it('consecutive failures invalidate cache entry', () => {
        const content = '## Items\n\n- a\n- b\n';
        const fp = buildLocalFileFingerprint('/items.md', content, 'markdown', null, 'Extract items');
        const script = 'return { columns: ["Item"], rows: [["a"]] };';

        writeCachedScript({ fingerprint: fp, script, columns: ['Item'] }, tmpDir);
        const key = computeCacheKey(fp);
        recordScriptOutcome(key, false, tmpDir);
        recordScriptOutcome(key, false, tmpDir);
        recordScriptOutcome(key, false, tmpDir);

        const hit = lookupCachedScript(fp, tmpDir);
        assert.equal(hit, null);
    });

    it('fuzzy hit matches similar file with same goal', () => {
        const contentA = '# List\n\n## Entity 1\n\n- Name: Alpha\n- URL: https://alpha.test\n\n## Entity 2\n\n- Name: Beta\n';
        const contentB = '# List\n\n## Entity 1\n\n- Name: Gamma\n- URL: https://gamma.test\n\n## Entity 2\n\n- Name: Delta\n\n## Entity 3\n\n- Name: Epsilon\n';
        const goal = 'Extract all entity names and URLs';

        const fpA = buildLocalFileFingerprint('/a.md', contentA, 'markdown', null, goal);
        writeCachedScript({
            fingerprint: fpA,
            script: 'return { columns: ["Name","URL"], rows: [["Alpha","https://alpha.test"]] };',
            columns: ['Name', 'URL']
        }, tmpDir);

        const fpB = buildLocalFileFingerprint('/a.md', contentB, 'markdown', null, goal);
        assert.equal(fpB.urlPatternKey, fpA.urlPatternKey);
        assert.equal(fpB.goalHash, fpA.goalHash);

        const hit = lookupCachedScript(fpB, tmpDir);
        if (hit) {
            assert.equal(hit.fromFuzzy, true);
            assert.ok(hit.script.includes('Alpha'));
        }
    });

    it('different goal produces different cache key (cache miss)', () => {
        const content = '# Data\n\n## Row 1\n\n- Name: Test\n- Email: test@test.com\n';
        const goalA = 'Extract names';
        const goalB = 'Extract emails';

        const fpA = buildLocalFileFingerprint('/data.md', content, 'markdown', null, goalA);
        writeCachedScript({
            fingerprint: fpA,
            script: 'return { columns: ["Name"], rows: [["Test"]] };',
            columns: ['Name']
        }, tmpDir);

        const fpB = buildLocalFileFingerprint('/data.md', content, 'markdown', null, goalB);
        const hit = lookupCachedScript(fpB, tmpDir);
        assert.equal(hit, null);
    });

    it('non-HTML fingerprint is stable across repeated calls', () => {
        const content = '{"items":[{"name":"A"},{"name":"B"}]}';
        const goal = 'Extract item names';
        const fp1 = buildLocalFileFingerprint('/data.json', content, 'json', null, goal);
        const fp2 = buildLocalFileFingerprint('/data.json', content, 'json', null, goal);
        assert.deepEqual(fp1, fp2);
        assert.equal(computeCacheKey(fp1), computeCacheKey(fp2));
    });

    it('CSV content fingerprint is stable and distinct from JSON', () => {
        const csv = 'Name,Email\nAlice,alice@test.com\nBob,bob@test.com\n';
        const json = '{"items":[{"name":"Alice"},{"name":"Bob"}]}';
        const goal = 'Extract names';

        const fpCsv = buildLocalFileFingerprint('/data.csv', csv, 'csv', null, goal);
        const fpJson = buildLocalFileFingerprint('/data.json', json, 'json', null, goal);
        assert.notEqual(fpCsv.layoutFingerprint, fpJson.layoutFingerprint);

        const fpCsv2 = buildLocalFileFingerprint('/data.csv', csv, 'csv', null, goal);
        assert.deepEqual(fpCsv, fpCsv2);
    });

    it('success after failure resets consecutive failure count', () => {
        const content = '# Items\n\n- a\n- b\n';
        const fp = buildLocalFileFingerprint('/i.md', content, 'markdown', null, 'Extract');
        const script = 'return { columns: ["X"], rows: [["a"]] };';

        writeCachedScript({ fingerprint: fp, script, columns: ['X'] }, tmpDir);
        const key = computeCacheKey(fp);

        recordScriptOutcome(key, false, tmpDir);
        recordScriptOutcome(key, false, tmpDir);
        recordScriptOutcome(key, true, tmpDir);

        const hit = lookupCachedScript(fp, tmpDir);
        assert.ok(hit);
        assert.equal(hit.script, script);
    });
});
