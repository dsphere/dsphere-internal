/**
 * Incremental capture monitor: polls monitored tabs for DOM content changes
 * and triggers re-capture when content has settled after a change.
 *
 * Fingerprinting is designed for modern SPAs where dynamic content loads inside nested scrollable panels rather than growing
 * the main page scroll height. We track total DOM element count, full text
 * content length, and the aggregate inner scroll height of overflowing
 * containers so that lazy-loaded comments / infinite scroll sections are
 * reliably detected.
 *
 * To handle highly dynamic pages (video players, live counters, animations)
 * that never produce two identical fingerprints, we use:
 *   - Significance threshold: ignore small jitter when deciding "has new content"
 *   - Settle jitter tolerance: treat near-identical polls as "settled"
 *   - Force-capture timeout: if content keeps changing for too long, capture anyway
 *
 * Designed for MV3 service workers — driven by chrome.alarms, no persistent
 * timers or content scripts required.
 */

const DEFAULT_SETTLE_MS = 5000;
const DEFAULT_FORCE_CAPTURE_MS = 30_000;

/**
 * Thresholds for "is this change worth re-capturing?" — filters out noise
 * from video players, live counters, ad rotation, etc.
 */
const SIGNIFICANCE = {
    bodyTextLength: 300,
    totalElementCount: 30,
    scrollableInnerHeight: 200
};

/**
 * Jitter tolerance for the settle check. If consecutive polls differ by
 * less than these amounts, the content is considered "settled" even on
 * pages with constant minor DOM churn.
 */
const SETTLE_JITTER = {
    scrollHeight: 50,
    bodyTextLength: 200,
    totalElementCount: 20,
    scrollableInnerHeight: 100
};

/** True when the fingerprint changed enough from the last capture to be worth re-archiving. */
const significantlyChanged = (current, baseline) => {
    if (!current || !baseline) return true;
    return Math.abs(current.bodyTextLength - baseline.bodyTextLength) > SIGNIFICANCE.bodyTextLength
        || Math.abs(current.totalElementCount - baseline.totalElementCount) > SIGNIFICANCE.totalElementCount
        || Math.abs(current.scrollableInnerHeight - baseline.scrollableInnerHeight) > SIGNIFICANCE.scrollableInnerHeight;
};

/** True when two consecutive polls are close enough that we consider the DOM "settled". */
const fingerprintSettled = (a, b) => {
    if (!a || !b) return false;
    return Math.abs(a.scrollHeight - b.scrollHeight) <= SETTLE_JITTER.scrollHeight
        && Math.abs(a.bodyTextLength - b.bodyTextLength) <= SETTLE_JITTER.bodyTextLength
        && Math.abs(a.totalElementCount - b.totalElementCount) <= SETTLE_JITTER.totalElementCount
        && Math.abs(a.scrollableInnerHeight - b.scrollableInnerHeight) <= SETTLE_JITTER.scrollableInnerHeight;
};

/**
 * @param {{
 *   onContentChanged: (tabId: number, url: string, pageTitle: string) => Promise<void>,
 *   onTabGone: (tabId: number, url: string) => void,
 *   settleMs?: number,
 *   forceCaptureMs?: number
 * }} opts
 */
export const createIncrementalCaptureMonitor = ({
    onContentChanged,
    onTabGone,
    settleMs = DEFAULT_SETTLE_MS,
    forceCaptureMs = DEFAULT_FORCE_CAPTURE_MS
}) => {
    /** @type {Map<number, { url: string, pageTitle: string, lastCapturedFp: object, lastPolledFp: object|null, changeDetectedAt: number|null, pageId: string|null }>} */
    const monitoredTabs = new Map();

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
                            scrollableInnerHeight,
                            url: location.href
                        };
                    } catch (e) {
                        return { ok: false, error: String(e?.message || e) };
                    }
                }
            });
            const r = results?.[0]?.result;
            if (!r?.ok) return null;
            return r;
        } catch {
            return null;
        }
    };

    /**
     * Begin monitoring a tab after initial capture.
     * @param {number} tabId
     * @param {string} url
     * @param {string} pageTitle
     * @param {{ scrollHeight: number, bodyTextLength: number, totalElementCount: number, scrollableInnerHeight: number }} initialFingerprint
     * @param {string|null} pageId - server pageId from initial ingest
     */
    const startMonitoring = (tabId, url, pageTitle, initialFingerprint, pageId = null) => {
        monitoredTabs.set(tabId, {
            url,
            pageTitle,
            lastCapturedFp: initialFingerprint,
            lastPolledFp: null,
            changeDetectedAt: null,
            pageId
        });
        console.info(`[DSphere crawlHtml:monitor] started monitoring tab ${tabId}: ${url}`);
    };

    const stopMonitoring = (tabId) => {
        const entry = monitoredTabs.get(tabId);
        if (entry) {
            console.info(`[DSphere crawlHtml:monitor] stopped monitoring tab ${tabId}: ${entry.url}`);
            monitoredTabs.delete(tabId);
        }
        return entry || null;
    };

    const stopAll = () => {
        monitoredTabs.clear();
    };

    const updatePageId = (tabId, pageId) => {
        const entry = monitoredTabs.get(tabId);
        if (entry) entry.pageId = pageId;
    };

    const updateCapturedFingerprint = (tabId, fp) => {
        const entry = monitoredTabs.get(tabId);
        if (entry) {
            entry.lastCapturedFp = fp;
            entry.changeDetectedAt = null;
            entry.lastPolledFp = fp;
        }
    };

    const getMonitoredTabEntry = (tabId) => monitoredTabs.get(tabId) || null;

    const getMonitoredTabCount = () => monitoredTabs.size;

    /**
     * Poll all monitored tabs once. Called from the alarm handler.
     * Runs sequentially to avoid flooding executeScript calls.
     */
    const pollOnce = async () => {
        const now = Date.now();
        for (const [tabId, state] of monitoredTabs) {
            const fp = await getPageFingerprint(tabId);

            if (!fp) {
                monitoredTabs.delete(tabId);
                try { onTabGone(tabId, state.url); } catch { /* ignore callback errors */ }
                continue;
            }

            if (fp.url && fp.url !== state.url) {
                console.info(`[DSphere crawlHtml:monitor] tab ${tabId} navigated away from ${state.url} → ${fp.url}`);
                monitoredTabs.delete(tabId);
                try { onTabGone(tabId, state.url); } catch { /* ignore */ }
                continue;
            }

            const fpSnapshot = { scrollHeight: fp.scrollHeight, bodyTextLength: fp.bodyTextLength, totalElementCount: fp.totalElementCount, scrollableInnerHeight: fp.scrollableInnerHeight };
            const hasSignificantChange = significantlyChanged(fp, state.lastCapturedFp);
            const settled = state.lastPolledFp && fingerprintSettled(fp, state.lastPolledFp);

            state.lastPolledFp = fpSnapshot;

            if (!hasSignificantChange) {
                state.changeDetectedAt = null;
                continue;
            }

            if (!state.changeDetectedAt) {
                state.changeDetectedAt = now;
                console.info(`[DSphere crawlHtml:monitor] significant change detected on tab ${tabId}: ${state.url} (elements: ${fp.totalElementCount}, text: ${fp.bodyTextLength}, innerScroll: ${fp.scrollableInnerHeight})`);
                continue;
            }

            const elapsed = now - state.changeDetectedAt;

            if (settled && elapsed >= settleMs) {
                console.info(`[DSphere crawlHtml:monitor] content settled for tab ${tabId}: ${state.url}`);
                state.changeDetectedAt = null;
                try {
                    await onContentChanged(tabId, state.url, state.pageTitle);
                } catch (err) {
                    console.warn(`[DSphere crawlHtml:monitor] re-capture error tab ${tabId}:`, err?.message || err);
                }
                continue;
            }

            if (elapsed >= forceCaptureMs) {
                console.info(`[DSphere crawlHtml:monitor] force capture (unstable for ${(elapsed / 1000).toFixed(0)}s) tab ${tabId}: ${state.url}`);
                state.changeDetectedAt = null;
                try {
                    await onContentChanged(tabId, state.url, state.pageTitle);
                } catch (err) {
                    console.warn(`[DSphere crawlHtml:monitor] re-capture error tab ${tabId}:`, err?.message || err);
                }
            }
        }
    };

    return {
        startMonitoring,
        stopMonitoring,
        stopAll,
        updatePageId,
        updateCapturedFingerprint,
        getMonitoredTabEntry,
        getMonitoredTabCount,
        pollOnce
    };
};
