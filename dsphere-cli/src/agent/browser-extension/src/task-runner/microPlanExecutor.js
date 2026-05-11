/**
 * Micro-Plan Executor — executes a sequence of actions within the browser extension
 * without round-tripping through the server for each action.
 * Includes inter-action settle waits, error short-circuit, and cooperative cancellation.
 */

const INTER_ACTION_SETTLE_MS = 300;

const sleepCancellable = (ms, shouldCancel) => new Promise((resolve, reject) => {
    if (typeof shouldCancel === 'function' && shouldCancel()) {
        const err = new Error('Task cancelled by user');
        err.code = 'user_cancelled';
        return reject(err);
    }
    let remaining = Math.max(0, ms);
    const tick = () => {
        if (typeof shouldCancel === 'function' && shouldCancel()) {
            const err = new Error('Task cancelled by user');
            err.code = 'user_cancelled';
            return reject(err);
        }
        if (remaining <= 0) return resolve();
        const step = Math.min(remaining, 100);
        remaining -= step;
        setTimeout(tick, step);
    };
    setTimeout(tick, Math.min(remaining, 100));
    remaining -= Math.min(remaining, 100);
});

const throwIfCancelled = (shouldCancel) => {
    if (typeof shouldCancel !== 'function') return;
    if (!shouldCancel()) return;
    const err = new Error('Task cancelled by user');
    err.code = 'user_cancelled';
    throw err;
};

const executeMicroPlan = async ({ actions, tabId, executePlannedAction, stopOnError = true, shouldCancel = null }) => {
    if (!Array.isArray(actions) || !actions.length) {
        return { results: [], finalScreenshot: null, finalUrl: '', finalTitle: '', aborted: false };
    }

    const results = [];
    let aborted = false;
    for (let i = 0; i < actions.length; i++) {
        throwIfCancelled(shouldCancel);
        const action = actions[i];
        try {
            const result = await executePlannedAction({ tabId, action, context: shouldCancel ? { shouldCancel } : null });
            results.push({ success: true, result, index: i });
        } catch (err) {
            results.push({ success: false, error: String(err?.message || err), index: i });
            if (err?.code === 'user_cancelled' || stopOnError) {
                aborted = true;
                break;
            }
        }
        if (i < actions.length - 1) {
            await sleepCancellable(INTER_ACTION_SETTLE_MS, shouldCancel);
        }
    }

    let finalScreenshot = null;
    try {
        const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: 'png' });
        finalScreenshot = dataUrl;
    } catch { /* best-effort */ }

    let finalUrl = '';
    let finalTitle = '';
    try {
        const tab = await chrome.tabs.get(tabId);
        finalUrl = tab?.url || '';
        finalTitle = tab?.title || '';
    } catch { /* best-effort */ }

    return { results, finalScreenshot, finalUrl, finalTitle, aborted };
};

export default executeMicroPlan;
