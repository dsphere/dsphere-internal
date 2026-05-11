/**
 * Cursor normalizer — `cursor-agent -p` is batch: we only get final
 * stdout/stderr + exit code after the child exits. So we emit a single
 * final_answer frame on success, or a `raw` + `final_answer(isError:true)`
 * pair on a non-zero exit so the audit trail keeps the full payload.
 */

import { makeCanonical } from '../canonicalMessage.js';

const DEFAULT_AGENT_TYPE = 'cursor';

function pickFinalText(stdout) {
    const s = String(stdout || '').trim();
    if (!s) return '';
    if (s.startsWith('{') || s.startsWith('[')) {
        try {
            const parsed = JSON.parse(s);
            if (parsed && typeof parsed === 'object') {
                if (typeof parsed.output === 'string') return parsed.output;
                if (typeof parsed.result === 'string') return parsed.result;
                if (typeof parsed.text === 'string') return parsed.text;
            }
        } catch {
            /* fallthrough to raw stdout */
        }
    }
    return s;
}

/**
 * @param {object} params
 * @param {string} [params.stdout]
 * @param {string} [params.stderr]
 * @param {number} [params.code]
 * @param {number} [params.durationMs]
 * @param {string} [params.agentType='cursor']
 * @returns {object[]} one or two CanonicalMessage frames
 */
export function normalizeFinalOutput({
    stdout,
    stderr,
    code,
    durationMs,
    agentType = DEFAULT_AGENT_TYPE,
} = {}) {
    const frames = [];
    const isError = code !== 0;

    if (isError) {
        frames.push(makeCanonical({
            kind: 'raw',
            agentType,
            raw: { stdout: String(stdout || ''), stderr: String(stderr || ''), code },
        }));
    }

    const metrics = {};
    if (typeof durationMs === 'number') metrics.durationMs = durationMs;
    if (isError) metrics.isError = true;

    frames.push(makeCanonical({
        kind: 'final_answer',
        agentType,
        text: isError
            ? (String(stderr || '').trim() || `cursor-agent exited with code ${code}`)
            : pickFinalText(stdout),
        subtype: isError ? 'error' : 'success',
        metrics: Object.keys(metrics).length > 0 ? metrics : undefined,
        raw: { stdout: String(stdout || ''), stderr: String(stderr || ''), code },
    }));

    return frames;
}
