import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    computeRouteCacheKey,
    lookupCachedRoute,
    writeCachedRoute,
    recordRouteOutcome,
    resetNavigationRouteCacheStats,
    getNavigationRouteCacheStats,
    resolveNavigationRouteCacheDir,
    classifyStepCategory
} from '../navigationRouteCache.js';

jest.mock('../navigationRouteCache.js');

describe('navigationRouteCache', () => {
    let tmpDir = '';

    beforeEach(() => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'navcache-'));
        resetNavigationRouteCacheStats();
    });

    afterEach(() => {
        if (tmpDir && fs.existsSync(tmpDir)) {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    it('computeRouteCacheKey is deterministic', () => {
        const opts = { startUrl: 'https://example.com/home', target: 'pricing page', targetPattern: '/pricing*' };
        assert.equal(computeRouteCacheKey(opts), computeRouteCacheKey(opts));
    });

    it('computeRouteCacheKey differs with different targets', () => {
        const a = computeRouteCacheKey({ startUrl: 'https://example.com', target: 'pricing page' });
        const b = computeRouteCacheKey({ startUrl: 'https://example.com', target: 'contact page' });
        assert.notEqual(a, b);
    });

    it('computeRouteCacheKey normalizes URL (strips trailing slash)', () => {
        const a = computeRouteCacheKey({ startUrl: 'https://example.com/path/', target: 'test' });
        const b = computeRouteCacheKey({ startUrl: 'https://example.com/path', target: 'test' });
        assert.equal(a, b);
    });

    it('writeCachedRoute then lookupCachedRoute returns route', () => {
        const route = [
            { action: { type: 'click', selector: '.nav-sales' }, expectedOutcome: 'sales page', resultUrl: 'https://x.com/sales', resultTitle: 'Sales' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'sales page', route, finalUrl: 'https://x.com/sales'
        }, tmpDir);

        const hit = lookupCachedRoute({ startUrl: 'https://x.com', target: 'sales page' }, tmpDir);
        assert.ok(hit);
        assert.equal(hit.route.length, 1);
        assert.equal(hit.route[0].action.type, 'click');
        assert.equal(hit.finalUrl, 'https://x.com/sales');

        const stats = getNavigationRouteCacheStats();
        assert.ok(stats.writes >= 1);
        assert.ok(stats.hits >= 1);
    });

    it('lookupCachedRoute returns null on miss', () => {
        const miss = lookupCachedRoute({ startUrl: 'https://x.com', target: 'nonexistent' }, tmpDir);
        assert.equal(miss, null);
        const stats = getNavigationRouteCacheStats();
        assert.ok(stats.misses >= 1);
    });

    it('recordRouteOutcome invalidates after 3 consecutive failures', () => {
        const route = [{ action: { type: 'goto', url: 'https://x.com/p' }, resultUrl: 'https://x.com/p', resultTitle: 'P' }];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'page p', route, finalUrl: 'https://x.com/p'
        }, tmpDir);
        const key = computeRouteCacheKey({ startUrl: 'https://x.com', target: 'page p' });

        recordRouteOutcome(key, false, tmpDir);
        recordRouteOutcome(key, false, tmpDir);
        assert.ok(lookupCachedRoute({ startUrl: 'https://x.com', target: 'page p' }, tmpDir));

        recordRouteOutcome(key, false, tmpDir);
        assert.equal(lookupCachedRoute({ startUrl: 'https://x.com', target: 'page p' }, tmpDir), null);
    });

    it('recordRouteOutcome success resets consecutive failures', () => {
        const route = [{ action: { type: 'goto', url: 'https://x.com/q' }, resultUrl: 'https://x.com/q', resultTitle: 'Q' }];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'page q', route, finalUrl: 'https://x.com/q'
        }, tmpDir);
        const key = computeRouteCacheKey({ startUrl: 'https://x.com', target: 'page q' });

        recordRouteOutcome(key, false, tmpDir);
        recordRouteOutcome(key, false, tmpDir);
        recordRouteOutcome(key, true, tmpDir);
        recordRouteOutcome(key, false, tmpDir);
        recordRouteOutcome(key, false, tmpDir);

        assert.ok(lookupCachedRoute({ startUrl: 'https://x.com', target: 'page q' }, tmpDir));
    });

    it('resolveNavigationRouteCacheDir is under .dsphere/.memory', () => {
        const d = resolveNavigationRouteCacheDir(tmpDir);
        assert.ok(d.includes('.dsphere'));
        assert.ok(d.includes('.memory'));
        assert.ok(d.endsWith('navigation-route-cache'));
    });

    it('writeCachedRoute increments successCount on overwrite', () => {
        const route = [{ action: { type: 'goto', url: '/a' }, resultUrl: '/a', resultTitle: 'A' }];
        writeCachedRoute({ startUrl: 'https://a.com', target: 't', route, finalUrl: '/a' }, tmpDir);
        writeCachedRoute({ startUrl: 'https://a.com', target: 't', route, finalUrl: '/a' }, tmpDir);

        const key = computeRouteCacheKey({ startUrl: 'https://a.com', target: 't' });
        const filePath = path.join(resolveNavigationRouteCacheDir(tmpDir), `${key}.json`);
        const entry = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        assert.equal(entry.successCount, 2);
    });

    // ── classifyStepCategory ─────────────────────────────────

    it('classifyStepCategory: goto is raw', () => {
        assert.equal(classifyStepCategory({ action: { type: 'goto', url: '/a' } }), 'raw');
    });

    it('classifyStepCategory: scroll is raw', () => {
        assert.equal(classifyStepCategory({ action: { type: 'scroll', direction: 'down' } }), 'raw');
    });

    it('classifyStepCategory: wait is raw', () => {
        assert.equal(classifyStepCategory({ action: { type: 'wait', seconds: 2 } }), 'raw');
    });

    it('classifyStepCategory: click defaults to raw', () => {
        assert.equal(classifyStepCategory({ action: { type: 'click', selector: '.btn' } }), 'raw');
    });

    it('classifyStepCategory: click_xy is raw', () => {
        assert.equal(classifyStepCategory({ action: { type: 'click_xy', x: 10, y: 20 } }), 'raw');
    });

    it('classifyStepCategory: press defaults to raw', () => {
        assert.equal(classifyStepCategory({ action: { type: 'press', key: 'Escape' } }), 'raw');
    });

    it('classifyStepCategory: type is filter', () => {
        assert.equal(classifyStepCategory({ action: { type: 'type', text: 'hello' } }), 'filter');
    });

    it('classifyStepCategory: fill is filter', () => {
        assert.equal(classifyStepCategory({ action: { type: 'fill', text: 'x' } }), 'filter');
    });

    it('classifyStepCategory: paste is filter', () => {
        assert.equal(classifyStepCategory({ action: { type: 'paste' } }), 'filter');
    });

    it('classifyStepCategory: explicit category=filter overrides action type', () => {
        assert.equal(classifyStepCategory({ action: { type: 'click', selector: '.dropdown-item' }, category: 'filter' }), 'filter');
    });

    it('classifyStepCategory: explicit category=navigation overrides action type', () => {
        assert.equal(classifyStepCategory({ action: { type: 'type', text: 'x' }, category: 'navigation' }), 'raw');
    });

    it('classifyStepCategory: handles missing/empty step gracefully', () => {
        assert.equal(classifyStepCategory({}), 'raw');
        assert.equal(classifyStepCategory(null), 'raw');
        assert.equal(classifyStepCategory(undefined), 'raw');
    });

    // ── classifyStepCategory: text-matching selector heuristic ──

    it('classifyStepCategory: click with :has-text() selector is filter', () => {
        assert.equal(classifyStepCategory({
            action: { type: 'click', selector: 'tr:has-text("2026 春节")' }
        }), 'filter');
    });

    it('classifyStepCategory: click with text= selector is filter', () => {
        assert.equal(classifyStepCategory({
            action: { type: 'click', selector: 'button >> text="Submit"' }
        }), 'filter');
    });

    it('classifyStepCategory: click with aria-label match is filter', () => {
        assert.equal(classifyStepCategory({
            action: { type: 'click', selector: '[aria-label="2026 春节 项目"]' }
        }), 'filter');
    });

    it('classifyStepCategory: click with CJK quoted content in selector is filter', () => {
        assert.equal(classifyStepCategory({
            action: { type: 'click', selector: '.project-card:has-text("联系kila")' }
        }), 'filter');
    });

    it('classifyStepCategory: click with >> quoted literal is filter', () => {
        assert.equal(classifyStepCategory({
            action: { type: 'click', selector: 'td >> "some item name"' }
        }), 'filter');
    });

    it('classifyStepCategory: click with plain CSS class selector stays raw', () => {
        assert.equal(classifyStepCategory({
            action: { type: 'click', selector: '.sidebar-nav > li:nth-child(3) > a' }
        }), 'raw');
    });

    it('classifyStepCategory: click with title attribute match is filter', () => {
        assert.equal(classifyStepCategory({
            action: { type: 'click', selector: '[title="2026 春节"]' }
        }), 'filter');
    });

    // ── sanitizeRouteForCache keeps filter steps as markers ──

    it('sanitizeRouteForCache keeps filter steps with category marker', () => {
        const route = [
            { action: { type: 'click', selector: '.nav' }, expectedOutcome: 'nav page' },
            { action: { type: 'type', selector: '#search', text: 'secret query' }, expectedOutcome: 'search results' },
            { action: { type: 'goto', url: '/result' }, expectedOutcome: 'result page' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'result page', route, finalUrl: '/result'
        }, tmpDir);

        const hit = lookupCachedRoute({ startUrl: 'https://x.com', target: 'result page' }, tmpDir);
        assert.ok(hit);
        assert.equal(hit.route.length, 3);

        assert.equal(hit.route[0].category, 'raw');
        assert.equal(hit.route[1].category, 'filter');
        assert.equal(hit.route[2].category, 'raw');
    });

    it('sanitizeRouteForCache strips text/value fields from all steps', () => {
        const route = [
            { action: { type: 'type', selector: '#q', text: 'sensitive data' }, expectedOutcome: 'typed' },
            { action: { type: 'click', selector: '.btn', text: 'Click me', value: '42' }, expectedOutcome: 'clicked' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'stripped', route, finalUrl: '/done'
        }, tmpDir);

        const hit = lookupCachedRoute({ startUrl: 'https://x.com', target: 'stripped' }, tmpDir);
        assert.ok(hit);
        assert.equal(hit.route[0].action.text, undefined);
        assert.equal(hit.route[1].action.text, undefined);
        assert.equal(hit.route[1].action.value, undefined);
    });

    it('sanitizeRouteForCache keeps reusable filterParams metadata', () => {
        const route = [
            {
                action: { type: 'type', selector: '#q', text: 'sensitive query' },
                category: 'filter',
                filterParams: [
                    {
                        id: 'customer_name',
                        kind: 'text_input',
                        name: 'Customer Name',
                        defaultValue: 'Acme Corp',
                        paramIndex: 0,
                        replaceable: true
                    }
                ]
            }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'filter params', route, finalUrl: '/done'
        }, tmpDir);

        const hit = lookupCachedRoute({ startUrl: 'https://x.com', target: 'filter params' }, tmpDir);
        assert.ok(hit);
        assert.equal(hit.route[0].action.text, undefined, 'raw action text should still be stripped');
        assert.equal(Array.isArray(hit.route[0].filterParams), true);
        assert.equal(hit.route[0].filterParams[0]?.id, 'customer_name');
        assert.equal(hit.route[0].filterParams[0]?.defaultValue, 'Acme Corp');
    });

    it('sanitizeRouteForCache preserves locator bundle for resilient replay', () => {
        const route = [
            {
                action: {
                    type: 'click',
                    selector: '.legacy-selector',
                    text: 'sensitive',
                    locator: {
                        primarySelector: '.legacy-selector',
                        selectorHints: [
                            '[data-testid="customer-nav"]',
                            'button[aria-label="Customers"]',
                            '[data-testid="customer-nav"]'
                        ],
                        tag: 'button',
                        role: 'button',
                        name: 'Customers',
                        textSnippet: 'Customers',
                        ariaLabel: 'Customers'
                    }
                },
                expectedOutcome: 'open customers'
            }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'locator preserved', route, finalUrl: '/customers'
        }, tmpDir);

        const hit = lookupCachedRoute({ startUrl: 'https://x.com', target: 'locator preserved' }, tmpDir);
        assert.ok(hit);
        assert.equal(hit.route.length, 1);
        assert.equal(hit.route[0].action.text, undefined, 'sensitive text should still be removed');
        assert.ok(hit.route[0].action.locator, 'locator should be persisted');
        assert.equal(hit.route[0].action.locator.name, 'Customers');
        assert.ok(
            Array.isArray(hit.route[0].action.locator.selectorHints)
            && hit.route[0].action.locator.selectorHints.includes('[data-testid="customer-nav"]'),
            'selector hints should be preserved for replay healing'
        );
    });

    it('sanitizeRouteForCache preserves planner-assigned category', () => {
        const route = [
            { action: { type: 'click', selector: '.filter-chip' }, category: 'filter', expectedOutcome: 'filtered' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'filter test', route, finalUrl: '/filtered'
        }, tmpDir);

        const hit = lookupCachedRoute({ startUrl: 'https://x.com', target: 'filter test' }, tmpDir);
        assert.ok(hit);
        assert.equal(hit.route[0].category, 'filter');
    });

    // ── prefix fallback: last-step category trimming ────────

    it('prefix fallback drops last step when it is a filter step', () => {
        const route = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav', resultUrl: 'https://x.com/list', resultTitle: 'List' },
            { action: { type: 'click', selector: '.open-form' }, category: 'raw', expectedOutcome: 'form', resultUrl: 'https://x.com/list', resultTitle: 'List' },
            { action: { type: 'type', selector: '#name' }, category: 'filter', expectedOutcome: 'typed name', resultUrl: 'https://x.com/list', resultTitle: 'List' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'create item Alpha', route, finalUrl: 'https://x.com/list'
        }, tmpDir);

        const hit = lookupCachedRoute({ startUrl: 'https://x.com', target: 'create item Beta' }, tmpDir);
        assert.ok(hit);
        assert.equal(hit.prefixOnly, true);
        assert.equal(hit.route.length, 2, 'should drop last filter step');
        assert.equal(hit.route[0].action.selector, '.nav');
        assert.equal(hit.route[1].action.selector, '.open-form');
    });

    it('prefix fallback keeps all steps when last step is raw', () => {
        const route = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav', resultUrl: 'https://x.com/list', resultTitle: 'List' },
            { action: { type: 'type', selector: '#name' }, category: 'filter', expectedOutcome: 'typed', resultUrl: 'https://x.com/list', resultTitle: 'List' },
            { action: { type: 'click', selector: 'button.submit' }, category: 'raw', expectedOutcome: 'submitted', resultUrl: 'https://x.com/list', resultTitle: 'List' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'create item Alpha', route, finalUrl: 'https://x.com/list'
        }, tmpDir);

        const hit = lookupCachedRoute({ startUrl: 'https://x.com', target: 'create item Beta' }, tmpDir);
        assert.ok(hit);
        assert.equal(hit.prefixOnly, true);
        assert.equal(hit.route.length, 3, 'should keep all steps including raw submit');
        assert.equal(hit.route[2].action.selector, 'button.submit');
    });

    it('prefix fallback prefers longer route when last steps are raw', () => {
        const short = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav', resultUrl: 'https://x.com/a', resultTitle: 'A' },
            { action: { type: 'type', selector: '#q' }, category: 'filter', expectedOutcome: 'typed', resultUrl: 'https://x.com/a', resultTitle: 'A' }
        ];
        const long = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav', resultUrl: 'https://x.com/b', resultTitle: 'B' },
            { action: { type: 'click', selector: '.open' }, category: 'raw', expectedOutcome: 'open', resultUrl: 'https://x.com/b', resultTitle: 'B' },
            { action: { type: 'type', selector: '#name' }, category: 'filter', expectedOutcome: 'typed', resultUrl: 'https://x.com/b', resultTitle: 'B' },
            { action: { type: 'click', selector: 'button.submit' }, category: 'raw', expectedOutcome: 'done', resultUrl: 'https://x.com/b', resultTitle: 'B' }
        ];
        writeCachedRoute({ startUrl: 'https://x.com', target: 'short route', route: short, finalUrl: 'https://x.com/a' }, tmpDir);
        writeCachedRoute({ startUrl: 'https://x.com', target: 'long route', route: long, finalUrl: 'https://x.com/b' }, tmpDir);

        const hit = lookupCachedRoute({ startUrl: 'https://x.com', target: 'something new' }, tmpDir);
        assert.ok(hit);
        assert.equal(hit.route.length, 4, 'should pick the longer full route (raw last step kept)');
    });
});
