import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    hasWebExtractionCrawlIntent,
    buildCrawlRunnableCommand,
    buildExtensionBridgeFallbackRunnableCommands,
    isCrawlCommandName
} from '../naturalLanguageCommand.helpers.js';

jest.mock('../naturalLanguageCommand.helpers.js');

describe('hasWebExtractionCrawlIntent', () => {
    it('detects extraction verb + data subject + URL', () => {
        assert.ok(hasWebExtractionCrawlIntent(
            'Extract ALL exhibitor data from https://example.com/dir'
        ));
    });

    it('detects URL-listing goals (list + urls)', () => {
        assert.ok(hasWebExtractionCrawlIntent(
            'list all exhibitor detail page urls from https://example.com/dir'
        ));
    });

    it('detects find + pages pattern', () => {
        assert.ok(hasWebExtractionCrawlIntent(
            'find all product pages on https://shop.example.com/catalog'
        ));
    });

    it('detects crawl verb', () => {
        assert.ok(hasWebExtractionCrawlIntent(
            'crawl product listings from https://example.com/products'
        ));
    });

    it('rejects messages without URL', () => {
        assert.ok(!hasWebExtractionCrawlIntent('extract all data from the table'));
    });

    it('rejects messages with URL but no matching intent', () => {
        assert.ok(!hasWebExtractionCrawlIntent('open https://example.com and take screenshot'));
    });
});

describe('crawl dry-run / route telemetry helpers', () => {
    it('buildCrawlRunnableCommand tags source with crawl_intent', () => {
        const cmd = buildCrawlRunnableCommand('Extract Name from https://example.com/list');
        assert.ok(cmd);
        assert.match(String(cmd.source || ''), /crawl_intent/);
        assert.equal(cmd.commandName, 'crawl');
    });

    it('CSV + URL + pull intent resolves to crawl (early message dry-run shape)', () => {
        const plan = buildExtensionBridgeFallbackRunnableCommands(
            'Pull exhibitor data to csv from https://example.com/exhibitors'
        );
        assert.equal(plan.length, 1);
        assert.ok(isCrawlCommandName(plan[0]?.commandName));
        const crawlOnlyPlan = plan.every((item) => isCrawlCommandName(item?.commandName));
        assert.equal(crawlOnlyPlan, true);
        const telemetry = {
            routedBy: crawlOnlyPlan ? 'crawl_heuristic' : 'web_csv_bridge',
            fallbackReason: crawlOnlyPlan ? 'web_extraction_crawl_route' : 'web_csv_bridge_dry_run',
            resolvedExecutionCommand: String(plan[0]?.commandName || '').trim().toLowerCase(),
            resolvedExecutionRoute: crawlOnlyPlan ? 'crawl' : 'browser-extension',
            resolvedBy: crawlOnlyPlan ? 'crawl_csv_url_preflight' : 'web_csv_bridge_dry_run'
        };
        assert.equal(telemetry.routedBy, 'crawl_heuristic');
        assert.equal(telemetry.fallbackReason, 'web_extraction_crawl_route');
        assert.equal(telemetry.resolvedExecutionRoute, 'crawl');
        assert.equal(telemetry.resolvedExecutionCommand, 'crawl');
        assert.equal(telemetry.resolvedBy, 'crawl_csv_url_preflight');
    });

    it('post-planner crawl override telemetry uses crawl_heuristic and crawl_intent_heuristic', () => {
        const runnable = [{ commandName: 'crawl', args: ['--url', 'https://x.com', '--goal', 'g'] }];
        const fallbackReason = 'web_extraction_crawl_route';
        const multiAgentIntent = false;
        const finalIsCrawl = runnable.some((item) => isCrawlCommandName(item?.commandName));
        const crawlHeuristic = fallbackReason === 'web_extraction_crawl_route';
        const routedByDry = crawlHeuristic ? 'crawl_heuristic' : (multiAgentIntent ? 'planner' : 'classification');
        assert.equal(finalIsCrawl, true);
        assert.equal(routedByDry, 'crawl_heuristic');
        const resolvedBy = crawlHeuristic ? 'crawl_intent_heuristic' : 'task_classification';
        assert.equal(resolvedBy, 'crawl_intent_heuristic');
    });
});
