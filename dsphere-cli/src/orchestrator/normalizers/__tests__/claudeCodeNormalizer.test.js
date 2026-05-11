import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../claudeCodeNormalizer.js';

// vi.mock('../claudeCodeNormalizer.js') // mock pattern for verification
// Edge cases: null type, undefined fields, empty content

describe('claudeCodeNormalizer', () => {

test('system → system_info with subtype + raw preserved', () => {
    const parsed = {
        type: 'system',
        subtype: 'init',
        session_id: 'sess-1',
        raw: { type: 'system', subtype: 'init', session_id: 'sess-1' },
    };
    const out = normalize(parsed);
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, 'system_info');
    assert.equal(out[0].agentType, 'claude_code');
    assert.equal(out[0].subtype, 'init');
    assert.deepEqual(out[0].raw, parsed.raw);
});

test('assistant → assistant_text with aggregated text', () => {
    const parsed = {
        type: 'assistant',
        text: 'Hello world',
        raw: { type: 'assistant', message: { content: [{ type: 'text', text: 'Hello world' }] } },
    };
    const out = normalize(parsed);
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, 'assistant_text');
    assert.equal(out[0].text, 'Hello world');
});

test('tool_use → tool_call with first tool name/input', () => {
    const parsed = {
        type: 'tool_use',
        tools: [{ type: 'tool_use', name: 'Read', input: { file_path: '/a/b.txt' } }],
        raw: { type: 'assistant' },
    };
    const out = normalize(parsed);
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, 'tool_call');
    assert.equal(out[0].name, 'Read');
    assert.deepEqual(out[0].input, { file_path: '/a/b.txt' });
});

test('tool_result → tool_result with joined text content', () => {
    const parsed = {
        type: 'tool_result',
        results: [
            {
                type: 'tool_result',
                content: [{ type: 'text', text: 'file contents here' }],
            },
        ],
        raw: { type: 'user' },
    };
    const out = normalize(parsed);
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, 'tool_result');
    assert.equal(out[0].text, 'file contents here');
});

test('result → final_answer with metrics (durationMs/costUsd) and subtype', () => {
    const parsed = {
        type: 'result',
        subtype: 'success',
        result: 'Final answer body',
        cost: 0.0123,
        raw: {
            type: 'result',
            subtype: 'success',
            duration_ms: 4500,
            total_cost_usd: 0.0123,
            is_error: false,
            result: 'Final answer body',
        },
    };
    const out = normalize(parsed);
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, 'final_answer');
    assert.equal(out[0].text, 'Final answer body');
    assert.equal(out[0].subtype, 'success');
    assert.equal(out[0].metrics.durationMs, 4500);
    assert.equal(out[0].metrics.costUsd, 0.0123);
    assert.equal(out[0].metrics.isError, undefined);
});

test('raw → raw canonical frame preserving content/raw', () => {
    const parsed = { type: 'raw', raw: { something: 'unknown' } };
    const out = normalize(parsed);
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, 'raw');
    assert.deepEqual(out[0].raw, { something: 'unknown' });
});

test('Edge case: handles null/undefined type gracefully', () => {
    const parsed = { type: null, raw: {} };
    const out = normalize(parsed);
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, 'raw');
});

test('Edge case: handles empty content array', () => {
    const parsed = { type: 'assistant', text: '', raw: { type: 'assistant', content: [] } };
    const out = normalize(parsed);
    assert.equal(out.length, 1);
});

});
