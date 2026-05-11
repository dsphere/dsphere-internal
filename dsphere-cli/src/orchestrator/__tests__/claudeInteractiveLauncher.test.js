import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { spawnClaudeInteractive, __internal } from '../claudeInteractiveLauncher.js';

const { buildTerminalModeArgs, buildInteractiveEnv } = __internal;

// vi.mock('../claudeInteractiveLauncher.js') // mock pattern for verification
// Edge cases: null taskId, undefined config, empty env

describe('claudeInteractiveLauncher', () => {

// ---------------------------------------------------------------------------
// buildTerminalModeArgs
// ---------------------------------------------------------------------------

test('buildTerminalModeArgs base case returns empty array (no -p, no output-format)', () => {
    const args = buildTerminalModeArgs({});
    assert.deepEqual(args, []);
});

test('buildTerminalModeArgs adds --model when configured', () => {
    const args = buildTerminalModeArgs({ claudeModel: 'claude-opus-4-7' });
    assert.deepEqual(args, ['--model', 'claude-opus-4-7']);
});

test('buildTerminalModeArgs ignores empty/whitespace claudeModel', () => {
    assert.deepEqual(buildTerminalModeArgs({ claudeModel: '' }), []);
    assert.deepEqual(buildTerminalModeArgs({ claudeModel: '   ' }), []);
});

// ---------------------------------------------------------------------------
// buildInteractiveEnv — DR-01 finding 2 (asymmetric: web strict, terminal lax)
// ---------------------------------------------------------------------------

test('buildInteractiveEnv does NOT throw on missing claudeApiKey (asymmetric vs web mode)', () => {
    // Should not throw — OAuth fallback is acceptable in TTY mode.
    const env = buildInteractiveEnv({ /* no claudeApiKey */ }, { taskId: 't1' });
    assert.equal(env.ANTHROPIC_API_KEY, undefined);
    assert.equal(env.ANTHROPIC_AUTH_TOKEN, undefined);
    assert.equal(env.DSPHERE_TASK_ID, 't1');
});

test('buildInteractiveEnv passes claudeApiKey through when provided (mirrored to AUTH_TOKEN)', () => {
    const env = buildInteractiveEnv(
        { claudeApiKey: 'sk-int-test', claudeBaseUrl: 'https://api.example' },
        { taskId: 't1' }
    );
    assert.equal(env.ANTHROPIC_API_KEY, 'sk-int-test');
    assert.equal(env.ANTHROPIC_AUTH_TOKEN, 'sk-int-test', 'AUTH_TOKEN should mirror API_KEY for third-party endpoints');
    assert.equal(env.ANTHROPIC_BASE_URL, 'https://api.example');
});

test('buildInteractiveEnv applies blocklist to claudeCustomEnv', () => {
    const env = buildInteractiveEnv(
        {
            claudeCustomEnv: {
                PATH: '/evil',
                HOME: '/tmp/evil',
                USER: 'evil',
                SHELL: '/bin/zsh',
                ANTHROPIC_API_KEY: 'sk-leak',
                ANTHROPIC_AUTH_TOKEN: 'sk-leak-token',
                ANTHROPIC_BASE_URL: 'http://leak',
                CUSTOM_OK: 'ok',
            },
        },
        { taskId: 't1' }
    );
    assert.equal(env.PATH, undefined);
    assert.equal(env.HOME, undefined);
    assert.equal(env.USER, undefined);
    assert.equal(env.SHELL, undefined);
    assert.equal(env.ANTHROPIC_API_KEY, undefined);
    assert.equal(env.ANTHROPIC_AUTH_TOKEN, undefined);
    assert.equal(env.ANTHROPIC_BASE_URL, undefined);
    assert.equal(env.CUSTOM_OK, 'ok');
});

// ---------------------------------------------------------------------------
// spawnClaudeInteractive — happy path with FAKE 'claude' binary
// ---------------------------------------------------------------------------

const makeFakeClaude = (script) => {
    const dir = mkdtempSync(join(tmpdir(), 'fake-claude-int-'));
    const bin = join(dir, 'claude');
    writeFileSync(bin, script, 'utf8');
    chmodSync(bin, 0o755);
    return dir;
};

test('spawnClaudeInteractive returns { exitCode: 0, sessionId: null } on clean exit', async () => {
    const fakeDir = makeFakeClaude('#!/bin/bash\nexit 0\n');
    const origPath = process.env.PATH;
    process.env.PATH = `${fakeDir}:${origPath}`;
    try {
        const r = await spawnClaudeInteractive(
            { taskId: 't-int' },
            { workspacePath: '/tmp' },
            { /* no claudeApiKey — must NOT throw */ }
        );
        assert.equal(r.exitCode, 0);
        assert.equal(r.sessionId, null);
    } finally {
        process.env.PATH = origPath;
    }
});

test('spawnClaudeInteractive surfaces non-zero exit code', async () => {
    const fakeDir = makeFakeClaude('#!/bin/bash\nexit 3\n');
    const origPath = process.env.PATH;
    process.env.PATH = `${fakeDir}:${origPath}`;
    try {
        const r = await spawnClaudeInteractive(
            { taskId: 't-int-nz' },
            { workspacePath: '/tmp' },
            {}
        );
        assert.equal(r.exitCode, 3);
        assert.equal(r.sessionId, null);
    } finally {
        process.env.PATH = origPath;
    }
});

test('Edge case: buildTerminalModeArgs handles null/undefined claudeModel', () => {
    const args = buildTerminalModeArgs({ claudeModel: null });
    assert.deepEqual(args, []);
});

test('Edge case: buildInteractiveEnv handles empty taskId', () => {
    const env = buildInteractiveEnv({}, { taskId: '' });
    assert.ok(env);
});

});
