/**
 * Per-target runtime policies for `JobExecutor.executeCommandChain`:
 * retry eligibility, failure classification, backoff, and argument mutation.
 *
 * @typedef {'transient'|'configuration'|'timeout'|'resource'|'unknown'} FailureClass
 *
 * @typedef {object} RuntimePolicy
 * @property {string} target
 * @property {number} maxRetries
 * @property {(entry: object, execution: object) => boolean} shouldRetry
 * @property {(entry: object) => object} prepareRetry
 * @property {(execution: object) => FailureClass} classifyFailure
 * @property {(attempt: number) => number} backoffMs
 * @property {(entry: object, execution: object) => object|null} checkpointHints
 */

const normalizeCommand = (name) => String(name || '').trim().toLowerCase();

const stderr = (execution) => String(execution?.stderr || '').toLowerCase();
const stdout = (execution) => String(execution?.stdout || '').toLowerCase();
const combined = (exec) => stderr(exec) + ' ' + stdout(exec);

const exponentialBackoff = (base, cap) => (attempt) =>
    Math.min(cap, base * 2 ** Math.max(0, attempt - 1));

/** No automatic retries (default for most commands). */
export const defaultNoRetryPolicy = {
    target: 'default',
    maxRetries: 0,
    shouldRetry() {
        return false;
    },
    prepareRetry(entry) {
        return entry;
    },
    classifyFailure() {
        return 'unknown';
    },
    backoffMs() {
        return 0;
    },
    checkpointHints() {
        return null;
    }
};

// ── Browser policy ──────────────────────────────────────────────────────────

const BROWSER_TIMEOUT_PATTERNS = [
    'timeout',
    'navigation timeout',
    'waiting for selector',
    'exceeded'
];

const BROWSER_TRANSIENT_PATTERNS = [
    'browser closed unexpectedly',
    'target closed',
    'session closed'
];

const browserClassifyFailure = (execution) => {
    const text = combined(execution);
    if (BROWSER_TIMEOUT_PATTERNS.some((p) => text.includes(p))) return 'timeout';
    if (text.includes('enospc') || text.includes('out of memory') || text.includes('enomem')) return 'resource';
    if (BROWSER_TRANSIENT_PATTERNS.some((p) => text.includes(p))) return 'transient';
    if (text.includes('econnrefused') || text.includes('econnreset') || text.includes('enotfound')) return 'transient';
    return 'unknown';
};

export const browserRetryPolicy = {
    target: 'browser',
    maxRetries: 1,
    shouldRetry(entry, execution) {
        const cls = browserClassifyFailure(execution);
        return cls === 'transient';
    },
    prepareRetry(entry) {
        return entry;
    },
    classifyFailure: browserClassifyFailure,
    backoffMs: exponentialBackoff(1000, 5000),
    checkpointHints(entry, execution) {
        return { failureClass: browserClassifyFailure(execution), retryable: true };
    }
};

// ── Computer policy ─────────────────────────────────────────────────────────

const COMPUTER_TRANSIENT_PATTERNS = [
    'window not found',
    'focus failed',
    'screenshot failed',
    'pyautogui',
    'screen not available'
];

const computerClassifyFailure = (execution) => {
    const text = combined(execution);
    if (text.includes('timeout') || text.includes('exceeded')) return 'timeout';
    if (COMPUTER_TRANSIENT_PATTERNS.some((p) => text.includes(p))) return 'transient';
    if (text.includes('permission') || text.includes('access denied')) return 'configuration';
    if (text.includes('out of memory') || text.includes('enomem')) return 'resource';
    return 'unknown';
};

export const computerRetryPolicy = {
    target: 'computer',
    maxRetries: 2,
    shouldRetry(entry, execution) {
        const cls = computerClassifyFailure(execution);
        return cls === 'transient' || cls === 'timeout';
    },
    prepareRetry(entry) {
        return entry;
    },
    classifyFailure: computerClassifyFailure,
    backoffMs: exponentialBackoff(2000, 8000),
    checkpointHints(entry, execution) {
        return { failureClass: computerClassifyFailure(execution), retryable: true };
    }
};

// ── Terminal policy ─────────────────────────────────────────────────────────

const TERMINAL_TRANSIENT_PATTERNS = [
    'ebusy',
    'resource busy',
    'eperm',
    'spawn enoent'
];

const terminalClassifyFailure = (execution) => {
    const text = combined(execution);
    if (text.includes('timeout') || text.includes('exceeded')) return 'timeout';
    if (TERMINAL_TRANSIENT_PATTERNS.some((p) => text.includes(p))) return 'transient';
    if (text.includes('command not found') || text.includes('enoent')) return 'configuration';
    return 'unknown';
};

export const terminalRetryPolicy = {
    target: 'terminal',
    maxRetries: 1,
    shouldRetry(entry, execution) {
        return terminalClassifyFailure(execution) === 'transient';
    },
    prepareRetry(entry) {
        return entry;
    },
    classifyFailure: terminalClassifyFailure,
    backoffMs: exponentialBackoff(1000, 4000),
    checkpointHints(entry, execution) {
        return { failureClass: terminalClassifyFailure(execution), retryable: false };
    }
};

/**
 * @param {string} commandName
 * @returns {RuntimePolicy}
 */
export const resolveRuntimePolicy = (commandName) => {
    const cmd = normalizeCommand(commandName);
    if (cmd === 'browser' || cmd === 'browser-extension') return browserRetryPolicy;
    if (cmd === 'computer') return computerRetryPolicy;
    if (cmd === 'terminal') return terminalRetryPolicy;
    return defaultNoRetryPolicy;
};
