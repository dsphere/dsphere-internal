import { createCursorCompatibleCodeAgentOps } from './cursorCompatibleCodeAgentOps.js';
import { spawnClaudeStream } from '../../orchestrator/claudeStreamExecutor.js';
import { normalize as normalizeClaudeCode } from '../../orchestrator/normalizers/claudeCodeNormalizer.js';

const cursorShell = createCursorCompatibleCodeAgentOps({
    operationId: 'claude_code',
    displayName: 'Claude Code'
});

/**
 * Native Claude Code stream runner. Wraps spawnClaudeStream and fans canonical
 * frames out to `onCanonical`. Kept alongside the existing cursor-compatible
 * `runPrint` shell — other callers (codePlannerRelay, codingAgentCommand) still
 * use the legacy path; the orchestrator runtime uses this one.
 *
 * @param {object} params
 * @param {string} params.prompt
 * @param {string} [params.cwd]
 * @param {object} [params.workspaceInfo]
 * @param {string} [params.forcedAgentCliPath] (unused; reserved for signature parity)
 * @param {number} [params.timeoutMs]
 * @param {object} [params.executorConfig] explicit ExecutorConfig for spawnClaudeStream
 * @param {object} [params.job] OrchestratorJob forwarded to spawnClaudeStream
 * @param {(evt: object) => (void | Promise<void>)} [params.onCanonical]
 * @returns {Promise<object>} ExecutionResult from spawnClaudeStream
 */
async function runStream({
    prompt,
    cwd,
    workspaceInfo,
    forcedAgentCliPath: _forcedAgentCliPath,
    timeoutMs: _timeoutMs,
    executorConfig,
    job,
    onCanonical,
} = {}) {
    const effectiveWorkspace = workspaceInfo && typeof workspaceInfo.workspacePath === 'string'
        ? workspaceInfo
        : { workspacePath: String(cwd || process.cwd()) };
    // The caller-supplied `prompt` is authoritative for this specific run —
    // orchestratorRuntime uses it to pass a follow-up's user text. If we
    // forwarded `job` untouched, `buildWebModeArgs` would fall back to
    // specJson.initial_prompt / goal / title and send the ORIGINAL task
    // goal to claude every turn (this is the context-loss bug from task 111).
    // Override specJson.initial_prompt with the caller's prompt when one was
    // supplied so executor uses it verbatim.
    let effectiveJob;
    if (job) {
        effectiveJob = typeof prompt === 'string' && prompt.trim()
            ? { ...job, specJson: { ...(job.specJson || {}), initial_prompt: String(prompt) } }
            : job;
    } else {
        effectiveJob = {
            taskId: 'adhoc',
            runId: 'adhoc',
            title: 'adhoc',
            specJson: prompt ? { initial_prompt: String(prompt) } : {},
        };
    }

    return spawnClaudeStream(effectiveJob, effectiveWorkspace, executorConfig || {}, {
        onMessage: async (parsed) => {
            if (typeof onCanonical !== 'function') return;
            const frames = normalizeClaudeCode(parsed, 'claude_code');
            for (const frame of frames) {
                await onCanonical(frame);
            }
        },
    });
}

export const claudeCodeAgentOps = {
    ...cursorShell,
    runStream,
};
