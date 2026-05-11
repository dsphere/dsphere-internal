const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));

/** Keys that only served the removed server/CLI planner loop for `bridge.generic.web_task` (action executor only now). */
const WEB_TASK_PLANNER_PAYLOAD_KEYS = [
    'maxSteps',
    'clickFailThreshold',
    'skipPlannerMemory',
    'plannerMinimalContext',
    'plannerAttachScreenshot',
    'useLegacyDomExtractTable',
    'modelDomExtraction',
    'planStepWsTimeoutMs',
    'planStepProgressTickMs',
    'plannerCursorAgent',
    'plannerCursorAgentPath',
    'plannerCursorAgentTimeoutMs',
    'automationMode',
    'domDatasetReady',
    'deterministicExtraction',
    'extractionSchema'
];

const stripWebTaskPlannerPayloadKeys = (taskType, payload) => {
    if (String(taskType || '').trim() !== 'bridge.generic.web_task') return;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
    for (const k of WEB_TASK_PLANNER_PAYLOAD_KEYS) {
        try {
            delete payload[k];
        } catch { /* ignore */ }
    }
};

export const waitForTaskResult = async ({
    taskSessionId,
    timeoutMs,
    pollMs,
    session,
    serverUrl,
    onUpdate,
    onPollTick,
    onPollHook,
    shouldAbort,
    onAbort,
    deps
}) => {
    const {
        requestJson,
        withBridgeUserIdQuery,
        buildBridgeUrl,
        buildAuthHeaders,
        TERMINAL_STATES
    } = deps;
    const startedAt = Date.now();
    const headers = buildAuthHeaders(session);
    let abortHandled = false;
    while (true) {
        if (typeof shouldAbort === 'function' && shouldAbort()) {
            if (!abortHandled && typeof onAbort === 'function') {
                abortHandled = true;
                try { await onAbort(); } catch { /* ignore abort propagation errors */ }
            }
            throw new Error(`Bridge task wait interrupted for task ${taskSessionId}`);
        }
        const task = await requestJson({
            url: withBridgeUserIdQuery(
                buildBridgeUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(taskSessionId)}`),
                session
            ),
            method: 'GET',
            headers
        });
        if (typeof onUpdate === 'function') {
            try { onUpdate(task); } catch { /* ignore live render errors */ }
        }
        if (typeof onPollTick === 'function') {
            try { await onPollTick(task); } catch { /* ignore per-tick errors */ }
        }
        if (typeof onPollHook === 'function') {
            try { await onPollHook(task); } catch { /* ignore */ }
        }
        if (TERMINAL_STATES.has(String(task?.status || '').toLowerCase())) return task;
        if ((Date.now() - startedAt) > timeoutMs) {
            throw new Error(`Timed out waiting for task ${taskSessionId}`);
        }
        await sleep(pollMs);
    }
};

export const createTaskAndWait = async ({
    taskType,
    flags,
    session,
    goalText,
    requestedTaskType,
    actionRequest,
    outputFormat,
    onUpdate,
    orchestrationSessionId,
    doorkeeperSupervisor,
    explicitTaskPayload = undefined,
    onPollHook,
    deps
}) => {
    const {
        config,
        normalizeServerUrl,
        buildTaskPayload,
        bridgeActorBodyFields,
        buildBridgeUrl,
        buildAuthHeaders,
        requestJson,
        parsePositiveInt,
        DEFAULT_TASK_TIMEOUT_MS,
        DEFAULT_POLL_INTERVAL_MS
    } = deps;

    const correlationId = String(flags?.['correlation-id'] || '').trim() || `cli-${Date.now()}`;
    const traceId = String(flags?.['trace-id'] || '').trim() || correlationId;
    const serverUrl = normalizeServerUrl(flags?.['server-url'] || config.serverUrl);
    const taskPayload = explicitTaskPayload !== undefined && explicitTaskPayload !== null
        ? (explicitTaskPayload && typeof explicitTaskPayload === 'object' && !Array.isArray(explicitTaskPayload)
            ? explicitTaskPayload
            : {})
        : buildTaskPayload({ flags, goalText, requestedTaskType, actionRequest, outputFormat });
    stripWebTaskPlannerPayloadKeys(taskType, taskPayload);
    const actionPayload = taskPayload?.action && typeof taskPayload.action === 'object';
    const outputSpec = {
        format: actionPayload
            ? 'json'
            : String(flags?.format || outputFormat || 'csv').trim() || 'csv',
        encoding: 'utf8_base64'
    };
    const tabUrl = String(flags?.['tab-url'] || flags?.url || taskPayload?.tabUrl || '').trim() || null;

    const createBody = {
        ...bridgeActorBodyFields(session),
        taskType,
        taskPayload,
        tabUrl,
        outputSpec,
        correlationId,
        traceId
    };
    if (String(orchestrationSessionId || '').trim()) {
        createBody.orchestrationSessionId = String(orchestrationSessionId).trim();
    }

    const created = await requestJson({
        url: buildBridgeUrl(serverUrl, '/api/dspherecli/extension-bridge/tasks'),
        method: 'POST',
        headers: buildAuthHeaders(session),
        body: createBody
    });

    if (doorkeeperSupervisor && String(orchestrationSessionId || '').trim() && created?.taskSessionId) {
        try {
            await doorkeeperSupervisor.ws.request(
                'agent.doorkeeper.work.enqueue',
                {
                    userId: doorkeeperSupervisor.userId,
                    sessionId: doorkeeperSupervisor.sessionId,
                    taskType,
                    correlationId,
                    traceId,
                    tabUrl,
                    bridgeTaskSessionId: created.taskSessionId
                },
                30_000
            );
        } catch {
            // Non-fatal: bridge task already created.
        }
    }

    const timeoutMs = parsePositiveInt(flags?.['timeout-ms'], DEFAULT_TASK_TIMEOUT_MS);
    const pollMs = parsePositiveInt(flags?.['poll-ms'], DEFAULT_POLL_INTERVAL_MS);
    let abortRequested = false;
    const handleSigint = () => { abortRequested = true; };
    const handleSigterm = () => { abortRequested = true; };
    process.once('SIGINT', handleSigint);
    process.once('SIGTERM', handleSigterm);
    try {
        return await waitForTaskResult({
            taskSessionId: created.taskSessionId,
            timeoutMs,
            pollMs,
            session,
            serverUrl,
            onUpdate,
            onPollHook,
            shouldAbort: () => abortRequested,
            onAbort: async () => {
                await requestJson({
                    url: buildBridgeUrl(serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(created.taskSessionId)}/cancel`),
                    method: 'POST',
                    headers: buildAuthHeaders(session),
                    body: {
                        ...bridgeActorBodyFields(session),
                        reason: 'User interrupted CLI task execution.',
                        source: 'cli_interrupt'
                    }
                });
            },
            deps
        });
    } finally {
        process.removeListener('SIGINT', handleSigint);
        process.removeListener('SIGTERM', handleSigterm);
    }
};

export const runBridgeTaskLifecycleLoop = async ({
    bridgeExecutor,
    bridgeTaskSpec,
    initialGoalText,
    runInitialBridgeTask
}) => {
    const goalTextForBridge = String(initialGoalText || '');
    bridgeTaskSpec.taskId = `bridge-${Date.now()}-r0`;
    bridgeTaskSpec.payload.goalText = goalTextForBridge;

    const bridgeResult = await bridgeExecutor.executeBridgeTask({
        taskSpec: bridgeTaskSpec,
        execute: async () => await runInitialBridgeTask(goalTextForBridge)
    });

    return {
        task: bridgeResult.bridgeTask,
        bridgeCliExtractor: bridgeResult.cliExtractor || null,
        goalTextForBridge,
        replayDomContext: bridgeResult.replayDomContext || null,
        serverPlannerDomMayBeRetained: Boolean(bridgeResult.replayDomContext),
        extractorReviewPrinted: false
    };
};
