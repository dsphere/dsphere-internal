/**
 * bridge.generic.web_task — deterministic action executor (no planner, no goal interpretation).
 * Receives taskPayload.action with a single step; returns result.output.metadata.actionResult.
 */
import { ensureTaskTab, findExistingTabForUrl, normalizePageUrlForMatch } from './taskRunnerTab.js';
import { waitForTabLoad, waitForPageContentReady, waitForDomStable } from './taskRunnerWait.js';
import { executePlannedAction, executeClickXYAction } from './taskRunnerInTabActions.js';
import {
    capturePlannerMainDocumentHtml,
    captureTabScreenshot,
    collectPageContext
} from './taskRunnerPageContext.js';
import { throwIfTaskCancelled } from './taskRunnerCancel.js';
import { truncateUtf8Bytes } from './taskRunnerDomBudget.js';
import {
    DEFAULT_PLANNER_DOM_MAX_BYTES,
    HARD_MAX_HTML_BYTES_PER_FRAME
} from './taskRunnerDomCaptureConstants.js';
import { runPlannerDomCleanFromHtml } from '../planner/plannerDomCleanPage.js';
import { startActionNetworkWindow, finishActionNetworkWindow } from './taskRunnerNetworkMonitor.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const NETWORK_VERIFICATION_ACTION_TYPES = new Set(['click', 'type', 'press', 'goto', 'navigate']);
const EXTENSION_READINESS_ACTION_TYPES = new Set(['click', 'type', 'fill', 'press']);
const clampInt = (value, fallback, min, max) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(n)));
};

const sleepCancellable = async (ms, context) => {
    const total = Math.max(0, Math.floor(Number(ms) || 0));
    if (total <= 0) return;
    let remaining = total;
    while (remaining > 0) {
        throwIfTaskCancelled(context, null);
        const step = Math.min(remaining, 250);
        await sleep(step);
        remaining -= step;
    }
};

/**
 * @param {number} tabId
 * @param {Record<string, unknown>} taskPayload
 * @returns {Promise<string>}
 */
const RAW_HTML_ARCHIVE_CAP = 2_000_000;

/**
 * @returns {{ html: string, rawHtml: string }}
 * html  – planner-cleaned + truncated (for AI)
 * rawHtml – uncleaned, capped at 2 MB (for archiving)
 */
const captureCleanedHtml = async (tabId, taskPayload) => {
    const rawDom = await capturePlannerMainDocumentHtml(tabId, HARD_MAX_HTML_BYTES_PER_FRAME);
    const rawHtml = rawDom.ok ? String(rawDom.html || '') : '';
    const profile = String(taskPayload?.plannerDomCleanProfile || 'balanced').trim().toLowerCase() || 'balanced';
    const cleaned = runPlannerDomCleanFromHtml(rawHtml, profile);
    let html = String(cleaned?.html || '').trim() ? String(cleaned.html || '') : rawHtml;
    const domMaxRaw = Number(taskPayload?.plannerDomMaxBytes);
    const domCap = Number.isFinite(domMaxRaw) && domMaxRaw > 0 ? domMaxRaw : DEFAULT_PLANNER_DOM_MAX_BYTES;
    html = truncateUtf8Bytes(html, domCap);
    return {
        html,
        rawHtml: truncateUtf8Bytes(rawHtml, RAW_HTML_ARCHIVE_CAP)
    };
};

/**
 * @param {number} tabId
 * @param {string} url
 */
const navigateTabToUrl = async (tabId, url, context = null, options = {}) => {
    const u = String(url || '').trim();
    if (!u) throw new Error('goto action requires url');
    const activateTab = options?.activateTab === true;
    await chrome.tabs.update(tabId, { url: u, active: activateTab });
    await waitForTabLoad(tabId, undefined, context?.shouldCancel);
};

/**
 * @param {Record<string, unknown>} actionResult
 */
const buildCompleteResult = (action, actionResult) => ({
    output: {
        format: 'json',
        columns: [],
        rows: [],
        metadata: {
            bridgeActionExecutor: true,
            action: { ...action },
            actionResult: actionResult && typeof actionResult === 'object' ? actionResult : {}
        },
        artifacts: []
    }
});

const resolveNetworkVerificationConfig = (action = {}, actionType = '') => {
    const raw = action?.networkVerification && typeof action.networkVerification === 'object'
        ? action.networkVerification
        : null;
    if (!raw || raw.enabled !== true) return { enabled: false };
    if (!NETWORK_VERIFICATION_ACTION_TYPES.has(String(actionType || '').trim().toLowerCase())) {
        return { enabled: false };
    }
    return {
        enabled: true,
        postActionWaitMs: clampInt(raw.postActionWaitMs, 0, 0, 5000),
        maxEvents: clampInt(raw.maxEvents, 40, 1, 200),
        expectedFingerprints: Array.isArray(raw.expectedFingerprints) ? raw.expectedFingerprints : []
    };
};

const resolveExtensionReadinessGateConfig = (action = {}, actionType = '') => {
    const raw = action?.extensionReadinessGate && typeof action.extensionReadinessGate === 'object'
        ? action.extensionReadinessGate
        : null;
    if (!raw || raw.enabled !== true) return { enabled: false };
    if (!EXTENSION_READINESS_ACTION_TYPES.has(String(actionType || '').trim().toLowerCase())) {
        return { enabled: false };
    }
    return {
        enabled: true,
        timeoutMs: clampInt(raw.timeoutMs, 8000, 1200, 30_000)
    };
};

const shouldActivateTabForTaskAction = (task = {}, action = {}) => {
    const payload = task?.taskPayload && typeof task.taskPayload === 'object' ? task.taskPayload : {};
    // Keep task execution background-first unless caller explicitly opts into focus stealing.
    return action?.activateTab === true || payload?.activateTab === true || task?.activateTab === true;
};
const shouldOpenReplayInNewTab = (task = {}, actionType = '') => {
    const payload = task?.taskPayload && typeof task.taskPayload === 'object' ? task.taskPayload : {};
    if (!(actionType === 'goto' || actionType === 'navigate')) return false;
    return payload?.replayOpenInNewTab === true;
};

const runExtensionReadinessGate = async ({ tabId, gateConfig, context }) => {
    const timeoutMs = Math.max(1200, Number(gateConfig?.timeoutMs) || 8000);
    const startedAt = Date.now();
    let tabLoadOk = false;
    let contentReady = false;
    let domStableResult = null;

    try {
        await waitForTabLoad(tabId, Math.min(timeoutMs, 15_000), context?.shouldCancel);
        tabLoadOk = true;
    } catch {
        // Tab load can race on SPAs; continue with content + DOM checks.
    }
    throwIfTaskCancelled(context, null);

    const elapsed1 = Date.now() - startedAt;
    const remaining1 = Math.max(0, timeoutMs - elapsed1);
    if (remaining1 > 500) {
        contentReady = await waitForPageContentReady(tabId, Math.min(remaining1, 20_000), context?.shouldCancel);
        throwIfTaskCancelled(context, null);
    }

    const elapsed2 = Date.now() - startedAt;
    const remaining2 = Math.max(0, timeoutMs - elapsed2);
    if (remaining2 > 800) {
        domStableResult = await waitForDomStable(tabId, Math.min(remaining2, 8000), context?.shouldCancel);
        throwIfTaskCancelled(context, null);
    }

    const elapsedMs = Date.now() - startedAt;
    const domStable = Boolean(domStableResult?.stable);
    const fp = domStableResult?.fingerprint || {};
    const stable = domStable || contentReady;
    return {
        enabled: true,
        stable,
        timeoutMs,
        elapsedMs,
        tabLoadOk,
        contentReady,
        domStable,
        readyState: String(fp.readyState || 'unknown'),
        bodyTextLength: Number(fp.bodyTextLength || 0),
        elementCount: Number(fp.elementCount || 0)
    };
};

/**
 * @param {object} task
 * @param {object} context
 */
export const runGenericWebTask = async (task, context) => {
    const taskPayload = task?.taskPayload && typeof task.taskPayload === 'object' ? task.taskPayload : {};
    const action = taskPayload.action && typeof taskPayload.action === 'object' ? taskPayload.action : null;
    if (!action || !String(action.type || '').trim()) {
        throw new Error('taskPayload.action.type is required for bridge.generic.web_task');
    }

    const type = String(action.type || '').trim().toLowerCase();
    const activateTab = shouldActivateTabForTaskAction(task, action);
    throwIfTaskCancelled(context, null);
    const readinessGateConfig = resolveExtensionReadinessGateConfig(action, type);

    if (type === 'batch-goto-capture') {
        const urlsRaw = action.urls;
        const urls = Array.isArray(urlsRaw)
            ? [...new Set(urlsRaw.map((x) => String(x || '').trim()).filter(Boolean))]
            : [];
        if (urls.length < 1) {
            throw new Error('batch-goto-capture requires a non-empty urls array');
        }
        const maxBatch = Number.isFinite(Number(action.maxBatch)) && Number(action.maxBatch) > 0
            ? Math.min(64, Math.floor(Number(action.maxBatch)))
            : 32;
        if (urls.length > maxBatch) {
            throw new Error(`batch-goto-capture: at most ${maxBatch} URLs allowed`);
        }
        const parallelRaw = Number(action.parallelTabs);
        const parallelTabs = Number.isFinite(parallelRaw) && parallelRaw >= 1
            ? Math.min(8, Math.floor(parallelRaw))
            : 3;
        /** @type {Array<{ url: string, pageUrl?: string, pageTitle?: string, html?: string, ok: boolean, error?: string }>} */
        const results = [];
        let completedCount = 0;

        /**
         * Capture a single URL in its own tab, returning the result row.
         * @param {string} u
         * @returns {Promise<{ url: string, pageUrl?: string, pageTitle?: string, html?: string, ok: boolean, error?: string }>}
         */
        const captureOne = async (u) => {
            let tabId = null;
            try {
                const tab = await chrome.tabs.create({ url: u, active: false });
                tabId = tab.id;
                await waitForTabLoad(tabId, undefined, context?.shouldCancel);
                const waitMs = Number(action.waitMs);
                if (Number.isFinite(waitMs) && waitMs > 0) {
                    await sleepCancellable(Math.min(120_000, Math.max(0, waitMs)), context);
                } else if (action.waitForContent !== false) {
                    await waitForPageContentReady(tabId, undefined, context?.shouldCancel);
                }
                throwIfTaskCancelled(context, null);
                const tabAfter = await chrome.tabs.get(tabId);
                let html = '';
                let rawHtml = '';
                if (action.captureHtml !== false) {
                    const cap = await captureCleanedHtml(tabId, taskPayload);
                    html = cap.html;
                    rawHtml = cap.rawHtml;
                }
                return {
                    url: u,
                    pageUrl: String(tabAfter?.url || '').trim(),
                    pageTitle: String(tabAfter?.title || '').trim(),
                    html,
                    rawHtml,
                    ok: true
                };
            } catch (err) {
                return {
                    url: u,
                    ok: false,
                    error: String(err?.message || err || 'batch_item_failed').slice(0, 500)
                };
            } finally {
                if (tabId != null) {
                    try { await chrome.tabs.remove(tabId); } catch { /* tab may already be gone */ }
                }
            }
        };

        for (let winStart = 0; winStart < urls.length; winStart += parallelTabs) {
            throwIfTaskCancelled(context, null);
            const window = urls.slice(winStart, winStart + parallelTabs);
            const windowResults = await Promise.all(window.map((u) => captureOne(u)));
            results.push(...windowResults);
            completedCount += window.length;
            await context.reportProgress?.({
                type: 'batch_goto_capture_progress',
                step: completedCount,
                message: `batch-goto-capture ${completedCount}/${urls.length} (${window.length} parallel)`,
                payload: { completed: completedCount, total: urls.length, parallelTabs, windowUrls: window }
            });
        }
        const successCount = results.filter((r) => r.ok).length;
        const actionResult = {
            ok: successCount > 0,
            results,
            successCount,
            failedCount: results.length - successCount,
            parallelTabs
        };
        await context.reportProgress?.({
            type: 'action_executor_done',
            step: urls.length,
            message: `Completed batch-goto-capture: ${successCount}/${urls.length} ok (parallel=${parallelTabs})`,
            payload: { actionType: type, ok: actionResult.ok, successCount, parallelTabs }
        });
        return buildCompleteResult(action, actionResult);
    }

    const gotoUrl = (type === 'goto' || type === 'navigate') ? String(action.url || '').trim() : '';
    let tabId = await ensureTaskTab(task);
    const networkConfig = resolveNetworkVerificationConfig(action, type);
    const networkWindow = networkConfig.enabled
        ? startActionNetworkWindow({
            tabId,
            actionType: type,
            expectedFingerprints: networkConfig.expectedFingerprints,
            maxEvents: networkConfig.maxEvents
        })
        : null;

    /** @type {Record<string, unknown>} */
    let actionResult = { ok: true };
    try {
        if (type === 'goto' || type === 'navigate') {
            const tab = await chrome.tabs.get(tabId);
            const currentUrl = String(tab?.url || '').trim();
            const normalizedCurrent = normalizePageUrlForMatch(currentUrl);
            const normalizedTarget = normalizePageUrlForMatch(gotoUrl);
            let needsNav = gotoUrl && normalizedCurrent !== normalizedTarget;
            const openInNewTab = shouldOpenReplayInNewTab(task, type);

            if (openInNewTab && gotoUrl) {
                const created = await chrome.tabs.create({ url: gotoUrl, active: activateTab });
                if (!created?.id) throw new Error('Failed to open new tab for replay task');
                tabId = created.id;
                await waitForTabLoad(tabId, undefined, context?.shouldCancel);
                needsNav = false;
            } else if (needsNav) {
                const existingTab = await findExistingTabForUrl(gotoUrl);
                if (existingTab?.id && existingTab.id !== tabId) {
                    tabId = existingTab.id;
                    if (activateTab) await chrome.tabs.update(tabId, { active: true });
                    await waitForTabLoad(tabId, undefined, context?.shouldCancel);
                    needsNav = false;
                } else {
                    await navigateTabToUrl(tabId, gotoUrl, context, { activateTab });
                }
            }
            const waitMs = Number(action.waitMs);
            if (Number.isFinite(waitMs) && waitMs > 0) {
                await sleepCancellable(Math.min(120_000, Math.max(0, waitMs)), context);
            } else if (needsNav && action.waitForContent !== false) {
                await waitForPageContentReady(tabId, undefined, context?.shouldCancel);
            }
            throwIfTaskCancelled(context, null);
            const tabAfter = await chrome.tabs.get(tabId);
            actionResult = {
                ok: true,
                navigated: needsNav,
                tabReused: !needsNav,
                ...(openInNewTab ? { newTabOpened: true } : {}),
                pageUrl: String(tabAfter?.url || '').trim(),
                pageTitle: String(tabAfter?.title || '').trim()
            };
            if (action.captureHtml !== false) {
                const cap = await captureCleanedHtml(tabId, taskPayload);
                actionResult.html = cap.html;
                actionResult.rawHtml = cap.rawHtml;
            }
        } else if (type === 'wait') {
            const sec = Number(action.seconds);
            const budgetMs = Number.isFinite(sec) && sec > 0
                ? Math.max(800, Math.min(120_000, Math.floor(sec * 1000)))
                : 5000;
            const useSmartWait = action.smartWait !== false;

            if (!useSmartWait) {
                await sleepCancellable(budgetMs, context);
                actionResult = { ok: true, observation: `waited ${budgetMs}ms (blind)` };
            } else {
                const waitStarted = Date.now();
                let tabLoadOk = false;
                let contentReady = false;
                let domStableResult = null;

                try {
                    await waitForTabLoad(tabId, Math.min(budgetMs, 15_000), context?.shouldCancel);
                    tabLoadOk = true;
                } catch { /* tab may already be loaded or timed out */ }
                throwIfTaskCancelled(context, null);

                const elapsed1 = Date.now() - waitStarted;
                const remaining1 = Math.max(0, budgetMs - elapsed1);
                if (remaining1 > 500) {
                    contentReady = await waitForPageContentReady(tabId, Math.min(remaining1, 20_000), context?.shouldCancel);
                    throwIfTaskCancelled(context, null);
                }

                const elapsed2 = Date.now() - waitStarted;
                const remaining2 = Math.max(0, budgetMs - elapsed2);
                if (remaining2 > 800) {
                    domStableResult = await waitForDomStable(tabId, Math.min(remaining2, 8000), context?.shouldCancel);
                    throwIfTaskCancelled(context, null);
                }

                const totalElapsed = Date.now() - waitStarted;
                const domStable = Boolean(domStableResult?.stable);
                const fp = domStableResult?.fingerprint;
                const parts = [];
                if (tabLoadOk) parts.push('tab loaded');
                if (contentReady) parts.push('content ready');
                if (domStable) parts.push('DOM stable');
                if (parts.length === 0) parts.push('timeout');

                actionResult = {
                    ok: true,
                    readyState: fp?.readyState || 'unknown',
                    contentReady,
                    domStable,
                    bodyTextLength: fp?.bodyTextLength ?? 0,
                    elementCount: fp?.elementCount ?? 0,
                    elapsedMs: totalElapsed,
                    observation: `Page ready after ${(totalElapsed / 1000).toFixed(1)}s (${parts.join(', ')})`
                };
            }
        } else if (type === 'captureHtml') {
            const skipReady = action.skipReadinessCheck === true;
            let captureContentReady = false;
            let captureDomStable = false;
            if (!skipReady) {
                try {
                    captureContentReady = await waitForPageContentReady(tabId, 5000, context?.shouldCancel);
                    throwIfTaskCancelled(context, null);
                    if (captureContentReady) {
                        const stab = await waitForDomStable(tabId, 3000, context?.shouldCancel);
                        captureDomStable = Boolean(stab?.stable);
                    }
                } catch { /* readiness gate best-effort */ }
                throwIfTaskCancelled(context, null);
            }
            const cap = await captureCleanedHtml(tabId, taskPayload);
            const tab = await chrome.tabs.get(tabId);
            actionResult = {
                ok: true,
                html: cap.html,
                rawHtml: cap.rawHtml,
                contentReady: captureContentReady,
                domStable: captureDomStable,
                pageUrl: String(tab?.url || '').trim(),
                pageTitle: String(tab?.title || '').trim()
            };
        } else if (type === 'screenshot') {
            const shot = await captureTabScreenshot(tabId);
            if (!shot) {
                actionResult = { ok: false, error: 'screenshot_failed' };
            } else {
                actionResult = { ok: true, screenshot: shot };
            }
        } else if (type === 'probe-stability') {
            try {
                const [{ result: probe }] = await chrome.scripting.executeScript({
                    target: { tabId },
                    world: 'MAIN',
                    func: () => {
                        const readyState = document.readyState;
                        const elementCount = document.querySelectorAll('*').length;
                        const bodyTextLen = (document.body?.innerText || '').trim().length;
                        let pendingRequests = 0;
                        try {
                            const entries = performance.getEntriesByType('resource');
                            const now = performance.now();
                            pendingRequests = entries.filter(e => e.responseEnd === 0 || (now - e.startTime < 2000 && e.duration === 0)).length;
                        } catch { /* noop */ }
                        return { ready: readyState === 'complete', pendingRequests, elementCount, bodyTextLen };
                    }
                });
                actionResult = { ok: true, ...probe, fingerprint: `${probe.elementCount}:${probe.bodyTextLen}` };
            } catch (err) {
                actionResult = { ok: false, error: String(err?.message || err) };
            }
        } else if (type === 'click_xy') {
            const res = await executeClickXYAction({
                tabId,
                xImg: action.xImg ?? action.x,
                yImg: action.yImg ?? action.y,
                shotWidth: action.shotWidth,
                shotHeight: action.shotHeight
            });
            actionResult = res && typeof res === 'object' ? res : { ok: false, error: 'click_xy_failed' };
        } else if (type === 'pageContext') {
            const ctx = await collectPageContext(tabId);
            const tab = await chrome.tabs.get(tabId);
            actionResult = {
                ok: true,
                pageContext: ctx,
                pageUrl: String(tab?.url || '').trim(),
                pageTitle: String(tab?.title || '').trim()
            };
        } else if (type === 'switch-tab') {
            const tabs = await chrome.tabs.query({ currentWindow: true });
            const idx = Number(action.tabIndex);
            const tabUrl = String(action.tabUrl || '').trim();
            const titleContains = String(action.titleContains || '').trim();
            let pick = null;
            if (Number.isFinite(idx) && idx >= 0 && tabs[idx]) pick = tabs[idx];
            else if (tabUrl) pick = await findExistingTabForUrl(tabUrl);
            else if (titleContains) {
                pick = tabs.find((t) => String(t.title || '').includes(titleContains)) || null;
            }
            if (!pick?.id) throw new Error('switch-tab: no matching tab');
            if (activateTab) await chrome.tabs.update(pick.id, { active: true });
            tabId = pick.id;
            await waitForTabLoad(pick.id, undefined, context?.shouldCancel);
            actionResult = { ok: true, tabId: pick.id };
        } else if (type === 'close-tab') {
            const tabs = await chrome.tabs.query({ currentWindow: true });
            const idx = Number(action.tabIndex);
            const tabUrl = String(action.tabUrl || '').trim();
            const titleContains = String(action.titleContains || '').trim();
            let pick = null;
            if (Number.isFinite(idx) && idx >= 0 && tabs[idx]) pick = tabs[idx];
            else if (tabUrl) pick = await findExistingTabForUrl(tabUrl);
            else if (titleContains) {
                pick = tabs.find((t) => String(t.title || '').includes(titleContains)) || null;
            } else pick = await chrome.tabs.get(tabId);
            if (!pick?.id) throw new Error('close-tab: no matching tab');
            await chrome.tabs.remove(pick.id);
            actionResult = { ok: true, closedTabId: pick.id };
        } else if (type === 'search') {
            const q = String(action.query || '').trim();
            if (!q) throw new Error('search: missing query');
            const enc = encodeURIComponent(q);
            await chrome.tabs.update(tabId, { url: `https://www.google.com/search?q=${enc}`, active: activateTab });
            await waitForTabLoad(tabId, undefined, context?.shouldCancel);
            const tab = await chrome.tabs.get(tabId);
            actionResult = { ok: true, pageUrl: String(tab?.url || '').trim(), pageTitle: String(tab?.title || '').trim() };
        } else if (type === 'replace-text') {
            throw new Error('replace-text is not supported in the action executor; use click/type actions.');
        } else if (type === 'extract-table') {
            throw new Error('extract-table is not supported in the action executor; use crawl or payload-json legacy flows.');
        } else {
            throwIfTaskCancelled(context, null);
            const res = await executePlannedAction({ tabId, action, context });
            actionResult = res && typeof res === 'object' ? res : { ok: false, error: 'action_execution_failed' };
        }
    } finally {
        if (networkWindow?.windowId) {
            if (networkConfig.postActionWaitMs > 0) {
                await sleepCancellable(networkConfig.postActionWaitMs, context);
            }
            const networkSummary = finishActionNetworkWindow(networkWindow.windowId);
            if (networkSummary && actionResult && typeof actionResult === 'object') {
                actionResult.networkSummary = networkSummary;
            }
        }
    }

    if (actionResult?.ok && !actionResult.html) {
        if (readinessGateConfig.enabled) {
            const readinessGate = await runExtensionReadinessGate({ tabId, gateConfig: readinessGateConfig, context });
            actionResult.readinessGate = readinessGate;
        }
        try {
            const cap = await captureCleanedHtml(tabId, taskPayload);
            if (cap.html) actionResult.html = cap.html;
            if (cap.rawHtml) actionResult.rawHtml = cap.rawHtml;
        } catch { /* best-effort HTML capture */ }
    }

    await context.reportProgress?.({
        type: 'action_executor_done',
        step: 1,
        message: `Completed action: ${type}`,
        payload: { actionType: type, ok: Boolean(actionResult?.ok) }
    });

    return buildCompleteResult(action, actionResult);
};
