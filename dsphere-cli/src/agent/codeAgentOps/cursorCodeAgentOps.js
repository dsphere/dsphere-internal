import { createCursorCompatibleCodeAgentOps } from './cursorCompatibleCodeAgentOps.js';
import { runCursorAgentPrint } from '../../integration/cursorOperations.js';
import { normalizeFinalOutput } from '../../orchestrator/normalizers/cursorNormalizer.js';

const cursorShell = createCursorCompatibleCodeAgentOps({
    operationId: 'cursor',
    displayName: 'Cursor'
});

/**
 * Cursor non-streaming runner. `cursor-agent -p` is batch — we await the
 * child's full exit then emit a single final_answer canonical frame (or
 * raw+final_answer on non-zero exit) via `onCanonical`.
 *
 * @param {object} params
 * @param {string} params.prompt
 * @param {string} [params.cwd]
 * @param {object} [params.workspaceInfo]
 * @param {string} [params.forcedAgentCliPath]
 * @param {number} [params.timeoutMs]
 * @param {(evt: object) => (void | Promise<void>)} [params.onCanonical]
 * @returns {Promise<object>} ExecutionResult-shaped summary
 */
async function runStream({
    prompt,
    cwd,
    workspaceInfo,
    forcedAgentCliPath,
    timeoutMs,
    onCanonical,
} = {}) {
    const effectiveCwd = workspaceInfo?.workspacePath || cwd || process.cwd();
    const start = Date.now();
    const result = await runCursorAgentPrint({
        prompt,
        cwd: effectiveCwd,
        forcedCursorAgentPath: forcedAgentCliPath,
        timeoutMs,
    });
    const durationMs = Date.now() - start;
    const code = Number.isFinite(Number(result?.code)) ? Number(result.code) : (result?.ok ? 0 : 1);

    if (typeof onCanonical === 'function') {
        const frames = normalizeFinalOutput({
            stdout: result?.stdout || '',
            stderr: result?.stderr || '',
            code,
            durationMs,
            agentType: 'cursor',
        });
        for (const frame of frames) {
            await onCanonical(frame);
        }
    }

    return {
        exitCode: code,
        sessionId: null,
        result: typeof result?.stdout === 'string' ? result.stdout : null,
        usage: null,
        cost: null,
    };
}

export const cursorCodeAgentOps = {
    ...cursorShell,
    runStream,
};
