import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { passesApiCandidateHeuristics, isLikelyNoiseUrl } from '../candidateFilter.js';
import { dedupeCandidates, dedupeKeyForEntry } from '../dedupe.js';
import { inferPaginationHint } from '../paginationHint.js';
import { pickBestCandidateHeuristic } from '../heuristicPicker.js';
import { similarity, findCachedEndpoint } from '../apiMemory.js';

jest.mock('../candidateFilter.js');
jest.mock('../dedupe.js');
jest.mock('../paginationHint.js');
jest.mock('../heuristicPicker.js');
jest.mock('../apiMemory.js');

describe('candidateFilter', () => {
    it('flags analytics hosts as noise', () => {
        assert.equal(isLikelyNoiseUrl('https://www.google-analytics.com/collect'), true);
        assert.equal(isLikelyNoiseUrl('https://api.example.com/v1/items'), false);
    });

    it('accepts JSON list responses', () => {
        const ok = passesApiCandidateHeuristics({
            url: 'https://shop.example/api/products',
            status: 200,
            contentType: 'application/json',
            bodyLength: 400,
            parsedJson: [{ id: 1, name: 'a' }]
        });
        assert.equal(ok, true);
    });
});

describe('dedupe', () => {
    it('merges same path different query by key', () => {
        const a = { url: 'https://x.com/api/a?page=1', method: 'GET', bodyLength: 10 };
        const b = { url: 'https://x.com/api/a?page=2', method: 'GET', bodyLength: 99 };
        assert.equal(dedupeKeyForEntry(a), dedupeKeyForEntry(b));
        const out = dedupeCandidates([a, b]);
        assert.equal(out.length, 1);
        assert.equal(out[0].bodyLength, 99);
    });
});

describe('paginationHint', () => {
    it('detects page + total', () => {
        const h = inferPaginationHint({ data: [], page: 1, total: 100, pageSize: 20 });
        assert.equal(h.type, 'page');
        assert.equal(h.param, 'page');
    });

    it('returns none for bare array', () => {
        const h = inferPaginationHint([1, 2, 3]);
        assert.equal(h.type, 'none');
    });
});

describe('heuristicPicker', () => {
    it('prefers array-of-objects payloads', () => {
        const best = pickBestCandidateHeuristic([
            { url: 'https://z.com/track', method: 'GET', bodyLength: 50, parsedJson: { ok: true } },
            { url: 'https://z.com/api/list', method: 'GET', bodyLength: 200, parsedJson: [{ id: 1 }, { id: 2 }] }
        ]);
        assert.ok(best.url.includes('/api/list'));
    });
});

describe('apiMemory', () => {
    it('similarity scores overlapping intents', () => {
        assert.ok(similarity('list exhibitors', 'list all exhibitors') > 0.5);
    });

    it('findCachedEndpoint respects TTL gap', () => {
        const store = {
            version: 1,
            domains: {
                'ex.com': [
                    {
                        intent: 'list items',
                        api: { url: 'https://ex.com/api/x', method: 'GET' },
                        last_verified: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString(),
                        confidence: 0.9
                    }
                ]
            }
        };
        const hit = findCachedEndpoint(store, 'ex.com', 'list items', 0.8);
        assert.equal(hit, null);
    });
});
