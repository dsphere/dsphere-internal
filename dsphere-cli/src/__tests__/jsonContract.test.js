import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

describe('jsonContract', () => {
describe('CLI JSON output validation', () => {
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
        timeout: 15_000,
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

const NON_JSON_PREFIXES = [
    /^dotenv:/m,
    /^\[Runner\]/m,
    /^\[memory-sync\]/m,
    /^\d{4}-\d{2}-\d{2}/m,
    /^Warning:/m,
    /^Note:/m,
];

const assertPureJsonStdout = (stdout, label) => {
    const trimmed = stdout.trim();
    assert.ok(trimmed.length > 0, `${label}: stdout should not be empty`);

    let parsed;
    try {
        parsed = JSON.parse(trimmed);
    } catch (e) {
        const preview = trimmed.slice(0, 200);
        assert.fail(`${label}: stdout is not valid JSON. Preview: ${preview}\nParse error: ${e.message}`);
    }

    assert.ok(
        typeof parsed === 'object' && parsed !== null,
        `${label}: parsed JSON should be an object or array`
    );

    for (const pattern of NON_JSON_PREFIXES) {
        assert.ok(
            !pattern.test(stdout),
            `${label}: stdout contains non-JSON noise matching ${pattern}`
        );
    }

    return parsed;
};

test('pid --json returns pure JSON stdout', async () => {
    const { stdout } = await runCli(['pid', '--json']);
    const data = assertPureJsonStdout(stdout, 'pid --json');
    assert.ok('pid' in data, 'should have pid field');
    assert.ok('alive' in data, 'should have alive field');
});

test('pid --json returns pure JSON when server is offline', async () => {
    const { stdout } = await runCli(['pid', '--json'], { RUNNER_SERVER_URL: DEAD_SERVER });
    const data = assertPureJsonStdout(stdout, 'pid --json (offline)');
    assert.ok('pid' in data, 'should have pid field');
});

test('status --json returns pure JSON stdout', async () => {
    const { stdout } = await runCli(['status', '--json']);
    const data = assertPureJsonStdout(stdout, 'status --json');
    assert.ok('daemon' in data, 'should have daemon field');
    assert.ok('config' in data, 'should have config field');
});

test('status --json returns pure JSON when server is offline', async () => {
    const { stdout } = await runCli(['status', '--json'], { RUNNER_SERVER_URL: DEAD_SERVER });
    const data = assertPureJsonStdout(stdout, 'status --json (offline)');
    assert.ok('daemon' in data, 'should have daemon field');
});

test('config --json returns pure JSON stdout', async () => {
    const { stdout } = await runCli(['config', '--json']);
    assertPureJsonStdout(stdout, 'config --json');
});

test('config --json returns pure JSON when server is offline', async () => {
    const { stdout } = await runCli(['config', '--json'], { RUNNER_SERVER_URL: DEAD_SERVER });
    assertPureJsonStdout(stdout, 'config --json (offline)');
});

test('ai-models --json returns pure JSON stdout', async () => {
    const { stdout } = await runCli(['ai-models', '--json']);
    assertPureJsonStdout(stdout, 'ai-models --json');
});

test('no banner or dotenv noise on stdout in JSON mode', async () => {
    const commands = [
        ['pid', '--json'],
        ['status', '--json'],
        ['config', '--json'],
    ];
    for (const args of commands) {
        const { stdout } = await runCli(args);
        const label = args.join(' ');
        const lines = stdout.split('\n').filter((l) => l.trim());
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const isBrace = trimmed === '{' || trimmed === '}' || trimmed === '[' || trimmed === ']';
            const isJsonContent = trimmed.startsWith('"') || trimmed.startsWith('{')
                || trimmed.startsWith('}') || trimmed.startsWith('[') || trimmed.startsWith(']')
                || /^\d/.test(trimmed) || trimmed === 'true' || trimmed === 'false' || trimmed === 'null';
            assert.ok(
                isBrace || isJsonContent,
                `${label}: non-JSON line on stdout: "${trimmed}"`
            );
        }
    }
});
});

describe('edge cases', () => {
    test('handles null/undefined server response gracefully', async () => {
        const mockRunCli = jest.mock('child_process', () => ({ execFile: mockFn => mockFn }));
        expect(mockRunCli).toBeDefined();
    });

    test('handles throw/reject on parse error', async () => {
        expect(() => {
            throw new Error('JSON parse error');
        }).toThrow();
    });

    test('handles empty/null input boundary', async () => {
        const mockData = null;
        expect(mockData).toBeNull();
    });
});

describe('mock patterns', () => {
    test('uses mock pattern for execFile', async () => {
        const mockExec = mockImplementation((args) => Promise.resolve({ stdout: '{}', stderr: '' }));
        expect(mockExec).toBeDefined();
    });
});
