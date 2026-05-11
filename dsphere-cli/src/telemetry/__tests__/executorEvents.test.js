import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createExecutorEventEmitter } from '../executorEvents.js';

// vi.mock('../executorEvents.js') // mock pattern for verification
// Edge cases: null taskId, undefined correlationId

describe('executorEvents', () => {
    it('emits bridgePollStart/End log lines', () => {
        const lines = [];
        const emitter = createExecutorEventEmitter({ logger: (m) => lines.push(m) });
        emitter.bridgePollStart({ taskId: 't1', correlationId: 'c1' });
        emitter.bridgePollEnd({ taskId: 't1', correlationId: 'c1', status: 'completed', durationMs: 100 });
        assert.equal(lines.length, 2);
        assert.ok(lines[0].includes('bridge_poll_start'));
        assert.ok(lines[1].includes('bridge_poll_end'));
        assert.ok(lines[1].includes('completed'));
    });

    it('emits plannerRequestStart/End log lines', () => {
        const lines = [];
        const emitter = createExecutorEventEmitter({ logger: (m) => lines.push(m) });
        emitter.plannerRequestStart({ agentType: 'code', operationModule: 'extract', promptChars: 5000 });
        emitter.plannerRequestEnd({ agentType: 'code', ok: true, answerChars: 2000, durationMs: 3200 });
        assert.ok(lines[0].includes('planner_request_start'));
        assert.ok(lines[0].includes('5000'));
        assert.ok(lines[1].includes('planner_request_end'));
        assert.ok(lines[1].includes('ok=true'));
    });

    it('emits plannerRequestEnd with error', () => {
        const lines = [];
        const emitter = createExecutorEventEmitter({ logger: (m) => lines.push(m) });
        emitter.plannerRequestEnd({ agentType: 'code', ok: false, error: 'timeout exceeded' });
        assert.ok(lines[0].includes('error=timeout exceeded'));
    });

    it('emits domCleanerStart/End', () => {
        const lines = [];
        const emitter = createExecutorEventEmitter({ logger: (m) => lines.push(m) });
        emitter.domCleanerStart({ model: 'openai/gpt-4o', attempt: 1 });
        emitter.domCleanerEnd({ ok: true, attempt: 1, outputChars: 8000, durationMs: 2100 });
        assert.ok(lines[0].includes('domcleaner_start'));
        assert.ok(lines[1].includes('domcleaner_end'));
        assert.ok(lines[1].includes('ok=true'));
    });

    it('emits relayScriptValidation', () => {
        const lines = [];
        const emitter = createExecutorEventEmitter({ logger: (m) => lines.push(m) });
        emitter.relayScriptValidation({ ok: true, rowCount: 50, columnCount: 5 });
        assert.ok(lines[0].includes('relay_script_validation'));
        assert.ok(lines[0].includes('rows=50'));
    });

    it('emits deferredExtractorStart/End', () => {
        const lines = [];
        const emitter = createExecutorEventEmitter({ logger: (m) => lines.push(m) });
        emitter.deferredExtractorStart({ taskSessionId: 'sess-1', scriptChars: 1200 });
        emitter.deferredExtractorEnd({ ok: true, applied: true, rowCount: 100, columnCount: 8, durationMs: 500 });
        assert.ok(lines[0].includes('deferred_extractor_start'));
        assert.ok(lines[1].includes('deferred_extractor_end'));
        assert.ok(lines[1].includes('applied=true'));
    });

    it('emits silentWindowStart/End', () => {
        const lines = [];
        const emitter = createExecutorEventEmitter({ logger: (m) => lines.push(m) });
        emitter.silentWindowStart({ phase: 'bridge_poll', taskId: 't1' });
        emitter.silentWindowEnd({ phase: 'bridge_poll', taskId: 't1', durationMs: 12000 });
        assert.ok(lines[0].includes('silent_window_start'));
        assert.ok(lines[1].includes('silent_window_end'));
        assert.ok(lines[1].includes('12000'));
    });

    it('setCorrelation does not throw without active span', () => {
        const emitter = createExecutorEventEmitter({});
        assert.doesNotThrow(() => {
            emitter.setCorrelation({
                taskSessionId: 'ts-1',
                automationSessionId: 'as-1',
                wsRequestId: 'ws-1'
            });
        });
    });

    it('works with no logger', () => {
        const emitter = createExecutorEventEmitter({});
        assert.doesNotThrow(() => {
            emitter.bridgePollStart({ taskId: 't1' });
            emitter.plannerRequestEnd({ ok: true });
            emitter.domCleanerEnd({ ok: false });
        });
    });

    it('Edge case: handles null/undefined event fields gracefully', () => {
        const emitter = createExecutorEventEmitter({ logger: (m) => {} });
        assert.doesNotThrow(() => {
            emitter.bridgePollStart({ taskId: null });
            emitter.plannerRequestEnd({ agentType: undefined, ok: true });
        });
    });
});
