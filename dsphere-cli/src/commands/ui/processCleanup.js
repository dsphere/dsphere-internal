/**
 * Shared graceful-shutdown guard for CLI commands.
 *
 * Intercepts SIGINT (Ctrl+C) and runs registered async cleanup functions
 * before exiting.  Double-SIGINT force-exits immediately.
 *
 * Usage:
 *   const guard = createShutdownGuard({ label: 'Navigator' });
 *   guard.register(() => ws.socket?.terminate());
 *   guard.register(() => stopCrawlHtmlSession({...}));
 *   try { … } finally { guard.dispose(); }
 */

export function createShutdownGuard({ label, silent } = {}) {
    const cleanups = [];
    let sigintReceived = false;

    const handler = async () => {
        if (sigintReceived) return process.exit(130);
        sigintReceived = true;
        if (!silent) {
            try {
                console.error('');
                console.error(`[info] ${label || 'Shutting down'}…`);
            } catch { /* ignore */ }
        }
        for (const fn of cleanups) {
            try { await fn(); } catch { /* best-effort */ }
        }
        process.exit(130);
    };

    process.on('SIGINT', handler);

    return {
        /** Register an async or sync cleanup function. */
        register(fn) { if (typeof fn === 'function') cleanups.push(fn); },
        /** Remove the SIGINT listener. Call in `finally`. */
        dispose() { process.removeListener('SIGINT', handler); }
    };
}
