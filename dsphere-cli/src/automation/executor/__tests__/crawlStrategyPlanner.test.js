import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createAiCrawlStrategyResolver, createCrawlRecordRelayExtractor } from '../crawlStrategyPlanner.js';

jest.mock('../crawlStrategyPlanner.js');

describe('crawlStrategyPlanner', () => {
    test('createAiCrawlStrategyResolver returns null when ws missing', async () => {
    const resolver = createAiCrawlStrategyResolver({ ws: null });
    const r = await resolver({
        goal: 'g',
        startUrl: 'https://a.com',
        listingHtml: '<html><body><a href="/x">x</a></body></html>',
        discoveredUrls: ['https://a.com/x'],
        extractionSchema: { fields: [{ name: 'N' }] }
    });
    assert.equal(r, null);
});

test('createAiCrawlStrategyResolver uses precomputed listingMarkdown in WS payload', async () => {
    let captured = null;
    const ws = {
        connect: async () => {},
        request: async (route, payload) => {
            captured = payload;
            return {
                strategy: 'detail-crawl',
                confidence: 0.5,
                reason: 'mock',
                signals: []
            };
        }
    };
    const resolver = createAiCrawlStrategyResolver({ ws, timeoutMs: 5000, archiveDir: '/tmp/crawl-archive' });
    await resolver({
        goal: 'Extract rows',
        startUrl: 'https://a.com/dir',
        listingHtml: '<html><body>ignored for md</body></html>',
        listingMarkdown: '## Precomputed listing markdown',
        discoveredUrls: ['https://a.com/dir/p1'],
        extractionSchema: { fields: [{ name: 'Title' }] }
    });
    assert.equal(captured?.listingMarkdown, '## Precomputed listing markdown');
    assert.equal(captured?.listingMarkdownArtifactRel, 'listing/listing.compiled.md');
});

test('createAiCrawlStrategyResolver calls runner.cli.crawl.strategy on mock ws', async () => {
    const calls = [];
    const ws = {
        connect: async () => {},
        request: async (route, payload) => {
            calls.push({ route, payload });
            return {
                strategy: 'detail-crawl',
                confidence: 0.77,
                reason: 'mock',
                signals: ['s1']
            };
        }
    };
    const resolver = createAiCrawlStrategyResolver({ ws, timeoutMs: 5000 });
    const r = await resolver({
        goal: 'Extract data',
        startUrl: 'https://a.com/dir',
        listingHtml: '<html><body><a href="/dir/p1">p1</a></body></html>',
        discoveredUrls: ['https://a.com/dir/p1'],
        extractionSchema: { fields: [{ name: 'Title' }] }
    });
    assert.equal(r?.strategy, 'detail-crawl');
    assert.equal(r?.confidence, 0.77);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].route, 'runner.cli.crawl.strategy');
    assert.ok(Array.isArray(calls[0].payload.sampleUrls));
});

test('createCrawlRecordRelayExtractor returns null (stub)', async () => {
    const relay = createCrawlRecordRelayExtractor({
        ws: { request: async () => ({}) }
    });
    const r = await relay({ html: '<p>x</p>' });
    assert.equal(r, null);
});
});
