/**
 * Claude Interactive Launcher — Terminal mode (Task 4 / dsphere V1).
 *
 * INTERFACE-ONLY scaffolding (Task 4 SP1). Function bodies are placeholders;
 * SP2/SP3 ship the real implementation.
 *
 * Purpose
 * -------
 * Spawn `claude` (no `-p`) with `stdio: 'inherit'` so the user's terminal IS
 * the agent's TTY. The orchestrator runtime simply waits for the child to
 * exit (when the human types `/exit` or kills the session) and reports the
 * exit code back. No stream-json parsing in this path — the user sees Claude
 * Code's normal interactive UI directly.
 *
 * Wired into `orchestratorRuntime.js` Stage 2 in SP3 when
 * `job.interactionMode === 'terminal'`.
 *
 * Contracts satisfied
 * -------------------
 * - superpowers plan Task 4 Step 2b (lines 1451-1481 of the orchestrator plan)
 * - mission/docs/03-implementation-plan.md Task 4 范围 #2
 *   ("Terminal 模式：spawn claude stdio inherit + 监听 exit")
 * - DR-01 finding 1 does NOT apply here — interactive mode does NOT use
 *   `--input-format stream-json`, the user IS the stdin source.
 * - DR-01 finding 2 (auth path): interactive mode CAN rely on OAuth because
 *   the user has a real TTY. We still set `ANTHROPIC_API_KEY` from
 *   `config.claudeApiKey` if available, so explicit-key wins over inherited
 *   OAuth, but unlike the headless executor we do NOT throw when the key is
 *   absent (OAuth is the documented fallback in the interactive case).
 *   FLAGGED FOR REVIEWER: differing auth-strictness between web and
 *   terminal modes is intentional but worth a second look.
 * - ARCH-22 / TC-TENANT-04: this module does not write to the backend at
 *   all. The caller (orchestratorRuntime SP3) handles
 *   `updateOrchestratorTaskStatus` / `completeOrchestratorRun`, and tenant
 *   context is carried by `apiClient` per its existing design.
 *
 * Session ID note
 * ---------------
 * Interactive Claude Code DOES have a session id internally, but in this
 * mode it is not surfaced on stdout (we don't parse stdout). The plan's
 * reference impl returns only `{ exitCode }`. SP1 widens the return shape
 * to `{ exitCode, sessionId: string|null }` so SP3 / future "find the
 * session id from the on-disk transcript" enhancement has a place to land
 * without a signature change. SP2 SHOULD return `sessionId: null` — do not
 * try to scrape it in SP2 (would expand SP2 scope).
 * FLAGGED FOR REVIEWER: deliberate scope-creep guard.
 *
 * Non-goals
 * ---------
 * - Does NOT parse anything (no stream-json in interactive mode).
 * - Does NOT touch the backend.
 * - Does NOT detach the child — the daemon BLOCKS on the user's terminal
 *   session until exit. This is by design for V1 (matches the plan).
 *
 * Config sourcing
 * ---------------
 * The `config` parameter is supplied by the caller (orchestratorRuntime /
 * Task 4 SP3 / Task 7), NOT loaded from `dsphere-cli/src/config.js`.
 * Master's config.js does NOT export `claudeApiKey-optional` (interactive
 * mode treats claudeApiKey as optional — OAuth fallback is acceptable in
 * TTY mode) / `claudeBaseUrl` / `claudeModel` / `claudeCustomEnv` until
 * Task 8 lands. Do NOT `import { config } from '../config.js'` in this
 * file. Caller passes `config` explicitly.
 */

import { spawn } from 'child_process';

/**
 * @typedef {import('./claudeStreamExecutor.js').OrchestratorJob} OrchestratorJob
 *   Canonical definition lives in claudeStreamExecutor.js (single source of
 *   truth for the orchestrator job shape). Launcher only needs the common
 *   surface; the executor's typedef is a superset that covers it.
 */

/**
 * @typedef {object} InteractiveConfig
 * @property {string} [claudeApiKey]
 *   Optional in interactive mode (OAuth is an acceptable fallback when the
 *   user has a real TTY — DR-01 finding 2 only forbids OAuth in HEADLESS spawns).
 * @property {string} [claudeBaseUrl]
 * @property {string} [claudeModel]
 * @property {object} [logger]
 */

/**
 * @typedef {object} InteractiveResult
 * @property {number} exitCode
 *   Process exit code from the user's interactive session. `0` if the user
 *   typed `/exit` cleanly; non-zero on signal / error.
 * @property {string | null} sessionId
 *   ALWAYS `null` in SP2 (see "Session ID note" in header). Reserved for a
 *   future enhancement that scrapes the session id from the on-disk Claude
 *   transcript without expanding SP2 scope.
 */

/**
 * Spawn `claude` in interactive (TTY-passthrough) mode and resolve with the
 * exit code once the user terminates the session.
 *
 * Spawn options contract:
 *   - `cwd`: `workspaceInfo.workspacePath`
 *   - `env`: shallow merge of `process.env` + `{ ANTHROPIC_API_KEY,
 *     ANTHROPIC_BASE_URL, DSPHERE_TASK_ID }` from config + job
 *   - `stdio`: `'inherit'` for all three streams (the WHOLE point of this mode)
 *
 * @param {OrchestratorJob} job
 * @param {{ workspacePath: string, [key: string]: any }} workspaceInfo
 * @param {InteractiveConfig} config
 * @returns {Promise<InteractiveResult>}
 */
export async function spawnClaudeInteractive(job, workspaceInfo, config) {
    if (!job || typeof job !== 'object') {
        throw new Error('spawnClaudeInteractive: job is required');
    }
    if (!workspaceInfo || typeof workspaceInfo.workspacePath !== 'string') {
        throw new Error('spawnClaudeInteractive: workspaceInfo.workspacePath is required');
    }
    if (!config || typeof config !== 'object') {
        throw new Error('spawnClaudeInteractive: config is required');
    }

    const env = buildInteractiveEnv(config, job);
    const args = buildTerminalModeArgs(config);

    return new Promise((resolve, reject) => {
        let child;
        try {
            child = spawn('claude', args, {
                cwd: workspaceInfo.workspacePath,
                stdio: 'inherit',
                env: { ...process.env, ...env },
            });
        } catch (err) {
            return reject(err);
        }

        let spawned = false;
        child.once('error', (err) => {
            if (!spawned) return reject(err);
            // Post-spawn errors are unusual in inherit mode — log and let exit drive resolution.
            console.warn('[claudeInteractiveLauncher] post-spawn child error:', err?.message || err);
        });
        child.once('spawn', () => { spawned = true; });

        child.once('exit', (code) => {
            resolve({ exitCode: code ?? 0, sessionId: null });
        });
    });
}

/**
 * Build env for interactive mode. Asymmetric to web mode:
 *   - claudeApiKey is OPTIONAL (OAuth fallback acceptable in TTY mode).
 *   - same blocklist applies to claudeCustomEnv.
 *
 * @param {InteractiveConfig} config
 * @param {OrchestratorJob} job
 * @returns {Record<string, string>}
 */
function buildInteractiveEnv(config, job) {
    /** @type {Record<string,string>} */
    const env = {
        DSPHERE_TASK_ID: String(job?.taskId || ''),
    };
    const apiKey = typeof config?.claudeApiKey === 'string' ? config.claudeApiKey.trim() : '';
    if (apiKey) {
        env.ANTHROPIC_API_KEY = apiKey;
        env.ANTHROPIC_AUTH_TOKEN = apiKey;
    }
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

/**
 * Build the argv array for `claude` in interactive mode.
 *
 * Args produced (in order):
 *   `--model <claudeModel>` (only if `config.claudeModel` set)
 *
 * That's it — no `-p`, no `--output-format`, no `--input-format`, no
 * `--permission-mode`. The user IS the controller.
 *
 * Internal helper (not exported in production; exposed via __internal for tests).
 *
 * @param {InteractiveConfig} config
 * @returns {string[]}
 */
function buildTerminalModeArgs(config) {
    const args = [];
    if (config && typeof config.claudeModel === 'string' && config.claudeModel.trim()) {
        args.push('--model', config.claudeModel.trim());
    }
    return args;
}

export const __internal = {
    buildTerminalModeArgs,
    buildInteractiveEnv,
};
