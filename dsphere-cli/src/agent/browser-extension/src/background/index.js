import { getTaskHandlerMap, setExtensionWorkflowRecorderApi, setExtensionCrawlHtmlApi } from '../task-runner/taskRunner.js';
import { clearOperatedFocusArtifactsInTab } from '../task-runner/taskRunnerInTabActions.js';
import { createWorkflowRecorder, getWorkflowRecordingState } from '../recorder/workflowRecorder.js';
import { createCrawlHtmlCaptureSession } from '../capture/crawlHtmlCaptureSession.js';
import {
    WORKER_KEY,
    normalizeServerUrl,
    buildApiUrl,
    getStored,
    setStored,
    removeStored,
    getConfig,
    setConfig,
    getSession,
    saveSession,
    clearSession,
    getActiveWebCliRelayClientRequestId,
    setActiveWebCliRelayClientRequestId
} from './backgroundConfigSession.js';
import {
    createPkcePair,
    clearPendingOauthExchange,
    setPendingOauthExchange,
    consumeValidPendingOauthExchange
} from './backgroundOauthState.js';
import { createSidePanelController } from './backgroundSidePanel.js';
import { createActionBadgeController } from './backgroundActionBadge.js';
import { createBridgeRuntime } from './backgroundBridgeRuntime.js';
import { createAuthMessageHandlers } from './backgroundHandlersAuth.js';
import { createBridgeMessageHandlers } from './backgroundHandlersBridge.js';
import { createCrawlMessageHandlers } from './backgroundHandlersCrawl.js';
import { createWorkflowMessageHandlers } from './backgroundHandlersWorkflow.js';
import { createChatMessageHandlers } from './backgroundHandlersChat.js';
import { createAiConfigMessageHandlers } from './backgroundHandlersAiConfig.js';
import { createCoreMessageHandlers } from './backgroundHandlersCore.js';

/** When the service worker restarts, in-memory `runningTaskState` is lost; this snapshot keeps popup / Stop accurate until `setRunningTaskState({ active: false })`. */
const BRIDGE_ACTIVE_SNAPSHOT_KEY = 'dsphere.extension.bridge.activeTaskSnapshot';
const BRIDGE_ALARM = 'dsphere.extension.bridge.poll';
const BRIDGE_POLL_INTERVAL_MINUTES = 0.05; // ~3 seconds
const INCREMENTAL_CAPTURE_ALARM = 'dsphere.extension.crawlHtml.incrementalPoll';
const INCREMENTAL_CAPTURE_POLL_INTERVAL_MINUTES = 0.083; // ~5 seconds
const REQUIRED_EXTENSION_PERMISSIONS = {
    permissions: ['activeTab', 'tabs', 'scripting'],
    origins: ['<all_urls>']
};

const notifySidepanelRecordingStart = async (payload = {}) => {
    try {
        await chrome.runtime.sendMessage({
            type: 'recordingRelay.started',
            payload
        });
    } catch {
        // Best-effort: side panel might be closed.
    }
};
const sidePanelController = createSidePanelController({
    setActiveWebCliRelayClientRequestId,
    getActiveWebCliRelayClientRequestId,
    notifySidepanelRecordingStart
});
const { openSidePanelForRecording, handleNotificationClick } = sidePanelController;

const buildProfileHeaders = (user) => {
    const headers = {
        'Content-Type': 'application/json'
    };
    if (!user || typeof user !== 'object') return headers;
    if (user.id !== undefined && user.id !== null) headers['x-user-id'] = String(user.id);
    if (user.tenantId) headers['x-tenant-id'] = String(user.tenantId).trim();
    const tslug = String(user.tenantSlug || '').trim();
    if (tslug) headers['x-tenant-slug'] = tslug;
    if (user.name) headers['x-user-name'] = encodeURIComponent(String(user.name));
    if (user.email) headers['x-user-email'] = String(user.email);
    const roles = []
        .concat(Array.isArray(user.roles) ? user.roles : [])
        .concat(user.role ? [user.role] : [])
        .map((entry) => String(entry || '').trim())
        .filter(Boolean);
    if (roles.length > 0) {
        headers['x-user-role'] = encodeURIComponent(roles[0]);
        headers['x-user-roles'] = encodeURIComponent(JSON.stringify(roles.map((r) => r.toLowerCase())));
    }
    if (Array.isArray(user.pageAccess) && user.pageAccess.length > 0) {
        headers['x-user-page-access'] = JSON.stringify(user.pageAccess);
    }
    return headers;
};

const requestJson = async ({ url, method = 'GET', body, headers = {}, cache }) => {
    let response;
    try {
        response = await fetch(url, {
            method,
            ...(cache ? { cache } : {}),
            headers: {
                'Content-Type': 'application/json',
                ...headers
            },
            body: body == null ? undefined : JSON.stringify(body)
        });
    } catch (cause) {
        const error = new Error(
            `Network error talking to DSphere API (${String(url || '').slice(0, 120)}): ${cause?.message || cause}`
        );
        error.code = 'network';
        throw error;
    }
    const text = await response.text();
    let payload = {};
    if (text) {
        try {
            payload = JSON.parse(text);
        } catch {
            payload = {};
        }
    }
    if (!response.ok) {
        const detail = typeof payload?.error === 'string' && payload.error.trim()
            ? payload.error.trim()
            : (text || '').trim().slice(0, 280);
        const error = new Error(detail || `Request failed (${response.status})`);
        error.code = String(payload?.code || payload?.errorCode || '').trim() || `http_${response.status}`;
        error.status = response.status;
        error.details = payload && typeof payload === 'object' ? payload : {};
        throw error;
    }
    return payload;
};

const exchangeOauthToken = async ({
    serverUrl,
    state,
    callbackCode,
    codeVerifier,
    tenantId = null
} = {}) => {
    return requestJson({
        url: buildApiUrl(serverUrl, '/api/auth/oauth/token'),
        method: 'POST',
        body: {
            state,
            code: callbackCode,
            codeVerifier,
            ...(tenantId ? { tenantId: String(tenantId).trim() } : {})
        }
    });
};

const isTenantContextRequiredError = (error) => {
    const message = String(error?.message || '').trim().toLowerCase();
    return (
        message.includes('tenant context is required for this api')
        || (Number(error?.status) === 403 && message.includes('tenant context'))
    );
};

const workflowRecorder = createWorkflowRecorder({
    getSession,
    requestJson,
    buildApiUrl,
    buildProfileHeaders,
    onStepCaptured: async (step) => {
        try {
            await chrome.runtime.sendMessage({
                type: 'workflowRecorder.stepCaptured',
                payload: step && typeof step === 'object' ? step : {}
            });
        } catch {
            // best effort; sidepanel may be closed
        }
    }
});
setExtensionWorkflowRecorderApi(workflowRecorder);

const crawlHtmlSession = createCrawlHtmlCaptureSession({
    getSession,
    requestJson,
    buildApiUrl,
    buildProfileHeaders,
    onLog: async (entry = {}) => {
        try {
            await chrome.runtime.sendMessage({
                type: 'crawlHtml.log',
                payload: entry && typeof entry === 'object' ? entry : {}
            });
        } catch {
            // best effort; side panel may be closed
        }
        try {
            const payload = entry && typeof entry === 'object' ? entry : {};
            const sessionId = String(payload.sessionId || '').trim();
            if (!sessionId) return;
            const session = await getSession();
            if (!session?.user) return;
            await requestJson({
                url: buildApiUrl(
                    session.serverUrl,
                    `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(sessionId)}/log`
                ),
                method: 'POST',
                headers: buildProfileHeaders(session.user),
                body: {
                    level: payload.level || 'info',
                    message: payload.message || '',
                    at: payload.at || new Date().toISOString()
                }
            });
        } catch {
            // best effort; log bridge is optional
        }
    },
    onAutoStop: async () => {
        await disableIncrementalCapturePolling();
        await setActionBadge({});
        console.info('[DSphere crawlHtml] batch auto-stop cleanup complete');
    }
});
setExtensionCrawlHtmlApi(crawlHtmlSession);

try {
    chrome.webNavigation.onCommitted.addListener(workflowRecorder.onWebNavigationCommitted);
} catch (e) {
    console.warn('[DSphere] webNavigation listener not registered:', e);
}

try {
    chrome.tabs.onUpdated.addListener(crawlHtmlSession.onTabUpdated);
} catch (e) {
    console.warn('[DSphere] tabs.onUpdated listener not registered:', e);
}

try {
    chrome.tabs.onRemoved.addListener((tabId) => {
        crawlHtmlSession.onTabRemoved(tabId);
    });
} catch (e) {
    console.warn('[DSphere] tabs.onRemoved listener not registered:', e);
}

void crawlHtmlSession.initResume();

let runningTaskState = {
    active: false,
    taskSessionId: '',
    taskType: ''
};
const actionBadgeController = createActionBadgeController({
    getWorkflowRecordingState,
    queryCrawlState: () => crawlHtmlSession.queryState(),
    defaultActionTitle: 'DSphere',
    actionIconPath: 'src/logo.png'
});
const { setActionBadge } = actionBadgeController;

const setRunningTaskState = async ({ active = false, taskSessionId = '', taskType = '' } = {}) => {
    runningTaskState = {
        active: Boolean(active),
        taskSessionId: String(taskSessionId || '').trim(),
        taskType: String(taskType || '').trim()
    };
    try {
        if (runningTaskState.active && runningTaskState.taskSessionId) {
            await setStored(BRIDGE_ACTIVE_SNAPSHOT_KEY, {
                active: true,
                taskSessionId: runningTaskState.taskSessionId,
                taskType: runningTaskState.taskType,
                savedAt: Date.now()
            });
        } else {
            await removeStored(BRIDGE_ACTIVE_SNAPSHOT_KEY);
        }
    } catch {
        /* ignore storage errors */
    }
    await setActionBadge(runningTaskState);
};

const readBridgeActiveSnapshot = () => getStored(BRIDGE_ACTIVE_SNAPSHOT_KEY, null);

/** Fire-and-forget with timeout so stop requests never hang the popup/worker. */
const USER_CANCEL_REQUEST_TIMEOUT_MS = 12_000;

/**
 * Notify the bridge immediately when the user taps Stop, so GET /tasks polls (CLI) show
 * `user_cancel_requested` in progressEvents instead of looking "stuck" until planStep returns.
 */
const postUserCancelRequest = async ({ source = 'extension_popup' } = {}) => {
    const session = await getSession();
    const worker = await getStored(WORKER_KEY, null);
    const workerId = String(worker?.workerId || '').trim();
    const snap = await readBridgeActiveSnapshot();
    const taskSessionId = String(
        runningTaskState?.taskSessionId || snap?.taskSessionId || ''
    ).trim();
    const looksActive = Boolean(runningTaskState?.active)
        || Boolean(snap?.active && String(snap?.taskSessionId || '').trim());
    if (!session?.user || !workerId || !taskSessionId || !looksActive) return;
    const cancelUrl = buildApiUrl(
        session.serverUrl,
        `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(taskSessionId)}/cancel`
    );
    const heartbeatUrl = buildApiUrl(
        session.serverUrl,
        `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(taskSessionId)}/heartbeat`
    );
    const reason = source === 'cli_interrupt'
        ? 'User interrupted CLI task execution.'
        : 'User requested stop from extension popup.';
    const progressEvent = {
        type: 'user_cancel_requested',
        message: `${reason} Cooperative cancel will run at the next cancellation checkpoint.`,
        at: new Date().toISOString()
    };
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), USER_CANCEL_REQUEST_TIMEOUT_MS);
    try {
        await fetch(cancelUrl, {
            method: 'POST',
            signal: ac.signal,
            headers: {
                'Content-Type': 'application/json',
                ...buildProfileHeaders(session.user)
            },
            body: JSON.stringify({ reason, source })
        });
        // Keep legacy heartbeat event for old dashboards / logs while cancel propagates.
        await fetch(heartbeatUrl, {
            method: 'POST',
            signal: ac.signal,
            headers: {
                'Content-Type': 'application/json',
                ...buildProfileHeaders(session.user)
            },
            body: JSON.stringify({ workerId, progressEvent })
        });
    } catch (e) {
        const msg = e && typeof e === 'object' && 'name' in e && e.name === 'AbortError'
            ? 'cancel request timeout'
            : (e?.message || String(e));
        console.warn('[DSphere extension] user_cancel_requested request failed:', msg);
    } finally {
        clearTimeout(timer);
    }
};

const cancelActiveWebCliRelayForCrawlStop = async ({ reason = 'User requested stop from extension crawl panel.' } = {}) => {
    const session = await getSession();
    if (!session?.user) return false;
    const clientRequestId = await getActiveWebCliRelayClientRequestId();
    if (!clientRequestId) return false;
    try {
        const result = await requestJson({
            url: buildApiUrl(session.serverUrl, '/api/dspherecli/web-cli-relay/cancel'),
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: { clientRequestId, reason: String(reason || '').trim() || 'User requested stop.' }
        });
        const job = result?.job || null;
        const status = String(job?.status || '').trim().toLowerCase();
        if (['completed', 'failed', 'cancelled'].includes(status)) {
            await setActiveWebCliRelayClientRequestId('');
        }
        return true;
    } catch (error) {
        console.warn('[DSphere extension] crawl stop relay cancel failed:', error?.message || error);
        return false;
    }
};

const forceStopServerCrawlSession = async ({ sessionId, reason = 'User stopped from extension' } = {}) => {
    const sid = String(sessionId || '').trim();
    if (!sid) return false;
    const session = await getSession();
    if (!session?.user) return false;
    try {
        await requestJson({
            url: buildApiUrl(
                session.serverUrl,
                `/api/dspherecli/crawl-html-sessions/${encodeURIComponent(sid)}/stop`
            ),
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: { reason: String(reason || '').trim() || 'User stopped from extension' }
        });
        return true;
    } catch (error) {
        console.warn('[DSphere extension] force stop crawl-html session failed:', error?.message || error);
        return false;
    }
};

const getPermissionStatus = async () => {
    const granted = await chrome.permissions.contains(REQUIRED_EXTENSION_PERMISSIONS);
    return {
        granted: Boolean(granted),
        required: REQUIRED_EXTENSION_PERMISSIONS
    };
};

const ensureRequiredPermissions = async ({ interactive = false } = {}) => {
    const status = await getPermissionStatus();
    if (status.granted) return status;
    if (!interactive) return status;
    const granted = await chrome.permissions.request(REQUIRED_EXTENSION_PERMISSIONS);
    return {
        granted: Boolean(granted),
        required: REQUIRED_EXTENSION_PERMISSIONS
    };
};

const runWebAuthFlow = (url) => new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow(
        { url, interactive: true },
        (redirectUrl) => {
            const runtimeErr = chrome.runtime.lastError;
            if (runtimeErr) {
                reject(new Error(runtimeErr.message || 'launchWebAuthFlow failed'));
                return;
            }
            if (!redirectUrl) {
                reject(new Error('No redirect URL received from OAuth flow'));
                return;
            }
            resolve(redirectUrl);
        }
    );
});

const getBridgeCapabilities = () => Object.keys(getTaskHandlerMap());

const ensureWorkerRegistration = async (session) => {
    const cachedWorker = await getStored(WORKER_KEY, null);
    const workerId = String(cachedWorker?.workerId || '').trim();
    const capabilities = getBridgeCapabilities();
    try {
        const worker = await requestJson({
            url: buildApiUrl(session.serverUrl, '/api/dspherecli/extension-bridge/workers/register'),
            method: 'POST',
            headers: buildProfileHeaders(session.user),
            body: {
                workerId: workerId || undefined,
                extensionId: chrome.runtime.id,
                extensionVersion: chrome.runtime.getManifest().version,
                capabilities
            }
        });
        await setStored(WORKER_KEY, worker);
        return worker;
    } catch (error) {
        if (isTenantContextRequiredError(error)) {
            console.warn('[DSphere] Worker registration deferred: tenant context required.');
            return {
                workerId: workerId || null,
                deferred: true,
                reason: 'tenant_context_required'
            };
        }
        throw error;
    }
};

const getOrRegisterWorker = async (session) => {
    const cachedWorker = await getStored(WORKER_KEY, null);
    if (cachedWorker?.workerId) return cachedWorker;
    return ensureWorkerRegistration(session);
};

const submitTaskError = async ({ session, taskSessionId, workerId, error }) => {
    const body = {
        workerId,
        error: {
            code: String(error?.code || 'extension_runtime_error'),
            message: String(error?.message || error || 'Extension task execution failed')
        }
    };
    if (error?.partialBridgeResult && typeof error.partialBridgeResult === 'object') {
        body.result = error.partialBridgeResult;
    }
    await requestJson({
        url: buildApiUrl(session.serverUrl, `/api/dspherecli/extension-bridge/tasks/${encodeURIComponent(taskSessionId)}/fail`),
        method: 'POST',
        headers: buildProfileHeaders(session.user),
        body
    });
};

const shouldClearOperatedFocusForTaskType = (taskTypeRaw) => {
    const taskType = String(taskTypeRaw || '').trim();
    return taskType === 'bridge.generic.web_task' || taskType === 'bridge.cli.microPlan';
};

const clearOperatedFocusAfterAutomationTask = async (task = {}) => {
    const taskType = String(task?.taskType || '').trim();
    if (!shouldClearOperatedFocusForTaskType(taskType)) return;
    const tabIds = new Set();
    const directTaskTabId = Number(task?.tabId);
    const payloadTaskTabId = Number(task?.taskPayload?.tabId);
    if (Number.isFinite(directTaskTabId) && directTaskTabId > 0) tabIds.add(directTaskTabId);
    if (Number.isFinite(payloadTaskTabId) && payloadTaskTabId > 0) tabIds.add(payloadTaskTabId);
    try {
        const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        if (activeTab?.id) tabIds.add(activeTab.id);
    } catch {
        // Keep cleanup best-effort.
    }
    for (const id of tabIds) {
        await clearOperatedFocusArtifactsInTab(id);
    }
};

const enableIncrementalCapturePolling = async () => {
    await chrome.alarms.clear(INCREMENTAL_CAPTURE_ALARM);
    chrome.alarms.create(INCREMENTAL_CAPTURE_ALARM, {
        delayInMinutes: INCREMENTAL_CAPTURE_POLL_INTERVAL_MINUTES,
        periodInMinutes: INCREMENTAL_CAPTURE_POLL_INTERVAL_MINUTES
    });
};

const disableIncrementalCapturePolling = async () => {
    await chrome.alarms.clear(INCREMENTAL_CAPTURE_ALARM);
};

const bridgeRuntime = createBridgeRuntime({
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
    bridgeAlarmName: BRIDGE_ALARM,
    bridgePollIntervalMinutes: BRIDGE_POLL_INTERVAL_MINUTES
});
const {
    closeWsState,
    pollBridgeOnce,
    enableBridgePolling,
    disableBridgePolling,
    requestCancelRunningTask
} = bridgeRuntime;

const signInWithOauth = async ({ tenantId = null } = {}) => {
    const permissionStatus = await ensureRequiredPermissions({ interactive: true });
    if (!permissionStatus.granted) {
        throw new Error('Browser permissions were not granted. Please allow extension access and try again.');
    }
    const { serverUrl } = await getConfig();
    const selectedTenantId = String(tenantId || '').trim() || null;
    const pending = selectedTenantId ? consumeValidPendingOauthExchange(serverUrl) : null;

    let state;
    let callbackCode;
    let codeVerifier;
    if (pending) {
        state = pending.state;
        callbackCode = pending.callbackCode;
        codeVerifier = pending.codeVerifier;
    } else {
        clearPendingOauthExchange();
        const startState = crypto.randomUUID();
        const pkce = await createPkcePair();
        const redirectUri = chrome.identity.getRedirectURL('oauth-callback');

        const startPayload = await requestJson({
            url: buildApiUrl(serverUrl, '/api/auth/oauth/start'),
            method: 'POST',
            body: {
                state: startState,
                redirectUri,
                codeChallenge: pkce.codeChallenge,
                codeChallengeMethod: 'S256'
            }
        });

        const authorizeUrl = String(startPayload?.authorizeUrl || '').trim();
        if (!authorizeUrl) throw new Error('OAuth authorize URL missing');

        const redirectUrl = await runWebAuthFlow(authorizeUrl);
        const parsed = new URL(redirectUrl);
        callbackCode = String(parsed.searchParams.get('code') || '').trim();
        const callbackState = String(parsed.searchParams.get('state') || '').trim();
        if (!callbackCode || !callbackState) {
            throw new Error('OAuth callback is missing code or state');
        }
        if (callbackState !== startState) {
            throw new Error('OAuth state mismatch');
        }
        state = callbackState;
        codeVerifier = pkce.codeVerifier;
    }

    let user;
    try {
        user = await exchangeOauthToken({
            serverUrl,
            state,
            callbackCode,
            codeVerifier,
            tenantId: selectedTenantId
        });
        clearPendingOauthExchange();
    } catch (error) {
        const needsTenantSelection = String(error?.code || '').trim() === 'TENANT_SELECTION_REQUIRED'
            && Array.isArray(error?.details?.tenants);
        if (needsTenantSelection) {
            setPendingOauthExchange({
                serverUrl,
                state,
                callbackCode,
                codeVerifier
            });
        } else {
            clearPendingOauthExchange();
        }
        throw error;
    }
    const session = await saveSession({ user, serverUrl });
    await ensureWorkerRegistration(session);
    await enableBridgePolling();
    return session;
};

const refreshProfile = async () => {
    const permissionStatus = await ensureRequiredPermissions({ interactive: true });
    if (!permissionStatus.granted) {
        throw new Error('Browser permissions were not granted. Please allow extension access and try again.');
    }
    const session = await getSession();
    if (!session) throw new Error('Not signed in');
    const response = await fetch(buildApiUrl(session.serverUrl, '/api/auth/me'), {
        method: 'GET',
        headers: buildProfileHeaders(session.user)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(payload?.error || 'Failed to refresh profile');
    }
    const updated = await saveSession({ user: payload, serverUrl: session.serverUrl });
    await ensureWorkerRegistration(updated);
    await enableBridgePolling();
    return updated;
};

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm?.name === BRIDGE_ALARM) {
        void pollBridgeOnce();
        return;
    }
    if (alarm?.name === INCREMENTAL_CAPTURE_ALARM) {
        void crawlHtmlSession.pollMonitoredTabs();
        return;
    }
});

const resumeCrawlHtmlIfNeeded = async () => {
    const resumed = await crawlHtmlSession.initResume();
    if (resumed) {
        await enableIncrementalCapturePolling();
        await crawlHtmlSession.resumeMonitoringForOpenTabs();
    }
};

chrome.notifications.onClicked.addListener((notificationId) => {
    void handleNotificationClick(notificationId);
});

chrome.action.onClicked.addListener(async (tab) => {
    try {
        await chrome.sidePanel.open({ windowId: tab.windowId });
    } catch (e) {
        console.warn('[DSphere] sidePanel.open failed:', e?.message || e);
    }
});

chrome.runtime.onStartup.addListener(() => {
    void setRunningTaskState({ active: false });
    void enableBridgePolling();
    void pollBridgeOnce();
    void workflowRecorder.resumeIfNeeded();
    void resumeCrawlHtmlIfNeeded();
});

chrome.runtime.onInstalled.addListener(() => {
    void setRunningTaskState({ active: false });
    void enableBridgePolling();
    void pollBridgeOnce();
    void workflowRecorder.resumeIfNeeded();
    void resumeCrawlHtmlIfNeeded();
});

const authMessageHandlers = createAuthMessageHandlers({
    getConfig,
    getSession,
    saveSession,
    clearSession,
    requestJson,
    buildApiUrl,
    buildProfileHeaders,
    ensureWorkerRegistration,
    enableBridgePolling,
    disableBridgePolling,
    clearPendingOauthExchange,
    signInWithOauth,
    refreshProfile,
    workflowRecorder,
    crawlHtmlSession,
    closeWsState,
    disableIncrementalCapturePolling,
    setRunningTaskState
});

const bridgeMessageHandlers = createBridgeMessageHandlers({
    getSession,
    getStored,
    workerStorageKey: WORKER_KEY,
    getWorkflowRecordingState,
    readBridgeActiveSnapshot,
    getActiveWebCliRelayClientRequestId,
    getBridgeCapabilities,
    getRunningTaskState: () => runningTaskState,
    crawlHtmlSession,
    pollBridgeOnce,
    requestCancelRunningTask,
    postUserCancelRequest
});

const crawlMessageHandlers = createCrawlMessageHandlers({
    crawlHtmlSession,
    enableIncrementalCapturePolling,
    disableIncrementalCapturePolling,
    setActionBadge,
    requestCancelRunningTask,
    postUserCancelRequest,
    cancelActiveWebCliRelayForCrawlStop,
    forceStopServerCrawlSession
});

const workflowMessageHandlers = createWorkflowMessageHandlers({
    getWorkflowRecordingState,
    workflowRecorder,
    getRunningTaskState: () => runningTaskState,
    setRunningTaskState
});

const chatMessageHandlers = createChatMessageHandlers({
    getSession,
    getConfig,
    requestJson,
    buildApiUrl,
    buildProfileHeaders,
    getActiveWebCliRelayClientRequestId,
    setActiveWebCliRelayClientRequestId
});

const aiConfigMessageHandlers = createAiConfigMessageHandlers({
    getSession,
    getConfig,
    requestJson,
    buildApiUrl,
    buildProfileHeaders
});

const coreMessageHandlers = createCoreMessageHandlers({
    getConfig,
    setConfig,
    getSession,
    requestJson,
    buildApiUrl,
    buildProfileHeaders,
    normalizeServerUrl,
    getPermissionStatus,
    ensureRequiredPermissions
});

const messageHandlers = {
    ...coreMessageHandlers,
    ...authMessageHandlers,
    ...bridgeMessageHandlers,
    ...crawlMessageHandlers,
    ...workflowMessageHandlers,
    ...chatMessageHandlers,
    ...aiConfigMessageHandlers
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const type = String(message?.type || '').trim();
    const run = async () => {
        const scopedHandler = messageHandlers[type];
        if (typeof scopedHandler === 'function') {
            return scopedHandler({ message, sender: _sender, type });
        }
        throw new Error(`Unsupported action: ${type || '(empty)'}`);
    };

    run()
        .then((data) => sendResponse({ ok: true, data }))
        .catch((error) => sendResponse({
            ok: false,
            error: String(error?.message || error),
            code: String(error?.code || '').trim() || undefined,
            details: error?.details && typeof error.details === 'object' ? error.details : undefined
        }));
    return true;
});
