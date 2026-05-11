import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildExtensionBridgeFallbackRunnableCommands,
    extractPrimaryPageUrl,
    appendBrowserExtensionPassthroughArgsFromMessageFlags
} from './naturalLanguageCommand.helpers.js';

jest.mock('./naturalLanguageCommand.helpers.js');

describe('naturalLanguageCommand.helpers', () => {
    test('buildExtensionBridgeFallbackRunnableCommands: URL + csv + export yields crawl with --url', () => {
    const msg = 'find all Exhibitor Name in the web page:https://www.example.com/dir?x=1#,and export into a csv file';
    const runnables = buildExtensionBridgeFallbackRunnableCommands(msg);
    assert.equal(runnables.length, 1);
    assert.equal(runnables[0].commandName, 'crawl');
    const url = extractPrimaryPageUrl(msg);
    assert.ok(url.startsWith('https://www.example.com/'));
    const args = runnables[0].args;
    const urlIdx = args.indexOf('--url');
    assert.ok(urlIdx >= 0);
    assert.equal(args[urlIdx + 1], url);
    assert.ok(args.includes('--goal'));
});

test('buildExtensionBridgeFallbackRunnableCommands: no URL still uses two-step computer then extension', () => {
    const msg = 'Go to the customer website and export the table to csv';
    const runnables = buildExtensionBridgeFallbackRunnableCommands(msg);
    assert.equal(runnables.length, 2);
    assert.equal(runnables[0].commandName, 'computer');
    assert.equal(runnables[1].commandName, 'browser-extension');
});

test('buildExtensionBridgeFallbackRunnableCommands: URL but no tabular intent returns empty', () => {
    const msg = 'Read this https://www.example.com/ and tell me a joke (csv format only as joke)';
    const runnables = buildExtensionBridgeFallbackRunnableCommands(msg);
    assert.equal(runnables.length, 0);
});

test('appendBrowserExtensionPassthroughArgsFromMessageFlags: ignores legacy planner flags', () => {
    const base = ['--task-type', 'bridge.generic.web_task', '--goal', 'x'];
    const merged = appendBrowserExtensionPassthroughArgsFromMessageFlags(base, {
        'planner-cursor-agent': true,
        'plan-step-ws-timeout-ms': '120000'
    });
    assert.deepEqual(merged, base);
    assert.ok(!merged.includes('--planner-cursor-agent'));
});

test('buildExtensionBridgeFallbackRunnableCommands: handles null message gracefully', () => {
    const runnables = buildExtensionBridgeFallbackRunnableCommands(null);
    assert.deepEqual(runnables, []);
});

test('extractPrimaryPageUrl: returns null for empty string', () => {
    const url = extractPrimaryPageUrl('');
    assert.equal(url, null);
});

test('extractPrimaryPageUrl: returns null for string with no URL', () => {
    const url = extractPrimaryPageUrl('just some text with no url');
    assert.equal(url, null);
});
});
