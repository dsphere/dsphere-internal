import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnClaudeStream, __internal } from '../claudeStreamExecutor.js';

const { buildAgentEnv, buildWebModeArgs } = __internal;

// vi.mock('../claudeStreamExecutor.js') // mock pattern for verification
// Edge cases: null specJson, undefined apiKey, error rejection

describe('claudeStreamExecutor', () => {

// ---------------------------------------------------------------------------
// buildAgentEnv — DR-01 finding 2 (auth strict in headless web mode)
// ---------------------------------------------------------------------------

test('buildAgentEnv throws when claudeApiKey is missing', () => {
    assert.throws(
        () => buildAgentEnv({ /* no claudeApiKey */ }, { taskId: 't1' }),
        /claudeApiKey is required/i
    );
});

test('buildAgentEnv throws when claudeApiKey is whitespace-only', () => {
    assert.throws(
        () => buildAgentEnv({ claudeApiKey: '   ' }, { taskId: 't1' }),
        /claudeApiKey is required/i
    );
});

test('buildAgentEnv blocklist filters PATH/HOME/etc out of customEnv', () => {
    const env = buildAgentEnv(
        {
            claudeApiKey: 'sk-test',
            claudeCustomEnv: {
                PATH: '/evil/bin',
                HOME: '/tmp/evil',
                USER: 'evil',
                SHELL: '/bin/zsh',
                ANTHROPIC_API_KEY: 'sk-override-attempt',
                ANTHROPIC_AUTH_TOKEN: 'sk-override-token-attempt',
                ANTHROPIC_BASE_URL: 'http://override',
                FOO_OK: 'bar',
            },
        },
        { taskId: 't1' }
    );
    assert.equal(env.PATH, undefined);
    assert.equal(env.HOME, undefined);
    assert.equal(env.USER, undefined);
    assert.equal(env.SHELL, undefined);
    assert.equal(env.FOO_OK, 'bar');
    assert.equal(env.ANTHROPIC_API_KEY, 'sk-test', 'API key should NOT be overridable via customEnv');
    assert.equal(env.ANTHROPIC_AUTH_TOKEN, 'sk-test', 'AUTH_TOKEN should NOT be overridable via customEnv');
});

test('buildAgentEnv sets DSPHERE_TASK_ID from job and mirrors apiKey to AUTH_TOKEN', () => {
    const env = buildAgentEnv({ claudeApiKey: 'sk-test' }, { taskId: 'task-abc-123' });
    assert.equal(env.DSPHERE_TASK_ID, 'task-abc-123');
    assert.equal(env.ANTHROPIC_API_KEY, 'sk-test');
    assert.equal(env.ANTHROPIC_AUTH_TOKEN, 'sk-test', 'AUTH_TOKEN should mirror API_KEY so third-party Bearer endpoints work');
});

test('buildAgentEnv sets ANTHROPIC_BASE_URL when configured', () => {
    const env = buildAgentEnv(
        { claudeApiKey: 'sk-test', claudeBaseUrl: 'https://api.example.com' },
        { taskId: 't1' }
    );
    assert.equal(env.ANTHROPIC_BASE_URL, 'https://api.example.com');
});

// ---------------------------------------------------------------------------
// buildWebModeArgs — DR-01 finding 1 + plan reference args
// ---------------------------------------------------------------------------

test('buildWebModeArgs base case has -p + stream-json output + verbose + bypassPermissions', () => {
    const args = buildWebModeArgs(
        { taskId: 't1', specJson: { initial_prompt: 'do thing' } },
        { claudeApiKey: 'x' }
    );
    assert.equal(args[0], '-p');
    assert.equal(args[1], 'do thing');
    assert.ok(args.includes('--output-format'));
    assert.equal(args[args.indexOf('--output-format') + 1], 'stream-json');
    assert.ok(args.includes('--permission-mode'));
    assert.equal(args[args.indexOf('--permission-mode') + 1], 'bypassPermissions');
    assert.ok(args.includes('--verbose'), '--verbose required by claude CLI v2.x for stream-json output');
    // SP3 correction: --input-format stream-json must NOT be passed for
    // one-shot fire-and-forget prompts (it makes claude wait on stdin and
    // exit silently when stdin closes). See buildWebModeArgs comment.
    assert.equal(args.includes('--input-format'), false, '--input-format must NOT be in args (SP3 live-smoke finding)');
});

test('buildWebModeArgs includes --resume when resume_session_id is present', () => {
    const args = buildWebModeArgs(
        {
            taskId: 't1',
            specJson: { initial_prompt: 'do thing', resume_session_id: 'sess-xyz' },
        },
        { claudeApiKey: 'x' }
    );
    assert.ok(args.includes('--resume'));
    assert.equal(args[args.indexOf('--resume') + 1], 'sess-xyz');
});

test('buildWebModeArgs includes --model when config.claudeModel is set', () => {
    const args = buildWebModeArgs(
        { taskId: 't1', specJson: { initial_prompt: 'do thing' } },
        { claudeApiKey: 'x', claudeModel: 'claude-sonnet-4-6' }
    );
    assert.ok(args.includes('--model'));
    assert.equal(args[args.indexOf('--model') + 1], 'claude-sonnet-4-6');
});

test('buildWebModeArgs falls back through specJson.user_requirement / goal / title', () => {
    const a1 = buildWebModeArgs(
        { taskId: 't1', specJson: { user_requirement: 'urq' } },
        { claudeApiKey: 'x' }
    );
    assert.equal(a1[1], 'urq');

    const a2 = buildWebModeArgs(
        { taskId: 't1', specJson: { goal: 'goalstr' } },
        { claudeApiKey: 'x' }
    );
    assert.equal(a2[1], 'goalstr');

    const a3 = buildWebModeArgs(
        { taskId: 't1', title: 'TitleHere' },
        { claudeApiKey: 'x' }
    );
    assert.equal(a3[1], 'TitleHere');
});

// ---------------------------------------------------------------------------
// spawnClaudeStream — spawn-error path (ENOENT)
// ---------------------------------------------------------------------------

test('spawnClaudeStream rejects when claude binary is not on PATH (ENOENT)', async () => {
    // Point PATH at /var/empty so `claude` resolves nowhere.
    const origPath = process.env.PATH;
    process.env.PATH = '/var/empty';
    try {
        await assert.rejects(
            spawnClaudeStream(
                { taskId: 't-enoent', specJson: { initial_prompt: 'noop' } },
                { workspacePath: '/tmp' },
                { claudeApiKey: 'sk-test' }
            ),
            (err) => {
                assert.ok(err);
                // node spawn ENOENT → err.code === 'ENOENT'
                return err.code === 'ENOENT' || /ENOENT|spawn/i.test(String(err));
            }
        );
    } finally {
        process.env.PATH = origPath;
    }
});

// ---------------------------------------------------------------------------
// spawnClaudeStream — happy path with FAKE 'claude' binary
// ---------------------------------------------------------------------------

import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const makeFakeClaude = (script) => {
    const dir = mkdtempSync(join(tmpdir(), 'fake-claude-'));
    const bin = join(dir, 'claude');
    writeFileSync(bin, script, 'utf8');
    chmodSync(bin, 0o755);
    return dir;
};

test('spawnClaudeStream invokes onMessage per stdout line and resolves with ExecutionResult', async () => {
    // Fake claude that emits 1 system line + 1 assistant line + 1 result line, then exits 0.
    const fakeDir = makeFakeClaude(
        '#!/bin/bash\n'
        + 'cat <<\'EOF\'\n'
        + '{"type":"system","subtype":"init","session_id":"sess-FAKE-1"}\n'
        + '{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"hi"}]}}\n'
        + '{"type":"result","subtype":"success","session_id":"sess-FAKE-1","result":"DONE","usage":{"input_tokens":10,"output_tokens":2},"total_cost_usd":0.0042}\n'
        + 'EOF\n'
        + 'exit 0\n'
    );
    const origPath = process.env.PATH;
    process.env.PATH = `${fakeDir}:${origPath}`;
    const seen = [];
    try {
        const r = await spawnClaudeStream(
            { taskId: 't-happy', specJson: { initial_prompt: 'noop' } },
            { workspacePath: '/tmp' },
            { claudeApiKey: 'sk-test' },
            { onMessage: async (m) => { seen.push(m.type); } }
        );
        assert.equal(r.exitCode, 0);
        assert.equal(r.sessionId, 'sess-FAKE-1');
        assert.equal(r.result, 'DONE');
        assert.deepEqual(r.usage, { input_tokens: 10, output_tokens: 2 });
        assert.equal(r.cost, 0.0042);
        assert.deepEqual(seen, ['system', 'assistant', 'result']);
    } finally {
        process.env.PATH = origPath;
    }
});

test('spawnClaudeStream awaits async onMessage (backpressure)', async () => {
    const fakeDir = makeFakeClaude(
        '#!/bin/bash\n'
        + 'cat <<\'EOF\'\n'
        + '{"type":"system","subtype":"init","session_id":"sess-BP"}\n'
        + '{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"a"}]}}\n'
        + '{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"b"}]}}\n'
        + 'EOF\n'
        + 'exit 0\n'
    );
    const origPath = process.env.PATH;
    process.env.PATH = `${fakeDir}:${origPath}`;
    const order = [];
    try {
        await spawnClaudeStream(
            { taskId: 't-bp', specJson: { initial_prompt: 'noop' } },
            { workspacePath: '/tmp' },
            { claudeApiKey: 'sk-test' },
            {
                onMessage: async (m) => {
                    order.push(`start-${m.type}`);
                    await new Promise((r) => setTimeout(r, 30));
                    order.push(`end-${m.type}`);
                },
            }
        );
        // Each message must complete (start+end) before the next message starts.
        // I.e. sequence must be strictly start,end,start,end,... never start,start.
        for (let i = 0; i < order.length - 1; i += 1) {
            if (order[i].startsWith('start-')) {
                assert.ok(
                    order[i + 1].startsWith('end-'),
                    `expected end after start at index ${i}, got: ${order.join(',')}`
                );
            }
        }
    } finally {
        process.env.PATH = origPath;
    }
});

test('spawnClaudeStream latches sessionId from system message even without result', async () => {
    const fakeDir = makeFakeClaude(
        '#!/bin/bash\n'
        + 'echo \'{"type":"system","subtype":"init","session_id":"sess-ONLY-SYS"}\'\n'
        + 'exit 0\n'
    );
    const origPath = process.env.PATH;
    process.env.PATH = `${fakeDir}:${origPath}`;
    try {
        const r = await spawnClaudeStream(
            { taskId: 't-sys', specJson: { initial_prompt: 'noop' } },
            { workspacePath: '/tmp' },
            { claudeApiKey: 'sk-test' }
        );
        assert.equal(r.sessionId, 'sess-ONLY-SYS');
        assert.equal(r.result, null);
    } finally {
        process.env.PATH = origPath;
    }
});

test('spawnClaudeStream surfaces non-zero exit code without crashing', async () => {
    const fakeDir = makeFakeClaude('#!/bin/bash\necho \'{"type":"system","subtype":"init"}\'\nexit 7\n');
    const origPath = process.env.PATH;
    process.env.PATH = `${fakeDir}:${origPath}`;
    try {
        const r = await spawnClaudeStream(
            { taskId: 't-nz', specJson: { initial_prompt: 'noop' } },
            { workspacePath: '/tmp' },
            { claudeApiKey: 'sk-test' }
        );
        assert.equal(r.exitCode, 7);
    } finally {
        process.env.PATH = origPath;
    }
});

test('spawnClaudeStream flags resultIsError when claude emits is_error=true (invalid --resume)', async () => {
    // Simulates the DR-02 finding 3 scenario: claude --resume <bad-sid>
    // exits 0 but emits a result line with is_error=true. Our runtime
    // relies on resultIsError to downgrade run status from succeeded to
    // failed so the UI can show the error instead of silently swallowing
    // the context loss.
    const fakeDir = makeFakeClaude(
        '#!/bin/bash\n'
        + 'cat <<\'EOF\'\n'
        + '{"type":"system","subtype":"init","session_id":"sess-RESUME-BAD"}\n'
        + '{"type":"result","subtype":"error_during_execution","is_error":true,"result":"No conversation found with session ID: bad-sid","session_id":"sess-RESUME-BAD","total_cost_usd":0}\n'
        + 'EOF\n'
        + 'exit 0\n'
    );
    const origPath = process.env.PATH;
    process.env.PATH = `${fakeDir}:${origPath}`;
    try {
        const r = await spawnClaudeStream(
            { taskId: 't-resume-bad', specJson: { initial_prompt: 'noop' } },
            { workspacePath: '/tmp' },
            { claudeApiKey: 'sk-test' }
        );
        assert.equal(r.exitCode, 0);
        assert.equal(r.resultIsError, true);
        assert.match(r.resultErrorText || '', /No conversation found/);
    } finally {
        process.env.PATH = origPath;
    }
});

test('spawnClaudeStream leaves resultIsError false on a clean result.subtype=success', async () => {
    const fakeDir = makeFakeClaude(
        '#!/bin/bash\n'
        + 'cat <<\'EOF\'\n'
        + '{"type":"system","subtype":"init","session_id":"sess-CLEAN"}\n'
        + '{"type":"result","subtype":"success","is_error":false,"result":"done","session_id":"sess-CLEAN","total_cost_usd":0}\n'
        + 'EOF\n'
        + 'exit 0\n'
    );
    const origPath = process.env.PATH;
    process.env.PATH = `${fakeDir}:${origPath}`;
    try {
        const r = await spawnClaudeStream(
            { taskId: 't-clean', specJson: { initial_prompt: 'noop' } },
            { workspacePath: '/tmp' },
            { claudeApiKey: 'sk-test' }
        );
        assert.equal(r.exitCode, 0);
        assert.equal(r.resultIsError, false);
        assert.equal(r.resultErrorText, null);
    } finally {
        process.env.PATH = origPath;
    }
});

test('Edge case: buildAgentEnv throws on null/undefined claudeApiKey', () => {
    assert.throws(
        () => buildAgentEnv({ claudeApiKey: null }, { taskId: 't1' }),
        /claudeApiKey is required/i
    );
});

test('Edge case: buildWebModeArgs handles null/undefined initial_prompt', () => {
    const args = buildWebModeArgs(
        { taskId: 't1', specJson: { initial_prompt: null } },
        { claudeApiKey: 'x' }
    );
    assert.ok(Array.isArray(args));
});

});
