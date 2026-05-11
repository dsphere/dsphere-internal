/**
 * Claude Stream Executor — Web mode (Task 4 / dsphere V1).
 *
 * INTERFACE-ONLY scaffolding (Task 4 SP1). Function bodies are placeholders;
 * SP2/SP3 ship the real implementation.
 *
 * Purpose
 * -------
 * Spawn `claude -p --output-format stream-json` inside a workspace prepared
 * by `workspacePreparer.prepare()`, line-parse stdout via `stdoutParser`, and
 * invoke caller-supplied callbacks for each parsed message + the final exit.
 * Resolves with an `ExecutionResult` summarizing what the agent reported
 * (session_id, final result text, token usage, cost).
 *
 * Wired into `orchestratorRuntime.js` Stage 2 in SP3 (Web interaction mode).
 *
 * Contracts satisfied
 * -------------------
 * - superpowers plan Task 4 Step 2 (lines 1359-1449 of the orchestrator plan)
 * - mission/docs/03-implementation-plan.md Task 4 范围 #1
 * - DR-01 spike findings (mission/docs/03-implementation-plan.md L139-142):
 *     1. **stdin redirection**: `--input-format stream-json` requires stdin;
 *        spawn options must explicitly pipe stdin and the executor must
 *        either keep it open until exit OR close it deterministically (the
 *        plan default is `< /dev/null` semantics — `child.stdin.end()` right
 *        after spawn). Exposed as a discrete spawn option in SP2 so SP3 /
 *        future "stream prompt over stdin" use cases can override.
 *     2. **auth path verification**: env carries both `ANTHROPIC_API_KEY`
 *        (preferred for headless spawn) and any inherited OAuth state.
 *        `buildAgentEnv` MUST throw a readable error if neither
 *        `config.claudeApiKey` nor inherited OAuth is usable. Per spike,
 *        OAuth in a no-TTY child is unreliable, so `claudeApiKey` is the
 *        documented happy path.
 *     3. **session TTL recovery**: the `--resume <session_id>` arg is
 *        threaded via `job.specJson.resume_session_id`. SP2/SP3 should
 *        surface a typed error on "session expired" so a future caller can
 *        retry without `--resume` cleanly. Flagged for reviewer.
 * - ARCH-22 / TC-TENANT-04: this module does NOT write to the backend
 *   directly; it only emits parsed messages via `callbacks.onMessage(parsed)`.
 *   The caller (orchestratorRuntime / SP3) is the one that calls
 *   `api.appendOrchestratorMessage`, and `apiClient` carries tenant context
 *   via the `X-Tenant-Slug` header (see apiClient.js#_orchestratorHttp).
 *   The `job` object is forwarded so a future "tenantId in env" requirement
 *   has a place to land without a signature change.
 *
 * Non-goals
 * ---------
 * - Does NOT call any `api.*` method itself.
 * - Does NOT handle `interactionMode === 'terminal'` (see
 *   `claudeInteractiveLauncher.js`).
 * - Does NOT decide whether the run "succeeded" vs "failed" — it returns
 *   the raw exit code; orchestratorRuntime maps to run status.
 *
 * Config sourcing
 * ---------------
 * The `config` parameter is supplied by the caller (orchestratorRuntime /
 * Task 4 SP3 / Task 7), NOT loaded from `dsphere-cli/src/config.js`.
 * Master's config.js does NOT export `claudeApiKey` / `claudeBaseUrl` /
 * `claudeModel` / `claudeCustomEnv` until Task 8 lands. Do NOT
 * `import { config } from '../config.js'` in this file. Caller passes
 * `config` explicitly.
 */

import { spawn } from 'child_process';
import readline from 'readline';
import { parseStreamJsonLine } from './stdoutParser.js';

/**
 * @typedef {object} ExecutionCallbacks
 * @property {(msg: import('./stdoutParser.js').ParsedMessage) => (void | Promise<void>)} [onMessage]
 *   Invoked for every non-null `ParsedMessage` produced by stdoutParser.
 *   May be sync or async; SP2 implementer should `await` it inside the
 *   readline `line` handler so backpressure on the API write propagates to
 *   the agent (otherwise a fast-talking agent can outrun the HTTP append).
 *   FLAGGED FOR REVIEWER: the plan reference impl does NOT await onMessage
 *   (it just calls it). Awaiting is the safer default but changes timing.
 *   If onMessage stalls (e.g., slow HTTP append), readline pauses and stdout
 *   buffer fills, eventually blocking the child claude process on stdout
 *   writes. This is intentional backpressure (NOT a bug); ensures no
 *   message loss.
 * @property {(exitCode: number | null) => (void | Promise<void>)} [onExit]
 *   Invoked exactly once when the child process exits. `null` indicates the
 *   process was killed by signal with no exit code (rare).
 */

/**
 * @typedef {object} ExecutionResult
 * @property {number | null} exitCode
 *   Process exit code as reported by Node's `child.on('exit')`.
 * @property {string | null} sessionId
 *   Latest session_id observed in the stream (latched from `system` and
 *   `result` lines). Used for `--resume` on follow-up rounds.
 * @property {string | null} result
 *   Final answer text from the `result`-typed line, if present.
 * @property {object | null} usage
 *   `{ input_tokens, output_tokens, ... }` from the `result` line.
 * @property {number | null} cost
 *   USD cost from the `result` line; may be `0` or `null`.
 * @property {boolean} [resultIsError]
 *   `true` when the final `result` line carried `is_error` or a non-success
 *   `subtype`. Claude exits 0 even on soft failures (invalid --resume, API
 *   errors, rate limits); the runtime reads this flag to decide run=failed.
 * @property {string | null} [resultErrorText]
 *   The error body from the failing `result` line (e.g. "No conversation
 *   found with session ID: …"). Used for user-visible diagnostics.
 */

/**
 * @typedef {object} OrchestratorJob
 * @property {string} taskId
 * @property {string} runId
 * @property {string} taskType
 * @property {string} title
 * @property {object} [specJson]
 *   May contain `initial_prompt`, `user_requirement`, `goal`, and
 *   `resume_session_id` (for `--resume` continuations).
 * @property {'web'|'terminal'} [interactionMode]
 * @property {string|null} [tenantId]
 *   Reserved (ARCH-22). Today the lease response does not include tenantId
 *   (see Task 3's runtime stub note). SP2/SP3 consume `job` opaquely so a
 *   future addition does not break the signature.
 */

/**
 * @typedef {object} ExecutorConfig
 * @property {string} claudeApiKey
 *   Required (DR-01 finding 2): explicit API key for headless spawn.
 * @property {string} [claudeBaseUrl]
 * @property {string} [claudeModel]
 * @property {Record<string, string>} [claudeCustomEnv]
 *   Caller-supplied env additions; `buildAgentEnv` applies a blocklist
 *   (PATH/HOME/USER/SHELL/ANTHROPIC_API_KEY/ANTHROPIC_BASE_URL).
 * @property {object} [logger]
 *   Optional `{ info, warn, error }` shim; defaults to console.* in SP2.
 * @property {number} [maxWallclockMs]
 *   Reserved for future kill-switch (Task 4 V1 has no wallclock guard;
 *   tracked as FU-T4-WALLCLOCK; if set, executor SHOULD SIGTERM child after
 *   timeout — SP2 leaves unimplemented).
 */

/**
 * Spawn `claude` in Web mode (`-p` + stream-json), parse stdout, and resolve
 * with an `ExecutionResult` once the child exits.
 *
 * SP2 will ship the implementation. SP3 will wire it into orchestratorRuntime.
 *
 * Spawn options contract (DR-01):
 *   - `cwd`: `workspaceInfo.workspacePath` (where CLAUDE.md / .claude/ live)
 *   - `env`: shallow merge of `process.env` + `buildAgentEnv(config, job)`
 *   - `stdio`: `['pipe', 'pipe', 'pipe']` — stdin is piped (NOT inherited)
 *     so SP2 can `child.stdin.end()` immediately to satisfy the
 *     `--input-format stream-json` "needs stdin" requirement. This is the
 *     `< /dev/null` equivalent in spawn-options form. Documented explicitly
 *     here so SP2 / reviewer cannot accidentally regress to `'inherit'`.
 *
 * @param {OrchestratorJob} job
 * @param {{ workspacePath: string, [key: string]: any }} workspaceInfo
 *   Manifest returned by `workspacePreparer.prepare()`.
 * @param {ExecutorConfig} config
 * @param {ExecutionCallbacks} [callbacks]
 * @returns {Promise<ExecutionResult>} Promise resolving to ExecutionResult on
 *   any clean child termination (including non-zero exit). exitCode may be
 *   `null` if child was killed by signal.
 * @throws Error if spawn fails before child starts (e.g., claude binary not
 *   on PATH = ENOENT). Stdout-line parsing errors are absorbed into
 *   ParsedMessage.type='raw' and do NOT throw.
 */
export async function spawnClaudeStream(job, workspaceInfo, config, callbacks = {}) {
    if (!job || typeof job !== 'object') {
        throw new Error('spawnClaudeStream: job is required');
    }
    if (!workspaceInfo || typeof workspaceInfo.workspacePath !== 'string') {
        throw new Error('spawnClaudeStream: workspaceInfo.workspacePath is required');
    }
    if (!config || typeof config !== 'object') {
        throw new Error('spawnClaudeStream: config is required');
    }

    const logger = config.logger || {
        info: (...a) => console.log(...a),
        warn: (...a) => console.warn(...a),
        error: (...a) => console.error(...a),
    };

    // DR-01 finding 2: throw on missing key BEFORE spawn (buildAgentEnv enforces).
    const env = buildAgentEnv(config, job);
    const args = buildWebModeArgs(job, config);

    return new Promise((resolve, reject) => {
        let child;
        try {
            child = spawn('claude', args, {
                cwd: workspaceInfo.workspacePath,
                // DR-01 finding 1: pipe stdin so we can deterministically close it.
                stdio: ['pipe', 'pipe', 'pipe'],
                env: { ...process.env, ...env },
            });
        } catch (err) {
            return reject(err);
        }

        // Spawn-error path (e.g. ENOENT — claude binary missing).
        let spawned = false;
        let earlyError = null;
        child.once('error', (err) => {
            if (!spawned) {
                earlyError = err;
                return reject(err);
            }
            // After spawn, errors here are typically EPIPE on stdin close — log only.
            logger.warn?.('[claudeStreamExecutor] post-spawn child error:', err?.message || err);
        });
        child.once('spawn', () => { spawned = true; });

        // DR-01 finding 1: immediately close stdin (< /dev/null equivalent).
        try {
            child.stdin.end();
        } catch (err) {
            logger.warn?.('[claudeStreamExecutor] stdin.end() failed:', err?.message || err);
        }

        let sessionId = null;
        let result = null;
        let usage = null;
        let cost = null;
        // Latched when claude emits a `result` line carrying an error.
        // Used by runtime to distinguish a soft-fail (invalid --resume,
        // API error, etc.) from a clean run even when exit code is 0.
        let resultIsError = false;
        let resultErrorText = null;

        const rl = readline.createInterface({
            input: child.stdout,
            crlfDelay: Infinity,
        });

        // Backpressure: queue line processing serially via a chained promise so
        // a slow async onMessage stalls subsequent lines (intentional per JSDoc).
        let chain = Promise.resolve();
        rl.on('line', (line) => {
            chain = chain.then(async () => {
                let parsed;
                try {
                    parsed = parseStreamJsonLine(line);
                } catch (err) {
                    logger.warn?.('[claudeStreamExecutor] parser threw (absorbed):', err?.message || err);
                    return;
                }
                if (!parsed) return;

                // Latch session_id from system + result types.
                if (parsed.type === 'system' && typeof parsed.session_id === 'string') {
                    sessionId = parsed.session_id;
                }
                if (parsed.type === 'result') {
                    if (typeof parsed.session_id === 'string') sessionId = parsed.session_id;
                    if (typeof parsed.result === 'string') result = parsed.result;
                    if (parsed.usage !== undefined) usage = parsed.usage;
                    if (typeof parsed.cost === 'number') cost = parsed.cost;
                    // Claude signals soft failures (invalid --resume, API
                    // errors, rate limits) via result.is_error=true OR
                    // subtype='error_during_execution' while still exiting
                    // cleanly with code 0. Runtime maps this to run=failed
                    // so the UI surfaces the error text to the user instead
                    // of silently treating a zero-output run as success.
                    const rawResult = parsed.raw || {};
                    if (rawResult.is_error === true
                        || (typeof parsed.subtype === 'string' && parsed.subtype !== 'success')) {
                        resultIsError = true;
                        if (typeof parsed.result === 'string') {
                            resultErrorText = parsed.result;
                        } else if (typeof rawResult.result === 'string') {
                            resultErrorText = rawResult.result;
                        }
                    }
                }

                if (typeof callbacks?.onMessage === 'function') {
                    try {
                        await callbacks.onMessage(parsed);
                    } catch (err) {
                        // Surfaces backpressure / append-failure visibility but
                        // does not crash the executor (the run continues).
                        logger.warn?.('[claudeStreamExecutor] onMessage threw (absorbed):', err?.message || err);
                    }
                }
            }).catch((err) => {
                logger.error?.('[claudeStreamExecutor] line chain failure:', err?.message || err);
            });
        });

        // Drain stderr to logger so it isn't lost (and so the pipe doesn't fill).
        let stderrBuf = '';
        child.stderr?.on('data', (chunk) => {
            const s = String(chunk || '');
            stderrBuf += s;
            // Cap retained stderr so a chatty agent doesn't OOM us.
            if (stderrBuf.length > 64 * 1024) {
                stderrBuf = stderrBuf.slice(-32 * 1024);
            }
        });

        child.once('exit', (code, signal) => {
            // Wait for line chain to drain before resolving.
            chain.finally(async () => {
                try { rl.close(); } catch { /* ignore */ }
                if (earlyError) return; // already rejected
                if (signal && code === null) {
                    logger.warn?.(`[claudeStreamExecutor] child killed by signal ${signal}`);
                }
                if (typeof callbacks?.onExit === 'function') {
                    try {
                        await callbacks.onExit(code);
                    } catch (err) {
                        logger.warn?.('[claudeStreamExecutor] onExit threw (absorbed):', err?.message || err);
                    }
                }
                if (code !== 0 && stderrBuf) {
                    logger.warn?.('[claudeStreamExecutor] non-zero exit; stderr tail:', stderrBuf.slice(-2000));
                }
                resolve({
                    exitCode: code,
                    sessionId,
                    result,
                    usage,
                    cost,
                    resultIsError,
                    resultErrorText,
                });
            });
        });
    });
}

/**
 * Build the argv array for `claude` in Web mode.
 *
 * Args produced (in order):
 *   `-p <prompt>` — non-interactive print mode
 *   `--output-format stream-json`
 *   `--input-format stream-json` (requires stdin per DR-01 finding 1)
 *   `--permission-mode bypassPermissions`
 *   `--model <claudeModel>` (only if `config.claudeModel` set)
 *   `--resume <session_id>` (only if `job.specJson.resume_session_id` set —
 *     this is the DR-01 spike's confirmed continuation path)
 *
 * Internal helper (not exported in production; exposed via __internal for tests).
 *
 * @param {OrchestratorJob} job
 * @param {ExecutorConfig} config
 * @returns {string[]}
 */
function buildWebModeArgs(job, config) {
    const spec = (job && typeof job.specJson === 'object' && job.specJson) || {};
    const prompt = (typeof spec.initial_prompt === 'string' && spec.initial_prompt.trim())
        || (typeof spec.user_requirement === 'string' && spec.user_requirement.trim())
        || (typeof spec.goal === 'string' && spec.goal.trim())
        || (typeof job?.title === 'string' && job.title.trim())
        || '(no prompt supplied)';

    // SP3 live-smoke finding: passing `--input-format stream-json` makes
    // `claude -p` wait for streaming input on stdin and exit immediately
    // with NO assistant/result lines when stdin is closed (which is what
    // DR-01 finding 1 mandates we do for fire-and-forget prompts). The plan
    // reference impl included it; empirically it's wrong for one-shot
    // prompts. Dropped — the prompt is delivered via the `-p <prompt>`
    // positional, stdin stays piped (DR-01 finding 1) but is closed
    // immediately, and stdout still emits stream-json correctly.
    // FLAGGED for reviewer: this corrects a plan-level mistake; future
    // multi-turn / streaming-input use cases would re-add the flag.
    const args = [
        '-p', prompt,
        '--output-format', 'stream-json',
        '--permission-mode', 'bypassPermissions',
        // stream-json output is invalid without --verbose per Claude CLI v2.x
        '--verbose',
    ];

    if (config && typeof config.claudeModel === 'string' && config.claudeModel.trim()) {
        args.push('--model', config.claudeModel.trim());
    }

    if (typeof spec.resume_session_id === 'string' && spec.resume_session_id.trim()) {
        args.push('--resume', spec.resume_session_id.trim());
    }

    return args;
}

/**
 * Build the env object handed to the spawned `claude` process.
 *
 * Always sets:
 *   ANTHROPIC_API_KEY  — from `config.claudeApiKey` (DR-01 finding 2)
 *   ANTHROPIC_BASE_URL — from `config.claudeBaseUrl`
 *   DSPHERE_TASK_ID    — from `job.taskId`
 *
 * Then merges `config.claudeCustomEnv` MINUS the blocklist:
 *   PATH, HOME, USER, SHELL, ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL
 *
 * Auth verification (DR-01 finding 2): if `config.claudeApiKey` is empty,
 * SP2 MUST throw a readable error here BEFORE spawn. The error message must
 * mention OAuth-in-headless-spawn unreliability so the operator knows what
 * to do. (Inherited OAuth state may work in dev shells but cannot be relied
 * on in the runner daemon.)
 *
 * Internal helper (not exported in production; exposed via __internal for tests).
 *
 * @param {ExecutorConfig} config
 * @param {OrchestratorJob} job
 * @returns {Record<string, string>}
 */
function buildAgentEnv(config, job) {
    const apiKey = typeof config?.claudeApiKey === 'string' ? config.claudeApiKey.trim() : '';
    if (!apiKey) {
        // DR-01 finding 2: web-mode is strict. OAuth in a no-TTY child is
        // unreliable, so the runner must carry an explicit ANTHROPIC_API_KEY.
        throw new Error(
            'claudeStreamExecutor: config.claudeApiKey is required for headless web mode '
            + '(OAuth-in-headless-spawn is unreliable; set ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN on the runner)'
        );
    }

    /** @type {Record<string,string>} */
    const env = {
        ANTHROPIC_API_KEY: apiKey,
        // Mirror into ANTHROPIC_AUTH_TOKEN so third-party Claude-compatible
        // endpoints that only accept `Authorization: Bearer` work too.
        ANTHROPIC_AUTH_TOKEN: apiKey,
        DSPHERE_TASK_ID: String(job?.taskId || ''),
    };
    if (typeof config?.claudeBaseUrl === 'string' && config.claudeBaseUrl.trim()) {
        env.ANTHROPIC_BASE_URL = config.claudeBaseUrl.trim();
    }

    const BLOCKLIST = new Set([
        'PATH',
        'HOME',
        'USER',
        'SHELL',
        'ANTHROPIC_API_KEY',
        'ANTHROPIC_AUTH_TOKEN',
        'ANTHROPIC_BASE_URL',
    ]);

    const custom = config?.claudeCustomEnv;
    if (custom && typeof custom === 'object') {
        for (const [k, v] of Object.entries(custom)) {
            if (BLOCKLIST.has(k)) continue;
            if (v === undefined || v === null) continue;
            env[k] = String(v);
        }
    }

    return env;
}

export const __internal = {
    buildWebModeArgs,
    buildAgentEnv,
};
