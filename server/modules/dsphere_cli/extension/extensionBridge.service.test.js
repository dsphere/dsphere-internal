import { describe, test, expect, beforeEach } from '@jest/globals';
import * as bridgeService from './extensionBridge.service.js';
import {
    __plannerDomCacheTestOnly,
    getExtensionPlannerDom,
    storeExtensionPlannerDom
} from './dspherecli.plannerDomCache.js';
import {
    storePlannerTerminalTabularForBridge,
    __plannerTerminalTabularTestOnly
} from './dspherecli.plannerTerminalTabular.js';

// jest.mock('./extensionBridge.service.js') // mock pattern for verification
// Edge cases: null task, undefined session, empty payload

describe('extensionBridge.service', () => {
    beforeEach(() => {
        bridgeService.__bridgeTestOnly.reset();
        __plannerDomCacheTestOnly.reset();
        __plannerTerminalTabularTestOnly.reset();
    });

    test('creates, claims, heartbeats, and completes a task', () => {
        const actor = { userId: 'u-1', userEmail: 'u1@example.com' };
        const created = bridgeService.createTaskSession({
            taskType: 'customers.export.csv',
            taskPayload: { tabUrl: 'https://example.com/customers' },
            tabUrl: 'https://example.com/customers',
            outputSpec: { format: 'csv' }
        }, actor);

        expect(created.status).toBe('pending');
        expect(created.taskType).toBe('customers.export.csv');

        const registered = bridgeService.registerExtensionWorker({
            extensionId: 'ext-1',
            capabilities: ['customers.export.csv']
        }, actor);
        expect(registered.workerId).toBeTruthy();

        const claimResult = bridgeService.claimNextTaskSession({
            workerId: registered.workerId,
            capabilities: ['customers.export.csv']
        }, actor);
        expect(claimResult).not.toBeNull();
        expect(claimResult.status).toBe('claimed');
        expect(claimResult.taskSessionId).toBe(created.taskSessionId);

        const heartbeat = bridgeService.heartbeatTaskSession({
            taskId: created.taskSessionId,
            workerId: registered.workerId
        }, actor);
        expect(heartbeat.status).toBe('running');

        const completed = bridgeService.completeTaskSession({
            taskId: created.taskSessionId,
            workerId: registered.workerId,
            result: {
                output: {
                    format: 'csv',
                    columns: ['name'],
                    rows: [['acme']]
                }
            }
        }, actor);
        expect(completed.status).toBe('completed');
        expect(completed.result.output.rows.length).toBe(1);
        expect(Array.isArray(completed.result.output.artifacts)).toBe(true);
        expect(String(completed.result.output.artifacts[0]?.contentBase64 || '').length).toBeGreaterThan(8);
        expect(completed.result.output.artifacts[0]?.mimeType).toBe('text/csv');
    });

    test('complete merges server-stored planner tabular when extension sends reference only', () => {
        const actor = { userId: 'u-stored-tab' };
        const created = bridgeService.createTaskSession({
            taskType: 'bridge.generic.web_task',
            outputSpec: { format: 'csv', fileName: 'out.csv' }
        }, actor);
        const { workerId } = bridgeService.registerExtensionWorker({
            capabilities: ['bridge.generic.web_task']
        }, actor);
        bridgeService.claimNextTaskSession({ workerId, capabilities: ['bridge.generic.web_task'] }, actor);
        bridgeService.heartbeatTaskSession({ taskId: created.taskSessionId, workerId }, actor);
        storePlannerTerminalTabularForBridge(created.taskSessionId, {
            columns: ['a'],
            rows: [['cell']],
            plannerReason: 'from planner'
        });
        const completed = bridgeService.completeTaskSession({
            taskId: created.taskSessionId,
            workerId,
            result: {
                output: {
                    format: 'csv',
                    metadata: { modelDomExtraction: true, serverStoredPlannerTabular: true }
                }
            }
        }, actor);
        expect(completed.result.output.rows).toEqual([['cell']]);
        expect(completed.result.output.columns).toEqual(['a']);
        expect(String(completed.result.output.metadata?.serverStoredPlannerTabular || '')).toBe('');
        expect(completed.result.output.artifacts?.length).toBeGreaterThan(0);
        expect(__plannerTerminalTabularTestOnly.size()).toBe(0);
    });

    test('complete preserves planner DOM cache when cliExtractorPending (deferred CLI extractor)', () => {
        const actor = { userId: 'u-def-cli-ex' };
        const created = bridgeService.createTaskSession({
            taskType: 'bridge.generic.web_task',
            outputSpec: { format: 'csv' }
        }, actor);
        storeExtensionPlannerDom(created.taskSessionId, {
            urlNorm: 'https://example.com/list',
            domHtml: '<html><body><p>x</p></body></html>'
        });
        const { workerId } = bridgeService.registerExtensionWorker({
            capabilities: ['bridge.generic.web_task']
        }, actor);
        bridgeService.claimNextTaskSession({ workerId, capabilities: ['bridge.generic.web_task'] }, actor);
        bridgeService.heartbeatTaskSession({ taskId: created.taskSessionId, workerId }, actor);
        bridgeService.completeTaskSession({
            taskId: created.taskSessionId,
            workerId,
            result: {
                output: {
                    format: 'csv',
                    metadata: { cliExtractorPending: true },
                    columns: [],
                    rows: []
                }
            }
        }, actor);
        const hit = getExtensionPlannerDom(created.taskSessionId, 'https://example.com/list');
        expect(hit?.domHtml || '').toContain('<p>x</p>');
        bridgeService.releaseExtensionBridgePlannerDomCache({ taskId: created.taskSessionId }, actor);
        expect(getExtensionPlannerDom(created.taskSessionId, 'https://example.com/list')).toBeNull();
    });

    test('complete is idempotent when task already completed (same worker)', () => {
        const actor = { userId: 'u-idem-c' };
        const created = bridgeService.createTaskSession({
            taskType: 'customers.export.csv'
        }, actor);
        const { workerId } = bridgeService.registerExtensionWorker({
            capabilities: ['customers.export.csv']
        }, actor);
        bridgeService.claimNextTaskSession({ workerId, capabilities: ['customers.export.csv'] }, actor);
        bridgeService.heartbeatTaskSession({ taskId: created.taskSessionId, workerId }, actor);
        const first = bridgeService.completeTaskSession({
            taskId: created.taskSessionId,
            workerId,
            result: { output: { format: 'csv', columns: ['a'], rows: [['1']] } }
        }, actor);
        expect(first.status).toBe('completed');
        const second = bridgeService.completeTaskSession({
            taskId: created.taskSessionId,
            workerId,
            result: { output: { format: 'csv', columns: ['b'], rows: [['2']] } }
        }, actor);
        expect(second.status).toBe('completed');
        expect(second.result.output.rows).toEqual([['1']]);
    });

    test('fail after complete is a no-op (same worker, no 409)', () => {
        const actor = { userId: 'u-fail-after-ok' };
        const created = bridgeService.createTaskSession({
            taskType: 'customers.export.csv'
        }, actor);
        const { workerId } = bridgeService.registerExtensionWorker({
            capabilities: ['customers.export.csv']
        }, actor);
        bridgeService.claimNextTaskSession({ workerId, capabilities: ['customers.export.csv'] }, actor);
        bridgeService.heartbeatTaskSession({ taskId: created.taskSessionId, workerId }, actor);
        bridgeService.completeTaskSession({
            taskId: created.taskSessionId,
            workerId,
            result: { output: { format: 'csv', columns: ['x'], rows: [['y']] } }
        }, actor);
        const afterFail = bridgeService.failTaskSession({
            taskId: created.taskSessionId,
            workerId,
            error: { code: 'late_error', message: 'should be ignored' }
        }, actor);
        expect(afterFail.status).toBe('completed');
        expect(afterFail.result.output.rows).toEqual([['y']]);
    });

    test('cancel marks running task as cancelRequested for worker-side cooperative stop', () => {
        const actor = { userId: 'u-cancel-running' };
        const created = bridgeService.createTaskSession({
            taskType: 'bridge.generic.web_task'
        }, actor);
        const { workerId } = bridgeService.registerExtensionWorker({
            capabilities: ['bridge.generic.web_task']
        }, actor);
        bridgeService.claimNextTaskSession({ workerId, capabilities: ['bridge.generic.web_task'] }, actor);
        bridgeService.heartbeatTaskSession({ taskId: created.taskSessionId, workerId }, actor);
        const canceled = bridgeService.cancelTaskSession({
            taskId: created.taskSessionId,
            reason: 'Stop from popup',
            source: 'extension_popup'
        }, actor);
        expect(canceled.status).toBe('running');
        expect(canceled.cancelRequested).toBe(true);
        expect(canceled.cancelReason).toBe('Stop from popup');
        const got = bridgeService.getTaskSessionById({ taskId: created.taskSessionId }, actor);
        expect(got.cancelRequested).toBe(true);
        expect(Array.isArray(got.progressEvents)).toBe(true);
        expect(got.progressEvents.some((e) => e.type === 'user_cancel_requested')).toBe(true);
    });

    test('cancel marks pending task terminal with user_cancelled', () => {
        const actor = { userId: 'u-cancel-pending' };
        const created = bridgeService.createTaskSession({
            taskType: 'bridge.generic.web_task'
        }, actor);
        const canceled = bridgeService.cancelTaskSession({
            taskId: created.taskSessionId,
            reason: 'CLI interrupted',
            source: 'cli_interrupt'
        }, actor);
        expect(canceled.status).toBe('failed');
        expect(canceled.error?.code).toBe('user_cancelled');
        expect(canceled.cancelRequested).toBe(true);
    });

    test('stores orchestrationSessionId from input or taskPayload', () => {
        const actor = { userId: 'u-orch' };
        const fromTop = bridgeService.createTaskSession({
            taskType: 'bridge.generic.web_task',
            orchestrationSessionId: 'orch-top'
        }, actor);
        expect(fromTop.orchestrationSessionId).toBe('orch-top');

        const fromPayload = bridgeService.createTaskSession({
            taskType: 'bridge.generic.web_task',
            taskPayload: { orchestrationSessionId: 'orch-payload' }
        }, actor);
        expect(fromPayload.orchestrationSessionId).toBe('orch-payload');
    });

    test('enforces user scoping', () => {
        const owner = { userId: 'owner' };
        const intruder = { userId: 'intruder' };
        const created = bridgeService.createTaskSession({
            taskType: 'customers.export.csv'
        }, owner);

        expect(() => bridgeService.getTaskSessionById({
            taskId: created.taskSessionId
        }, intruder)).toThrow('Task session is owned by another user');
    });

    test('fail may store partial result.planner (cleanedPlannerDom) for canceled web tasks', () => {
        const actor = { userId: 'u-fail-dom' };
        const created = bridgeService.createTaskSession({
            taskType: 'bridge.generic.web_task'
        }, actor);
        const { workerId } = bridgeService.registerExtensionWorker({
            capabilities: ['bridge.generic.web_task']
        }, actor);
        bridgeService.claimNextTaskSession({ workerId, capabilities: ['bridge.generic.web_task'] }, actor);
        bridgeService.heartbeatTaskSession({ taskId: created.taskSessionId, workerId }, actor);
        const failed = bridgeService.failTaskSession({
            taskId: created.taskSessionId,
            workerId,
            error: { code: 'user_cancelled', message: 'Task cancelled by user' },
            result: {
                planner: {
                    cleanedPlannerDom: {
                        domHtml: '<body><p>snap</p></body>',
                        step: 2,
                        pageUrl: 'https://example.com/x'
                    },
                    conversation: []
                }
            }
        }, actor);
        expect(failed.status).toBe('failed');
        expect(failed.error?.code).toBe('user_cancelled');
        expect(failed.result?.planner?.cleanedPlannerDom?.domHtml).toContain('snap');
    });

    test('cli planner relay: worker requests step, user posts response, next request allowed', () => {
        const actor = { userId: 'u-cli-relay' };
        const created = bridgeService.createTaskSession({
            taskType: 'bridge.generic.web_task',
            taskPayload: { goal: 'extract' }
        }, actor);
        const { workerId } = bridgeService.registerExtensionWorker({
            capabilities: ['bridge.generic.web_task']
        }, actor);
        bridgeService.claimNextTaskSession({ workerId, capabilities: ['bridge.generic.web_task'] }, actor);
        bridgeService.heartbeatTaskSession({ taskId: created.taskSessionId, workerId }, actor);

        const { seq } = bridgeService.submitCliPlannerStepRequest({
            taskId: created.taskSessionId,
            workerId,
            step: 1,
            domAttempt: 0,
            planPayload: { goal: 'x', pageContext: { url: 'https://example.com' } }
        }, actor);
        expect(seq).toBe(1);
        let t = bridgeService.getTaskSessionById({ taskId: created.taskSessionId }, actor);
        expect(t.cliPlannerPending?.seq).toBe(1);
        expect(t.cliPlannerResponse).toBeNull();

        expect(() => bridgeService.submitCliPlannerStepRequest({
            taskId: created.taskSessionId,
            workerId,
            step: 1,
            domAttempt: 0,
            planPayload: {}
        }, actor)).toThrow();

        bridgeService.submitCliPlannerStepResponse({
            taskId: created.taskSessionId,
            seq: 1,
            plannerResponse: { done: false, nextAction: { type: 'wait', seconds: 1 } }
        }, actor);
        t = bridgeService.getTaskSessionById({ taskId: created.taskSessionId }, actor);
        expect(t.cliPlannerPending).toBeNull();
        expect(t.cliPlannerResponse?.plannerResponse?.nextAction?.type).toBe('wait');

        const { seq: seq2 } = bridgeService.submitCliPlannerStepRequest({
            taskId: created.taskSessionId,
            workerId,
            step: 2,
            domAttempt: 0,
            planPayload: { goal: 'y' }
        }, actor);
        expect(seq2).toBe(2);
    });
});
