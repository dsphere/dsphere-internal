export const createBridgeMessageHandlers = ({
    getSession,
    getStored,
    workerStorageKey,
    getWorkflowRecordingState,
    readBridgeActiveSnapshot,
    getActiveWebCliRelayClientRequestId,
    getBridgeCapabilities,
    getRunningTaskState,
    crawlHtmlSession,
    pollBridgeOnce,
    requestCancelRunningTask,
    postUserCancelRequest
} = {}) => ({
    'bridge.status': async () => {
        const session = await getSession();
        const worker = await getStored(workerStorageKey, null);
        const rec = await getWorkflowRecordingState();
        const snap = await readBridgeActiveSnapshot();
        const activeRelayClientRequestId = await getActiveWebCliRelayClientRequestId();
        const currentRunningTaskState = getRunningTaskState();
        const snapActive = Boolean(snap?.active && String(snap?.taskSessionId || '').trim());
        const memActive = Boolean(currentRunningTaskState?.active);
        const runningActive = memActive || snapActive;
        const runningTaskSessionId = String(
            memActive
                ? (currentRunningTaskState?.taskSessionId || '')
                : (currentRunningTaskState?.taskSessionId || snap?.taskSessionId || '')
        ).trim() || null;
        const runningTaskType = String(
            memActive
                ? (currentRunningTaskState?.taskType || '')
                : (currentRunningTaskState?.taskType || snap?.taskType || '')
        ).trim() || null;
        const crawlState = await crawlHtmlSession.queryState();
        return {
            signedIn: Boolean(session),
            workerId: worker?.workerId || null,
            capabilities: getBridgeCapabilities(),
            running: {
                active: runningActive,
                taskSessionId: runningTaskSessionId,
                taskType: runningTaskType
            },
            workflowRecording: {
                active: Boolean(rec?.active),
                sessionId: rec?.sessionId || null,
                taskDescription: rec?.taskDescription || null
            },
            webCliRelay: {
                activeClientRequestId: activeRelayClientRequestId || null
            },
            crawlHtml: {
                active: Boolean(crawlState?.active),
                sessionId: crawlState?.sessionId || null,
                pagesCaptured: crawlState?.pagesCaptured || 0,
                batch: crawlState?.batch || null
            }
        };
    },
    'bridge.pollNow': async () => {
        await pollBridgeOnce();
        return { ok: true };
    },
    'bridge.cancelRunningTask': async () => {
        const snap = await readBridgeActiveSnapshot();
        const snapActive = Boolean(snap?.active && String(snap?.taskSessionId || '').trim());
        const currentRunningTaskState = getRunningTaskState();
        if (!currentRunningTaskState?.active && !snapActive) {
            return { cancelled: false, reason: 'no_active_task' };
        }
        requestCancelRunningTask();
        await postUserCancelRequest({ source: 'extension_popup' });
        return { cancelled: true };
    }
});
