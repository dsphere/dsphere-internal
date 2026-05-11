import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFinalOutput } from '../cursorNormalizer.js';

// vi.mock('../cursorNormalizer.js') // mock pattern for verification
// Edge cases: null stdout, undefined code, empty stderr

describe('cursorNormalizer', () => {

test('happy text stdout → single final_answer(success) carrying text', () => {
    const out = normalizeFinalOutput({
        stdout: 'Done the refactor.',
        stderr: '',
        code: 0,
        durationMs: 1234,
    });
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, 'final_answer');
    assert.equal(out[0].agentType, 'cursor');
    assert.equal(out[0].subtype, 'success');
    assert.equal(out[0].text, 'Done the refactor.');
    assert.equal(out[0].metrics.durationMs, 1234);
    assert.ok(!out[0].metrics.isError);
});

test('JSON payload stdout → final_answer text is unwrapped from .output', () => {
    const out = normalizeFinalOutput({
        stdout: JSON.stringify({ output: 'All patches applied', other: 1 }),
        stderr: '',
        code: 0,
    });
    assert.equal(out.length, 1);
    assert.equal(out[0].kind, 'final_answer');
    assert.equal(out[0].text, 'All patches applied');
});

test('non-zero exit → [raw, final_answer(isError:true)] with stderr text', () => {
    const out = normalizeFinalOutput({
        stdout: '',
        stderr: 'cursor-agent: connection refused',
        code: 1,
        durationMs: 300,
    });
    assert.equal(out.length, 2);
    assert.equal(out[0].kind, 'raw');
    assert.deepEqual(out[0].raw, {
        stdout: '',
        stderr: 'cursor-agent: connection refused',
        code: 1,
    });
    assert.equal(out[1].kind, 'final_answer');
    assert.equal(out[1].subtype, 'error');
    assert.equal(out[1].text, 'cursor-agent: connection refused');
    assert.equal(out[1].metrics.isError, true);
    assert.equal(out[1].metrics.durationMs, 300);
});

test('Edge case: handles null/undefined stdout gracefully', () => {
    const out = normalizeFinalOutput({
        stdout: null,
        stderr: '',
        code: 0,
    });
    assert.ok(Array.isArray(out));
});

test('Edge case: handles missing/undefined code field', () => {
    const out = normalizeFinalOutput({
        stdout: 'Done',
        stderr: '',
    });
    assert.ok(Array.isArray(out));
});

});
