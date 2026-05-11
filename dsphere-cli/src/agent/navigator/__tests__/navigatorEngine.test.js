import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from '../../../config.js';
import { runNavigatorEngine, extractQuotedStrings, tryDirectFilterAction } from '../navigatorEngine.js';
import {
    resetNavigationRouteCacheStats,
    writeCachedRoute,
    computeRouteCacheKey
} from '../navigationRouteCache.js';
import { clearPlanCache } from '../navigatorPlanCache.js';

jest.mock('../navigatorEngine.js');
jest.mock('../navigationRouteCache.js');
jest.mock('../navigatorPlanCache.js');

const makeState = (url = 'https://x.com', title = 'Page') => ({
    html: `<html><body><h1>${title}</h1></body></html>`,
    pageUrl: url,
    pageTitle: title
});

const makeBridgeClient = (states = []) => {
    let callIdx = 0;
    return {
        calls: [],
        executeAction: async (action) => {
            const st = states[Math.min(callIdx, states.length - 1)] || makeState();
            callIdx++;
            return {
                result: {
                    output: {
                        metadata: {
                            actionResult: {
                                ok: true,
                                html: st.html,
                                pageUrl: st.pageUrl,
                                pageTitle: st.pageTitle,
                                screenshot: action?.type === 'screenshot'
                                    ? { dataBase64: 'AAAA', mimeType: 'image/png', width: 800, height: 600 }
                                    : undefined
                            }
                        }
                    }
                }
            };
        }
    };
};

const makeWs = ({ planResponses = [], verifyResponses = [] } = {}) => {
    let planIdx = 0;
    let verifyIdx = 0;
    return {
        planCalls: [],
        verifyCalls: [],
        request: async (action, payload) => {
            if (action === 'runner.cli.navigator.plan') {
                const resp = planResponses[Math.min(planIdx, planResponses.length - 1)] || { arrived: false, reason: 'default' };
                planIdx++;
                return resp;
            }
            if (action === 'runner.cli.navigator.verify') {
                const resp = verifyResponses[Math.min(verifyIdx, verifyResponses.length - 1)] || { verified: true, observation: 'ok' };
                verifyIdx++;
                return resp;
            }
            return {};
        },
        close: () => {}
    };
};

describe('navigatorEngine', () => {
    let tmpDir = '';
    const originalNetworkVerifyFlag = config.navigatorNetworkVerificationEnabled;
    const originalExtensionReadinessGateFlag = config.navigatorExtensionReadinessGateEnabled;
    const originalExtensionReadinessGateTimeoutMs = config.navigatorExtensionReadinessGateTimeoutMs;

    beforeEach(() => {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'navengine-'));
        resetNavigationRouteCacheStats();
        clearPlanCache();
        // Keep baseline navigator behavior deterministic for this suite.
        config.navigatorNetworkVerificationEnabled = false;
        config.navigatorExtensionReadinessGateEnabled = false;
    });

    afterEach(() => {
        if (tmpDir && fs.existsSync(tmpDir)) {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
        config.navigatorNetworkVerificationEnabled = originalNetworkVerifyFlag;
        config.navigatorExtensionReadinessGateEnabled = originalExtensionReadinessGateFlag;
        config.navigatorExtensionReadinessGateTimeoutMs = originalExtensionReadinessGateTimeoutMs;
    });

    it('returns success when planner says arrived on first step', async () => {
        const bridgeClient = makeBridgeClient([makeState('https://x.com/target', 'Target')]);
        const ws = makeWs({
            planResponses: [{ arrived: true, confidence: 0.95, reason: 'found target', expectedOutcome: 'target page' }],
            verifyResponses: [{ verified: true, observation: 'target confirmed' }]
        });

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'target page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 5,
            noCache: true
        });

        assert.equal(result.ok, true);
        assert.equal(result.replaySource, 'planner');
    });

    it('fails fast when arrival verify is repeatedly rejected', async () => {
        const uniqueStartUrl = 'https://x.com/arrival-guard';
        const uniqueTarget = 'arrival-guard-target-check';
        let verifyCallCount = 0;
        const bridgeClient = makeBridgeClient([makeState(uniqueStartUrl, 'Arrival Guard')]);
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    return { arrived: true, confidence: 0.95, reason: 'target visible', expectedOutcome: uniqueTarget };
                }
                if (action === 'runner.cli.navigator.verify') {
                    verifyCallCount += 1;
                    return { verified: false, observation: 'afterPageContext missing', failureReason: 'page_unchanged' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: uniqueStartUrl,
            target: uniqueTarget,
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 30,
            noCache: true
        });

        assert.equal(result.ok, false);
        assert.equal(result.error, 'arrival_verify_stuck');
        assert.equal(verifyCallCount, 4, 'arrival verify guard should fail after 4 consecutive rejects');
    });

    it('executes action then verifies before arriving', async () => {
        const bridgeClient = makeBridgeClient([
            makeState('https://x.com', 'Home'),
            makeState('https://x.com', 'Home'),
            makeState('https://x.com', 'Home'),
            makeState('https://x.com/sales', 'Sales'),
            makeState('https://x.com/sales', 'Sales'),
            makeState('https://x.com/sales', 'Sales')
        ]);
        const ws = makeWs({
            planResponses: [
                { arrived: false, nextAction: { type: 'click', selector: '.nav-sales' }, expectedOutcome: 'Sales page', reason: 'clicking sales tab', confidence: 0.8 },
                { arrived: true, confidence: 0.95, reason: 'arrived at sales', expectedOutcome: 'sales page loaded' }
            ],
            verifyResponses: [
                { verified: true, observation: 'page changed to sales' },
                { verified: true, observation: 'confirmed sales page' }
            ]
        });

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'sales page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10,
            noCache: true
        });

        assert.equal(result.ok, true);
        assert.ok(result.steps >= 1);
        assert.ok(result.verificationCount >= 1);
    });

    it('fails when max steps exceeded', async () => {
        const bridgeClient = makeBridgeClient([makeState()]);
        const ws = makeWs({
            planResponses: [{ arrived: false, nextAction: { type: 'scroll', direction: 'down' }, expectedOutcome: 'see more', reason: 'scrolling', confidence: 0.5 }],
            verifyResponses: [{ verified: true, observation: 'scrolled' }]
        });

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'nonexistent page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 2,
            noCache: true
        });

        assert.equal(result.ok, false);
        assert.equal(result.error, 'max_steps_exceeded');
    });

    it('handles planner returning no action', async () => {
        const bridgeClient = makeBridgeClient([makeState()]);
        const ws = makeWs({
            planResponses: [{ arrived: false, reason: 'no idea' }]
        });

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'target',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 5,
            noCache: true
        });

        assert.equal(result.ok, false);
        assert.equal(result.error, 'planner_no_action');
    });

    it('re-plans after verify failure exhausts retries', async () => {
        let planCallCount = 0;
        const bridgeClient = makeBridgeClient([makeState()]);
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount++;
                    if (planCallCount <= 3) {
                        return { arrived: false, nextAction: { type: 'click', selector: '.btn' }, expectedOutcome: 'nav', reason: 'try', confidence: 0.6 };
                    }
                    return { arrived: false, reason: 'stuck' };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: false, observation: 'unchanged', failureReason: 'page_unchanged' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'target',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10,
            noCache: true
        });

        assert.ok(planCallCount >= 2, 're-plan should have been called at least twice');
    });

    // ── Hybrid replay tests ──────────────────────────────────

    it('cache replay with only raw steps does not call planner', async () => {
        const route = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav page', resultUrl: 'https://x.com/nav', resultTitle: 'Nav' },
            { action: { type: 'goto', url: 'https://x.com/target' }, category: 'raw', expectedOutcome: 'target page', resultUrl: 'https://x.com/target', resultTitle: 'Target' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'target page', route, finalUrl: 'https://x.com/target'
        }, tmpDir);

        let planCallCount = 0;
        const bridgeClient = makeBridgeClient([
            makeState('https://x.com', 'Home'),
            makeState('https://x.com/nav', 'Nav'),
            makeState('https://x.com/target', 'Target'),
            makeState('https://x.com/target', 'Target')
        ]);
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount++;
                    return { arrived: false, reason: 'should not be called' };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'target confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'target page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10
        });

        assert.equal(result.ok, true);
        assert.equal(result.cacheHit, true);
        assert.equal(result.replaySource, 'route_cache_exact');
        assert.equal(planCallCount, 0, 'planner should not be called for raw-only replay');
    });

    it('cache replay preserves navigation page archives via bridge-html fallback', async () => {
        const route = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav page', resultUrl: 'https://x.com/nav', resultTitle: 'Nav' },
            { action: { type: 'goto', url: 'https://x.com/target' }, category: 'raw', expectedOutcome: 'target page', resultUrl: 'https://x.com/target', resultTitle: 'Target' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'target page archive fallback', route, finalUrl: 'https://x.com/target'
        }, tmpDir);

        const bridgeClient = makeBridgeClient([
            makeState('https://x.com', 'Home'),
            makeState('https://x.com/nav', 'Nav'),
            makeState('https://x.com/target', 'Target'),
            makeState('https://x.com/target', 'Target')
        ]);
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'target confirmed' };
                }
                if (action === 'runner.cli.navigator.plan') {
                    return { arrived: false, reason: 'planner should not be called for raw-only replay' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'target page archive fallback',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10
        });

        assert.equal(result.ok, true);
        const automationDir = path.join(tmpDir, 'automation');
        const entries = fs.existsSync(automationDir) ? fs.readdirSync(automationDir) : [];
        const navEntry = entries.find((entry) => entry.startsWith('nav-'));
        assert.ok(navEntry, 'navigator task directory should exist');
        const pagesRoot = path.join(automationDir, navEntry, 'navigation', 'pages');
        assert.ok(fs.existsSync(pagesRoot), 'navigation pages archive directory should exist');
        const pageDirs = fs.readdirSync(pagesRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
        assert.ok(pageDirs.length > 0, 'at least one page archive directory should exist');
        const hasRawHtml = pageDirs.some((dirent) => fs.existsSync(path.join(pagesRoot, dirent.name, 'raw.html')));
        assert.equal(hasRawHtml, true, 'page archives should include raw.html fallback artifacts');
    });

    it('cache replay injects extension readiness gate when rollout flag is enabled', async () => {
        config.navigatorExtensionReadinessGateEnabled = true;
        config.navigatorExtensionReadinessGateTimeoutMs = 4321;
        const route = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav page', resultUrl: 'https://x.com/nav', resultTitle: 'Nav' },
            { action: { type: 'goto', url: 'https://x.com/target' }, category: 'raw', expectedOutcome: 'target page', resultUrl: 'https://x.com/target', resultTitle: 'Target' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'target page with readiness gate', route, finalUrl: 'https://x.com/target'
        }, tmpDir);

        const executedActions = [];
        const bridgeClient = {
            executeAction: async (action) => {
                executedActions.push({ ...action });
                return {
                    result: {
                        output: {
                            metadata: {
                                actionResult: {
                                    ok: true,
                                    html: '<html><body><h1>Target</h1></body></html>',
                                    pageUrl: 'https://x.com/target',
                                    pageTitle: 'Target',
                                    ...(action?.type === 'click'
                                        ? {
                                            readinessGate: {
                                                enabled: true,
                                                stable: true,
                                                elapsedMs: 900,
                                                contentReady: true,
                                                domStable: true
                                            }
                                        }
                                        : {}),
                                    ...(action?.type === 'screenshot'
                                        ? { screenshot: { dataBase64: 'AAAA', mimeType: 'image/png', width: 800, height: 600 } }
                                        : {})
                                }
                            }
                        }
                    }
                };
            }
        };
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    return { arrived: false, reason: 'planner should not be called for cache replay path' };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'target confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'target page with readiness gate',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10
        });

        assert.equal(result.ok, true);
        const replayClick = executedActions.find((action) => action?.type === 'click' && action?.selector === '.nav');
        assert.ok(replayClick, 'cached replay click action should be executed');
        assert.equal(replayClick?.extensionReadinessGate?.enabled, true, 'readiness gate should be attached to replay click');
        assert.equal(replayClick?.extensionReadinessGate?.timeoutMs, 4321, 'readiness timeout should respect config');
    });

    it('cache replay skips redundant leading startUrl goto', async () => {
        const route = [
            { action: { type: 'goto', url: 'https://x.com' }, category: 'raw', expectedOutcome: 'open home', resultUrl: 'https://x.com', resultTitle: 'Home' },
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav page', resultUrl: 'https://x.com/nav', resultTitle: 'Nav' },
            { action: { type: 'goto', url: 'https://x.com/target' }, category: 'raw', expectedOutcome: 'target page', resultUrl: 'https://x.com/target', resultTitle: 'Target' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'target page with redundant start goto', route, finalUrl: 'https://x.com/target'
        }, tmpDir);

        let planCallCount = 0;
        const executedActions = [];
        const bridgeClient = makeBridgeClient([
            makeState('https://x.com', 'Home'),
            makeState('https://x.com/nav', 'Nav'),
            makeState('https://x.com/target', 'Target'),
            makeState('https://x.com/target', 'Target')
        ]);
        const baseExecuteAction = bridgeClient.executeAction;
        bridgeClient.executeAction = async (...args) => {
            const action = args[0] && typeof args[0] === 'object' ? { ...args[0] } : {};
            executedActions.push(action);
            return baseExecuteAction(...args);
        };

        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount++;
                    return { arrived: false, reason: 'should not be called' };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'target confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'target page with redundant start goto',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10
        });

        assert.equal(result.ok, true);
        assert.equal(result.cacheHit, true);
        assert.equal(result.replaySource, 'route_cache_exact');
        assert.equal(planCallCount, 0, 'planner should not be called for raw-only replay');
        const startGotoCount = executedActions.filter(
            (a) => a.type === 'goto' && a.url === 'https://x.com'
        ).length;
        assert.equal(startGotoCount, 1, 'startUrl goto should run only once on cache replay');
    });

    it('cache replay survives selector drift when locator hints are present', async () => {
        const route = [
            {
                action: {
                    type: 'click',
                    selector: '.legacy-full-path > .drifted',
                    locator: {
                        primarySelector: '.legacy-full-path > .drifted',
                        selectorHints: ['[data-testid="nav-customers"]', 'button[aria-label="Customers"]'],
                        tag: 'button',
                        role: 'button',
                        name: 'Customers',
                        textSnippet: 'Customers'
                    }
                },
                category: 'raw',
                expectedOutcome: 'open customers',
                resultUrl: 'https://x.com/customers',
                resultTitle: 'Customers'
            }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com',
            target: 'open customers page',
            route,
            finalUrl: 'https://x.com/customers'
        }, tmpDir);

        let planCallCount = 0;
        const executed = [];
        const bridgeClient = {
            executeAction: async (action) => {
                executed.push({ ...action });
                return {
                    result: {
                        output: {
                            metadata: {
                                actionResult: {
                                    ok: true,
                                    html: '<html><body>Customers</body></html>',
                                    pageUrl: 'https://x.com/customers',
                                    pageTitle: 'Customers',
                                    diagnostics: action?.type === 'click'
                                        ? {
                                            resolution: 'locator_selector_hint',
                                            selfHealUsed: true,
                                            resolvedCandidateId: 'cand_3',
                                            resolvedSelectorHint: '[data-testid="nav-customers"]',
                                            targetLabel: 'Customers'
                                        }
                                        : {},
                                    screenshot: action?.type === 'screenshot'
                                        ? { dataBase64: 'AAAA', mimeType: 'image/png', width: 800, height: 600 }
                                        : undefined
                                }
                            }
                        }
                    }
                };
            }
        };
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount++;
                    return { arrived: false, reason: 'should not be called' };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'customers confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'open customers page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 8
        });

        assert.equal(result.ok, true);
        assert.equal(result.cacheHit, true);
        assert.equal(planCallCount, 0, 'planner should not be called when locator heal succeeds');
        const cachedClick = executed.find((a) => a.type === 'click');
        assert.ok(cachedClick, 'should execute cached click action');
        assert.ok(cachedClick.locator, 'cached click should keep locator bundle');
        assert.ok(
            Array.isArray(cachedClick.locator.selectorHints) && cachedClick.locator.selectorHints.includes('[data-testid="nav-customers"]'),
            'locator selector hints should survive cache write/read'
        );
    });

    it('cache replay with filter step invokes planner for that step', async () => {
        const route = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav page', resultUrl: 'https://x.com/nav', resultTitle: 'Nav' },
            { action: { type: 'type', selector: '#search' }, category: 'filter', expectedOutcome: 'search results', resultUrl: 'https://x.com/results', resultTitle: 'Results' },
            { action: { type: 'click', selector: '.result-link' }, category: 'raw', expectedOutcome: 'target page', resultUrl: 'https://x.com/target', resultTitle: 'Target' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'target page', route, finalUrl: 'https://x.com/target'
        }, tmpDir);

        let planCallCount = 0;
        const bridgeClient = makeBridgeClient([
            makeState('https://x.com', 'Home'),
            makeState('https://x.com', 'Home'),
            makeState('https://x.com/nav', 'Nav'),
            makeState('https://x.com/nav', 'Nav'),
            makeState('https://x.com/results', 'Results'),
            makeState('https://x.com/results', 'Results'),
            makeState('https://x.com/target', 'Target'),
            makeState('https://x.com/target', 'Target')
        ]);
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount++;
                    return {
                        arrived: false,
                        nextAction: { type: 'type', selector: '#search', text: 'new query' },
                        expectedOutcome: 'search results updated',
                        reason: 're-planned search',
                        confidence: 0.9
                    };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'target confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'target page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10
        });

        assert.equal(result.ok, true);
        assert.equal(result.cacheHit, true);
        assert.equal(result.replaySource, 'route_cache_exact');
        assert.ok(planCallCount >= 1, 'planner should be called at least once for the filter step');
    });

    it('cache replay tolerates final verify timeout without planner fallback', async () => {
        const route = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'open nav', resultUrl: 'https://x.com/nav', resultTitle: 'Nav' },
            { action: { type: 'click', selector: '.open-target' }, category: 'raw', expectedOutcome: 'open target', resultUrl: 'https://x.com/target', resultTitle: 'Target' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com',
            target: 'open target page with timeout verify',
            route,
            finalUrl: 'https://x.com/target'
        }, tmpDir);

        let planCallCount = 0;
        let verifyCallCount = 0;
        const bridgeClient = makeBridgeClient([
            makeState('https://x.com', 'Home'),
            makeState('https://x.com/nav', 'Nav'),
            makeState('https://x.com/target', 'Target'),
            makeState('https://x.com/target', 'Target')
        ]);
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount += 1;
                    return { arrived: false, reason: 'planner should not be called for cache replay path' };
                }
                if (action === 'runner.cli.navigator.verify') {
                    verifyCallCount += 1;
                    throw new Error('Request timeout for action: runner.cli.navigator.verify');
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'open target page with timeout verify',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10
        });

        assert.equal(result.ok, true);
        assert.equal(result.cacheHit, true);
        assert.equal(result.replaySource, 'route_cache_exact');
        assert.equal(planCallCount, 0, 'planner fallback should not run on verify timeout');
        assert.equal(verifyCallCount, 2, 'should retry final verify exactly once');
    });

    it('filter replan tries no-vision plan first for type steps and reuses cached selector', async () => {
        const route = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav page', resultUrl: 'https://x.com/nav', resultTitle: 'Nav' },
            { action: { type: 'type', selector: '#company-name' }, category: 'filter', expectedOutcome: 'typed company name', resultUrl: 'https://x.com/nav', resultTitle: 'Nav' },
            { action: { type: 'click', selector: '.submit' }, category: 'raw', expectedOutcome: 'submitted', resultUrl: 'https://x.com/done', resultTitle: 'Done' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'create company Alpha', route, finalUrl: 'https://x.com/done'
        }, tmpDir);

        const planCalls = [];
        let planCallCount = 0;
        const bridgeClient = makeBridgeClient(
            Array(20).fill(null).map(() => makeState('https://x.com/done', 'Done'))
        );
        const ws = {
            request: async (action, payload) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount++;
                    planCalls.push(payload);
                    if (planCallCount === 1) {
                        return {
                            arrived: false,
                            nextAction: { type: 'type', selector: '#other', text: 'Beta' },
                            expectedOutcome: 'typed Beta',
                            reason: 're-planned',
                            confidence: 0.9
                        };
                    }
                    return { arrived: true, confidence: 1, reason: 'done', expectedOutcome: 'done' };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'create company Beta',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10
        });

        assert.equal(result.ok, true);

        // The first plan call (no-vision fast path) should NOT include imageInput
        assert.ok(planCalls.length >= 1, 'planner should be called at least once');
        const first = planCalls[0];
        assert.equal(!!first.imageInput, false, 'first plan call should have no image (no-vision)');
        assert.equal(!!first.useVision, false, 'first plan call should not use vision');

        // The no-vision payload may include a replay filter hint; when present,
        // ensure it keeps the cached selector for deterministic typing reuse.
        const hintEntry = Array.isArray(first.history)
            ? first.history.find((h) => h && h.type === 'replay_filter_hint')
            : null;
        if (hintEntry && typeof hintEntry.hint === 'string') {
            assert.ok(hintEntry.hint.includes('#company-name'), 'hint should reference the cached selector');
        }
    });

    it('filter replan falls back to full vision replan when no-vision execution fails', async () => {
        const route = [
            { action: { type: 'click', selector: '.nav' }, category: 'raw', expectedOutcome: 'nav', resultUrl: 'https://x.com', resultTitle: 'Page' },
            { action: { type: 'type', selector: '#broken-selector' }, category: 'filter', expectedOutcome: 'typed name', resultUrl: 'https://x.com', resultTitle: 'Page' },
            { action: { type: 'click', selector: '.submit' }, category: 'raw', expectedOutcome: 'submitted', resultUrl: 'https://x.com', resultTitle: 'Page' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'create item Alpha', route, finalUrl: 'https://x.com'
        }, tmpDir);

        const planCalls = [];
        let planCallCount = 0;
        const bridgeClient = {
            executeAction: async (action) => {
                if (action.selector === '#broken-selector' && action.type === 'type') {
                    throw new Error('Element not found');
                }
                return {
                    result: { output: { metadata: { actionResult: {
                        ok: true, html: '<html><body>Page</body></html>',
                        pageUrl: 'https://x.com', pageTitle: 'Page',
                        screenshot: action?.type === 'screenshot'
                            ? { dataBase64: 'AAAA', mimeType: 'image/png', width: 800, height: 600 }
                            : undefined
                    } } } }
                };
            }
        };
        const ws = {
            request: async (action, payload) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount++;
                    planCalls.push({ useVision: !!payload.useVision, imageInput: !!payload.imageInput });
                    if (planCallCount <= 2) {
                        return {
                            arrived: false,
                            nextAction: { type: 'type', selector: '#correct-selector', text: 'Beta' },
                            expectedOutcome: 'typed Beta',
                            reason: 're-planned',
                            confidence: 0.9
                        };
                    }
                    return { arrived: true, confidence: 1, reason: 'done', expectedOutcome: 'done' };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'create item Beta',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10
        });

        assert.equal(result.ok, true);
        // Should have at least two plan calls: no-vision (failed exec), then full vision
        assert.ok(planCalls.length >= 2, `expected >= 2 plan calls, got ${planCalls.length}`);
        assert.equal(planCalls[0].useVision, false, 'first plan should be no-vision');
        assert.equal(planCalls[0].imageInput, false, 'first plan should have no image');
    });

    it('uses caller-provided taskSessionId for artifact directory', async () => {
        const bridgeClient = makeBridgeClient([makeState('https://x.com/target', 'Target')]);
        const ws = makeWs({
            planResponses: [{ arrived: true, confidence: 0.95, reason: 'found', expectedOutcome: 'target' }],
            verifyResponses: [{ verified: true, observation: 'ok' }]
        });

        const customId = 'relay-test-custom-123';
        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'target page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 5,
            noCache: true,
            taskSessionId: customId
        });

        assert.equal(result.ok, true);
        const expectedDir = path.join(tmpDir, 'automation', customId);
        assert.ok(fs.existsSync(expectedDir), `task directory should exist at ${expectedDir}`);
    });

    it('falls back to nav-{uuid} taskSessionId when none is provided', async () => {
        const bridgeClient = makeBridgeClient([makeState('https://x.com/target', 'Target')]);
        const ws = makeWs({
            planResponses: [{ arrived: true, confidence: 0.95, reason: 'found', expectedOutcome: 'target' }],
            verifyResponses: [{ verified: true, observation: 'ok' }]
        });

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'target page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 5,
            noCache: true
        });

        assert.equal(result.ok, true);
        const automationDir = path.join(tmpDir, 'automation');
        assert.ok(fs.existsSync(automationDir), 'automation dir should exist');
        const entries = fs.readdirSync(automationDir);
        const navEntry = entries.find(e => e.startsWith('nav-'));
        assert.ok(navEntry, 'should have a nav-{uuid} directory when no custom taskSessionId is given');
    });

    // ── Direct filter action (zero-LLM) tests ──────────────────

    it('extractQuotedStrings handles double, Chinese, and single quotes', () => {
        assert.deepEqual(extractQuotedStrings('create "Alpha"'), ['Alpha']);
        assert.deepEqual(extractQuotedStrings('创建\u201CAlpha\u201D'), ['Alpha']);
        assert.deepEqual(extractQuotedStrings("name 'Beta'"), ['Beta']);
        assert.deepEqual(extractQuotedStrings('no quotes here'), []);
        assert.deepEqual(extractQuotedStrings('"one" and "two"'), ['one', 'two']);
        assert.deepEqual(extractQuotedStrings('name \u201C第一\u201D and "second"'), ['第一', 'second']);
    });

    it('tryDirectFilterAction returns action for type step with quoted target', () => {
        const step = { action: { type: 'type', selector: '#name' }, category: 'filter' };
        const result = tryDirectFilterAction(step, 'create customer "Acme"', 0);
        assert.ok(result);
        assert.equal(result.source, 'target_extract');
        assert.equal(result.action?.type, 'type');
        assert.equal(result.action?.selector, '#name');
        assert.equal(result.action?.text, 'Acme');
    });

    it('tryDirectFilterAction returns null when no quoted text in target', () => {
        const step = { action: { type: 'type', selector: '#name' }, category: 'filter' };
        assert.equal(tryDirectFilterAction(step, 'create customer Acme', 0), null);
    });

    it('tryDirectFilterAction returns null for non-text-input actions', () => {
        const step = { action: { type: 'click', selector: '.btn' }, category: 'filter' };
        assert.equal(tryDirectFilterAction(step, 'click "Submit"', 0), null);
    });

    it('tryDirectFilterAction picks Nth quoted string for filterIndex', () => {
        const step = { action: { type: 'fill', selector: '#field' }, category: 'filter' };
        const result = tryDirectFilterAction(step, 'set "first" and "second"', 1);
        assert.ok(result);
        assert.equal(result.action?.text, 'second');
    });

    it('tryDirectFilterAction uses override value before target extraction', () => {
        const step = {
            action: { type: 'type', selector: '#customer-name' },
            category: 'filter',
            filterParams: [{ id: 'customer_name', kind: 'text_input', defaultValue: 'Default Name', paramIndex: 0 }]
        };
        const result = tryDirectFilterAction(
            step,
            'create customer "Acme"',
            0,
            { customer_name: 'Override Name' }
        );
        assert.ok(result);
        assert.equal(result.source, 'override');
        assert.equal(result.action?.text, 'Override Name');
    });

    it('tryDirectFilterAction uses target text before recorded default', () => {
        const step = {
            action: { type: 'type', selector: '#customer-name' },
            category: 'filter',
            filterParams: [{ id: 'customer_name', kind: 'text_input', defaultValue: 'Recorded Default', paramIndex: 0 }]
        };
        const result = tryDirectFilterAction(step, 'create customer "kkkk"', 0);
        assert.ok(result);
        assert.equal(result.source, 'target_extract');
        assert.equal(result.action?.text, 'kkkk');
    });

    it('tryDirectFilterAction reuses single extracted target value for later filter steps', () => {
        const step = {
            action: { type: 'type', selector: '#customer-name' },
            category: 'filter',
            filterParams: [{ id: 'customer_name', kind: 'text_input', defaultValue: 'Recorded Default', paramIndex: 0 }]
        };
        const result = tryDirectFilterAction(
            step,
            'create a new customer named "kkkk" in http://localhost:5173/',
            1
        );
        assert.ok(result);
        assert.equal(result.source, 'target_extract');
        assert.equal(result.action?.text, 'kkkk');
    });

    it('tryDirectFilterAction uses recorded default when target has no extractable text', () => {
        const step = {
            action: { type: 'type', selector: '#customer-name' },
            category: 'filter',
            filterParams: [{ id: 'customer_name', kind: 'text_input', defaultValue: 'Recorded Default', paramIndex: 0 }]
        };
        const result = tryDirectFilterAction(step, 'open customer drawer', 0);
        assert.ok(result);
        assert.equal(result.source, 'recorded_default');
        assert.equal(result.action?.text, 'Recorded Default');
    });

    it('cache replay uses direct text extraction for filter step (zero LLM calls)', async () => {
        const route = [
            { action: { type: 'click', selector: '.nav-customers' }, category: 'raw', expectedOutcome: 'customers page', resultUrl: 'https://x.com/c', resultTitle: 'Customers' },
            {
                action: { type: 'type', selector: '#customer-name' },
                category: 'filter',
                expectedOutcome: 'typed name',
                resultUrl: 'https://x.com/c',
                resultTitle: 'Customers',
                filterParams: [{ id: 'customer_name', kind: 'text_input', defaultValue: 'Recorded Alpha', paramIndex: 0 }]
            },
            { action: { type: 'click', selector: '.submit' }, category: 'raw', expectedOutcome: 'submitted', resultUrl: 'https://x.com/done', resultTitle: 'Done' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com',
            target: 'create customer "Alpha"',
            route,
            finalUrl: 'https://x.com/done'
        }, tmpDir);

        let planCallCount = 0;
        const bridgeActions = [];
        const bridgeClient = {
            executeAction: async (action) => {
                bridgeActions.push({ ...action });
                return {
                    result: { output: { metadata: { actionResult: {
                        ok: true,
                        html: '<html><body>Done</body></html>',
                        pageUrl: 'https://x.com/done',
                        pageTitle: 'Done',
                        screenshot: action?.type === 'screenshot'
                            ? { dataBase64: 'AAAA', mimeType: 'image/png', width: 800, height: 600 }
                            : undefined
                    } } } }
                };
            }
        };
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount++;
                    return { arrived: true, confidence: 1, reason: 'done', expectedOutcome: 'done' };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'create customer "Alpha"',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 10,
            filterParamOverrides: { customer_name: 'Override Alpha' }
        });

        assert.equal(result.ok, true);
        assert.equal(result.cacheHit, true);
        assert.equal(planCallCount, 0, 'planner should NOT be called — direct text extraction handles the filter step');

        const typeAction = bridgeActions.find(a => a.type === 'type');
        assert.ok(typeAction, 'should have executed a type action');
        assert.equal(typeAction.selector, '#customer-name', 'should reuse cached selector');
        assert.equal(typeAction.text, 'Override Alpha', 'should apply override value before target extraction');
    });

    it('cache replay falls back when filter re-plan fails', async () => {
        const route = [
            { action: { type: 'type', selector: '#q' }, category: 'filter', expectedOutcome: 'search', resultUrl: 'https://x.com/s', resultTitle: 'S' }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com', target: 'search', route, finalUrl: 'https://x.com/s'
        }, tmpDir);

        const bridgeClient = makeBridgeClient([makeState(), makeState()]);
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    throw new Error('planner unavailable');
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: false, observation: 'not reached', failureReason: 'replay_failed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'search',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 5
        });

        // The cache replay should fail (filter re-plan failed) and the engine
        // falls back to fresh navigation which also fails (planner throws).
        assert.equal(result.ok, false);
    });

    it('replayed raw step failure retries then falls back to planner path', async () => {
        const route = [
            {
                action: { type: 'click', selector: '.cached-step' },
                category: 'raw',
                expectedOutcome: 'open target',
                resultUrl: 'https://x.com/target',
                resultTitle: 'Target'
            }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com',
            target: 'open target page',
            route,
            finalUrl: 'https://x.com/target'
        }, tmpDir);

        const executed = [];
        let cachedStepAttempts = 0;
        const bridgeClient = {
            executeAction: async (action) => {
                executed.push({ ...action });
                if (action?.type === 'click' && action?.selector === '.cached-step') {
                    cachedStepAttempts += 1;
                    throw new Error('showing error page');
                }
                const pageUrl = (action?.type === 'click' && action?.selector === '.planner-step')
                    ? 'https://x.com/target'
                    : 'https://x.com';
                const pageTitle = pageUrl.endsWith('/target') ? 'Target' : 'Home';
                return {
                    result: {
                        output: {
                            metadata: {
                                actionResult: {
                                    ok: true,
                                    html: `<html><body><h1>${pageTitle}</h1></body></html>`,
                                    pageUrl,
                                    pageTitle,
                                    screenshot: action?.type === 'screenshot'
                                        ? { dataBase64: 'AAAA', mimeType: 'image/png', width: 800, height: 600 }
                                        : undefined
                                }
                            }
                        }
                    }
                };
            }
        };

        let planCallCount = 0;
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount += 1;
                    if (planCallCount === 1) {
                        return {
                            arrived: false,
                            nextAction: { type: 'click', selector: '.planner-step' },
                            expectedOutcome: 'open target',
                            reason: 'fallback planner action',
                            confidence: 0.9
                        };
                    }
                    return {
                        arrived: true,
                        confidence: 0.99,
                        reason: 'target reached',
                        expectedOutcome: 'target page loaded'
                    };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'open target page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 8
        });

        assert.equal(result.ok, true);
        assert.equal(result.cacheHit, false);
        assert.equal(result.replaySource, 'route_cache_exact_fallback_planner');
        assert.equal(cachedStepAttempts, 2, 'raw replay should retry once after first error-page failure');
        assert.ok(planCallCount >= 1, 'planner should be invoked after replay failure');
        assert.ok(
            executed.some((a) => a.type === 'click' && a.selector === '.planner-step'),
            'planner fallback action should be executed'
        );
    });

    it('replayed raw step with actionResult.ok=false falls back to planner path', async () => {
        const route = [
            {
                action: {
                    type: 'click',
                    selector: '.cached-step',
                    locator: {
                        primarySelector: '.cached-step',
                        selectorHints: ['[data-testid="submit-customer"]'],
                        tag: 'button',
                        role: 'button',
                        name: 'Create Customer',
                        textSnippet: 'Create Customer'
                    }
                },
                category: 'raw',
                expectedOutcome: 'open target',
                resultUrl: 'https://x.com/target',
                resultTitle: 'Target'
            }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com',
            target: 'open target page',
            route,
            finalUrl: 'https://x.com/target'
        }, tmpDir);

        const executed = [];
        const bridgeClient = {
            executeAction: async (action) => {
                executed.push({ ...action });
                if (action?.type === 'click' && action?.selector === '.cached-step') {
                    return {
                        task: { status: 'completed' },
                        actionResult: {
                            ok: false,
                            error: 'selector_not_found',
                            diagnostics: {
                                resolution: 'not_found',
                                selfHealUsed: true,
                                hint: 'Create Customer',
                                requestedSelector: '.cached-step'
                            }
                        },
                        html: '<html><body>Home</body></html>',
                        pageUrl: 'https://x.com',
                        pageTitle: 'Home'
                    };
                }
                const pageUrl = (action?.type === 'click' && action?.selector === '.planner-step')
                    ? 'https://x.com/target'
                    : 'https://x.com';
                const pageTitle = pageUrl.endsWith('/target') ? 'Target' : 'Home';
                return {
                    result: {
                        output: {
                            metadata: {
                                actionResult: {
                                    ok: true,
                                    html: `<html><body><h1>${pageTitle}</h1></body></html>`,
                                    pageUrl,
                                    pageTitle,
                                    screenshot: action?.type === 'screenshot'
                                        ? { dataBase64: 'AAAA', mimeType: 'image/png', width: 800, height: 600 }
                                        : undefined
                                }
                            }
                        }
                    }
                };
            }
        };

        let planCallCount = 0;
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount += 1;
                    if (planCallCount === 1) {
                        return {
                            arrived: false,
                            nextAction: { type: 'click', selector: '.planner-step' },
                            expectedOutcome: 'open target',
                            reason: 'fallback planner action',
                            confidence: 0.9
                        };
                    }
                    return {
                        arrived: true,
                        confidence: 0.99,
                        reason: 'target reached',
                        expectedOutcome: 'target page loaded'
                    };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'open target page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 8
        });

        assert.equal(result.ok, true);
        assert.equal(result.cacheHit, false);
        assert.equal(result.replaySource, 'route_cache_exact_fallback_planner');
        assert.ok(planCallCount >= 1, 'planner should be invoked after replay actionResult failure');
        const failedReplayAction = executed.find((a) => a.type === 'click' && a.selector === '.cached-step');
        assert.ok(failedReplayAction?.locator, 'failed cached replay action should include locator metadata');
        assert.ok(
            executed.some((a) => a.type === 'click' && a.selector === '.planner-step'),
            'planner fallback action should be executed'
        );
    });

    it('strict replay ends immediately when cached replay fails', async () => {
        const route = [
            {
                action: {
                    type: 'click',
                    selector: '.cached-step',
                    locator: {
                        primarySelector: '.cached-step',
                        selectorHints: ['[data-testid="submit-customer"]'],
                        tag: 'button',
                        role: 'button',
                        name: 'Create Customer',
                        textSnippet: 'Create Customer'
                    }
                },
                category: 'raw',
                expectedOutcome: 'open target',
                resultUrl: 'https://x.com/target',
                resultTitle: 'Target'
            }
        ];
        writeCachedRoute({
            startUrl: 'https://x.com',
            target: 'open target page',
            route,
            finalUrl: 'https://x.com/target'
        }, tmpDir);

        const executed = [];
        const bridgeClient = {
            executeAction: async (action) => {
                executed.push({ ...action });
                if (action?.type === 'click' && action?.selector === '.cached-step') {
                    return {
                        task: { status: 'completed' },
                        actionResult: {
                            ok: false,
                            error: 'selector_not_found'
                        },
                        html: '<html><body>Home</body></html>',
                        pageUrl: 'https://x.com',
                        pageTitle: 'Home'
                    };
                }
                return {
                    result: {
                        output: {
                            metadata: {
                                actionResult: {
                                    ok: true,
                                    html: '<html><body>Home</body></html>',
                                    pageUrl: 'https://x.com',
                                    pageTitle: 'Home'
                                }
                            }
                        }
                    }
                };
            }
        };

        let planCallCount = 0;
        const ws = {
            request: async (action) => {
                if (action === 'runner.cli.navigator.plan') {
                    planCallCount += 1;
                    return {
                        arrived: false,
                        nextAction: { type: 'click', selector: '.planner-step' },
                        expectedOutcome: 'open target',
                        reason: 'fallback planner action',
                        confidence: 0.9
                    };
                }
                if (action === 'runner.cli.navigator.verify') {
                    return { verified: true, observation: 'confirmed' };
                }
                return {};
            },
            close: () => {}
        };

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'open target page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 8,
            strictReplay: true
        });

        assert.equal(result.ok, false);
        assert.equal(result.error, 'cache_replay_failed');
        assert.equal(result.replaySource, 'route_cache_exact_failed');
        assert.equal(planCallCount, 0, 'planner should not be invoked in strict replay mode');
        assert.ok(
            executed.every((a) => !(a.type === 'click' && a.selector === '.planner-step')),
            'strict replay should not execute planner fallback actions'
        );
    });

    it('marks replay failed when required assertions fail', async () => {
        const bridgeClient = makeBridgeClient([makeState('https://x.com/customers', 'Customers')]);
        const ws = makeWs({
            planResponses: [{ arrived: true, confidence: 0.95, reason: 'target visible', expectedOutcome: 'customers page' }],
            verifyResponses: [{ verified: true, observation: 'confirmed' }]
        });

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'customers page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 5,
            noCache: true,
            assertionBundle: {
                assertionsVersion: 1,
                assertions: [
                    { id: 'url-target', type: 'url', operator: 'includes', expected: '/orders', required: true }
                ]
            }
        });

        assert.equal(result.ok, false);
        assert.equal(result.error, 'assertion_failed');
        assert.equal(result.assertionStatus, 'failed');
        assert.equal(result.assertionReport?.requiredFailures, 1);
    });

    it('keeps replay success when only optional assertions fail', async () => {
        const bridgeClient = makeBridgeClient([makeState('https://x.com/customers', 'Customers')]);
        const ws = makeWs({
            planResponses: [{ arrived: true, confidence: 0.95, reason: 'target visible', expectedOutcome: 'customers page' }],
            verifyResponses: [{ verified: true, observation: 'confirmed' }]
        });

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'customers page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 5,
            noCache: true,
            assertionBundle: {
                assertionsVersion: 1,
                assertions: [
                    { id: 'title-target', type: 'title', operator: 'equals', expected: 'Orders', required: false }
                ]
            }
        });

        assert.equal(result.ok, true);
        assert.equal(result.assertionStatus, 'passed');
        assert.equal(result.assertionReport?.failed, 1);
        assert.equal(result.assertionReport?.requiredFailures, 0);
    });

    it('includes structured assertion report when assertions are evaluated', async () => {
        const bridgeClient = makeBridgeClient([makeState('https://x.com/customers', 'Customers')]);
        const ws = makeWs({
            planResponses: [{ arrived: true, confidence: 0.95, reason: 'target visible', expectedOutcome: 'customers page' }],
            verifyResponses: [{ verified: true, observation: 'confirmed' }]
        });

        const result = await runNavigatorEngine({
            startUrl: 'https://x.com',
            target: 'customers page',
            bridgeClient,
            ws,
            workspaceDir: tmpDir,
            maxSteps: 5,
            noCache: true,
            assertionBundle: {
                assertionsVersion: 1,
                assertions: [
                    { id: 'url-target', type: 'url', operator: 'includes', expected: '/customers', required: true }
                ]
            }
        });

        assert.equal(result.ok, true);
        assert.equal(result.assertionStatus, 'passed');
        assert.equal(result.assertionReport?.total, 1);
        assert.equal(result.assertionReport?.passed, 1);
        assert.equal(Array.isArray(result.assertionReport?.rules), true);
    });
});
