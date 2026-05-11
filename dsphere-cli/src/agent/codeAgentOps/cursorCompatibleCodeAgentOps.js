import {
    resolveCursorAgentExecutableCandidates,
    runCursorAgentPrint
} from '../../integration/cursorOperations.js';

const normalize = (value) => String(value || '').trim();

/**
 * Build a Cursor-compatible local code-agent operations adapter.
 * Current local code-agent integrations share cursor-agent print-mode semantics.
 */
export const createCursorCompatibleCodeAgentOps = ({
    operationId,
    displayName
}) => ({
    operationId: normalize(operationId),
    displayName: normalize(displayName),
    async resolveExecutableCandidates(forcedAgentCliPath) {
        return resolveCursorAgentExecutableCandidates(forcedAgentCliPath);
    },
    async runPrint({
        prompt,
        cwd,
        forcedAgentCliPath,
        timeoutMs,
        outputFormat = 'text',
        onLog,
        onStreamText
    } = {}) {
        return runCursorAgentPrint({
            prompt,
            cwd,
            forcedCursorAgentPath: forcedAgentCliPath,
            timeoutMs,
            outputFormat,
            onLog,
            onStreamText
        });
    }
});
