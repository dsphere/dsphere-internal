/**
 * CLI-side wrappers for the browser-navigator Plan and Verify WebSocket calls.
 *
 * - Plan route:  runner.cli.navigator.plan   (high-reasoning: decides next action)
 * - Verify route: runner.cli.navigator.verify (vision: confirms page changed as expected)
 */
import { config } from '../../config.js';

const PLAN_WS_TIMEOUT_MS = 180_000;
const VERIFY_WS_TIMEOUT_MS = 60_000;

const safeStr = (v) => String(v || '').trim();

const RECENT_HISTORY_FULL = 5;

/**
 * Quick complexity estimation for model routing hints.
 * Returns { score, label } so the server can use CLI-side context for routing.
 */
const estimateStepComplexity = (pageContext, history) => {
    let score = 0;
    const domLen = (pageContext?.domHtml || '').length;
    if (domLen > 200_000) score += 20;
    else if (domLen > 50_000) score += 10;
    else score += 5;

    const formCount = ((pageContext?.domHtml || '').match(/<form[\s>]/gi) || []).length;
    const inputCount = ((pageContext?.domHtml || '').match(/<input[\s>]/gi) || []).length;
    if (formCount >= 2 || inputCount >= 5) score += 15;
    else if (formCount >= 1 || inputCount >= 2) score += 8;

    const histLen = Array.isArray(history) ? history.length : 0;
    if (histLen > 10) score += 10;
    else if (histLen > 5) score += 5;

    const label = score < 30 ? 'simple' : score < 60 ? 'moderate' : 'complex';
    return { score, label };
};

const summarizeHistory = (history) => {
    if (!Array.isArray(history) || history.length <= RECENT_HISTORY_FULL) return history;
    const olderEntries = history.slice(0, -RECENT_HISTORY_FULL).map((h, i) => ({
        step: i,
        actionType: h?.action?.type || h?.actionType || 'unknown',
        targetSummary: String(h?.action?.selector || h?.action?.url || '').slice(0, 80),
        outcome: h?.verified ? 'ok' : (h?.observation || 'unknown'),
        urlAfter: h?.url || h?.resultUrl || ''
    }));
    return [...olderEntries, ...history.slice(-RECENT_HISTORY_FULL)];
};

/**
 * Call the navigator plan step — the "Thinker".
 *
 * @param {import('../../wsClient.js').WsClient} ws
 * @param {{
 *   target: string,
 *   targetPattern?: string,
 *   pageContext: { url: string, title: string, domHtml?: string, compiledMarkdown?: string },
 *   history: object[],
 *   imageInput?: { dataBase64: string, mimeType: string, width: number, height: number },
 *   useVision?: boolean,
 *   userId?: number|string
 * }} payload
 * @returns {Promise<{ arrived: boolean, confidence: number, nextAction?: object, expectedOutcome?: string, reason: string, aiWorker?: object }>}
 */
export const requestNavigatorPlan = async (ws, payload) => {
    const startedAt = Date.now();
    const result = await ws.request('runner.cli.navigator.plan', payload, PLAN_WS_TIMEOUT_MS);
    const response = result && typeof result === 'object' ? result : {};
    response.llmLatencyMs = response.llmLatencyMs ?? (Date.now() - startedAt);
    return response;
};

/**
 * Call the navigator verify step — the "Eyes".
 *
 * @param {import('../../wsClient.js').WsClient} ws
 * @param {{
 *   action: object,
 *   expectedOutcome: string,
 *   beforeScreenshot?: { dataBase64: string, mimeType: string, width: number, height: number },
 *   afterScreenshot?: { dataBase64: string, mimeType: string, width: number, height: number },
 *   afterPageContext?: { url: string, title: string },
 *   networkSummary?: object,
 *   userId?: number|string
 * }} payload
 * @returns {Promise<{ verified: boolean, observation: string, failureReason?: string, aiWorker?: object }>}
 */
export const requestNavigatorVerify = async (ws, payload, options = {}) => {
    const requestedTimeoutMs = Number(options?.timeoutMs);
    const timeoutMs = Number.isFinite(requestedTimeoutMs) && requestedTimeoutMs > 0
        ? Math.max(10_000, Math.floor(requestedTimeoutMs))
        : VERIFY_WS_TIMEOUT_MS;
    const startedAt = Date.now();
    const result = await ws.request('runner.cli.navigator.verify', payload, timeoutMs);
    const response = result && typeof result === 'object' ? result : {};
    response.llmLatencyMs = response.llmLatencyMs ?? (Date.now() - startedAt);
    return response;
};

/**
 * Build the plan-step payload from the current navigation state.
 */
export const buildPlanPayload = ({
    target,
    targetPattern,
    pageContext,
    history,
    screenshot,
    userId
}) => {
    const summarizedHistory = summarizeHistory(Array.isArray(history) ? history : []);
    const payload = {
        target: safeStr(target),
        targetPattern: safeStr(targetPattern),
        pageContext: pageContext && typeof pageContext === 'object' ? pageContext : {},
        history: summarizedHistory,
        userId: userId ?? null,
        ...(config.navigatorModelRoutingEnabled ? {
            modelRouting: true,
            complexityHint: estimateStepComplexity(pageContext, summarizedHistory)
        } : {})
    };
    if (screenshot?.dataBase64) {
        payload.imageInput = screenshot;
        payload.useVision = true;
    }
    return payload;
};

/**
 * Build the verify-step payload from before/after state.
 */
export const buildVerifyPayload = ({
    action,
    expectedOutcome,
    beforeScreenshot,
    afterScreenshot,
    afterPageContext,
    networkSummary,
    userId,
    cacheInvalidation
}) => ({
    action: action && typeof action === 'object' ? action : {},
    expectedOutcome: safeStr(expectedOutcome),
    beforeScreenshot: beforeScreenshot?.dataBase64 ? beforeScreenshot : undefined,
    afterScreenshot: afterScreenshot?.dataBase64 ? afterScreenshot : undefined,
    afterPageContext: afterPageContext && typeof afterPageContext === 'object' ? afterPageContext : {},
    networkSummary: networkSummary && typeof networkSummary === 'object' ? networkSummary : undefined,
    userId: userId ?? null,
    ...(cacheInvalidation ? { cacheInvalidation } : {})
});

// ── Combined plan + verify ───────────────────────────────────

const PLAN_AND_VERIFY_WS_TIMEOUT_MS = 180_000;

/**
 * Call the combined plan+verify step — single LLM round-trip.
 * Verifies the previous action's outcome and plans the next action in one call.
 */
export const requestNavigatorPlanAndVerify = async (ws, payload) => {
    const startedAt = Date.now();
    const result = await ws.request('runner.cli.navigator.planAndVerify', payload, PLAN_AND_VERIFY_WS_TIMEOUT_MS);
    const response = result && typeof result === 'object' ? result : {};
    response.llmLatencyMs = response.llmLatencyMs ?? (Date.now() - startedAt);
    return response;
};

/**
 * Build payload for the combined plan+verify call.
 * Includes both the current page context (for planning) and the previous action context (for verification).
 */
export const buildPlanAndVerifyPayload = ({
    target,
    targetPattern,
    pageContext,
    history,
    screenshot,
    userId,
    previousAction,
    previousExpectedOutcome,
    beforeScreenshot
}) => {
    const payload = {
        target: safeStr(target),
        targetPattern: safeStr(targetPattern),
        pageContext: pageContext && typeof pageContext === 'object' ? pageContext : {},
        history: summarizeHistory(Array.isArray(history) ? history : []),
        userId: userId ?? null
    };
    if (screenshot?.dataBase64) {
        payload.imageInput = screenshot;
        payload.useVision = true;
    }
    if (previousAction && typeof previousAction === 'object') {
        payload.previousAction = previousAction;
        payload.previousExpectedOutcome = safeStr(previousExpectedOutcome);
    }
    if (beforeScreenshot?.dataBase64) {
        payload.beforeScreenshot = beforeScreenshot;
    }
    return payload;
};

// ── Streaming plan request ───────────────────────────────────

const STREAMING_PLAN_WS_TIMEOUT_MS = 180_000;

/**
 * Request a streaming plan step. Returns a promise that resolves to the full
 * plan response, but calls `onEarlyAction(nextAction)` as soon as `nextAction`
 * is extracted from the stream (before the rest of the response arrives).
 */
export const requestNavigatorPlanStreaming = async (ws, payload, { onEarlyAction } = {}) => {
    if (!config.navigatorStreamingPlanEnabled || !ws || typeof ws.requestStreaming !== 'function') {
        const response = await requestNavigatorPlan(ws, payload);
        if (onEarlyAction && response?.nextAction) onEarlyAction(response.nextAction);
        return response;
    }

    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('streaming plan timeout')), STREAMING_PLAN_WS_TIMEOUT_MS);

        ws.requestStreaming('runner.cli.navigator.plan.stream', payload, {
            timeoutMs: STREAMING_PLAN_WS_TIMEOUT_MS,
            onEvent: (event) => {
                if (event?.type === 'nextAction' && onEarlyAction && event.data?.type) {
                    onEarlyAction(event.data);
                }
            },
            onComplete: (data) => {
                clearTimeout(timer);
                resolve(data);
            },
            onError: (err) => {
                clearTimeout(timer);
                reject(err instanceof Error ? err : new Error(String(err)));
            }
        });
    });
};
