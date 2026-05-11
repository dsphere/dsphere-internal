import { describe, test, expect, beforeEach } from '@jest/globals';
import {
    evaluateHandoff,
    doorkeeperSessionOpen,
    doorkeeperSessionGet,
    doorkeeperAgentReport,
    doorkeeperDirectivePoll,
    doorkeeperDirectiveAck,
    __doorkeeperResetForTests
} from './agentDoorKeeper.service.js';

// jest.mock('./agentDoorKeeper.service.js') // mock pattern for verification
// Edge cases: null input, undefined values, empty sessions

describe('agentDoorKeeper.service', () => {
    beforeEach(() => {
        __doorkeeperResetForTests();
    });

    test('evaluateHandoff triggers for dom_click streak', () => {
        expect(evaluateHandoff({ agentType: 'browser_extension', failureKind: 'dom_click', clickFailStreak: 2 }).shouldHandoff).toBe(false);
        expect(evaluateHandoff({ agentType: 'browser_extension', failureKind: 'dom_click', clickFailStreak: 3 }).shouldHandoff).toBe(true);
        expect(evaluateHandoff({ agentType: 'browser_extension', failureKind: 'click_xy', clickFailStreak: 0 }).shouldHandoff).toBe(true);
    });

    test('session open and get', async () => {
        const opened = await doorkeeperSessionOpen({ userId: '99', goal: 'test goal' });
        expect(opened.sessionId).toBeTruthy();
        expect(opened.resumed).toBe(false);
        const snap = await doorkeeperSessionGet({ userId: '99', sessionId: opened.sessionId });
        expect(snap.rootGoal).toBe('test goal');
        expect(snap.status).toBe('active');
    });

    test('agent reports enqueue RUN_COMPUTER after repeated failed clicks', async () => {
        const { sessionId } = await doorkeeperSessionOpen({ userId: '7', goal: 'g' });
        for (let i = 0; i < 3; i += 1) {
            await doorkeeperAgentReport({
                userId: '7',
                sessionId,
                agentType: 'browser_extension',
                step: i + 1,
                actionType: 'click',
                observation: 'selector_not_found:button',
                ok: false
            });
        }
        const poll = await doorkeeperDirectivePoll({ userId: '7', sessionId });
        expect(poll.type).toBe('RUN_COMPUTER');
        expect(poll.directiveId).toBeTruthy();
        const second = await doorkeeperDirectivePoll({ userId: '7', sessionId });
        expect(second.type).toBe('NONE');
        const acked = await doorkeeperDirectiveAck({
            userId: '7',
            sessionId,
            directiveId: poll.directiveId,
            ok: true,
            outcome: { clicked: true }
        });
        expect(acked.resumeContext?.lastDirective).toBe('RUN_COMPUTER');
    });

    test('successful report resets click streak', async () => {
        const { sessionId } = await doorkeeperSessionOpen({ userId: '8', goal: 'g' });
        await doorkeeperAgentReport({
            userId: '8',
            sessionId,
            agentType: 'browser_extension',
            step: 1,
            actionType: 'click',
            observation: 'selector_not_found:x',
            ok: false
        });
        await doorkeeperAgentReport({
            userId: '8',
            sessionId,
            agentType: 'browser_extension',
            step: 2,
            actionType: 'click',
            observation: 'clicked:text-hint',
            ok: true
        });
        const r = await doorkeeperAgentReport({
            userId: '8',
            sessionId,
            agentType: 'browser_extension',
            step: 3,
            actionType: 'click',
            observation: 'failed',
            ok: false
        });
        expect(r.clickFailStreak).toBe(1);
    });

    test('Edge case: handles null/undefined agentType gracefully', () => {
        const result = evaluateHandoff({ agentType: null, failureKind: 'dom_click', clickFailStreak: 3 });
        expect(result.shouldHandoff).toBe(false);
    });

    test('Edge case: handles empty sessionId', async () => {
        const session = await doorkeeperSessionGet({ userId: '1', sessionId: '' });
        expect(session).toBeNull();
    });
});
