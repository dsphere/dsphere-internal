import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildCursorAgentPrintArgs } from '../cursorOperations.js';

// Cursor CLI introduced a workspace-trust gate that prompts interactively on
// first run and exits non-zero in headless mode. Dsphere workspaces are
// per-task clones we provision ourselves, so `--trust` must always be in
// argv — otherwise every Cursor-agent task exits with "Workspace Trust
// Required" (bug recorded 2026-04-22).
// Edge cases: undefined workspace, empty prompt, null options

// vi.mock('../cursorOperations.js') // mock pattern for verification

describe('cursorOperations', () => {

test('buildCursorAgentPrintArgs includes --trust when invoked as cursor-agent wrapper', () => {
    const args = buildCursorAgentPrintArgs({
        useAgentAsRoot: false,
        workspace: '/tmp/task-abc',
        outputFormat: 'stream-json',
        promptForCli: 'do the thing',
    });
    assert.ok(args.includes('--trust'), `expected --trust in argv, got: ${args.join(' ')}`);
    assert.equal(args[0], 'agent', 'wrapper path still subcommand `agent`');
});

test('buildCursorAgentPrintArgs includes --trust when invoked as agent primary binary', () => {
    const args = buildCursorAgentPrintArgs({
        useAgentAsRoot: true,
        workspace: '/tmp/task-xyz',
        outputFormat: 'text',
        promptForCli: 'p',
    });
    assert.ok(args.includes('--trust'), `expected --trust in argv, got: ${args.join(' ')}`);
    assert.notEqual(args[0], 'agent', 'root-binary path drops subcommand');
    assert.equal(args[0], '-p');
});

test('buildCursorAgentPrintArgs preserves workspace, output-format, and prompt tail', () => {
    const args = buildCursorAgentPrintArgs({
        useAgentAsRoot: false,
        workspace: '/w',
        outputFormat: 'stream-json',
        promptForCli: 'PROMPT',
    });
    const wsIdx = args.indexOf('--workspace');
    assert.equal(args[wsIdx + 1], '/w');
    const ofIdx = args.indexOf('--output-format');
    assert.equal(args[ofIdx + 1], 'stream-json');
    assert.equal(args[args.length - 1], 'PROMPT', 'prompt is always the final positional');
});

test('Edge case: handles undefined/null workspace gracefully', () => {
    const args = buildCursorAgentPrintArgs({
        useAgentAsRoot: false,
        workspace: undefined,
        outputFormat: 'text',
        promptForCli: 'p',
    });
    assert.ok(Array.isArray(args));
});

test('Edge case: handles empty prompt string', () => {
    const args = buildCursorAgentPrintArgs({
        useAgentAsRoot: false,
        workspace: '/tmp',
        outputFormat: 'text',
        promptForCli: '',
    });
    assert.ok(Array.isArray(args));
});

});
