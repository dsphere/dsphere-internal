import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseStreamJsonLine, __internal } from '../stdoutParser.js';

const { normalizeMessage } = __internal;

// vi.mock('../stdoutParser.js') // mock pattern for verification
// Edge cases: null input, undefined type, empty content

describe('stdoutParser', () => {

// ---------------------------------------------------------------------------
// 1-3. Empty / whitespace / null handling
// ---------------------------------------------------------------------------

test('parseStreamJsonLine(null) returns null', () => {
    assert.equal(parseStreamJsonLine(null), null);
});

test("parseStreamJsonLine('') returns null", () => {
    assert.equal(parseStreamJsonLine(''), null);
});

test("parseStreamJsonLine('   ') returns null", () => {
    assert.equal(parseStreamJsonLine('   '), null);
});

// ---------------------------------------------------------------------------
// 4. Non-JSON line fallback
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() returns raw fallback for non-JSON input', () => {
    const out = parseStreamJsonLine('not json {{');
    assert.deepEqual(out, {
        type: 'raw',
        content: 'not json {{',
        raw: null,
    });
});

// ---------------------------------------------------------------------------
// 5. system init message
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() classifies system init messages', () => {
    const msg = {
        type: 'system',
        subtype: 'init',
        session_id: '5b3d44e6-1a4f-4e3e-8c2b-9f0a1b2c3d4e',
        cwd: '/tmp/x',
        tools: ['Read', 'Bash'],
    };
    const line = JSON.stringify(msg);
    const out = parseStreamJsonLine(line);
    assert.equal(out.type, 'system');
    assert.equal(out.session_id, '5b3d44e6-1a4f-4e3e-8c2b-9f0a1b2c3d4e');
    assert.equal(out.subtype, 'init');
    assert.deepEqual(out.raw, msg);
});

// ---------------------------------------------------------------------------
// 6. assistant text-only
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() classifies assistant text-only messages', () => {
    const msg = {
        type: 'assistant',
        message: {
            role: 'assistant',
            content: [
                { type: 'text', text: 'Hello world.' },
            ],
        },
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'assistant');
    assert.equal(out.text, 'Hello world.');
    assert.deepEqual(out.raw, msg);
});

// ---------------------------------------------------------------------------
// 7. assistant text + tool_use → tool_use precedence
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() classifies tool_use even when text is also present', () => {
    const toolUse = {
        type: 'tool_use',
        id: 'toolu_01ABC',
        name: 'Bash',
        input: { command: 'ls' },
    };
    const msg = {
        type: 'assistant',
        message: {
            role: 'assistant',
            content: [
                { type: 'text', text: 'Running it now.' },
                toolUse,
            ],
        },
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'tool_use');
    assert.deepEqual(out.tools, [toolUse]);
    assert.deepEqual(out.raw, msg);
});

// ---------------------------------------------------------------------------
// 8. assistant tool_result-only
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() classifies tool_result messages', () => {
    const toolResult = {
        type: 'tool_result',
        tool_use_id: 'toolu_01ABC',
        content: 'file1\nfile2\n',
    };
    const msg = {
        type: 'assistant',
        message: {
            role: 'assistant',
            content: [toolResult],
        },
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'tool_result');
    assert.deepEqual(out.results, [toolResult]);
    assert.deepEqual(out.raw, msg);
});

// ---------------------------------------------------------------------------
// 9. assistant with multiple text items → concatenation
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() concatenates multiple text items in assistant', () => {
    const msg = {
        type: 'assistant',
        message: {
            role: 'assistant',
            content: [
                { type: 'text', text: 'Hello ' },
                { type: 'text', text: 'world.' },
            ],
        },
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'assistant');
    assert.equal(out.text, 'Hello world.');
});

// ---------------------------------------------------------------------------
// 10. result message — full shape
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() classifies result success messages', () => {
    const usage = {
        input_tokens: 12,
        output_tokens: 5,
        cache_read_input_tokens: 0,
    };
    const msg = {
        type: 'result',
        subtype: 'success',
        session_id: 'abc-123',
        result: 'CODEWORD: APPLE',
        usage,
        total_cost_usd: 0.01234,
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'result');
    assert.equal(out.result, 'CODEWORD: APPLE');
    assert.equal(out.session_id, 'abc-123');
    assert.equal(out.subtype, 'success');
    assert.deepEqual(out.usage, usage);
    assert.equal(out.cost, 0.01234);
    assert.deepEqual(out.raw, msg);
});

// ---------------------------------------------------------------------------
// 11. result with total_cost_usd → cost
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() maps total_cost_usd to cost field', () => {
    const msg = {
        type: 'result',
        subtype: 'success',
        session_id: 's1',
        result: 'ok',
        usage: {},
        total_cost_usd: 0.0195,
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.cost, 0.0195);
    assert.equal(out.total_cost_usd, undefined);
});

// ---------------------------------------------------------------------------
// 12. user message → raw
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() classifies user messages as raw', () => {
    const msg = {
        type: 'user',
        message: {
            role: 'user',
            content: [{ type: 'text', text: 'hi' }],
        },
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'raw');
    assert.deepEqual(out.raw, msg);
});

// ---------------------------------------------------------------------------
// 13. unknown type → raw (NOT 'unknown' per SP1 reviewer fix-6)
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() classifies unknown types as raw', () => {
    const msg = { type: 'foobar', x: 1 };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'raw');
    assert.deepEqual(out.raw, msg);
});

// ---------------------------------------------------------------------------
// 14. __internal.normalizeMessage callable directly with parsed object
// ---------------------------------------------------------------------------

test('__internal.normalizeMessage() accepts parsed object directly', () => {
    const msg = {
        type: 'system',
        subtype: 'init',
        session_id: 'direct-sid',
    };
    const out = normalizeMessage(msg);
    assert.equal(out.type, 'system');
    assert.equal(out.session_id, 'direct-sid');
    assert.equal(out.subtype, 'init');
    assert.deepEqual(out.raw, msg);
});

// ---------------------------------------------------------------------------
// 15. SP2 reviewer MEDIUM: assistant with BOTH tool_use AND tool_result
//     → tool_use precedence pinned (per SP1 contract). Locks the contract so
//     a future "merge both" change can't silently drop tool_results.
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() picks tool_use precedence when assistant carries BOTH tool_use and tool_result (SP1 contract)', () => {
    const toolUse = {
        type: 'tool_use',
        id: 'toolu_BOTH_01',
        name: 'Bash',
        input: { command: 'ls' },
    };
    const toolResult = {
        type: 'tool_result',
        tool_use_id: 'toolu_PRIOR_01',
        content: 'prior output',
    };
    const msg = {
        type: 'assistant',
        message: {
            role: 'assistant',
            content: [toolResult, toolUse],
        },
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    // Per SP1 contract: tool_use > tool_result > text. tool_result is dropped
    // from the classification; raw still carries the full original payload.
    assert.equal(out.type, 'tool_use');
    assert.deepEqual(out.tools, [toolUse]);
    assert.equal(out.results, undefined);
    // The full upstream payload (including tool_result block) is preserved on
    // .raw so the audit trail stays intact even though classification drops it.
    assert.deepEqual(out.raw, msg);
    assert.equal(out.raw.message.content.length, 2);
});

// ---------------------------------------------------------------------------
// 16. SP2 reviewer LOW: assistant with empty content[] → assistant + empty text
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() handles assistant with empty content[] gracefully', () => {
    const msg = {
        type: 'assistant',
        message: { role: 'assistant', content: [] },
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'assistant');
    assert.equal(out.text, '');
    assert.deepEqual(out.raw, msg);
});

// ---------------------------------------------------------------------------
// 17. SP2 reviewer LOW: non-string text block → filtered out, no crash
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() filters out non-string text blocks instead of crashing', () => {
    const msg = {
        type: 'assistant',
        message: {
            role: 'assistant',
            content: [
                { type: 'text', text: null },
                { type: 'text', text: 'real text' },
                { type: 'text', text: 42 },
            ],
        },
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'assistant');
    // null + 42 are filtered; only the real string survives.
    assert.equal(out.text, 'real text');
});

// ---------------------------------------------------------------------------
// 18. SP2 reviewer LOW (extra): result with missing total_cost_usd → cost undefined
// ---------------------------------------------------------------------------

test('parseStreamJsonLine() result without total_cost_usd leaves cost undefined (no crash)', () => {
    const msg = {
        type: 'result',
        subtype: 'success',
        session_id: 's-no-cost',
        result: 'ok',
        usage: { input_tokens: 1, output_tokens: 1 },
        // no total_cost_usd
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'result');
    assert.equal(out.cost, undefined);
    assert.equal(out.result, 'ok');
    assert.equal(out.session_id, 's-no-cost');
});

// ---------------------------------------------------------------------------
// 19. user frame carrying a tool_result block → classify as tool_result.
//     Claude Code emits tool results as `{type:'user', message:{role:'user',
//     content:[{type:'tool_result',...}]}}` (the "user says: here is the tool
//     output" turn). Previously these fell through to the raw fallback and
//     the UI dumped the whole envelope as JSON. Real fixture from DB task
//     2e02dd6e… seq 11 (a Bash ls result).
// ---------------------------------------------------------------------------

test("parseStreamJsonLine() classifies user/tool_result frames as tool_result", () => {
    const toolResult = {
        type: 'tool_result',
        content: 'total 24\ndrwxr-xr-x@  7 liunan  staff   224 Apr 23 09:42 .',
        is_error: false,
        tool_use_id: 'call_function_tfd59vba8kzq_1',
    };
    const msg = {
        type: 'user',
        uuid: '218e5ed7-82c0-4dbf-92ef-2a2eff25ca11',
        message: {
            role: 'user',
            content: [toolResult],
        },
        session_id: '34150251-1ee4-4539-922f-dd23057a7430',
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'tool_result');
    assert.deepEqual(out.results, [toolResult]);
    assert.deepEqual(out.raw, msg);
});

test("parseStreamJsonLine() user frame without tool_result block still falls back to raw", () => {
    // A hypothetical user frame carrying plain text (not seen in claude-code
    // in practice, but the fallback must remain for forward-compat).
    const msg = {
        type: 'user',
        message: { role: 'user', content: [{ type: 'text', text: 'hi' }] },
    };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'raw');
    assert.deepEqual(out.raw, msg);
});

test('Edge case: handles null/undefined JSON values gracefully', () => {
    const msg = { type: 'assistant', message: { role: 'assistant', content: null } };
    const out = parseStreamJsonLine(JSON.stringify(msg));
    assert.equal(out.type, 'assistant');
});

test('Edge case: handles empty/whitespace-only lines', () => {
    assert.equal(parseStreamJsonLine('  \n  '), null);
});

});
