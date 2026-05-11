/**
 * Claude Code normalizer — maps `ParsedMessage` (from stdoutParser.js) into
 * zero or one CanonicalMessage frame(s).
 *
 * Input is already classified into six types upstream; the mapping here is
 * almost 1:1, with tool_use flattened to the first block, tool_result text
 * joined, and final_answer folding in cost/duration metrics.
 */

import { makeCanonical } from '../canonicalMessage.js';

const DEFAULT_AGENT_TYPE = 'claude_code';

function stringifyToolResultContent(raw) {
    if (typeof raw === 'string') return raw;
    if (Array.isArray(raw)) {
        return raw
            .map((block) => {
                if (block && typeof block === 'object' && typeof block.text === 'string') {
                    return block.text;
                }
                if (typeof block === 'string') return block;
                try { return JSON.stringify(block); } catch { return String(block); }
            })
            .join('\n');
    }
    if (raw === null || raw === undefined) return '';
    try { return JSON.stringify(raw); } catch { return String(raw); }
}

/**
 * @param {import('../stdoutParser.js').ParsedMessage} parsed
 * @param {string} [agentType='claude_code']
 * @returns {object[]} zero or one CanonicalMessage
 */
export function normalize(parsed, agentType = DEFAULT_AGENT_TYPE) {
    if (!parsed || typeof parsed !== 'object') return [];

    const type = parsed.type;

    if (type === 'system') {
        return [makeCanonical({
            kind: 'system_info',
            agentType,
            subtype: parsed.subtype,
            raw: parsed.raw,
        })];
    }

    if (type === 'assistant') {
        return [makeCanonical({
            kind: 'assistant_text',
            agentType,
            text: typeof parsed.text === 'string' ? parsed.text : '',
            raw: parsed.raw,
        })];
    }

    if (type === 'tool_use') {
        const first = Array.isArray(parsed.tools) ? parsed.tools[0] : null;
        return [makeCanonical({
            kind: 'tool_call',
            agentType,
            name: first?.name || '',
            input: first?.input,
            raw: parsed.raw,
        })];
    }

    if (type === 'tool_result') {
        const first = Array.isArray(parsed.results) ? parsed.results[0] : null;
        return [makeCanonical({
            kind: 'tool_result',
            agentType,
            text: first ? stringifyToolResultContent(first.content) : '',
            raw: parsed.raw,
        })];
    }

    if (type === 'result') {
        const metrics = {};
        const rawObj = (parsed.raw && typeof parsed.raw === 'object') ? parsed.raw : {};
        if (typeof rawObj.duration_ms === 'number') metrics.durationMs = rawObj.duration_ms;
        if (typeof parsed.cost === 'number') metrics.costUsd = parsed.cost;
        else if (typeof rawObj.total_cost_usd === 'number') metrics.costUsd = rawObj.total_cost_usd;
        if (rawObj.is_error === true) metrics.isError = true;

        return [makeCanonical({
            kind: 'final_answer',
            agentType,
            text: typeof parsed.result === 'string' ? parsed.result : '',
            subtype: parsed.subtype,
            metrics: Object.keys(metrics).length > 0 ? metrics : undefined,
            raw: parsed.raw,
        })];
    }

    if (type === 'raw') {
        const rawValue = parsed.raw !== undefined ? parsed.raw : parsed.content;
        return [makeCanonical({
            kind: 'raw',
            agentType,
            raw: rawValue,
        })];
    }

    return [];
}
