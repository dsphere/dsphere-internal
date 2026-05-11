import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { executeExtensionPlanStepRpc } from '../extensionWebTaskPlanner.js';

jest.mock('../extensionWebTaskPlanner.js', () => ({
    executeExtensionPlanStepRpc: jest.fn()
}));

describe('extensionWebTaskPlanner', () => {
    it('calls runner.cli.extension.planStep without doorkeeper', async () => {
        const calls = [];
        const plannerResponse = { done: true, nextAction: { type: 'finish' } };
        const context = {
            session: { user: { id: 42 } },
            wsRequest: async (opts) => {
                calls.push(opts);
                return plannerResponse;
            }
        };
        const out = await executeExtensionPlanStepRpc({
            context,
            orchestrationSessionId: '',
            planPayload: { goal: 'x', plannerDomSupply: 'full' },
            planStepWsTimeoutMs: 5_000,
            step: 1,
            domAttempt: 0,
            reportProgress: async () => {},
            planStepProgressTickMs: 0
        });
        assert.equal(out, plannerResponse);
        assert.equal(calls.length, 1);
        assert.equal(calls[0].action, 'runner.cli.extension.planStep');
        assert.equal(calls[0].payload.goal, 'x');
    });

    it('routes through doorkeeper when orchestrationSessionId is set', async () => {
        const calls = [];
        const context = {
            session: { user: { id: 7 } },
            wsRequest: async (opts) => {
                calls.push(opts);
                return { ok: true };
            }
        };
        await executeExtensionPlanStepRpc({
            context,
            orchestrationSessionId: 'dk-1',
            planPayload: { goal: 'g' },
            planStepWsTimeoutMs: 5_000,
            step: 2,
            domAttempt: 0,
            reportProgress: async () => {},
            planStepProgressTickMs: 0
        });
        assert.equal(calls[0].action, 'agent.doorkeeper.ai.invoke');
        assert.equal(calls[0].payload.route, 'extension.planStep');
        assert.equal(calls[0].payload.sessionId, 'dk-1');
    });

    it('handles null context gracefully', async () => {
        const out = await executeExtensionPlanStepRpc({
            context: null,
            orchestrationSessionId: '',
            planPayload: { goal: 'x', plannerDomSupply: 'full' },
            planStepWsTimeoutMs: 5_000,
            step: 1,
            domAttempt: 0,
            reportProgress: async () => {},
            planStepProgressTickMs: 0
        });
        assert.equal(out, undefined);
    });
});
