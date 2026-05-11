import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extractUrlsFromHtml, filterUrlsByListingPrefix, isUrlListingGoal, classifyGoalCrawlStrategy, executeMultiPageCrawl } from '../multiPageCrawlExecutor.js';

jest.mock('../multiPageCrawlExecutor.js');

describe('multiPageCrawlExecutor', () => {
    test('extractUrlsFromHtml collects same-origin path links', () => {
    const html = '<a href="/global/en/exhibitor/foo">x</a>';
    const urls = extractUrlsFromHtml(html, 'https://www.example.com/global/en/list');
    assert.ok(urls.some((u) => u.includes('/global/en/exhibitor/')));
});

test('filterUrlsByListingPrefix keeps child URLs and drops nav links', () => {
    const listing = 'https://www.example.com/global/en/exhibitor-directory.html';
    const urls = [
        'https://www.example.com/global/en/exhibitor-directory/detail-a.html',
        'https://www.example.com/global/en/exhibitor-directory/detail-b.html',
        'https://www.example.com/global/en/about.html',
        'https://www.example.com/asia/en.html'
    ];
    const result = filterUrlsByListingPrefix(urls, listing);
    assert.equal(result.length, 2);
    assert.ok(result.every((u) => u.includes('exhibitor-directory/')));
});

test('filterUrlsByListingPrefix falls back to all URLs when < 2 children', () => {
    const listing = 'https://www.example.com/global/en/page.html';
    const urls = [
        'https://www.example.com/global/en/other.html',
        'https://www.example.com/global/en/about.html'
    ];
    const result = filterUrlsByListingPrefix(urls, listing);
    assert.equal(result.length, 2);
});

test('isUrlListingGoal detects URL-listing goals', () => {
    assert.ok(isUrlListingGoal('list all exhibitor detail page urls from the page'));
    assert.ok(isUrlListingGoal('find all URLs on the directory page'));
    assert.ok(isUrlListingGoal('get the url list from the listing'));
    assert.ok(!isUrlListingGoal('Extract exhibitor data including Name, Website'));
    assert.ok(!isUrlListingGoal('Extract all data from each url'));
});

test('classifyGoalCrawlStrategy returns url-listing for URL-focused goals', () => {
    assert.equal(classifyGoalCrawlStrategy('list all exhibitor detail page urls', 10), 'url-listing');
    assert.equal(classifyGoalCrawlStrategy('find all links on the directory', 5), 'url-listing');
});

test('classifyGoalCrawlStrategy returns detail-crawl when detail-only fields are requested', () => {
    assert.equal(classifyGoalCrawlStrategy('Extract exhibitor Name, Email, Phone', 10), 'detail-crawl');
    assert.equal(classifyGoalCrawlStrategy('Get company description and address', 3), 'detail-crawl');
    assert.equal(classifyGoalCrawlStrategy('Extract all data and information from each page', 5), 'detail-crawl');
});

test('classifyGoalCrawlStrategy returns listing-extract for listing-level goals', () => {
    assert.equal(classifyGoalCrawlStrategy('Extract exhibitor Name, Website', 10), 'listing-extract');
    assert.equal(classifyGoalCrawlStrategy('Get company names and stands', 8), 'listing-extract');
});

test('classifyGoalCrawlStrategy returns listing-extract when 0 URLs discovered', () => {
    assert.equal(classifyGoalCrawlStrategy('Extract exhibitor Email', 0), 'listing-extract');
});

test('executeMultiPageCrawl dryRun returns discovery metadata', async () => {
    const r = await executeMultiPageCrawl({
        startUrl: 'https://www.example.com/dir/page.html',
        goal: 'Extract Name including: Name',
        workspaceDir: process.cwd(),
        dryRun: true,
        listingHtml: '<html><body><a href="/dir/other">o</a></body></html>'
    });
    assert.equal(r.dryRun, true);
    assert.equal(r.ok, true);
    assert.ok(typeof r.discoveredUrlCount === 'number');
    assert.equal(r.aiAttempted, false);
    assert.equal(r.aiAccepted, false);
    assert.equal(r.aiFallbackReason, null);
    assert.equal(r.plannerAttemptStatus, 'skipped');
    assert.ok(r.plannerInputSummary && typeof r.plannerInputSummary.sampleUrlHash === 'string');
});

test('executeMultiPageCrawl dryRun with rich directory schema reports field count in plannerInputSummary', async () => {
    const richFields = [
        'Features',
        'Company Activity',
        'Small order capability',
        'Country of Origin',
        'Looking for Distributors',
        'Company Size',
        'Products and services',
        'Applications',
        'Ingredient benefits'
    ];
    const extractionSchema = {
        fields: richFields.map((name) => ({ name, required: true })),
        requiredFields: richFields
    };
    const r = await executeMultiPageCrawl({
        startUrl: 'https://www.example.com/dir/page.html',
        goal: `Extract ${richFields.join(', ')}`,
        workspaceDir: process.cwd(),
        dryRun: true,
        extractionSchema,
        listingHtml: '<html><body><a href="/dir/p1">1</a></body></html>',
        strategyResolver: async () => ({
            strategy: 'detail-crawl',
            confidence: 0.95,
            reason: 'rich schema'
        })
    });
    assert.equal(r.plannerInputSummary.normalizedSchemaFieldCount, richFields.length);
    assert.equal(r.plannerAttemptStatus, 'success');
});

test('executeMultiPageCrawl dryRun uses AI strategy resolver when URLs exist', async () => {
    let calls = 0;
    const r = await executeMultiPageCrawl({
        startUrl: 'https://www.example.com/dir/page.html',
        goal: 'Extract company name and website from the first page',
        workspaceDir: process.cwd(),
        dryRun: true,
        listingHtml: [
            '<html><body>',
            '<a href="/dir/page/detail-a.html">A</a>',
            '<a href="/dir/page/detail-b.html">B</a>',
            '</body></html>'
        ].join(''),
        strategyResolver: async () => {
            calls += 1;
            return {
                strategy: 'detail-crawl',
                source: 'ai',
                reason: 'listing looks summary-only',
                confidence: 0.92,
                signals: ['detail_links_present']
            };
        }
    });
    assert.equal(calls, 1);
    assert.equal(r.strategy, 'detail-crawl');
    assert.equal(r.strategySource, 'ai');
    assert.equal(r.strategyReason, 'listing looks summary-only');
    assert.equal(r.strategyConfidence, 0.92);
    assert.equal(r.aiAttempted, true);
    assert.equal(r.aiAccepted, true);
    assert.equal(r.aiFallbackReason, null);
});

test('executeMultiPageCrawl dryRun falls back to deterministic strategy when AI resolver returns invalid strategy', async () => {
    const r = await executeMultiPageCrawl({
        startUrl: 'https://www.example.com/dir/page.html',
        goal: 'Extract company names and stands',
        workspaceDir: process.cwd(),
        dryRun: true,
        listingHtml: [
            '<html><body>',
            '<a href="/dir/page/detail-a.html">A</a>',
            '<a href="/dir/page/detail-b.html">B</a>',
            '</body></html>'
        ].join(''),
        strategyResolver: async () => ({ strategy: 'unknown-mode' })
    });
    assert.equal(r.strategy, 'listing-extract');
    assert.equal(r.strategySource, 'deterministic');
    assert.equal(r.aiAttempted, true);
    assert.equal(r.aiAccepted, false);
    assert.equal(r.aiFallbackReason, 'invalid_strategy');
});

test('executeMultiPageCrawl dryRun accepts low-confidence AI strategy (model decides crawl depth)', async () => {
    const r = await executeMultiPageCrawl({
        startUrl: 'https://www.example.com/dir/page.html',
        goal: 'Extract company names and stands',
        workspaceDir: process.cwd(),
        dryRun: true,
        listingHtml: [
            '<html><body>',
            '<a href="/dir/page/detail-a.html">A</a>',
            '<a href="/dir/page/detail-b.html">B</a>',
            '</body></html>'
        ].join(''),
        strategyResolver: async () => ({
            strategy: 'detail-crawl',
            source: 'ai',
            reason: 'test',
            confidence: 0.15
        })
    });
    assert.equal(r.strategy, 'detail-crawl');
    assert.equal(r.strategySource, 'ai');
    assert.equal(r.aiAttempted, true);
    assert.equal(r.aiAccepted, true);
    assert.equal(r.aiFallbackReason, null);
});

test('executeMultiPageCrawl dryRun honors AI listing-extract without schema veto', async () => {
    const extractionSchema = {
        fields: [
            { name: 'A', required: true },
            { name: 'B', required: true },
            { name: 'C', required: true },
            { name: 'D', required: true }
        ],
        requiredFields: ['A', 'B', 'C', 'D']
    };
    const r = await executeMultiPageCrawl({
        startUrl: 'https://www.example.com/dir/page.html',
        goal: 'Extract A B C D',
        workspaceDir: process.cwd(),
        dryRun: true,
        extractionSchema,
        listingHtml: [
            '<html><body>',
            '<a href="/dir/page/detail-a.html">A</a>',
            '<a href="/dir/page/detail-b.html">B</a>',
            '</body></html>'
        ].join(''),
        strategyResolver: async () => ({
            strategy: 'listing-extract',
            source: 'ai',
            reason: 'try listing',
            confidence: 0.5
        })
    });
    assert.equal(r.strategy, 'listing-extract');
    assert.equal(r.strategySource, 'ai');
    assert.equal(r.aiFallbackReason, null);
    assert.equal(r.aiAccepted, true);
});

test('executeMultiPageCrawl dryRun accepts listing-extract from AI when confidence clears rich-schema bar', async () => {
    const extractionSchema = {
        fields: [
            { name: 'A', required: true },
            { name: 'B', required: true },
            { name: 'C', required: true },
            { name: 'D', required: true }
        ],
        requiredFields: ['A', 'B', 'C', 'D']
    };
    const r = await executeMultiPageCrawl({
        startUrl: 'https://www.example.com/dir/page.html',
        goal: 'Extract A B C D',
        workspaceDir: process.cwd(),
        dryRun: true,
        extractionSchema,
        listingHtml: [
            '<html><body>',
            '<a href="/dir/page/detail-a.html">A</a>',
            '</body></html>'
        ].join(''),
        strategyResolver: async () => ({
            strategy: 'listing-extract',
            source: 'ai',
            reason: 'listing has table',
            confidence: 0.85
        })
    });
    assert.equal(r.strategy, 'listing-extract');
    assert.equal(r.strategySource, 'ai');
    assert.equal(r.aiAccepted, true);
    assert.equal(r.aiFallbackReason, null);
});

test('executeMultiPageCrawl dryRun resolver throw yields resolver_error telemetry', async () => {
    const r = await executeMultiPageCrawl({
        startUrl: 'https://www.example.com/dir/page.html',
        goal: 'Extract company names and stands',
        workspaceDir: process.cwd(),
        dryRun: true,
        listingHtml: [
            '<html><body>',
            '<a href="/dir/page/detail-a.html">A</a>',
            '</body></html>'
        ].join(''),
        strategyResolver: async () => {
            throw new Error('planner_timeout');
        }
    });
    assert.equal(r.strategy, 'listing-extract');
    assert.equal(r.strategySource, 'deterministic');
    assert.equal(r.aiAttempted, true);
    assert.equal(r.aiAccepted, false);
    assert.equal(r.aiFallbackReason, 'resolver_error');
});

test('executeMultiPageCrawl single-page fallback writes CSV when HTML matches goal fields', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'mpc-'));
    try {
        const html = `<html><body>
<h2>Exhibitor</h2>
<p>ExhibitorName: Solo Co</p>
<p>Website: https://solo.example</p>
</body></html>`.padEnd(500, ' ');
        const r = await executeMultiPageCrawl({
            startUrl: 'https://www.example.com/dir/list.html',
            goal: 'Extract exhibitor data including: ExhibitorName, Website. columns: ExhibitorName, Website',
            workspaceDir: root,
            listingHtml: html,
            bridgeClient: null,
            crawlSpec: {
                detail: { minUsefulFieldRatio: null, maxRetriesPerUrl: 0 },
                state: { writeDiscoveredUrlArtifact: false }
            }
        });
        assert.equal(r.singlePageFallback, true);
        assert.equal(r.discoveredUrlCount, 0);
        assert.equal(r.ok, true);
        assert.ok(r.successCount >= 1);
        assert.ok(r.recordsCsvPath);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test('executeMultiPageCrawl recovers when batch capture stalls via hard timeout', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'mpc-timeout-'));
    try {
        const listingHtml = [
            '<html><body>',
            '<a href="/dir/listing/detail-a.html">A</a>',
            '<a href="/dir/listing/detail-b.html">B</a>',
            '</body></html>'
        ].join('');
        const never = () => new Promise(() => {});
        const bridgeClient = {
            executeAction: async () => ({ html: listingHtml, pageUrl: 'https://www.example.com/dir/listing.html' }),
            batchCaptureHtml: async () => never()
        };
        const t0 = Date.now();
        const r = await executeMultiPageCrawl({
            startUrl: 'https://www.example.com/dir/listing.html',
            goal: 'Extract exhibitor Email and Phone',
            workspaceDir: root,
            listingHtml,
            bridgeClient,
            extractionSchema: {
                fields: [{ name: 'Email', required: true }, { name: 'Phone', required: false }],
                requiredFields: ['Email']
            },
            strategyResolver: async () => ({
                strategy: 'detail-crawl',
                source: 'ai',
                reason: 'force_detail'
            }),
            crawlSpec: {
                detail: {
                    concurrency: 1,
                    maxRetriesPerUrl: 0,
                    batchCaptureTimeoutMs: 100,
                    pageJobTimeoutMs: 100
                }
            }
        });
        const elapsed = Date.now() - t0;
        assert.ok(elapsed < 8000);
        assert.equal(r.ok, false);
        assert.equal(r.failedCount, 2);
        assert.equal(r.successCount, 0);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test('executeMultiPageCrawl caps requeue cycles and exits on capture-timeout streak', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'mpc-timeout-cap-'));
    try {
        const listingHtml = [
            '<html><body>',
            '<a href="/dir/listing/detail-a.html">A</a>',
            '<a href="/dir/listing/detail-b.html">B</a>',
            '<a href="/dir/listing/detail-c.html">C</a>',
            '</body></html>'
        ].join('');
        const never = () => new Promise(() => {});
        const bridgeClient = {
            executeAction: async () => ({ html: listingHtml, pageUrl: 'https://www.example.com/dir/listing.html' }),
            batchCaptureHtml: async () => never()
        };
        const t0 = Date.now();
        const r = await executeMultiPageCrawl({
            startUrl: 'https://www.example.com/dir/listing.html',
            goal: 'Extract exhibitor Email and Phone',
            workspaceDir: root,
            listingHtml,
            bridgeClient,
            extractionSchema: {
                fields: [{ name: 'Email', required: true }, { name: 'Phone', required: false }],
                requiredFields: ['Email']
            },
            strategyResolver: async () => ({
                strategy: 'detail-crawl',
                source: 'ai',
                reason: 'force_detail'
            }),
            crawlSpec: {
                detail: {
                    concurrency: 1,
                    maxRetriesPerUrl: 10,
                    batchCaptureTimeoutMs: 100,
                    pageJobTimeoutMs: 100,
                    maxRequeueCyclesPerUrl: 1,
                    maxConsecutiveBatchCaptureTimeouts: 2
                }
            }
        });
        const elapsed = Date.now() - t0;
        assert.ok(elapsed < 15000);
        assert.equal(r.ok, false);
        assert.equal(r.successCount, 0);
        assert.equal(r.failedCount, 3);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test('executeMultiPageCrawl recovers when batch processing stalls via hard timeout', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'mpc-process-timeout-'));
    try {
        const listingHtml = [
            '<html><body>',
            '<a href="/dir/listing/detail-a.html">A</a>',
            '<a href="/dir/listing/detail-b.html">B</a>',
            '</body></html>'
        ].join('');
        const never = () => new Promise(() => {});
        const bridgeClient = {
            executeAction: async () => ({ html: listingHtml, pageUrl: 'https://www.example.com/dir/listing.html' }),
            batchCaptureHtml: async (urls) => urls.map((url) => ({
                ok: true,
                url,
                html: '<html><body><h1>X</h1><p>Email x@example.com</p></body></html>',
                pageUrl: url
            }))
        };
        const t0 = Date.now();
        const r = await executeMultiPageCrawl({
            startUrl: 'https://www.example.com/dir/listing.html',
            goal: 'Extract exhibitor Email and Phone',
            workspaceDir: root,
            listingHtml,
            bridgeClient,
            codePlannerWs: {
                request: async () => never()
            },
            extractionSchema: {
                fields: [{ name: 'Email', required: true }, { name: 'Phone', required: false }],
                requiredFields: ['Email']
            },
            strategyResolver: async () => ({
                strategy: 'detail-crawl',
                source: 'ai',
                reason: 'force_detail'
            }),
            crawlSpec: {
                detail: {
                    concurrency: 1,
                    maxRetriesPerUrl: 0,
                    pageJobTimeoutMs: 10_000,
                    batchProcessTimeoutMs: 100,
                    maxConsecutiveBatchProcessTimeouts: 1
                }
            }
        });
        const elapsed = Date.now() - t0;
        assert.ok(elapsed < 5000);
        assert.equal(r.ok, false);
        assert.equal(r.failedCount, 2);
        assert.equal(r.successCount, 0);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});
});
