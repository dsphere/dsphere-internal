/**
 * httpErrors — map ApiClient HTTP errors to user-friendly CLI messages.
 *
 * The ApiClient throws an `Error` with `err.status` (HTTP status) and
 * `err.body` (parsed JSON body when available). Command handlers call
 * `formatHttpError(err, context)` to surface a consistent message to
 * stdout/stderr without leaking stack traces.
 *
 * SP2 rework M4: non-HTTP errors (timeout, DNS fail, socket reset,
 * connection refused) no longer fall through to the generic 500-style
 * branch. Timeouts (`err.code === 'timeout'`) and connectivity failures
 * (fetch TypeError without `.status`) produce operator-actionable hints
 * that distinguish "server unreachable" from "server returned 5xx".
 */

import { config } from '../../../config.js';

/**
 * Build a human-friendly one-line error message from an HTTP error.
 *
 * @param {Error & { status?: number, body?: any, code?: string, name?: string }} err
 * @param {{ resource?: string, resourceId?: string }} [context]
 * @returns {string}
 */
export function formatHttpError(err, context = {}) {
    const status = Number(err?.status || 0);
    const resource = context.resource || 'resource';
    const resourceId = context.resourceId ? ` ${context.resourceId}` : '';
    // SP2 rework M4: surface timeout and connectivity errors distinctly
    // before falling through to HTTP-status-based branches. These errors
    // have no `.status` because the fetch never completed.
    if (!status) {
        if (err?.name === 'AbortError' || err?.code === 'timeout') {
            return 'Request timed out. Server may be down or command still running in background.';
        }
        const rawMsg = String(err?.message || err?.cause?.message || '');
        const isConnectivity = err?.code === 'ECONNREFUSED'
            || err?.cause?.code === 'ECONNREFUSED'
            || /fetch failed|ENOTFOUND|ECONNRESET|ECONNREFUSED/i.test(rawMsg);
        if (isConnectivity) {
            const serverUrl = String(config?.serverUrl || 'configured URL');
            return `Cannot reach dsphere server at ${serverUrl}. Is the server running?`;
        }
    }
    if (status === 401 || status === 403) {
        return "Not logged in. Run 'dsphere signin' first.";
    }
    if (status === 404) {
        return `${resource[0].toUpperCase()}${resource.slice(1)} not found:${resourceId}`.trim();
    }
    if (status === 400) {
        const serverMsg = err?.body?.error ? ` (${err.body.error})` : '';
        return `Bad request${serverMsg}`;
    }
    if (status === 409) {
        const serverMsg = err?.body?.error || err?.message || 'conflict';
        return `Cannot proceed: ${serverMsg}`;
    }
    const msg = err?.body?.error || err?.message || String(err);
    return `Request failed${status ? ` (HTTP ${status})` : ''}: ${msg}`;
}
