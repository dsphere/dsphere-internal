/**
 * Tab readiness polling: wait until Chrome reports the tab `complete`, then optionally until the
 * in-page DOM has enough content (tables/body text) for planner-driven automation.
 *
 * `waitForDomStable` adds a final SPA-aware layer: it polls a lightweight DOM fingerprint
 * (element count + body text length) until consecutive polls converge within jitter thresholds,
 * confirming that dynamic rendering has settled.
 */
/** Chrome `tab.status === 'complete'` — slow SPAs and heavy commerce pages often exceed 15s. */
export const DEFAULT_TAB_LOAD_TIMEOUT_MS = 90000;
/** Poll after load until the page has tables or enough body text for the planner. */
export const DEFAULT_PAGE_CONTENT_READY_TIMEOUT_MS = 30000;
/** DOM fingerprint stabilization — poll until two consecutive reads converge. */
export const DEFAULT_DOM_STABLE_TIMEOUT_MS = 8000;
const DOM_STABLE_POLL_INTERVAL_MS = 400;
const DOM_STABLE_JITTER = {
    elementCount: 20,
    bodyTextLength: 200
};
const DOM_STABLE_MIN_CONTENT = {
    bodyTextLength: 80,
    elementCount: 60
};

const throwIfCancelled = (shouldCancel) => {
    if (typeof shouldCancel !== 'function') return;
    if (!shouldCancel()) return;
    const err = new Error('Task cancelled by user');
    err.code = 'user_cancelled';
    throw err;
};

export const waitForTabLoad = async (tabId, timeoutMs = DEFAULT_TAB_LOAD_TIMEOUT_MS, shouldCancel = null) => {
    const startedAt = Date.now();
    while (true) {
        throwIfCancelled(shouldCancel);
        const tab = await chrome.tabs.get(tabId);
        if (String(tab?.status || '').toLowerCase() === 'complete') return tab;
        if ((Date.now() - startedAt) > timeoutMs) {
            throw new Error(`Tab ${tabId} did not finish loading within ${timeoutMs}ms`);
        }
        await new Promise((resolve) => setTimeout(resolve, 300));
    }
};

export const waitForPageContentReady = async (tabId, timeoutMs = DEFAULT_PAGE_CONTENT_READY_TIMEOUT_MS, shouldCancel = null) => {
    const startedAt = Date.now();
    let loggedTransientScriptGap = false;
    while (true) {
        throwIfCancelled(shouldCancel);
        let result = null;
        try {
            const [{ result: scriptResult }] = await chrome.scripting.executeScript({
                target: { tabId },
                world: 'MAIN',
                func: () => {
                    const readyState = String(document.readyState || '').toLowerCase();
                    const tables = document.querySelectorAll('table, .ant-table');
                    const hasTable = tables.length > 0;
                    const bodyText = String(document.body?.innerText || '').trim();
                    const bodyTextLength = bodyText.length;
                    const iframes = document.querySelectorAll('iframe');
                    const hasIframes = iframes.length > 0;

                    let tableHasDataRows = false;
                    if (hasTable) {
                        for (const tbl of tables) {
                            const dataRows = tbl.querySelectorAll('tbody tr');
                            for (const row of dataRows) {
                                const cells = row.querySelectorAll('td');
                                for (const cell of cells) {
                                    if ((cell.textContent || '').trim().length > 0) {
                                        tableHasDataRows = true;
                                        break;
                                    }
                                }
                                if (tableHasDataRows) break;
                            }
                            if (tableHasDataRows) break;
                        }
                    }

                    const hasLoadingIndicator = document.querySelectorAll(
                        '[aria-busy="true"], .ant-spin, .ant-spin-spinning, .ant-skeleton, ' +
                        '[class*="spinner"], [class*="loading-indicator"], [class*="LoadingSpinner"]'
                    ).length > 0;

                    const bodyLower = bodyText.toLowerCase();
                    const hasLoadingText = bodyTextLength < 5000 && (
                        /\bloading\b/.test(bodyLower) ||
                        /\bchecking\s+session\b/.test(bodyLower) ||
                        /\bplease\s+wait\b/.test(bodyLower) ||
                        /\binitializing\b/.test(bodyLower)
                    );

                    const activelyLoading = (hasLoadingIndicator || hasLoadingText) && bodyTextLength < 5000;

                    const ready = readyState === 'complete' && !activelyLoading && (
                        (hasTable && tableHasDataRows) ||
                        hasIframes ||
                        (!hasTable && bodyTextLength >= 120) ||
                        bodyTextLength >= 2000
                    );

                    return {
                        readyState, hasTable, tableHasDataRows, bodyTextLength,
                        hasIframes, activelyLoading, hasLoadingIndicator, hasLoadingText, ready
                    };
                }
            });
            result = scriptResult || null;
        } catch (error) {
            if (!loggedTransientScriptGap) {
                loggedTransientScriptGap = true;
                console.info(
                    `[DSphere extension] page not scriptable yet for tab ${tabId}; ` +
                    `treating as transient startup state and retrying (${String(error?.message || error || 'executeScript_failed')})`
                );
            }
            result = null;
        }
        if (result?.ready) return true;
        if ((Date.now() - startedAt) > timeoutMs) return false;
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
};

/**
 * Poll a lightweight DOM fingerprint until two consecutive reads converge within
 * jitter thresholds, indicating that SPA rendering has settled.
 *
 * Returns `{ stable, fingerprint, elapsedMs }`.
 * `stable` is `false` only when the timeout is reached without convergence.
 */
export const waitForDomStable = async (tabId, timeoutMs = DEFAULT_DOM_STABLE_TIMEOUT_MS, shouldCancel = null) => {
    const effectiveTimeout = Math.max(800, Math.min(60_000, Math.floor(Number(timeoutMs) || DEFAULT_DOM_STABLE_TIMEOUT_MS)));
    const startedAt = Date.now();

    const pollFingerprint = async () => {
        const [{ result }] = await chrome.scripting.executeScript({
            target: { tabId },
            world: 'MAIN',
            func: () => {
                const elementCount = document.querySelectorAll('*').length;
                const bodyTextLength = String(document.body?.innerText || '').trim().length;
                const readyState = String(document.readyState || '').toLowerCase();
                return { elementCount, bodyTextLength, readyState };
            }
        });
        return result;
    };

    const settled = (a, b) => {
        if (!a || !b) return false;
        return Math.abs(a.elementCount - b.elementCount) <= DOM_STABLE_JITTER.elementCount
            && Math.abs(a.bodyTextLength - b.bodyTextLength) <= DOM_STABLE_JITTER.bodyTextLength;
    };

    const hasMeaningfulContent = (fp) =>
        fp && (fp.bodyTextLength >= DOM_STABLE_MIN_CONTENT.bodyTextLength
            || fp.elementCount >= DOM_STABLE_MIN_CONTENT.elementCount);

    let prev = null;
    try { prev = await pollFingerprint(); } catch { /* tab may not be scriptable yet */ }

    while (true) {
        throwIfCancelled(shouldCancel);
        await new Promise((resolve) => setTimeout(resolve, DOM_STABLE_POLL_INTERVAL_MS));
        const elapsed = Date.now() - startedAt;
        let current;
        try { current = await pollFingerprint(); } catch { current = null; }
        if (current && prev && settled(prev, current) && hasMeaningfulContent(current)) {
            return { stable: true, fingerprint: current, elapsedMs: elapsed };
        }
        if (elapsed >= effectiveTimeout) {
            return { stable: false, fingerprint: current || prev, elapsedMs: elapsed };
        }
        prev = current;
    }
};
