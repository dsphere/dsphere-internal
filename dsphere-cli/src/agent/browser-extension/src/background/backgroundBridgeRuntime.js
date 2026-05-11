export const createBridgeRuntime = ({
    normalizeServerUrl,
    requestJson,
    buildApiUrl,
    buildProfileHeaders,
    getTaskHandlerMap,
    getPermissionStatus,
    setRunningTaskState,
    openSidePanelForRecording,
    enableIncrementalCapturePolling,
    getSession,
    getOrRegisterWorker,
    getBridgeCapabilities,
    submitTaskError,
    clearOperatedFocusAfterAutomationTask,
    bridgeAlarmName = 'dsphere.extension.bridge.poll',
    bridgePollIntervalMinutes = 0.05
} = {}) => {
    /** Per WS RPC; `planStep` can include vision + large DOM and exceed 90s. */
    const WS_REQUEST_TIMEOUT_MS = 300_000;
    let wsClientState = null;
    let taskCancelRequested = false;
    let bridgeLoopRunning = false;

    const buildWsUrl = (serverUrl) => {
        const normalized = normalizeServerUrl(serverUrl);
        if (normalized.startsWith('https://')) {
            return `${normalized.replace('https://', 'wss://')}/ws/dsphere-cli`;
        }
        if (normalized.startsWith('http://')) {
            return `${normalized.replace('http://', 'ws://')}/ws/dsphere-cli`;
        }
        return `ws://${normalized.replace(/^\/+/, '')}/ws/dsphere-cli`;
    };

    const closeWsState = () => {
        if (!wsClientState) return;
        try { wsClientState.socket?.close(); } catch { /* ignore */ }
        if (wsClientState.pending && wsClientState.pending.size > 0) {
            for (const pending of wsClientState.pending.values()) {
                try { clearTimeout(pending.timeoutHandle); } catch { /* ignore */ }
                pending.reject(new Error('WebSocket disconnected'));
            }
        }
        wsClientState = null;
    };

    const ensureWsConnection = async ({ serverUrl }) => {
        const targetUrl = buildWsUrl(serverUrl);
        if (wsClientState && wsClientState.serverUrl === targetUrl && wsClientState.socket?.readyState === WebSocket.OPEN) {
            return wsClientState;
        }
        closeWsState();
        await new Promise((resolve, reject) => {
            const socket = new WebSocket(targetUrl);
            const state = {
                socket,
                serverUrl: targetUrl,
                nextId: 1,
                pending: new Map()
            };
            wsClientState = state;

            const failAllPending = (errorMessage) => {
                for (const pending of state.pending.values()) {
                    try { clearTimeout(pending.timeoutHandle); } catch { /* ignore */ }
                    pending.reject(new Error(errorMessage));
                }
                state.pending.clear();
            };

            socket.addEventListener('message', (event) => {
                let payload = null;
                try {
                    payload = JSON.parse(String(event?.data || '{}'));
                } catch {
                    return;
                }
                const id = String(payload?.id ?? '').trim();
                if (!id) return;
                const pending = state.pending.get(id);
                if (!pending) return;
                clearTimeout(pending.timeoutHandle);
                state.pending.delete(id);
                if (payload?.ok) {
                    pending.resolve(payload?.data ?? null);
                } else {
                    const error = new Error(String(payload?.error || 'WebSocket request failed'));
                    error.code = String(payload?.code || '').trim() || 'ws_error';
                    pending.reject(error);
                }
            });

            socket.addEventListener('open', () => resolve());
            socket.addEventListener('error', () => reject(new Error('Failed to connect DSphere WebSocket')));
            socket.addEventListener('close', () => {
                failAllPending('WebSocket closed');
                if (wsClientState?.socket === socket) wsClientState = null;
            });
        });
        return wsClientState;
    };

    const wsRequest = async ({ session, action, payload = {}, timeoutMs = WS_REQUEST_TIMEOUT_MS }) => {
        const state = await ensureWsConnection({ serverUrl: session.serverUrl });
        const id = String(state.nextId++);
        const tenantFromPayload = String(payload?.tenantId || '').trim();
        const tenantFromSession = String(session?.user?.tenantId || '').trim();
        const tenantId = tenantFromPayload || tenantFromSession || null;
        const wsPayload = {
            ...(payload || {}),
            userId: payload?.userId || session?.user?.id || null
        };
        if (tenantId) wsPayload.tenantId = tenantId;
        const requestPayload = {
            id,
            action,
            payload: wsPayload
        };
        return await new Promise((resolve, reject) => {
            const timeoutHandle = setTimeout(() => {
                state.pending.delete(id);
                reject(new Error(`WebSocket request timeout: ${action}`));
            }, timeoutMs);
            state.pending.set(id, { resolve, reject, timeoutHandle });
            try {
                state.socket.send(JSON.stringify(requestPayload));
            } catch (error) {
                clearTimeout(timeoutHandle);
                state.pending.delete(id);
                reject(error);
            }
        });
    };

    const runClaimedTask = async ({ session, task, workerId }) => {
        const permissionStatus = await getPermissionStatus();
        if (!permissionStatus.granted) {
            const permissionError = new Error('Missing required browser permissions. Open extension popup and grant browser permissions.');
            permissionError.code = 'extension_permissions_missing';
            throw permissionError;
        }
        const taskType = String(task?.taskType || '').trim();
        const handlers = getTaskHandlerMap();
        const handler = handlers[taskType];
        if (!handler) {
            const noHandlerError = new Error(`No extension handler for taskType: ${taskType}`);
            noHandlerError.code = 'extension_handler_not_found';
            throw noHandlerError;
        }
        taskCancelRequested = false;
        await setRunningTaskState({
            active: true,
            taskSessionId: String(task?.taskSessionId || '').trim(),
            taskType
        });
        const syncCancelFlag = (taskSnapshot) => {
            if (taskSnapshot?.cancelRequested) {
                taskCancelRequested = true;
            }
        };
        const reportProgress = async (progressEvent) => {
            if (!progressEvent || typeof progressEvent !== 'object') return;
            try {
                const taskSnapshot = await requestJson({
                    url: buildApiUrl(session.serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(task.taskSessionId)}/heartbeat`),
                    method: 'POST',
                    headers: buildProfileHeaders(session.user),
                    body: {
                        workerId,
                        progressEvent
                    }
                });
                syncCancelFlag(taskSnapshot);
            } catch {
                // Keep task execution resilient even if progress heartbeat fails.
            }
        };
        let cancelPollTimer = null;
        try {
            const firstHeartbeat = await requestJson({
                url: buildApiUrl(session.serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(task.taskSessionId)}/heartbeat`),
                method: 'POST',
                headers: buildProfileHeaders(session.user),
                body: { workerId }
            });
            syncCancelFlag(firstHeartbeat);
            cancelPollTimer = setInterval(async () => {
                if (taskCancelRequested) return;
                try {
                    const beat = await requestJson({
                        url: buildApiUrl(session.serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(task.taskSessionId)}/heartbeat`),
                        method: 'POST',
                        headers: buildProfileHeaders(session.user),
                        body: { workerId }
                    });
                    syncCancelFlag(beat);
                } catch {
                    /* keep running task resilient on heartbeat errors */
                }
            }, 5_000);

            const orchestrationSessionId = String(
                task?.orchestrationSessionId || task?.taskPayload?.orchestrationSessionId || ''
            ).trim() || null;
            const result = await handler(task, {
                requestJson,
                wsRequest,
                buildApiUrl,
                buildProfileHeaders,
                serverUrl: session.serverUrl,
                headers: buildProfileHeaders(session.user),
                session,
                reportProgress,
                orchestrationSessionId,
                shouldCancel: () => Boolean(taskCancelRequested),
                workerId,
                openSidePanelForRecording
            });

            if (taskType === 'bridge.cli.crawlHtml') {
                await enableIncrementalCapturePolling();
            }

            await requestJson({
                url: buildApiUrl(session.serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(task.taskSessionId)}/complete`),
                method: 'POST',
                headers: buildProfileHeaders(session.user),
                body: {
                    workerId,
                    result
                }
            });
        } finally {
            if (cancelPollTimer) {
                try { clearInterval(cancelPollTimer); } catch { /* ignore */ }
            }
            try {
                await clearOperatedFocusAfterAutomationTask(task);
            } catch {
                // Best-effort visual cleanup only.
            }
            taskCancelRequested = false;
            await setRunningTaskState({ active: false });
        }
    };

    const pollBridgeOnce = async () => {
        if (bridgeLoopRunning) {
            console.info('[DSphere bridge] poll skipped — already running');
            return;
        }
        bridgeLoopRunning = true;
        try {
            const session = await getSession();
            if (!session) {
                console.info('[DSphere bridge] poll skipped — no session (not signed in)');
                return;
            }
            const worker = await getOrRegisterWorker(session);
            if (!worker?.workerId) {
                console.info('[DSphere bridge] poll skipped — worker registration pending');
                return;
            }
            const caps = getBridgeCapabilities();
            const claimResponse = await requestJson({
                url: buildApiUrl(session.serverUrl, '/api/dspherecli/extension-bridge/tasks/claim'),
                method: 'POST',
                headers: buildProfileHeaders(session.user),
                body: {
                    workerId: worker.workerId,
                    capabilities: caps
                }
            });
            const task = claimResponse?.task || null;
            if (!task) return;
            console.info('[DSphere bridge] claimed task:', task.taskSessionId, task.taskType);
            try {
                await runClaimedTask({
                    session,
                    task,
                    workerId: worker.workerId
                });
            } catch (taskError) {
                console.error('[DSphere bridge] task error:', taskError?.message || taskError);
                await submitTaskError({
                    session,
                    taskSessionId: task.taskSessionId,
                    workerId: worker.workerId,
                    error: taskError
                });
            }
        } catch (error) {
            console.warn('[DSphere extension bridge] poll failed:', error?.message || error);
        } finally {
            bridgeLoopRunning = false;
        }
    };

    const enableBridgePolling = async () => {
        await chrome.alarms.clear(bridgeAlarmName);
        chrome.alarms.create(bridgeAlarmName, {
            delayInMinutes: bridgePollIntervalMinutes,
            periodInMinutes: bridgePollIntervalMinutes
        });
    };

    const disableBridgePolling = async () => {
        await chrome.alarms.clear(bridgeAlarmName);
    };

    return {
        closeWsState,
        pollBridgeOnce,
        enableBridgePolling,
        disableBridgePolling,
        requestCancelRunningTask: () => {
            taskCancelRequested = true;
        }
    };
};
