export const createWorkflowMessageHandlers = ({
    getWorkflowRecordingState,
    workflowRecorder,
    getRunningTaskState,
    setRunningTaskState
} = {}) => ({
    'workflowRecorder.queryState': async () => {
        const s = await getWorkflowRecordingState();
        return {
            active: Boolean(s?.active),
            sessionId: s?.sessionId || '',
            taskDescription: s?.taskDescription || ''
        };
    },
    'workflowRecorder.start': async ({ message }) => {
        const desc = String(message?.payload?.taskDescription || '').trim();
        const wsArg = message?.payload?.workspaceId;
        const started = await workflowRecorder.startRecording({
            taskDescription: desc,
            workspaceId: wsArg
        });
        await setRunningTaskState(getRunningTaskState());
        return started;
    },
    'workflowRecorder.stop': async () => {
        const stopped = await workflowRecorder.stopRecording();
        await setRunningTaskState(getRunningTaskState());
        return stopped;
    },
    'workflowRecorder.pageAction': async ({ message, sender }) => {
        const p = message?.payload || {};
        let host = '';
        try {
            if (p.payload?.url) host = new URL(String(p.payload.url)).host;
        } catch {
            host = '';
        }
        await workflowRecorder.enqueue({
            commandName: String(p.commandName || 'browser.workflow.action'),
            intentKey: String(p.intentKey || 'action'),
            host,
            tabId: sender?.tab?.id ?? null,
            payload: p.payload && typeof p.payload === 'object' ? p.payload : {}
        });
        return { ok: true };
    }
});
