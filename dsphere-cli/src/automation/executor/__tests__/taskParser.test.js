import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    parsePlannerSuggestedCommands,
    buildMessageTaskSpec,
    buildWebCliRelayTaskSpec,
    splitShellLikeArgs,
    isMultiAgentWorkflowIntent,
    buildMultiAgentFallbackRunnableCommands,
    dedupeRunnableBySignature,
    runMessagePlannerWithLoading
} from '../taskParser.js';

jest.mock('../taskParser.js');

describe('taskParser', () => {
    it('parses dsphere-prefixed planner commands', () => {
        const out = parsePlannerSuggestedCommands({
            suggestions: ['dsphere terminal --cmd "git status"'],
            splitShellLikeArgs: (s) => ['dsphere', 'terminal', '--cmd', 'git status'],
            allowlist: new Set(['terminal']),
            messageText: 'show status'
        });
        assert.equal(out.length, 1);
        assert.equal(out[0].commandName, 'terminal');
        assert.deepEqual(out[0].args, ['--cmd', 'git status']);
    });

    it('browser is no longer in allowlist and rejected by parser', () => {
        const out = parsePlannerSuggestedCommands({
            suggestions: ['browser --goal "open page"'],
            splitShellLikeArgs: (s) => String(s).split(/\s+/),
            allowlist: new Set(['computer', 'browser-extension']),
            messageText: 'open page'
        });
        assert.equal(out.length, 0);
    });

    it('builds task specs for message and relay', () => {
        const msg = buildMessageTaskSpec({ messageText: 'hello' });
        assert.equal(msg.kind, 'message');
        assert.ok(String(msg.taskId).startsWith('msg-'));
        const msgRelay = buildMessageTaskSpec({
            messageText: 'hello',
            flags: { 'relay-job-id': '42' }
        });
        assert.equal(msgRelay.taskId, 'relay-42');
        const relay = buildWebCliRelayTaskSpec({ job: { id: '42', messageText: 'run' } });
        assert.equal(relay.kind, 'web_cli_relay');
        assert.equal(relay.payload.jobId, '42');
    });

    it('splits shell-like args with quoted values', () => {
        const out = splitShellLikeArgs('dsphere terminal --cmd "git status"');
        assert.deepEqual(out, ['dsphere', 'terminal', '--cmd', 'git status']);
    });

    it('detects multi-agent workflow intent from message + classifier', () => {
        const out = isMultiAgentWorkflowIntent({
            messageText: 'open browser then export csv file',
            automationProfile: { classification: { appScope: 'multi_app' } }
        });
        assert.equal(out, true);
    });

    it('builds multi-agent fallback runnable command chain', () => {
        const out = buildMultiAgentFallbackRunnableCommands('open browser and then export csv and run git status');
        assert.ok(Array.isArray(out));
        assert.ok(out.length >= 2);
        assert.equal(out[0].commandName, 'computer');
    });

    it('dedupes runnable commands by signature', () => {
        const out = dedupeRunnableBySignature([
            { commandName: 'file', args: ['--goal', 'x'] },
            { commandName: 'file', args: ['--goal', 'x'] },
            { commandName: 'terminal', args: ['--goal', 'y'] }
        ]);
        assert.equal(out.length, 2);
    });

    it('wraps planner invocation with loading contract', async () => {
        const withLoadingCalls = [];
        const withLoading = async (label, fn, opts) => {
            withLoadingCalls.push({ label, opts });
            return await fn();
        };
        const topAiPlanner = {
            planUnknownCommand: async (payload) => ({ ok: true, payload })
        };
        const out = await runMessagePlannerWithLoading({
            withLoading,
            topAiPlanner,
            plannerPayload: { commandText: 'x' },
            flags: { json: false },
            isRelayProgress: false
        });
        assert.equal(out.ok, true);
        assert.equal(withLoadingCalls.length, 1);
        assert.equal(withLoadingCalls[0].label, 'Task Parser — Translating Message Into DSphere Commands');
        assert.deepEqual(withLoadingCalls[0].opts, { enabled: true, force: false });
    });
});

