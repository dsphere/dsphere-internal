/**
 * Miscellaneous bridge handlers: lightweight CLI probe, workflow record start/stop via injected recorder API,
 * and shared JSON-safe helpers for small structured outputs.
 */
import { getWorkflowRecordingState } from '../recorder/workflowRecorder.js';
import { throwIfTaskCancelled } from './taskRunnerCancel.js';
import { getExtensionWorkflowRecorderApi } from './taskRunnerExtensionState.js';

const recordOutput = (metadata) => ({
    output: {
        format: 'json',
        columns: [],
        rows: [],
        metadata: metadata && typeof metadata === 'object' ? metadata : {},
        artifacts: []
    }
});

const jsonSafeClone = (value) => {
    try {
        return JSON.parse(JSON.stringify(value));
    } catch {
        return Array.isArray(value) ? [...value] : [];
    }
};

export const runBridgeCliProbe = async (_task, context = {}) => {
    throwIfTaskCancelled(context);
    return {
        output: {
            format: 'json',
            columns: [],
            rows: [],
            metadata: {
                probe: true,
                respondedAt: new Date().toISOString()
            },
            artifacts: []
        }
    };
};

export const runBridgeCliRecord = async (task, ctx = {}) => {
    throwIfTaskCancelled(ctx);
    const reportProgress = typeof ctx?.reportProgress === 'function' ? ctx.reportProgress : null;
    const payload = task?.taskPayload && typeof task.taskPayload === 'object' ? task.taskPayload : {};
    const action = String(payload.action || '').trim().toLowerCase();
    if (action === 'status') {
        const s = await getWorkflowRecordingState();
        return recordOutput({
            record: 'status',
            active: Boolean(s?.active),
            sessionId: s?.sessionId || null,
            taskDescription: s?.taskDescription || null,
            workspaceId: s?.workspaceId || null
        });
    }
    const api = getExtensionWorkflowRecorderApi();
    if (!api?.startRecording || !api?.stopRecording) {
        throw new Error('Workflow recorder API is not initialized in the extension background.');
    }
    if (action === 'start') {
        const taskDescription = String(payload.taskDescription || '').trim();
        if (!taskDescription) {
            throw new Error('taskDescription is required for record start');
        }
        const workspaceIdRaw = String(payload.workspaceId || '').trim();
        const sourceTypeRaw = String(payload.sourceType || '').trim();
        const sourceIdentityRaw = String(payload.sourceIdentity || '').trim();
        const relayClientRequestId = String(payload.relayClientRequestId || '').trim();
        const state = await api.startRecording({
            taskDescription,
            workspaceId: workspaceIdRaw || undefined,
            sourceType: sourceTypeRaw || undefined,
            sourceIdentity: sourceIdentityRaw || undefined,
            relayClientRequestId: relayClientRequestId || undefined
        });
        if (payload.autoOpenSidePanel && typeof ctx?.openSidePanelForRecording === 'function') {
            await ctx.openSidePanelForRecording({
                relayClientRequestId: String(payload.relayClientRequestId || '').trim()
            });
        }
        return recordOutput({
            record: 'started',
            sessionId: state.sessionId,
            taskDescription: state.taskDescription,
            workspaceId: state.workspaceId,
            relayClientRequestId: state.relayClientRequestId || null
        });
    }
    if (action === 'stop') {
        const stopped = await api.stopRecording();
        const workflow = Array.isArray(stopped?.workflow) ? stopped.workflow : [];
        const workflowSteps = jsonSafeClone(workflow);
        if (reportProgress && workflowSteps.length > 0) {
            try {
                await reportProgress({
                    type: 'workflow_record_complete',
                    payload: { workflowSteps }
                });
            } catch {
                // Non-fatal; complete payload still carries the log.
            }
        }
        return {
            ...recordOutput({
                record: 'stopped',
                stepCount: workflowSteps.length,
                workflowSteps,
                capturedApiRequests: jsonSafeClone(Array.isArray(stopped?.capturedApiRequests) ? stopped.capturedApiRequests : []),
                apiCaptureSummary: jsonSafeClone(stopped?.summary || {}),
                relayClientRequestId: String(stopped?.summary?.relayClientRequestId || '').trim() || null
            }),
            workflowSteps,
            capturedApiRequests: jsonSafeClone(Array.isArray(stopped?.capturedApiRequests) ? stopped.capturedApiRequests : []),
            apiCaptureSummary: jsonSafeClone(stopped?.summary || {})
        };
    }
    throw new Error(`Unsupported record action: ${action || '(empty)'}`);
};
