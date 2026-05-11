import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

jest.mock('../../commandRegistry.js');

describe('commandNamespace', () => {
    test('command registry resolves flat command names', async () => {
    const { resolveCommandEntry } = await import('../../commandRegistry.js');
    const commands = ['help', 'start', 'stop', 'pid', 'status', 'config', 'signin', 'signout', 'whoami'];
    for (const cmd of commands) {
        const entry = resolveCommandEntry(cmd);
        assert.ok(entry, `flat command "${cmd}" should resolve`);
        assert.ok(typeof entry.handler === 'function', `"${cmd}" handler should be a function`);
    }
});

test('command registry resolves aliases', async () => {
    const { resolveCommandEntry } = await import('../../commandRegistry.js');
    const aliasTests = [
        ['sign-in', 'signin'],
        ['sign-out', 'signout'],
        ['login', 'signin'],
        ['logout', 'signout'],
        ['who', 'whoami'],
        ['--help', 'help'],
        ['-h', 'help'],
        ['models', 'ai-models'],
        ['browser-ext', 'browser-extension'],
        ['rdtask:ls', 'rdtask:list'],
        ['rdtask:new', 'rdtask:create'],
        ['rdtask:rm', 'rdtask:delete'],
        ['extract', 'extractor'],
        ['nav', 'navigate'],
        ['navigator', 'navigate'],
        ['filesystem', 'file'],
        ['fs', 'file'],
    ];
    for (const [alias, expected] of aliasTests) {
        const entry = resolveCommandEntry(alias);
        assert.ok(entry, `alias "${alias}" should resolve`);
        assert.equal(entry.name, expected, `alias "${alias}" should map to "${expected}"`);
    }
});

test('namespace taxonomy is defined', async () => {
    const { COMMAND_NAMESPACES } = await import('../../commandRegistry.js');
    assert.ok(COMMAND_NAMESPACES.runner, 'runner namespace should exist');
    assert.ok(COMMAND_NAMESPACES.task, 'task namespace should exist');
    assert.ok(COMMAND_NAMESPACES.web, 'web namespace should exist');
    assert.ok(COMMAND_NAMESPACES.agent, 'agent namespace should exist');
});

test('namespace subcommands resolve to valid flat entries', async () => {
    const { COMMAND_NAMESPACES, resolveCommandEntry } = await import('../../commandRegistry.js');
    for (const [ns, spec] of Object.entries(COMMAND_NAMESPACES)) {
        for (const [sub, flatName] of Object.entries(spec.subcommands)) {
            const entry = resolveCommandEntry(flatName);
            assert.ok(entry, `${ns}.${sub} -> "${flatName}" should resolve to a registry entry`);
        }
    }
});

test('grouped entries include all non-hidden commands', async () => {
    const { getGroupedEntries, commandEntries } = await import('../../commandRegistry.js');
    const grouped = getGroupedEntries();
    const visibleEntries = commandEntries.filter((e) => !e.hidden);
    const flatGrouped = Object.values(grouped).flat();
    assert.equal(flatGrouped.length, visibleEntries.length, 'all visible entries should appear in grouped output');
});

test('composite namespace key resolves in command map', async () => {
    const { resolveCommandEntry } = await import('../../commandRegistry.js');
    const entry = resolveCommandEntry('runner start');
    assert.ok(entry, '"runner start" composite key should resolve');
    assert.equal(entry.name, 'start');
});

test('command registry returns null for unknown command', async () => {
    const { resolveCommandEntry } = await import('../../commandRegistry.js');
    const entry = resolveCommandEntry('nonexistent-command-xyz');
    assert.equal(entry, undefined);
});

test('command registry handles null/undefined input gracefully', async () => {
    const { resolveCommandEntry } = await import('../../commandRegistry.js');
    assert.equal(resolveCommandEntry(null), undefined);
    assert.equal(resolveCommandEntry(undefined), undefined);
});
});
