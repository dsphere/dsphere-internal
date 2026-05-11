/**
 * Cooperative cancellation for long-running bridge tasks.
 * Callers pass `context.shouldCancel` from the background worker; this throws `user_cancelled` with optional partial payload for `fail` reporting.
 *
 * @param {{ shouldCancel?: () => boolean }} [context]
 * @param {{ partialBridgeResult?: Record<string, unknown> } | null} [extras]
 */
export const throwIfTaskCancelled = (context = {}, extras = null) => {
    if (typeof context?.shouldCancel !== 'function') return;
    if (!context.shouldCancel()) return;
    const err = new Error('Task cancelled by user');
    err.code = 'user_cancelled';
    const partial =
        extras && typeof extras === 'object' && extras.partialBridgeResult && typeof extras.partialBridgeResult === 'object'
            ? extras.partialBridgeResult
            : null;
    if (partial) {
        err.partialBridgeResult = partial;
    }
    throw err;
};
