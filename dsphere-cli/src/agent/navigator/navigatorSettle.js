import { config } from '../../config.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));

const ADAPTIVE_SETTLE_POLL_MS = 200;
const ADAPTIVE_SETTLE_STABLE_CHECKS = 2;
const ADAPTIVE_SETTLE_MAX_MS = 5000;
const ADAPTIVE_SETTLE_MIN_MS = 400;

/**
 * Poll-based adaptive page settle using lightweight `probe-stability` bridge action.
 * Two consecutive identical fingerprints with `ready !== false` are treated as "stable".
 * Falls back to fixed `sleep(fallbackMs)` when the bridge client is unavailable or the
 * flag is off. Probe failures are treated as "page still loading".
 */
export const awaitPageStable = async (bridgeClient, { maxMs = ADAPTIVE_SETTLE_MAX_MS, fallbackMs = 2500 } = {}) => {
    if (!config.navigatorAdaptiveSettleEnabled || !bridgeClient) {
        return sleep(fallbackMs);
    }

    const deadline = Date.now() + Math.max(ADAPTIVE_SETTLE_MIN_MS, maxMs);
    let previousFingerprint = '';
    let stableCount = 0;
    let consecutiveProbeFailures = 0;
    const MAX_PROBE_FAILURES = 3;

    await sleep(ADAPTIVE_SETTLE_MIN_MS);

    while (Date.now() < deadline) {
        let fingerprint = '';
        let ready = false;
        try {
            const result = await bridgeClient.executeAction(
                { type: 'probe-stability' },
                { tabUrl: null, timeoutMs: 5_000 }
            );
            const ar = result?.actionResult || {};
            fingerprint = ar.fingerprint || '';
            ready = ar.ready === true && (ar.pendingRequests || 0) === 0;
            consecutiveProbeFailures = 0;
        } catch {
            consecutiveProbeFailures++;
            if (consecutiveProbeFailures >= MAX_PROBE_FAILURES) {
                return sleep(Math.max(0, fallbackMs - (Date.now() - (deadline - maxMs))));
            }
            await sleep(ADAPTIVE_SETTLE_POLL_MS);
            continue;
        }

        if (fingerprint && fingerprint === previousFingerprint) {
            stableCount++;
            if (stableCount >= ADAPTIVE_SETTLE_STABLE_CHECKS && ready !== false) return;
        } else {
            stableCount = 0;
        }
        previousFingerprint = fingerprint;
        await sleep(ADAPTIVE_SETTLE_POLL_MS);
    }
};

/**
 * Settle after a browser action. Uses adaptive polling when enabled, fixed sleep otherwise.
 */
export const settleAfterAction = (bridgeClient, fixedMs = 2500) =>
    awaitPageStable(bridgeClient, { maxMs: ADAPTIVE_SETTLE_MAX_MS, fallbackMs: fixedMs });

