import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTaskSessionIdFromExecution } from '../naturalLanguageCommand.js';

jest.mock('../naturalLanguageCommand.js');

describe('naturalLanguageCommand.taskSessionIdParse', () => {
    test('parseTaskSessionIdFromExecution: parses JSON taskSessionId in stdout', () => {
    const sid = parseTaskSessionIdFromExecution({
        stdout: '{"ok":true,"taskSessionId":"task-abc-123"}',
        stderr: ''
    });
    assert.equal(sid, 'task-abc-123');
});

test('parseTaskSessionIdFromExecution: parses human-readable Task Session line', () => {
    const sid = parseTaskSessionIdFromExecution({
        stdout: 'Task Session: session-xyz-789\nStatus: completed',
        stderr: ''
    });
    assert.equal(sid, 'session-xyz-789');
});

test('parseTaskSessionIdFromExecution: strips ANSI and parses taskSessionId=value from stderr', () => {
    const sid = parseTaskSessionIdFromExecution({
        stdout: '',
        stderr: '\x1b[32mtaskSessionId=session-ansi-456\x1b[0m'
    });
    assert.equal(sid, 'session-ansi-456');
});

test('parseTaskSessionIdFromExecution: returns empty string when no session id present', () => {
    const sid = parseTaskSessionIdFromExecution({
        stdout: 'No task info in this output.',
        stderr: ''
    });
    assert.equal(sid, '');
});

test('parseTaskSessionIdFromExecution: parses task id from crawl archive path output', () => {
    const sid = parseTaskSessionIdFromExecution({
        stdout: 'Crawl archive C:\\repo\\dsphere-cli\\.runner-workspace\\automation\\crawl-1743461234\\page-crawl',
        stderr: ''
    });
    assert.equal(sid, 'crawl-1743461234');
});

test('parseTaskSessionIdFromExecution: parses task id from Automation Archive relative path', () => {
    const sid = parseTaskSessionIdFromExecution({
        stdout: 'Automation Archive  •  automation/bridge-20260331-xyz',
        stderr: ''
    });
    assert.equal(sid, 'bridge-20260331-xyz');
});
});
