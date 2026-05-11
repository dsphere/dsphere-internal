import { config } from '../../config.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const clip = (raw, max = 120) => {
    const value = String(raw || '').trim();
    if (!value) return '';
    return value.length > max ? `${value.slice(0, max)}...` : value;
};

const extractNetworkSummary = (actionResult = {}) => {
    const summary = actionResult?.networkSummary;
    return summary && typeof summary === 'object' ? summary : null;
};

const getNetworkMetrics = (networkSummary) => {
    if (!networkSummary || typeof networkSummary !== 'object') return null;
    const metrics = networkSummary.metrics && typeof networkSummary.metrics === 'object'
        ? networkSummary.metrics
        : {};
    return {
        total: Number(metrics.total) || 0,
        successCount: Number(metrics.successCount) || 0,
        errorCount: Number(metrics.errorCount) || 0,
        mutatingCount: Number(metrics.mutatingCount) || 0,
        highSignalCount: Number(metrics.highSignalCount) || 0
    };
};

const buildNetworkObservation = (networkSummary, fallback = '') => {
    const events = Array.isArray(networkSummary?.events) ? networkSummary.events : [];
    if (events.length < 1) return fallback || 'No network events captured';
    const top = events[events.length - 1];
    const method = String(top?.method || '').toUpperCase() || 'REQ';
    const pattern = clip(top?.urlPattern || '', 100) || 'unknown_url';
    const status = String(top?.statusClass || '').trim() || 'unknown';
    const contentType = String(top?.contentType || '').trim();
    return `${method} ${pattern} (${status}${contentType ? `, ${contentType}` : ''})`;
};

const resolveNetworkDeterministicResult = (bridgeAction = {}, networkSummary = null) => {
    if (!config.navigatorNetworkVerificationEnabled) return null;
    if (!networkSummary || typeof networkSummary !== 'object') return null;

    const actionType = String(bridgeAction?.type || '').trim().toLowerCase();
    const metrics = getNetworkMetrics(networkSummary);
    if (!metrics) return null;

    const fingerprintMatches = networkSummary?.fingerprintMatches && typeof networkSummary.fingerprintMatches === 'object'
        ? networkSummary.fingerprintMatches
        : null;
    if (fingerprintMatches && Number(fingerprintMatches.required || 0) > 0) {
        if (fingerprintMatches.allMatched) {
            const obs = buildNetworkObservation(networkSummary, 'Expected API fingerprints matched');
            return { verified: true, observation: obs, skipReason: 'network_fingerprint_match' };
        }
        const misses = Array.isArray(fingerprintMatches.misses) ? fingerprintMatches.misses : [];
        const firstMiss = misses[0] || null;
        const missInfo = firstMiss
            ? `missing ${firstMiss.method || 'ANY'} ${firstMiss.urlPattern || ''}`.trim()
            : 'missing expected API fingerprint';
        return {
            verified: false,
            observation: missInfo,
            failureReason: 'network_fingerprint_miss',
            skipReason: 'network_fingerprint_miss'
        };
    }

    const method = String(bridgeAction?.method || '').trim().toUpperCase();
    const isMutatingHint = MUTATING_METHODS.has(method);
    const canUseNetworkHeuristic = actionType === 'click'
        || actionType === 'type'
        || actionType === 'press'
        || actionType === 'goto'
        || actionType === 'navigate';
    if (!canUseNetworkHeuristic) return null;

    if (metrics.highSignalCount > 0 || (metrics.successCount > 0 && (metrics.mutatingCount > 0 || isMutatingHint))) {
        return {
            verified: true,
            observation: buildNetworkObservation(networkSummary, 'Relevant API request succeeded'),
            skipReason: 'network_high_signal'
        };
    }

    if (metrics.total > 0 && metrics.successCount === 0 && metrics.errorCount > 0) {
        return {
            verified: false,
            observation: buildNetworkObservation(networkSummary, 'Captured API requests failed'),
            failureReason: 'network_requests_failed',
            skipReason: 'network_only_errors'
        };
    }

    return null;
};

/**
 * Determine whether a full vision-based verify can be skipped for this action.
 * Returns a synthetic verify result when the action outcome is deterministic,
 * or `null` when full vision verify is required.
 */
export const tryDeterministicVerify = (bridgeAction, beforeState, afterState, actionResult = {}) => {
    if (!config.navigatorTieredVerifyEnabled) return null;
    const type = String(bridgeAction?.type || '').trim().toLowerCase();
    const beforeUrl = String(beforeState?.url || '').trim();
    const afterUrl = String(afterState?.url || '').trim();
    const actionOk = actionResult?.ok === true;
    const actionFailed = actionResult?.ok === false;
    const actionObservation = String(actionResult?.observation || '').trim();
    const actionError = String(actionResult?.error || '').trim();
    const actionDiagnostics = actionResult?.diagnostics && typeof actionResult.diagnostics === 'object'
        ? actionResult.diagnostics
        : {};
    if (actionFailed && (type === 'click' || type === 'type' || type === 'press')) {
        const detailBits = [
            actionDiagnostics.resolution ? `resolution=${actionDiagnostics.resolution}` : '',
            actionDiagnostics.resolvedCandidateId ? `candidateId=${actionDiagnostics.resolvedCandidateId}` : '',
            actionDiagnostics.targetLabel ? `target="${String(actionDiagnostics.targetLabel).slice(0, 80)}"` : ''
        ].filter(Boolean);
        return {
            verified: false,
            observation: actionObservation || [actionError, detailBits.join(' ')].filter(Boolean).join(' '),
            failureReason: actionError || 'action_executor_failed',
            skipReason: 'action_executor_failed'
        };
    }
    if (actionFailed) return null;

    if (type === 'goto' || type === 'navigate') {
        const beforeHtml = String(beforeState?.html || beforeState?.navHtml || '');
        const afterHtml = String(afterState?.html || afterState?.navHtml || '');
        if (afterUrl && afterUrl !== beforeUrl) {
            return { verified: true, observation: `URL changed: ${beforeUrl} → ${afterUrl}`, skipReason: 'url_changed' };
        }
        const networkResult = resolveNetworkDeterministicResult(bridgeAction, extractNetworkSummary(actionResult));
        if (networkResult) return networkResult;
        if (actionOk && actionObservation) {
            return { verified: true, observation: actionObservation, skipReason: 'goto_action_ok' };
        }
        if (actionOk && beforeHtml && afterHtml && beforeHtml !== afterHtml) {
            return { verified: true, observation: 'Page content changed after goto', skipReason: 'reload_success' };
        }
        return null;
    }
    if (type === 'scroll') {
        if (actionOk || !Object.prototype.hasOwnProperty.call(actionResult || {}, 'ok')) {
            return {
                verified: true,
                observation: actionObservation || 'Scroll action completed (implicit success)',
                skipReason: actionOk ? 'scroll_bridge_ok' : 'scroll_implicit'
            };
        }
        return null;
    }
    if (type === 'wait') {
        return { verified: true, observation: 'Wait action completed', skipReason: 'wait_implicit' };
    }
    if (type === 'type') {
        if (afterUrl !== beforeUrl) {
            return { verified: true, observation: `Type action triggered navigation: ${afterUrl}`, skipReason: 'type_navigated' };
        }
        const afterHtml = String(afterState?.html || afterState?.navHtml || '');
        const text = String(bridgeAction.text || '').trim();
        if (text && afterHtml && afterHtml.includes(text.slice(0, 30))) {
            return { verified: true, observation: `Typed text "${text.slice(0, 50)}" found in page`, skipReason: 'type_text_found' };
        }
        const networkResult = resolveNetworkDeterministicResult(bridgeAction, extractNetworkSummary(actionResult));
        if (networkResult) return networkResult;
        if (actionOk && actionObservation) {
            return { verified: true, observation: actionObservation, skipReason: 'type_bridge_ok' };
        }
    }

    if (type === 'click') {
        if (afterUrl && afterUrl !== beforeUrl && afterState?.html) {
            return { verified: true, observation: `Click navigated: ${beforeUrl} → ${afterUrl}`, skipReason: 'click_navigated' };
        }
        if (afterState?.title && afterState.title !== beforeState?.title && afterState?.html) {
            return { verified: true, observation: `Click changed page title: "${afterState.title}"`, skipReason: 'click_title_changed' };
        }
        const afterHtml = String(afterState?.html || afterState?.navHtml || '');
        const beforeHtmlStr = String(beforeState?.html || beforeState?.navHtml || '');
        if (afterHtml && beforeHtmlStr) {
            const toggleRe = /aria-checked="(true|false)"|aria-expanded="(true|false)"|aria-selected="(true|false)"/g;
            const beforeToggles = [...beforeHtmlStr.matchAll(toggleRe)].map((m) => m[0]);
            const afterToggles = [...afterHtml.matchAll(toggleRe)].map((m) => m[0]);
            if (beforeToggles.length > 0 && afterToggles.length > 0) {
                const beforeStr = beforeToggles.sort().join('|');
                const afterStr = afterToggles.sort().join('|');
                if (beforeStr !== afterStr) {
                    return { verified: true, observation: 'Click toggled aria attribute', skipReason: 'click_toggle' };
                }
            }
            const toastRe = /role="alert"|class="[^"]*\b(?:toast|notification|snackbar|alert-success|alert-error|alert-info)\b[^"]*"|data-testid="[^"]*toast[^"]*"/i;
            const beforeHasToast = toastRe.test(beforeHtmlStr);
            const afterHasToast = toastRe.test(afterHtml);
            if (!beforeHasToast && afterHasToast) {
                return { verified: true, observation: 'Click triggered toast/notification', skipReason: 'click_submit_toast' };
            }
            if (afterHtml.length !== beforeHtmlStr.length && Math.abs(afterHtml.length - beforeHtmlStr.length) > 50) {
                return { verified: true, observation: 'Click produced significant DOM change', skipReason: 'click_dom_changed' };
            }
        }
        const networkResult = resolveNetworkDeterministicResult(bridgeAction, extractNetworkSummary(actionResult));
        if (networkResult) return networkResult;
        if (actionOk && actionObservation) {
            return { verified: true, observation: actionObservation, skipReason: 'click_bridge_ok' };
        }
    }

    if (type === 'press') {
        if (afterUrl && afterUrl !== beforeUrl && afterState?.html) {
            return { verified: true, observation: `Press navigated: ${beforeUrl} → ${afterUrl}`, skipReason: 'press_navigated' };
        }
        const networkResult = resolveNetworkDeterministicResult(bridgeAction, extractNetworkSummary(actionResult));
        if (networkResult) return networkResult;
        if (actionOk && actionObservation) {
            return { verified: true, observation: actionObservation, skipReason: 'press_bridge_ok' };
        }
    }

    return null;
};

