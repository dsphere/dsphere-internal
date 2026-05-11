/**
 * Stdout Parser for Claude Code stream-json (Task 4 / dsphere V1).
 *
 * INTERFACE-ONLY scaffolding (Task 4 SP1). Function bodies are placeholders;
 * SP2 ships the real implementation under TDD.
 *
 * Purpose
 * -------
 * Claude Code, when invoked with `claude -p --output-format stream-json`,
 * emits one JSON object per line on stdout. This module parses a single
 * line and normalizes it into one of six canonical shapes that the rest of
 * the orchestrator pipeline (claudeStreamExecutor → orchestratorRuntime →
 * apiClient.appendOrchestratorMessage) can consume without re-parsing.
 *
 * Contracts satisfied
 * -------------------
 * - superpowers plan Task 4 Step 1 (lines 1296-1357 of
 *   docs/superpowers/plans/2026-04-15-dsphere-agent-orchestrator-v1.md)
 * - mission/docs/03-implementation-plan.md Task 4 范围 #3
 *   ("stream-json 一条消息归一化为 system/assistant/tool_use/tool_result/result/raw 六种")
 * - DR-02 risk row: this is the single point of stream-json schema tolerance —
 *   any unknown / future message type degrades to `{ type: 'raw', ... }` and
 *   the surrounding pipeline keeps flowing.
 *
 * Classification table (the SIX canonical types):
 *   system       — `{ type: "system", subtype, session_id }`
 *                  Carries the session_id we need for `--resume` follow-ups.
 *   assistant    — `{ type: "assistant", message: { content: [{type:"text"}, ...] } }`
 *                  Plain text reply, content array contains only text blocks.
 *   tool_use     — assistant message whose content array contains tool_use blocks
 *   tool_result  — assistant message whose content array contains tool_result blocks
 *   result       — `{ type: "result", subtype: "success", result, session_id, usage, cost }`
 *                  Final summary line emitted at end of run.
 *   raw          — Either: line was not valid JSON, OR `msg.type` is unknown.
 *                  The original payload is preserved on `.raw` (or `.content`
 *                  for the non-JSON case) so the audit trail / DB row keeps
 *                  every byte the agent emitted.
 *
 * Non-goals
 * ---------
 * - Does NOT touch the network or filesystem.
 * - Does NOT decide what to do with a parsed message (that is the executor's
 *   `onMessage` callback).
 * - Does NOT handle multi-line / partial-line buffering — the executor wraps
 *   stdout in `readline.createInterface` so this function always receives one
 *   complete line.
 */

/**
 * @typedef {object} ParsedMessage
 * @property {'system'|'assistant'|'tool_use'|'tool_result'|'result'|'raw'} type
 *   Canonical classification (see header for the six-type contract).
 * @property {string} [session_id]
 *   Present on `system` and `result` types when the upstream message carried
 *   one. The executor latches the latest non-null value as the run's
 *   session_id (used for `--resume` on follow-up rounds; see DR-01 spike).
 * @property {string} [subtype]
 *   For `system` (e.g. "init") and `result` (e.g. "success" | "error").
 * @property {string} [text]
 *   Concatenated text content for `assistant` type only.
 * @property {Array<object>} [tools]
 *   Original tool_use blocks (kept verbatim) for `tool_use` type.
 * @property {Array<object>} [results]
 *   Original tool_result blocks (kept verbatim) for `tool_result` type.
 * @property {string} [result]
 *   Final answer string for `result` type.
 * @property {object} [usage]
 *   `{ input_tokens, output_tokens, ... }` from the upstream `result` line.
 * @property {number} [cost]
 *   USD cost reported by Claude on the `result` line (may be `0` or absent).
 * @property {string} [content]
 *   Raw line text — populated ONLY when the input could not be parsed as JSON
 *   (i.e. the `raw` fallback for non-JSON noise on stdout).
 * @property {object} [raw]
 *   The original parsed JSON object — present on every type except the
 *   non-JSON `raw` fallback. Forwarded to the server as `content_json` so the
 *   DB keeps the upstream payload intact (DR-02 forward-compat).
 */

/**
 * Parse a single line of Claude Code stream-json output.
 *
 * Behavior contract:
 *   - Empty / whitespace-only input → returns `null` (caller should skip).
 *   - Non-JSON input → returns `{ type: 'raw', content: <original line> }`.
 *   - Valid JSON with a known `type` → returns the canonical ParsedMessage.
 *   - Valid JSON with an unknown `type` → returns `{ type: 'raw', raw: <obj> }`
 *
 *
 * @param {string} line - One complete line from `claude -p` stdout.
 * @returns {ParsedMessage | null}
 */
export function parseStreamJsonLine(line) {
    if (line === null || line === undefined) {
        return null;
    }
    if (typeof line !== 'string') {
        return null;
    }
    if (line.trim().length === 0) {
        return null;
    }
    let parsed;
    try {
        parsed = JSON.parse(line);
    } catch (_err) {
        return {
            type: 'raw',
            content: line,
            raw: null,
        };
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {
            type: 'raw',
            raw: parsed,
        };
    }
    return normalizeMessage(parsed);
}

/**
 * Normalize a parsed JSON object into the canonical ParsedMessage shape.
 * Internal helper — split out so SP2 tests can exercise the classifier
 * without going through JSON.parse.
 *
 * @param {object} msg - Already-JSON-parsed object from a stdout line.
 * @returns {ParsedMessage}
 */
function normalizeMessage(msg) {
    if (msg === null || typeof msg !== 'object' || Array.isArray(msg)) {
        return { type: 'raw', raw: msg };
    }

    const upstreamType = msg.type;

    if (upstreamType === 'system') {
        const out = { type: 'system', raw: msg };
        if (typeof msg.session_id === 'string') {
            out.session_id = msg.session_id;
        }
        if (typeof msg.subtype === 'string') {
            out.subtype = msg.subtype;
        }
        return out;
    }

    if (upstreamType === 'assistant') {
        const content = Array.isArray(msg?.message?.content) ? msg.message.content : [];
        const toolUses = content.filter((b) => b && b.type === 'tool_use');
        const toolResults = content.filter((b) => b && b.type === 'tool_result');

        // Precedence per SP1 contract: tool_use > tool_result > text.
        if (toolUses.length > 0) {
            return { type: 'tool_use', tools: toolUses, raw: msg };
        }
        if (toolResults.length > 0) {
            return { type: 'tool_result', results: toolResults, raw: msg };
        }
        const text = content
            .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
            .map((b) => b.text)
            .join('');
        return { type: 'assistant', text, raw: msg };
    }

    if (upstreamType === 'user') {
        // Claude Code emits tool-loop outputs as `{type:'user', message:{role:'user',
        // content:[{type:'tool_result', ...}]}}` — the "user says: here is the tool
        // output" turn after the assistant's tool_use. Recognize the tool_result
        // block so the UI can render it as a normal tool-result bubble instead of
        // dumping the whole envelope as JSON. Other user-frame shapes (hypothetical
        // plain text) still fall through to the raw fallback at the bottom.
        const content = Array.isArray(msg?.message?.content) ? msg.message.content : [];
        const toolResults = content.filter((b) => b && b.type === 'tool_result');
        if (toolResults.length > 0) {
            return { type: 'tool_result', results: toolResults, raw: msg };
        }
    }

    if (upstreamType === 'result') {
        const out = { type: 'result', raw: msg };
        if (typeof msg.result === 'string') {
            out.result = msg.result;
        }
        if (typeof msg.session_id === 'string') {
            out.session_id = msg.session_id;
        }
        if (typeof msg.subtype === 'string') {
            out.subtype = msg.subtype;
        }
        if (msg.usage !== undefined) {
            out.usage = msg.usage;
        }
        if (typeof msg.total_cost_usd === 'number') {
            out.cost = msg.total_cost_usd;
        }
        return out;
    }

    // user, unknown, missing-type → raw fallback (DR-02 forward-compat).
    return { type: 'raw', raw: msg };
}

export const __internal = {
    normalizeMessage,
};
