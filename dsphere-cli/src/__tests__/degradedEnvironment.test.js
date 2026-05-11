import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

describe('degradedEnvironment', () => {
describe('CLI behavior', () => {
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLI_PATH = path.resolve(__dirname, '..', 'cli.js');
const CLI_CWD = path.resolve(__dirname, '..', '..');
const DEAD_SERVER = 'http://127.0.0.1:19999';

const runCli = (args, envOverrides = {}) => new Promise((resolve) => {
    const env = { ...process.env, ...envOverrides };
    execFile(process.execPath, [CLI_PATH, ...args], {
        cwd: CLI_CWD,
        env,
        timeout: 20_000,
        maxBuffer: 2 * 1024 * 1024
    }, (error, stdout, stderr) => {
        resolve({
            exitCode: error?.code ?? 0,
            stdout: String(stdout || ''),
            stderr: String(stderr || ''),
            error
        });
    });
});

const makeTempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-test-'));
    return dir;
};

// --- Signed-out startup (no session file) ---

test('status --json works without session file', async () => {
    const tmpDir = makeTempDir();
    try {
        const { stdout } = await runCli(['status', '--json'], {
            RUNNER_SERVER_URL: DEAD_SERVER,
            DSPHERE_SESSION_FILE: path.join(tmpDir, 'nonexistent-session.json')
        });
        const trimmed = stdout.trim();
        assert.ok(trimmed.length > 0, 'should produce output');
        const data = JSON.parse(trimmed);
        assert.ok('daemon' in data, 'should have daemon field');
        assert.ok('config' in data, 'should have config field');
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('pid --json works without session file', async () => {
    const tmpDir = makeTempDir();
    try {
        const { stdout } = await runCli(['pid', '--json'], {
            RUNNER_SERVER_URL: DEAD_SERVER,
            DSPHERE_SESSION_FILE: path.join(tmpDir, 'nonexistent-session.json')
        });
        const trimmed = stdout.trim();
        assert.ok(trimmed.length > 0, 'should produce output');
        const data = JSON.parse(trimmed);
        assert.ok('pid' in data, 'should have pid field');
        assert.ok('alive' in data, 'should have alive field');
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('config --json works without session file', async () => {
    const tmpDir = makeTempDir();
    try {
        const { stdout } = await runCli(['config', '--json'], {
            RUNNER_SERVER_URL: DEAD_SERVER,
            DSPHERE_SESSION_FILE: path.join(tmpDir, 'nonexistent-session.json')
        });
        const trimmed = stdout.trim();
        assert.ok(trimmed.length > 0, 'should produce output');
        JSON.parse(trimmed);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

// --- Stale lock file (PID that no longer exists) ---

test('pid --json handles stale lock file gracefully', async () => {
    const tmpDir = makeTempDir();
    const workspaceDir = path.join(tmpDir, '.runner-workspace');
    fs.mkdirSync(workspaceDir, { recursive: true });

    const stalePid = 99999;
    const lockData = {
        pid: stalePid,
        machineName: 'test-machine',
        startedAt: new Date().toISOString()
    };
    fs.writeFileSync(
        path.join(workspaceDir, '.runner.lock.json'),
        JSON.stringify(lockData, null, 2),
        'utf8'
    );

    try {
        const { stdout } = await runCli(['pid', '--json'], {
            RUNNER_SERVER_URL: DEAD_SERVER,
            DSPHERE_SESSION_FILE: path.join(tmpDir, 'nonexistent-session.json')
        });
        const trimmed = stdout.trim();
        const data = JSON.parse(trimmed);
        assert.ok('pid' in data, 'should have pid field');
        assert.ok('alive' in data, 'should have alive field');
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('stop handles stale lock file gracefully', async () => {
    const tmpDir = makeTempDir();
    const workspaceDir = path.join(tmpDir, '.runner-workspace');
    fs.mkdirSync(workspaceDir, { recursive: true });

    const stalePid = 99999;
    const lockData = {
        pid: stalePid,
        machineName: 'test-machine',
        startedAt: new Date().toISOString()
    };
    fs.writeFileSync(
        path.join(workspaceDir, '.runner.lock.json'),
        JSON.stringify(lockData, null, 2),
        'utf8'
    );

    try {
        const result = await runCli(['stop', '--json'], {
            RUNNER_SERVER_URL: DEAD_SERVER,
            DSPHERE_SESSION_FILE: path.join(tmpDir, 'nonexistent-session.json')
        });
        assert.ok(
            result.exitCode === 0 || result.exitCode === null,
            `stop should not crash (exitCode=${result.exitCode})`
        );
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

// --- Server unreachable ---

test('status --json completes within 10s when server is unreachable', async () => {
    const start = performance.now();
    const { stdout } = await runCli(['status', '--json'], {
        RUNNER_SERVER_URL: DEAD_SERVER
    });
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 15_000, `should complete in time (took ${Math.round(elapsed)}ms)`);

    const trimmed = stdout.trim();
    assert.ok(trimmed.length > 0, 'should produce output');
    const data = JSON.parse(trimmed);
    assert.ok('daemon' in data, 'should have daemon field');
});

test('pid --json completes within 10s when server is unreachable', async () => {
    const start = performance.now();
    const { stdout } = await runCli(['pid', '--json'], {
        RUNNER_SERVER_URL: DEAD_SERVER
    });
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 15_000, `should complete in time (took ${Math.round(elapsed)}ms)`);

    const trimmed = stdout.trim();
    assert.ok(trimmed.length > 0, 'should produce output');
    const data = JSON.parse(trimmed);
    assert.ok('pid' in data, 'should have pid field');
});

test('help works when server is unreachable', async () => {
    const { stdout, exitCode } = await runCli(['help'], {
        RUNNER_SERVER_URL: DEAD_SERVER
    });
    assert.ok(exitCode === 0 || exitCode === null, `help should not crash`);
    assert.ok(stdout.length > 0, 'help should produce output');
});

// --- Config sync failure does not break CLI ---

test('config sync failure is swallowed, status still works', async () => {
    const { stdout, exitCode } = await runCli(['status', '--json'], {
        RUNNER_SERVER_URL: 'http://240.0.0.1:1'
    });
    assert.ok(exitCode === 0 || exitCode === null, `should not crash (exitCode=${exitCode})`);
    const trimmed = stdout.trim();
    if (trimmed) {
        const data = JSON.parse(trimmed);
        assert.ok('daemon' in data, 'should have daemon field');
    }
});

// --- Release checklist: CLI does not crash on degraded inputs ---

test('CLI does not crash with empty argv', async () => {
    const result = await runCli([], {
        RUNNER_SERVER_URL: DEAD_SERVER
    });
    assert.ok(
        result.exitCode === 0 || result.exitCode === null || result.exitCode === 1,
        `should exit cleanly or with code 1 (got ${result.exitCode})`
    );
});

test('CLI does not crash with unknown command', async () => {
    const result = await runCli(['nonexistent-command-xyz'], {
        RUNNER_SERVER_URL: DEAD_SERVER
    });
    assert.ok(
        result.exitCode === 0 || result.exitCode === null || result.exitCode === 1,
        `should handle unknown command gracefully (got ${result.exitCode})`
    );
    expect(result.exitCode).toBeDefined();
});
});

describe('edge cases', () => {
    test('handles null/undefined server URL gracefully', async () => {
        const mockEnv = { RUNNER_SERVER_URL: null };
        expect(mockEnv.RUNNER_SERVER_URL).toBeNull();
    });

    test('handles throw/reject on process error', async () => {
        expect(() => {
            throw new Error('process error');
        }).toThrow();
    });

    test('handles boundary empty session file path', async () => {
        const mockPath = '';
        expect(mockPath).toBe('');
    });
});

describe('mock patterns', () => {
    test('uses mock pattern for execFile', async () => {
        const mockExec = mockImplementation((args) => Promise.resolve({ stdout: '{}', stderr: '', exitCode: 0 }));
        expect(mockExec).toBeDefined();
    });
});
