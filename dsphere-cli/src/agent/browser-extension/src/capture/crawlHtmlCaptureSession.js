/**
 * Crawl HTML capture session: auto-captures cleaned HTML from newly loaded pages.
 * Uses chrome.tabs.onUpdated (status === 'complete') as the primary trigger so that
 * both new-tab navigations and in-tab navigations are captured reliably.
 *
 * After initial capture, each tab is monitored for DOM content changes
 * (incremental capture). A page's capture is marked complete only when
 * the browser tab is closed or navigates away.
 */
import { waitForPageContentReady, waitForDomStable } from '../task-runner/taskRunnerWait.js';
import { capturePlannerMainDocumentHtml } from '../task-runner/taskRunnerPageContext.js';
import { runPlannerDomCleanFromHtml, runNavigateCleanFromHtml } from '../planner/plannerDomCleanPage.js';
import { HARD_MAX_HTML_BYTES_PER_FRAME } from '../task-runner/taskRunnerDomCaptureConstants.js';
import { createIncrementalCaptureMonitor } from './incrementalCaptureMonitor.js';

const CRAWL_HTML_STATE_KEY = 'dsphere.extension.crawlHtml.state';

/**
 * @param {{
 *   getSession: () => Promise<object|null>,
 *   requestJson: (opts: object) => Promise<object>,
 *   buildApiUrl: (serverUrl: string, path: string) => string,
 *   buildProfileHeaders: (user: object) => Record<string, string>,
 *   onAutoStop?: () => void | Promise<void>
 * }} deps
 */
export const createCrawlHtmlCaptureSession = ({
    getSession,
    requestJson,
    buildApiUrl,
    buildProfileHeaders,
    onAutoStop,
    onLog
}) => {
    const emitCrawlLog = (level, args = []) => {
        if (typeof onLog !== 'function') return;
        const message = (Array.isArray(args) ? args : [args])
            .map((item) => {
                if (typeof item === 'string') return item;
                if (item == null) return '';
                if (item instanceof Error) return String(item.message || item);
                try {
                    return JSON.stringify(item);
                } catch {
                    return String(item);
                }
            })
            .filter(Boolean)
            .join(' ')
            .trim();
        if (!message) return;
        try {
            onLog({
                level: String(level || 'info').trim() || 'info',
                message,
                at: new Date().toISOString(),
                sessionId: String(serverSessionId || '').trim() || null
            });
        } catch {
            // best effort
        }
    };
    const logInfo = (...args) => {
        globalThis.console.info(...args);
        emitCrawlLog('info', args);
    };
    const logWarn = (...args) => {
        globalThis.console.warn(...args);
        emitCrawlLog('warn', args);
    };
    let active = false;
    let serverSessionId = null;
    let capturedUrls = new Set();
    let capturingTabId = null;
    let incrementalCapturingTabId = null;
    let resumePromise = null;
    /** Explicit stop should disable auto-restore until a new startSession call. */
    let autoRestoreEnabled = true;
    /** Maps URL → pageId returned by the server on initial ingest. */
    const pageIdByUrl = new Map();

    /** Batch crawl state — parallel with concurrency limit */
    let batchAllUrls = [];
    let batchPendingUrls = [];
    /** @type {Map<number, { url: string, timeoutId: ReturnType<typeof setTimeout> | null }>} */
    const batchInFlight = new Map();
    /** All tab IDs opened by the batch (for cleanup on finish). */
    const batchOpenedTabIds = new Set();
    let batchCompletedCount = 0;
    let batchActive = false;
    const BATCH_CONCURRENCY = 4;
    const BATCH_URL_TIMEOUT_MS = 45000;

    const closeBatchTab = (tabId) => {
        try { chrome.tabs.remove(tabId).catch(() => {}); } catch { /* tab may already be gone */ }
    };

    const getState = async () => {
        const data = await chrome.storage.local.get([CRAWL_HTML_STATE_KEY]);
        return data[CRAWL_HTML_STATE_KEY] || null;
    };

    const setState = async (value) => {
        await chrome.storage.local.set({ [CRAWL_HTML_STATE_KEY]: value });
    };

    const clearState = async () => {
        await chrome.storage.local.remove([CRAWL_HTML_STATE_KEY]);
    };

    const restoreFromStorage = async () => {
        if (!autoRestoreEnabled) return false;
        const stored = await getState();
        if (stored?.active && stored?.sessionId) {
            serverSessionId = stored.sessionId;
            active = true;
            capturedUrls = new Set();
            capturingTabId = null;
            return true;
        }
        return false;
    };

    /**
     * Capture HTML from all frames (main + iframes) in one call.
     * Returns the raw InjectionResult[] array from chrome.scripting.executeScript.
     */
    const captureAllFramesHtml = async (tabId, maxBytes) => {
        try {
            return await chrome.scripting.executeScript({
                target: { tabId, allFrames: true },
                world: 'MAIN',
                func: (maxB) => {
                    try {
                        const enc = new TextEncoder();
                        const fullHtml = document.documentElement ? document.documentElement.outerHTML : '';
                        let html = fullHtml;
                        if (enc.encode(fullHtml).length > maxB) {
                            let low = 0, high = fullHtml.length;
                            while (low < high) {
                                const mid = Math.floor((low + high + 1) / 2);
                                if (enc.encode(fullHtml.slice(0, mid)).length <= maxB) low = mid;
                                else high = mid - 1;
                            }
                            html = fullHtml.slice(0, low);
                        }
                        return { ok: true, html, url: location.href, isTop: (window === window.top) };
                    } catch (e) {
                        return { ok: false, html: '', url: '', isTop: false, error: String(e?.message || e) };
                    }
                },
                args: [maxBytes]
            }) || [];
        } catch (err) {
            logWarn('[DSphere crawlHtml] allFrames capture failed:', err?.message || err);
            return [];
        }
    };

    const captureCleanedHtmlForTab = async (tabId) => {
        const allResults = await captureAllFramesHtml(tabId, HARD_MAX_HTML_BYTES_PER_FRAME);

        const mainResult = allResults.find(r => r.result?.isTop) || allResults.find(r => r.frameId === 0);
        let mainHtml = mainResult?.result?.ok ? String(mainResult.result.html || '') : '';

        if (!mainHtml) {
            const rawDom = await capturePlannerMainDocumentHtml(tabId, HARD_MAX_HTML_BYTES_PER_FRAME);
            mainHtml = rawDom.ok ? String(rawDom.html || '') : '';
        }

        const subFrames = allResults.filter(
            r => r !== mainResult && r.result?.ok && String(r.result.html || '').trim()
        );
        if (subFrames.length > 0) {
            logInfo(`[DSphere crawlHtml] merging ${subFrames.length} iframe(s) into main HTML`);
            for (const frame of subFrames) {
                const frameHtml = String(frame.result.html || '');
                const bodyMatch = frameHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i);
                const iframeBody = bodyMatch ? bodyMatch[1] : frameHtml;
                if (!iframeBody.trim()) continue;
                const safeSrc = String(frame.result.url || '').replace(/"/g, '&quot;');
                const wrapper = `<div data-dsphere-iframe-content="true" data-iframe-src="${safeSrc}">\n${iframeBody}\n</div>`;
                const replaced = mainHtml.replace(/<\/body>/i, `\n${wrapper}\n</body>`);
                mainHtml = replaced !== mainHtml ? replaced : mainHtml + `\n${wrapper}`;
            }
        }

        const dataCleaned = runPlannerDomCleanFromHtml(mainHtml, 'balanced');
        const dataHtml = String(dataCleaned?.html || '').trim() ? String(dataCleaned.html) : mainHtml;

        const navCleaned = runNavigateCleanFromHtml(mainHtml);
        const navHtml = String(navCleaned?.html || '').trim() ? String(navCleaned.html) : mainHtml;

        return { dataHtml, navHtml };
    };

    const ingestPageToServer = async (pageUrl, pageTitle, html, navHtml, capturePhase = 'initial') => {
        const session = await getSession();
        if (!session?.user || !serverSessionId) return null;
        const url = buildApiUrl(
            session.serverUrl,
            `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(serverSessionId)}/pages`
        );
        return requestJson({
            url,
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: { url: pageUrl, pageTitle, html, navHtml: navHtml || '', capturePhase }
        });
    };

    const markPageCaptureCompleteOnServer = async (pageId) => {
        const session = await getSession();
        if (!session?.user || !serverSessionId || !pageId) return;
        try {
            await requestJson({
                url: buildApiUrl(
                    session.serverUrl,
                    `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(serverSessionId)}/pages/${encodeURIComponent(pageId)}/capture-complete`
                ),
                method: 'POST',
                headers: buildProfileHeaders(session.user),
                body: {}
            });
        } catch {
            /* best-effort — server may not support this yet */
        }
    };

    const getPageFingerprint = async (tabId) => {
        try {
            const results = await chrome.scripting.executeScript({
                target: { tabId },
                world: 'MAIN',
                func: () => {
                    try {
                        const totalElementCount = document.getElementsByTagName('*').length;
                        const bodyTextLength = (document.body?.textContent || '').length;
                        const scrollHeight = document.documentElement.scrollHeight;

                        let scrollableInnerHeight = 0;
                        const containers = document.querySelectorAll('div, section, aside, ul, ol, [role="dialog"], [role="list"], [role="feed"]');
                        const limit = Math.min(containers.length, 500);
                        for (let i = 0; i < limit; i++) {
                            const el = containers[i];
                            if (el.clientHeight > 80 && el.scrollHeight > el.clientHeight + 40) {
                                scrollableInnerHeight += el.scrollHeight;
                            }
                        }

                        return {
                            ok: true,
                            scrollHeight,
                            bodyTextLength,
                            totalElementCount,
                            scrollableInnerHeight
                        };
                    } catch {
                        return { ok: false };
                    }
                }
            });
            const r = results?.[0]?.result;
            return r?.ok ? r : null;
        } catch {
            return null;
        }
    };

    const incrementalCaptureTab = async (tabId, pageUrl, pageTitle) => {
        if (incrementalCapturingTabId != null) return;
        incrementalCapturingTabId = tabId;
        try {
            const { dataHtml, navHtml } = await captureCleanedHtmlForTab(tabId);
            if (!dataHtml.trim()) return;
            logInfo(`[DSphere crawlHtml] incremental capture ${pageUrl} (data=${(dataHtml.length / 1024).toFixed(0)}KB, nav=${(navHtml.length / 1024).toFixed(0)}KB)`);
            const result = await ingestPageToServer(pageUrl, pageTitle, dataHtml, navHtml, 'incremental');
            if (result?.pageId) {
                pageIdByUrl.set(pageUrl, result.pageId);
                monitor.updatePageId(tabId, result.pageId);
            }
            const fp = await getPageFingerprint(tabId);
            if (fp) monitor.updateCapturedFingerprint(tabId, fp);
        } catch (err) {
            logWarn('[DSphere crawlHtml] incremental capture error:', err?.message || err);
        } finally {
            incrementalCapturingTabId = null;
        }
    };

    const monitor = createIncrementalCaptureMonitor({
        onContentChanged: async (tabId, url, pageTitle) => {
            if (!active || !serverSessionId) return;
            await incrementalCaptureTab(tabId, url, pageTitle);
        },
        onTabGone: (tabId, url) => {
            const pageId = pageIdByUrl.get(url);
            if (pageId) {
                void markPageCaptureCompleteOnServer(pageId);
            }
            pageIdByUrl.delete(url);
        }
    });

    const FALLBACK_ICON_DATA_URI =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAGhJREFUWEft0EERAAAIBED0LzWCFxfRE3tZmJ3R' +
        'f5y/TsAJOAEnkBNwC3ICOQEnkBNwC3ICOQEnkBNwC3IC/3cLhrd63n0CTsAJOIGcgFuQE8gJOIGcgFuQE8gJOIGcgFuQE8gJfAN8oCAhCzk90wAAAABJRU5ErkJggg==';

    const showNotification = (pageUrl) => {
        const title = 'Page Captured';
        const message = `Captured: ${pageUrl}\nOpen a new page to crawl next.`;
        try {
            chrome.notifications.create({
                type: 'basic',
                iconUrl: FALLBACK_ICON_DATA_URI,
                title,
                message,
                priority: 2,
                requireInteraction: false
            }).catch(() => {});
        } catch {
            /* notifications API may not be available */
        }
    };

    /** @type {Array<{ tabId: number, pageUrl: string, pageTitle: string }>} */
    const captureQueue = [];
    let captureQueueRunning = false;

    const SPA_SHELL_HTML_THRESHOLD = 5000;
    const SPA_SHELL_RETRY_DELAY_MS = 5000;
    const SPA_SHELL_RETRY_DOM_STABLE_MS = 10000;

    const captureTabImpl = async (tabId, pageUrl, pageTitle) => {
        if (!active || !serverSessionId) return;
        if (capturedUrls.has(pageUrl)) return;
        capturingTabId = tabId;
        try {
            await waitForPageContentReady(tabId, 15000);
            await waitForDomStable(tabId, 8000);
            if (!active || !serverSessionId) return;

            let captured = await captureCleanedHtmlForTab(tabId);

            if (captured.dataHtml.length > 0 && captured.dataHtml.length < SPA_SHELL_HTML_THRESHOLD) {
                logInfo(`[DSphere crawlHtml] small capture (${captured.dataHtml.length} bytes) — likely SPA shell, retrying after delay`);
                await new Promise(r => setTimeout(r, SPA_SHELL_RETRY_DELAY_MS));
                await waitForDomStable(tabId, SPA_SHELL_RETRY_DOM_STABLE_MS);
                const retry = await captureCleanedHtmlForTab(tabId);
                if (retry.dataHtml.length > captured.dataHtml.length) {
                    logInfo(`[DSphere crawlHtml] retry improved: ${captured.dataHtml.length} → ${retry.dataHtml.length} bytes`);
                    captured = retry;
                }
            }

            if (!captured.dataHtml.trim()) {
                logWarn('[DSphere crawlHtml] empty HTML for', pageUrl);
                return;
            }

            capturedUrls.add(pageUrl);
            logInfo('[DSphere crawlHtml] captured', pageUrl, `(data=${(captured.dataHtml.length / 1024).toFixed(0)}KB, nav=${(captured.navHtml.length / 1024).toFixed(0)}KB)`);

            const fp = await getPageFingerprint(tabId);

            const result = await ingestPageToServer(pageUrl, pageTitle, captured.dataHtml, captured.navHtml, 'initial');
            if (result?.pageId) {
                pageIdByUrl.set(pageUrl, result.pageId);
                showNotification(pageUrl);
                if (fp) {
                    monitor.startMonitoring(tabId, pageUrl, pageTitle, fp, result.pageId);
                }
            } else {
                logWarn('[DSphere crawlHtml] ingest returned no pageId for', pageUrl);
            }

            onBatchPageCaptured(pageUrl);
        } catch (err) {
            logWarn('[DSphere crawlHtml] tab capture error:', err?.message || err);
        } finally {
            capturingTabId = null;
        }
    };

    const drainCaptureQueue = async () => {
        if (captureQueueRunning) return;
        captureQueueRunning = true;
        try {
            if (!active || !serverSessionId) return;
            while (captureQueue.length > 0) {
                if (!active || !serverSessionId) break;
                const item = captureQueue.shift();
                if (capturedUrls.has(item.pageUrl)) continue;
                await captureTabImpl(item.tabId, item.pageUrl, item.pageTitle);
            }
        } finally {
            captureQueueRunning = false;
        }
    };

    const captureTab = (tabId, pageUrl, pageTitle) => {
        if (!active || !serverSessionId) return;
        if (capturedUrls.has(pageUrl)) return;
        captureQueue.push({ tabId, pageUrl, pageTitle });
        if (captureQueue.length > 50) captureQueue.shift();
        void drainCaptureQueue();
    };

    const resetBatchState = () => {
        batchActive = false;
        batchAllUrls = [];
        batchPendingUrls = [];
        batchCompletedCount = 0;
        for (const entry of batchInFlight.values()) {
            if (entry.timeoutId != null) clearTimeout(entry.timeoutId);
        }
        batchInFlight.clear();
        batchOpenedTabIds.clear();
    };

    const checkBatchDone = () => {
        if (!batchActive) return;
        if (batchPendingUrls.length === 0 && batchInFlight.size === 0) {
            const total = batchAllUrls.length;
            batchActive = false;
            logInfo(`[DSphere crawlHtml:batch] all ${total} URLs processed — auto-stopping session`);
            setTimeout(() => void autoStopAfterBatch(), 500);
        }
    };

    const fillBatchSlots = async () => {
        if (!batchActive || !active || !serverSessionId) return;
        while (batchActive && active && serverSessionId && batchInFlight.size < BATCH_CONCURRENCY && batchPendingUrls.length > 0) {
            const url = batchPendingUrls.shift();
            logInfo(`[DSphere crawlHtml:batch] opening tab for ${url} (${batchCompletedCount + batchInFlight.size + 1}/${batchAllUrls.length})`);
            try {
                const tab = await chrome.tabs.create({ url, active: false });
                if (!batchActive || !active || !serverSessionId) {
                    // Stop was requested while opening this tab.
                    closeBatchTab(tab.id);
                    break;
                }
                batchOpenedTabIds.add(tab.id);
                const timeoutId = setTimeout(() => {
                    logWarn(`[DSphere crawlHtml:batch] timeout for ${url}, skipping`);
                    batchInFlight.delete(tab.id);
                    batchCompletedCount++;
                    closeBatchTab(tab.id);
                    checkBatchDone();
                    void fillBatchSlots();
                }, BATCH_URL_TIMEOUT_MS);
                batchInFlight.set(tab.id, { url, timeoutId });
            } catch (err) {
                logWarn(`[DSphere crawlHtml:batch] failed to open ${url}:`, err?.message || err);
                batchCompletedCount++;
            }
        }
        checkBatchDone();
    };

    const onBatchPageCaptured = (pageUrl) => {
        if (!batchActive) return;
        for (const [tabId, entry] of batchInFlight.entries()) {
            if (entry.url === pageUrl) {
                if (entry.timeoutId != null) clearTimeout(entry.timeoutId);
                batchInFlight.delete(tabId);
                batchCompletedCount++;
                closeBatchTab(tabId);
                logInfo(`[DSphere crawlHtml:batch] captured ${pageUrl} (${batchCompletedCount}/${batchAllUrls.length})`);
                void fillBatchSlots();
                return;
            }
        }
    };

    const startBatchCrawl = async (urls) => {
        if (!active || !serverSessionId) throw new Error('Session not active');
        if (!Array.isArray(urls) || urls.length === 0) return;
        batchAllUrls = [...urls];
        batchPendingUrls = [...urls];
        batchCompletedCount = 0;
        batchInFlight.clear();
        batchActive = true;
        logInfo(`[DSphere crawlHtml:batch] starting parallel batch crawl for ${urls.length} URL(s), concurrency=${BATCH_CONCURRENCY}`);
        await fillBatchSlots();
    };

    /**
     * Primary capture trigger: fires when any tab finishes loading.
     * Registered at top level in background.js so it survives service worker restarts.
     */
    let _spaUrlByTab = new Map();
    const SPA_DEBOUNCE_MS = 1500;
    let _spaTimers = new Map();

    const isCaptureDisabled = () => !active && !autoRestoreEnabled;

    const triggerCapture = (tabId, pageUrl, pageTitle, reason) => {
        if (isCaptureDisabled()) return;
        if (active && serverSessionId) {
            logInfo(`[DSphere crawlHtml] onTabUpdated — capturing (${reason})`, pageUrl);
            void captureTab(tabId, pageUrl, pageTitle);
            return;
        }

        logInfo(`[DSphere crawlHtml] onTabUpdated — checking storage (${reason})`, pageUrl);
        void (async () => {
            try {
                if (resumePromise) await resumePromise;
                if (!active) await restoreFromStorage();
                if (active && serverSessionId) {
                    logInfo(`[DSphere crawlHtml] onTabUpdated — capturing (restored, ${reason})`, pageUrl);
                    void captureTab(tabId, pageUrl, pageTitle);
                } else {
                    logInfo('[DSphere crawlHtml] onTabUpdated — crawl not active, skipping', pageUrl);
                }
            } catch (err) {
                logWarn('[DSphere crawlHtml] onTabUpdated — restore error:', err?.message || err);
            }
        })();
    };

    const onTabUpdated = (tabId, changeInfo, tab) => {
        if (isCaptureDisabled()) return;
        const pageUrl = String(tab?.url || '').trim();
        if (!pageUrl || !/^https?:/i.test(pageUrl)) return;
        const pageTitle = String(tab?.title || '');

        if (changeInfo.status === 'complete') {
            _spaUrlByTab.set(tabId, pageUrl);
            triggerCapture(tabId, pageUrl, pageTitle, 'load-complete');
            return;
        }

        if (changeInfo.url) {
            const prevUrl = _spaUrlByTab.get(tabId);
            if (prevUrl && prevUrl !== changeInfo.url && !capturedUrls.has(changeInfo.url)) {
                _spaUrlByTab.set(tabId, changeInfo.url);
                const existingTimer = _spaTimers.get(tabId);
                if (existingTimer) clearTimeout(existingTimer);
                _spaTimers.set(tabId, setTimeout(() => {
                    _spaTimers.delete(tabId);
                    triggerCapture(tabId, changeInfo.url, pageTitle, 'spa-url-change');
                }, SPA_DEBOUNCE_MS));
            }
        }
    };

    const startSession = async ({ workspaceId } = {}) => {
        autoRestoreEnabled = true;
        if (active && serverSessionId) {
            logInfo('[DSphere crawlHtml] reusing existing active session:', serverSessionId);
            return { sessionId: serverSessionId };
        }

        const session = await getSession();
        if (!session?.user) throw new Error('Not signed in');

        const url = buildApiUrl(session.serverUrl, '/api/dspherecli/crawl-html-sessions');
        const created = await requestJson({
            url,
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: { workspaceId: workspaceId || undefined }
        });

        serverSessionId = created.sessionId;
        active = true;
        capturedUrls = new Set();
        capturingTabId = null;

        await setState({
            active: true,
            sessionId: serverSessionId,
            startedAt: new Date().toISOString()
        });

        logInfo('[DSphere crawlHtml] session started:', serverSessionId);
        return { sessionId: serverSessionId };
    };

    const stopSession = async () => {
        autoRestoreEnabled = false;
        if (resumePromise) {
            try { await resumePromise; } catch { /* ignore resume errors during stop */ }
        }

        if (!serverSessionId) {
            const stored = await getState();
            if (stored?.sessionId) serverSessionId = stored.sessionId;
        }

        active = false;
        captureQueue.length = 0;
        for (const timer of _spaTimers.values()) {
            try { clearTimeout(timer); } catch { /* ignore */ }
        }
        _spaTimers.clear();
        _spaUrlByTab.clear();

        if (serverSessionId) {
            const session = await getSession();
            if (session?.user) {
                try {
                    await requestJson({
                        url: buildApiUrl(
                            session.serverUrl,
                            `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(serverSessionId)}/stop`
                        ),
                        method: 'POST',
                        headers: buildProfileHeaders(session.user),
                        body: { reason: 'User stopped from extension' }
                    });
                    logInfo('[DSphere crawlHtml] stop request sent to server for session:', serverSessionId);
                } catch (err) {
                    logWarn('[DSphere crawlHtml] failed to send stop to server:', err?.message || err);
                }
            }
        }

        await closeAllBatchTabs();
        resetBatchState();
        monitor.stopAll();
        pageIdByUrl.clear();

        const stoppedId = serverSessionId;
        serverSessionId = null;
        capturedUrls = new Set();
        capturingTabId = null;
        incrementalCapturingTabId = null;
        await clearState();

        logInfo('[DSphere crawlHtml] session stopped:', stoppedId);
        return { ok: true };
    };

    const closeAllBatchTabs = async () => {
        if (batchOpenedTabIds.size === 0) return;
        const ids = [...batchOpenedTabIds];
        batchOpenedTabIds.clear();
        logInfo(`[DSphere crawlHtml:batch] closing ${ids.length} batch tab(s)`);
        for (const id of ids) {
            try { await chrome.tabs.remove(id); } catch { /* tab may already be gone */ }
        }
    };

    const autoStopAfterBatch = async () => {
        if (active && serverSessionId) {
            logInfo('[DSphere crawlHtml:batch] auto-stopping session after batch complete');
            try {
                await closeAllBatchTabs();
                await stopSession();
                if (typeof onAutoStop === 'function') await onAutoStop();
            } catch (err) {
                logWarn('[DSphere crawlHtml:batch] auto-stop error:', err?.message || err);
            }
        }
    };

    const queryState = async () => {
        const stored = await getState();
        const state = {
            active: Boolean(active || stored?.active),
            sessionId: serverSessionId || stored?.sessionId || null,
            pagesCaptured: capturedUrls.size
        };
        if (batchActive && batchAllUrls.length > 0) {
            state.batch = {
                total: batchAllUrls.length,
                completed: batchCompletedCount,
                inFlight: batchInFlight.size,
                pending: batchPendingUrls.length
            };
        }
        return state;
    };

    const resumeIfNeeded = async () => {
        if (!autoRestoreEnabled) return false;
        const stored = await getState();
        if (!stored?.active || !stored?.sessionId) return false;
        const session = await getSession();
        if (!session?.user) {
            await clearState();
            return false;
        }
        try {
            const serverSession = await requestJson({
                url: buildApiUrl(
                    session.serverUrl,
                    `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(stored.sessionId)}`
                ),
                method: 'GET',
                headers: buildProfileHeaders(session.user)
            });
            if (serverSession?.status === 'active') {
                serverSessionId = stored.sessionId;
                active = true;
                capturedUrls = new Set();
                capturingTabId = null;
                logInfo('[DSphere crawlHtml] resumed session:', stored.sessionId);
                return true;
            } else {
                await clearState();
                return false;
            }
        } catch {
            await clearState();
            return false;
        }
    };

    const initResume = () => {
        resumePromise = resumeIfNeeded().finally(() => { resumePromise = null; });
        return resumePromise;
    };

    /**
     * After a service worker restart, the in-memory monitoredTabs map is empty.
     * Scan all open http(s) tabs and start monitoring them so incremental
     * capture resumes without requiring the user to navigate to a new page.
     */
    const resumeMonitoringForOpenTabs = async () => {
        if (!active || !serverSessionId) return;
        try {
            const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
            for (const tab of tabs) {
                const url = String(tab.url || '').trim();
                if (!url || !tab.id) continue;
                const fp = await getPageFingerprint(tab.id);
                if (fp) {
                    const pageId = pageIdByUrl.get(url) || null;
                    monitor.startMonitoring(tab.id, url, String(tab.title || ''), fp, pageId);
                }
            }
            logInfo(`[DSphere crawlHtml] re-monitoring ${monitor.getMonitoredTabCount()} open tab(s) after restart`);
        } catch (err) {
            logWarn('[DSphere crawlHtml] resumeMonitoringForOpenTabs error:', err?.message || err);
        }
    };

    const pollMonitoredTabs = async () => {
        if (!active || !serverSessionId) return;

        // Check if the server session is still active; auto-stop if CLI stopped it
        try {
            const session = await getSession();
            if (session) {
                const res = await requestJson({
                    url: buildApiUrl(session.serverUrl, `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(serverSessionId)}`),
                    method: 'GET',
                    headers: buildProfileHeaders(session.user)
                });
                const status = String(res?.session?.status || res?.status || '').toLowerCase();
                if (status === 'stopped' || status === 'expired') {
                    logInfo(`[DSphere crawlHtml] server session ${serverSessionId} is ${status} — auto-stopping capture`);
                    await stopSession();
                    if (typeof onAutoStop === 'function') await onAutoStop();
                    return;
                }
            }
        } catch {
            // Session check failed — continue polling, don't break capture
        }

        await monitor.pollOnce();
    };

    const onTabRemoved = (tabId) => {
        batchOpenedTabIds.delete(tabId);
        if (batchActive && batchInFlight.has(tabId)) {
            const entry = batchInFlight.get(tabId);
            if (entry.timeoutId != null) clearTimeout(entry.timeoutId);
            batchInFlight.delete(tabId);
            batchCompletedCount++;
            checkBatchDone();
            void fillBatchSlots();
        }
        const entry = monitor.stopMonitoring(tabId);
        if (entry) {
            const pageId = entry.pageId || pageIdByUrl.get(entry.url);
            if (pageId) {
                void markPageCaptureCompleteOnServer(pageId);
            }
            pageIdByUrl.delete(entry.url);
        }
    };

    const hasMonitoredTabs = () => monitor.getMonitoredTabCount() > 0;

    return {
        startSession,
        stopSession,
        queryState,
        resumeIfNeeded,
        initResume,
        resumeMonitoringForOpenTabs,
        onTabUpdated,
        pollMonitoredTabs,
        onTabRemoved,
        hasMonitoredTabs,
        startBatchCrawl
    };
};
