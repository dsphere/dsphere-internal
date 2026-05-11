/**
 * Workflow recording orchestrator.
 * - Step workflow (UI timeline + optional memory cache path)
 * - API workflow (network capture + product-line API merge path)
 */
import { createApiWorkflow, shouldWriteMemoryCache } from './workflowRecorder.apiWorkflow.js';
import { createStepWorkflow } from './workflowRecorder.stepWorkflow.js';
import {
    getStoredConfig,
    getWorkflowRecordingState,
    getQueue,
    getSessionLog,
    setQueue,
    setSessionLog,
    setWorkflowRecordingState
} from './workflowRecorder.storage.js';

export { getWorkflowRecordingState } from './workflowRecorder.storage.js';

const stableGoalKey = (taskDescription) => {
    const t = String(taskDescription || '').trim().slice(0, 500);
    if (!t) return 'browser_workflow:unnamed';
    let h = 0;
    for (let i = 0; i < t.length; i += 1) {
        h = (Math.imul(31, h) + t.charCodeAt(i)) | 0;
    }
    return `browser_workflow:${Math.abs(h).toString(36)}`;
};

const MAX_STEP_NETWORK_FINGERPRINTS = 8;

const toReplayNetworkFingerprintsFromSummary = (networkCaptureSummary) => {
    const events = Array.isArray(networkCaptureSummary?.events) ? networkCaptureSummary.events : [];
    if (events.length < 1) return [];

    const byKey = new Map();
    for (const event of events) {
        const requestType = String(event?.requestType || '').trim().toLowerCase();
        if (requestType !== 'fetch' && requestType !== 'xmlhttprequest') continue;
        const statusClass = String(event?.statusClass || '').trim().toLowerCase();
        if (statusClass !== '2xx' && statusClass !== '3xx') continue;
        const urlPattern = String(event?.urlPattern || '').trim().slice(0, 240);
        if (!urlPattern) continue;
        const method = String(event?.method || '').trim().toUpperCase().slice(0, 12);
        const key = `${method}|${requestType}|${statusClass}|${urlPattern}`;
        const current = byKey.get(key) || {
            method: method || undefined,
            requestType,
            statusClass,
            urlPattern,
            count: 0
        };
        current.count += 1;
        byKey.set(key, current);
    }

    if (byKey.size < 1) return [];
    const rows = Array.from(byKey.values())
        .sort((a, b) => Number(b.count || 0) - Number(a.count || 0))
        .slice(0, MAX_STEP_NETWORK_FINGERPRINTS);

    return rows.map((row, index) => ({
        id: `fp_${index + 1}`,
        method: row.method || undefined,
        requestType: row.requestType || undefined,
        statusClass: row.statusClass || undefined,
        urlPattern: row.urlPattern || undefined,
        minCount: 1,
        required: true
    }));
};

const enrichStepsWithReplayNetworkFingerprints = (stepsSnapshot, networkCaptureSummary) => {
    const fingerprints = toReplayNetworkFingerprintsFromSummary(networkCaptureSummary);
    const safeSteps = Array.isArray(stepsSnapshot) ? stepsSnapshot : [];
    if (safeSteps.length < 1 || fingerprints.length < 1) return safeSteps;

    return safeSteps.map((step) => {
        const payload = step?.payload && typeof step.payload === 'object' ? { ...step.payload } : {};
        const navigatorReplay = payload?.navigatorReplay && typeof payload.navigatorReplay === 'object'
            ? { ...payload.navigatorReplay }
            : {};
        const routeStep = navigatorReplay?.routeStep && typeof navigatorReplay.routeStep === 'object'
            ? { ...navigatorReplay.routeStep }
            : null;
        const routeStepFingerprints = Array.isArray(routeStep?.networkFingerprints)
            ? routeStep.networkFingerprints
            : [];

        if (routeStep && routeStepFingerprints.length < 1) {
            routeStep.networkFingerprints = fingerprints;
            navigatorReplay.routeStep = routeStep;
            payload.navigatorReplay = navigatorReplay;
        }

        const payloadFingerprints = Array.isArray(payload?.networkFingerprints) ? payload.networkFingerprints : [];
        if (payloadFingerprints.length < 1) {
            payload.networkFingerprints = fingerprints;
        }

        const networkVerification = payload?.networkVerification && typeof payload.networkVerification === 'object'
            ? { ...payload.networkVerification }
            : {};
        const expectedFingerprints = Array.isArray(networkVerification.expectedFingerprints)
            ? networkVerification.expectedFingerprints
            : [];
        if (expectedFingerprints.length < 1) {
            networkVerification.expectedFingerprints = fingerprints;
            payload.networkVerification = networkVerification;
        }

        return {
            ...step,
            payload
        };
    });
};

export const createWorkflowRecorder = (deps) => {
    const {
        getSession,
        requestJson,
        buildApiUrl,
        buildProfileHeaders,
        onStepCaptured = null
    } = deps;

    const stepWorkflow = createStepWorkflow({
        getSession,
        requestJson,
        buildApiUrl,
        buildProfileHeaders,
        onStepCaptured,
        getWorkflowRecordingState,
        getQueue,
        setQueue,
        getSessionLog,
        setSessionLog,
        shouldWriteMemoryCache
    });

    const apiWorkflow = createApiWorkflow({
        getSession,
        requestJson,
        buildApiUrl,
        buildProfileHeaders
    });

    const broadcastToTabs = async (message) => {
        try {
            const tabs = await chrome.tabs.query({});
            await Promise.all(
                tabs.map(async (tab) => {
                    if (!tab.id || !tab.url) return;
                    if (!/^https?:\/\//i.test(tab.url)) return;
                    try {
                        await chrome.tabs.sendMessage(tab.id, message);
                    } catch {
                        /* tab may have no content script */
                    }
                })
            );
        } catch {
            /* ignore */
        }
    };

    const startRecording = async ({ taskDescription, workspaceId: workspaceIdArg, sourceType, sourceIdentity, relayClientRequestId }) => {
        const session = await getSession();
        if (!session?.user) {
            throw new Error('Sign in before recording a workflow.');
        }
        const perm = await chrome.permissions.contains({
            permissions: ['webNavigation'],
            origins: ['<all_urls>']
        });
        if (!perm) {
            throw new Error(
                'Missing webNavigation permission. Open the extension popup and click Start recording again; allow the prompt (permission cannot be requested from the background).'
            );
        }

        const config = await getStoredConfig();
        const workspaceId = String(workspaceIdArg || config.workspaceId || 'browser-extension-default').trim()
            || 'browser-extension-default';
        const task = String(taskDescription || '').trim();
        if (!task) {
            throw new Error('Enter a task description to start recording.');
        }

        const sessionId = crypto.randomUUID();
        const goalKey = stableGoalKey(task);
        const state = {
            active: true,
            sessionId,
            taskDescription: task,
            goalKey,
            workspaceId,
            sourceType: String(sourceType || '').trim().slice(0, 64) || null,
            sourceIdentity: String(sourceIdentity || '').trim().slice(0, 64) || null,
            relayClientRequestId: String(relayClientRequestId || '').trim().slice(0, 64) || null,
            networkCaptureSessionId: apiWorkflow.beginCapture(),
            userId: session.user.id,
            startedAt: new Date().toISOString()
        };

        const memoryCacheEnabled = shouldWriteMemoryCache(state);
        if (memoryCacheEnabled) {
            await stepWorkflow.resetMemoryCaches();
        }
        stepWorkflow.resetUiSteps();
        await setWorkflowRecordingState(state);

        if (memoryCacheEnabled) {
            await stepWorkflow.recordSessionStartToMemory({
                state,
                taskDescription: task,
                goalKey
            });
        }

        await broadcastToTabs({ type: 'workflowRecorder.state', active: true, sessionId, taskDescription: task });
        return state;
    };

    const stopRecording = async () => {
        const state = await getWorkflowRecordingState();
        stepWorkflow.clearFlushTimer();

        let workflowSnapshot = [];
        const stepsSnapshot = stepWorkflow.getUiStepsSnapshot();
        let stepsForPersist = stepsSnapshot;
        let browserWorkflowRecordingId = null;
        let mergedApiSnapshot = null;
        let mergedApiRequestCount = 0;
        let apiMergeError = null;
        let capturedApiRequests = [];
        let networkCaptureSummary = null;

        const memoryCacheEnabled = shouldWriteMemoryCache(state);

        if (state?.active) {
            const apiResult = await apiWorkflow.completeCaptureAndMerge({
                state,
                stepsSnapshot
            });
            networkCaptureSummary = apiResult.networkCaptureSummary;
            capturedApiRequests = apiResult.capturedApiRequests;
            mergedApiSnapshot = apiResult.mergedApiSnapshot;
            mergedApiRequestCount = apiResult.mergedApiRequestCount;
            apiMergeError = apiResult.apiMergeError;
            stepsForPersist = enrichStepsWithReplayNetworkFingerprints(
                stepsSnapshot,
                networkCaptureSummary
            );

            browserWorkflowRecordingId = await stepWorkflow.persistBrowserRecording(state, stepsForPersist);

            if (memoryCacheEnabled) {
                workflowSnapshot = await stepWorkflow.recordSessionStopToMemory({
                    state,
                    browserWorkflowRecordingId,
                    stepCount: stepsForPersist.length,
                    capturedApiRequestCount: capturedApiRequests.length
                });
            }
        }

        stepWorkflow.resetUiSteps();
        await setWorkflowRecordingState(null);
        await broadcastToTabs({ type: 'workflowRecorder.state', active: false });

        const pendingQueueCount = memoryCacheEnabled
            ? await stepWorkflow.flushUntilQueueSettled()
            : 0;

        const workflowRows = Array.isArray(workflowSnapshot) ? workflowSnapshot : [];
        const actionRows = workflowRows.filter((row) => !String(row?.commandName || '').startsWith('browser.workflow.session_'));
        const stepCount = Array.isArray(stepsForPersist) ? stepsForPersist.length : 0;
        const cachedActionCount = actionRows.length;
        const status = !state?.active
            ? 'failed'
            : browserWorkflowRecordingId
                ? 'succeeded'
                : (cachedActionCount > 0 ? 'partial' : 'failed');
        const failureReason = !state?.active
            ? 'No active recording session was found.'
            : (!browserWorkflowRecordingId ? 'Workflow recording save failed.' : null);

        if (memoryCacheEnabled) {
            await stepWorkflow.resetMemoryCaches();
        }

        return {
            workflow: workflowSnapshot,
            capturedApiRequests,
            networkCaptureSummary,
            summary: {
                status,
                stepCount,
                cachedActionCount,
                cachedInLocalMemory: memoryCacheEnabled && cachedActionCount > 0,
                browserWorkflowRecordingId: browserWorkflowRecordingId || null,
                relayClientRequestId: state?.relayClientRequestId || null,
                capturedApiRequestCount: capturedApiRequests.length,
                mergedApiRequestCount,
                mergedApi: Boolean(mergedApiSnapshot),
                apiMergeError,
                workflowSaved: Boolean(browserWorkflowRecordingId),
                memorySyncSucceeded: memoryCacheEnabled ? pendingQueueCount === 0 : true,
                pendingQueueCount,
                failureReason
            }
        };
    };

    const onWebNavigationCommitted = (details) => {
        if (details.frameId !== 0) return;
        if (!/^https?:/i.test(details.url || '')) return;
        void (async () => {
            const state = await getWorkflowRecordingState();
            if (!state?.active) return;
            let host = '';
            try {
                host = new URL(details.url).host;
            } catch {
                host = '';
            }
            await stepWorkflow.enqueue({
                commandName: 'browser.workflow.navigate',
                intentKey: 'navigate',
                host,
                tabId: details.tabId,
                payload: {
                    type: 'navigate',
                    transitionType: details.transitionType,
                    url: details.url
                }
            });
        })();
    };

    const resumeIfNeeded = async () => {
        const s = await getWorkflowRecordingState();
        if (s?.active) {
            if (shouldWriteMemoryCache(s)) {
                stepWorkflow.scheduleFlush();
            }
            await broadcastToTabs({
                type: 'workflowRecorder.state',
                active: true,
                sessionId: s.sessionId,
                taskDescription: s.taskDescription
            });
        }
    };

    return {
        startRecording,
        stopRecording,
        enqueue: stepWorkflow.enqueue,
        flushQueue: stepWorkflow.flushQueue,
        getWorkflowRecordingState,
        onWebNavigationCommitted,
        scheduleFlush: stepWorkflow.scheduleFlush,
        clearFlushTimer: stepWorkflow.clearFlushTimer,
        broadcastToTabs,
        resumeIfNeeded
    };
};
