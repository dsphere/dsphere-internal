/**
 * Canonical message shape for the multi-agent orchestrator pipeline.
 *
 * Multiple upstream agents (Claude Code stream-json, Cursor print-mode) get
 * normalized into a single shape that both the DB writer and UI can consume
 * without branching on vendor. The wire shape lives on `content_json.kind`.
 *
 * ENUM downcast rationale:
 *   `ao_task_messages.msg_type` is a MySQL ENUM constrained to seven values
 *   (assistant, user, system, result, tool_use, tool_result, progress).
 *   Introducing new values would require a migration; the iteration guardrail
 *   explicitly forbids schema drift. So we downcast canonical `kind` → ENUM
 *   and rely on the UI reading `content_json.kind` first for the real shape.
 */

export const CANONICAL_KINDS = Object.freeze([
    'assistant_text',
    'tool_call',
    'tool_result',
    'system_info',
    'final_answer',
    'raw',
]);

const KIND_TO_MSG_TYPE = Object.freeze({
    assistant_text: 'assistant',
    tool_call: 'tool_use',
    tool_result: 'tool_result',
    system_info: 'system',
    final_answer: 'result',
    raw: 'system',
});

/**
 * Downcast a canonical kind into the legacy msg_type ENUM.
 * Unknown kinds collapse to 'system' so a future canonical kind cannot blow
 * up the DB write path.
 *
 * @param {string} kind
 * @returns {'assistant'|'user'|'system'|'result'|'tool_use'|'tool_result'|'progress'}
 */
export function toMsgTypeEnum(kind) {
    return KIND_TO_MSG_TYPE[kind] || 'system';
}

/**
 * Construct a CanonicalMessage. All fields beyond `kind` / `agentType` are
 * optional; the caller decides which apply to the shape it is emitting.
 *
 * @param {object} params
 * @param {string} params.kind
 * @param {string} params.agentType
 * @param {string} [params.text]
 * @param {string} [params.name]
 * @param {unknown} [params.input]
 * @param {string} [params.subtype]
 * @param {object} [params.metrics]
 * @param {unknown} [params.raw]
 * @returns {object}
 */
export function makeCanonical({
    kind,
    agentType,
    text,
    name,
    input,
    subtype,
    metrics,
    raw,
} = {}) {
    if (!kind || !CANONICAL_KINDS.includes(kind)) {
        throw new Error(`makeCanonical: invalid kind "${kind}"`);
    }
    const out = {
        kind,
        agentType: String(agentType || '').trim() || 'unknown',
    };
    if (text !== undefined) out.text = text;
    if (name !== undefined) out.name = name;
    if (input !== undefined) out.input = input;
    if (subtype !== undefined) out.subtype = subtype;
    if (metrics !== undefined) out.metrics = metrics;
    if (raw !== undefined) out.raw = raw;
    return out;
}
