const FLUSH_INTERVAL_MS = 5000;
const FLUSH_BATCH_MAX = 20;
const MAX_UI_STEPS = 220;
const MAX_UI_URL = 3800;
const MAX_UI_DESC = 1800;
const MAX_VALUE_SNAPSHOT = 500;
const MAX_LOCATOR_TEXT = 240;
const MAX_LOCATOR_HINTS = 8;
const MAX_NETWORK_FINGERPRINTS = 8;

const truncateText = (value, max) => {
    const t = String(value || '').replace(/\s+/g, ' ').trim();
    if (t.length <= max) return t;
    return `${t.slice(0, max)}…`;
};

const cleanLocatorText = (value, max = MAX_LOCATOR_TEXT) => truncateText(value, max);

const buildReplayLocatorFromPayload = (payloadRaw) => {
    const p = payloadRaw && typeof payloadRaw === 'object' ? payloadRaw : {};
    const locatorIn = p.locator && typeof p.locator === 'object' ? p.locator : {};
    const primarySelector = cleanLocatorText(locatorIn.primarySelector || p.selector, MAX_LOCATOR_TEXT);
    const selectorHintsRaw = [
        ...(Array.isArray(locatorIn.selectorHints) ? locatorIn.selectorHints : []),
        ...(Array.isArray(locatorIn.selectorFragments) ? locatorIn.selectorFragments : []),
        primarySelector
    ];
    const selectorHints = [];
    for (const raw of selectorHintsRaw) {
        const hint = cleanLocatorText(raw, MAX_LOCATOR_TEXT);
        if (!hint) continue;
        if (selectorHints.includes(hint)) continue;
        selectorHints.push(hint);
        if (selectorHints.length >= MAX_LOCATOR_HINTS) break;
    }
    const locator = {
        version: 1,
        primarySelector,
        selectorHints,
        tag: cleanLocatorText(locatorIn.tag || p.tag, 60),
        role: cleanLocatorText(locatorIn.role || p.role, 80),
        name: cleanLocatorText(locatorIn.name || p.name, 120),
        textSnippet: cleanLocatorText(locatorIn.textSnippet || p.textSnippet, 160),
        href: cleanLocatorText(locatorIn.href || p.href, MAX_LOCATOR_TEXT),
        testId: cleanLocatorText(locatorIn.testId || p.testId, 120),
        ariaLabel: cleanLocatorText(locatorIn.ariaLabel || p.ariaLabel, 120),
        title: cleanLocatorText(locatorIn.title || p.title, 120),
        placeholder: cleanLocatorText(locatorIn.placeholder || p.placeholder, 120)
    };
    const hasData = Boolean(
        locator.primarySelector
        || locator.selectorHints.length > 0
        || locator.name
        || locator.textSnippet
        || locator.ariaLabel
        || locator.testId
        || locator.href
    );
    return hasData ? locator : null;
};

const normalizeNetworkFingerprints = (rawFingerprints = []) => {
    const out = [];
    for (const raw of (Array.isArray(rawFingerprints) ? rawFingerprints : [])) {
        if (!raw || typeof raw !== 'object') continue;
        const method = String(raw.method || '').trim().toUpperCase().slice(0, 12);
        const urlPattern = cleanLocatorText(raw.urlPattern || raw.urlContains || raw.pathPattern, MAX_LOCATOR_TEXT);
        const statusClassRaw = String(raw.statusClass || raw.expectedStatusClass || '').trim().toLowerCase();
        const statusClass = /^[1-5]xx$/.test(statusClassRaw) || statusClassRaw === 'error'
            ? statusClassRaw
            : '';
        const requestTypeRaw = String(raw.requestType || raw.type || '').trim().toLowerCase();
        const requestType = requestTypeRaw === 'fetch' || requestTypeRaw === 'xmlhttprequest'
            ? requestTypeRaw
            : '';
        const minCount = Number.isFinite(Number(raw.minCount)) && Number(raw.minCount) > 0
            ? Math.min(10, Math.floor(Number(raw.minCount)))
            : 1;
        if (!method && !urlPattern && !statusClass && !requestType) continue;
        out.push({
            id: cleanLocatorText(raw.id || `fp_${out.length + 1}`, 40),
            method: method || undefined,
            urlPattern: urlPattern || undefined,
            statusClass: statusClass || undefined,
            requestType: requestType || undefined,
            minCount,
            required: raw.required !== false
        });
        if (out.length >= MAX_NETWORK_FINGERPRINTS) break;
    }
    return out;
};

const buildUiStepDescription = (partial) => {
    const cmd = String(partial?.commandName || '');
    const intent = String(partial?.intentKey || '');
    const p = partial?.payload && typeof partial.payload === 'object' ? partial.payload : {};
    const url = truncateText(p.url, 2000);
    const title = truncateText(p.title, 200);
    const tag = String(p.tag || '').toLowerCase();

    if (intent === 'navigate' || cmd === 'browser.workflow.navigate') {
        return `Navigated to ${truncateText(url, 180)}`;
    }
    if (intent === 'history' || cmd === 'browser.workflow.spa_navigation') {
        const method = String(p.method || '').trim();
        return `Single-page navigation (${method || 'history'}) — ${title || truncateText(url, 120)}`;
    }
    if (intent === 'click' || cmd === 'browser.workflow.click') {
        const hint = p.textSnippet || p.selector || p.name || '';
        return `Clicked ${tag || 'element'}${hint ? ` — ${truncateText(hint, 100)}` : ''}`;
    }
    if (intent === 'input_password' || (cmd === 'browser.workflow.input' && p.inputKind === 'password')) {
        return `Entered password in ${tag || 'field'}`;
    }
    if (intent === 'input_text' || cmd === 'browser.workflow.input') {
        const preview = p.valuePreview ? truncateText(p.valuePreview, 60) : '';
        return `Entered text in ${tag || 'field'}${preview ? ` (${preview})` : ''}`;
    }
    if (intent === 'select_change' || (cmd === 'browser.workflow.change' && p.changeKind === 'select')) {
        const sel = p.selectedText ? truncateText(p.selectedText, 100) : '';
        return `Changed selection on ${tag || 'select'}${sel ? ` — ${sel}` : ''}`;
    }
    if (intent === 'toggle' || (cmd === 'browser.workflow.change' && (p.changeKind === 'checkbox' || p.changeKind === 'radio'))) {
        return `Toggled ${String(p.changeKind || 'input')} on ${tag || 'control'} (${p.checked ? 'on' : 'off'})`;
    }
    if (intent === 'form_submit' || cmd === 'browser.workflow.submit') {
        const method = String(p.method || 'get').toUpperCase();
        return `Submitted form (${method})${p.action ? ` → ${truncateText(p.action, 120)}` : ''}`;
    }
    if (!cmd.startsWith('browser.workflow.')) {
        return `Recorded action: ${truncateText(cmd || intent || 'event', 120)}`;
    }
    return `Workflow step: ${truncateText(intent || cmd.replace('browser.workflow.', ''), 120)}`;
};

const buildNavigatorReplayPayload = (partial = {}) => {
    const commandName = String(partial?.commandName || '').trim();
    const p = partial?.payload && typeof partial.payload === 'object' ? partial.payload : {};
    const selector = String(p.selector || '').trim();
    const locator = buildReplayLocatorFromPayload(p);
    const pageUrl = String(p.url || '').trim();
    const stepDescription = buildUiStepDescription(partial) || commandName || 'recorded_step';
    const defaultFilterParamName = String(
        p?.locator?.name
        || p?.name
        || p?.locator?.placeholder
        || p?.placeholder
        || p?.ariaLabel
        || p?.title
        || ''
    ).trim().slice(0, 160);
    const networkFingerprints = normalizeNetworkFingerprints(
        p.networkFingerprints || p?.networkVerification?.expectedFingerprints
    );
    const buildRouteStep = (action, category, filterParams = []) => ({
        action,
        category,
        expectedOutcome: stepDescription,
        resultUrl: pageUrl,
        resultTitle: String(p.title || '').trim(),
        ...(networkFingerprints.length > 0 ? { networkFingerprints } : {}),
        ...(Array.isArray(filterParams) && filterParams.length > 0 ? { filterParams } : {})
    });
    if (commandName === 'browser.workflow.navigate' || commandName === 'browser.workflow.spa_navigation') {
        if (!pageUrl) return null;
        return {
            source: 'workflow_recorder',
            routeStep: buildRouteStep({ type: 'goto', url: pageUrl }, 'raw')
        };
    }
    if (commandName === 'browser.workflow.click') {
        if (!selector) return null;
        const action = { type: 'click', selector };
        if (locator) action.locator = locator;
        return {
            source: 'workflow_recorder',
            routeStep: buildRouteStep(action, 'raw')
        };
    }
    if (commandName === 'browser.workflow.input') {
        if (!selector) return null;
        const inputKind = String(p.inputKind || '').toLowerCase();
        if (inputKind === 'password') return null;
        const valueRaw = String(p.value || p.valueSnapshot || p.valuePreview || '').slice(0, MAX_VALUE_SNAPSHOT);
        if (!valueRaw) return null;
        const action = { type: 'type', selector, text: valueRaw };
        if (locator) action.locator = locator;
        const filterParams = [{
            id: String(p.filterParamId || `input_${String(selector).slice(0, 80)}`).trim().slice(0, 128),
            kind: 'text_input',
            name: defaultFilterParamName || 'Input Value',
            defaultValue: valueRaw,
            paramIndex: Number.isFinite(Number(p.filterParamIndex)) ? Number(p.filterParamIndex) : 0,
            replaceable: true
        }];
        return {
            source: 'workflow_recorder',
            routeStep: buildRouteStep(action, 'filter', filterParams)
        };
    }
    if (commandName === 'browser.workflow.change') {
        if (!selector) return null;
        const action = { type: 'click', selector };
        if (locator) action.locator = locator;
        const changeKind = String(p.changeKind || '').toLowerCase();
        const selectedText = String(p.selectedText || '').trim().slice(0, 500);
        const filterParams = [];
        if (changeKind === 'select' && selectedText) {
            filterParams.push({
                id: String(p.filterParamId || `select_${String(selector).slice(0, 80)}`).trim().slice(0, 128),
                kind: 'select_option',
                name: defaultFilterParamName || 'Selected Option',
                defaultValue: selectedText,
                paramIndex: 0,
                replaceable: true
            });
        } else if ((changeKind === 'checkbox' || changeKind === 'radio') && typeof p.checked === 'boolean') {
            filterParams.push({
                id: String(p.filterParamId || `${changeKind}_${String(selector).slice(0, 80)}`).trim().slice(0, 128),
                kind: 'toggle',
                name: defaultFilterParamName || 'Toggle Value',
                defaultBool: p.checked,
                paramIndex: 0,
                replaceable: true
            });
        }
        return {
            source: 'workflow_recorder',
            routeStep: buildRouteStep(action, 'raw', filterParams)
        };
    }
    if (commandName === 'browser.workflow.submit') {
        const action = { type: 'press', key: 'Enter' };
        if (selector) action.selector = selector;
        if (locator) action.locator = locator;
        return {
            source: 'workflow_recorder',
            routeStep: buildRouteStep(action, 'raw')
        };
    }
    return null;
};

const summarizeMemoryItemForLog = (memoryItem) => {
    if (!memoryItem || typeof memoryItem !== 'object') return null;
    return {
        recordedAt: String(memoryItem.timestamp || '').trim() || null,
        interactionId: String(memoryItem.interactionId || '').trim() || null,
        commandName: String(memoryItem.commandName || '').trim() || null,
        intentKey: memoryItem.intentKey != null ? String(memoryItem.intentKey) : null,
        host: memoryItem.host != null ? String(memoryItem.host) : null,
        payload: memoryItem.payload && typeof memoryItem.payload === 'object' ? memoryItem.payload : {}
    };
};

const buildMemoryItem = (state, partial) => {
    const interactionId = crypto.randomUUID();
    const ts = new Date().toISOString();
    const payload = {
        ...partial.payload,
        sessionId: state.sessionId,
        taskDescription: state.taskDescription,
        recordedAt: ts,
        tabId: partial.tabId ?? null,
        frameId: partial.frameId ?? null,
        navigatorReplay: buildNavigatorReplayPayload(partial)
    };
    return {
        interactionId,
        workspaceId: state.workspaceId,
        userId: state.userId,
        callerType: 'browser_extension',
        callerId: `ext:${state.sessionId}`,
        sourceChannel: 'browser_extension',
        commandName: partial.commandName,
        category: 'automation_execution',
        sessionId: state.sessionId,
        taskId: state.sessionId,
        goalKey: state.goalKey,
        intentKey: partial.intentKey || null,
        host: partial.host || null,
        capability: 'browser_workflow_record',
        status: 'succeeded',
        timestamp: ts,
        payload
    };
};

export const createStepWorkflow = (deps) => {
    const {
        getSession,
        requestJson,
        buildApiUrl,
        buildProfileHeaders,
        onStepCaptured = null,
        getWorkflowRecordingState,
        getQueue,
        setQueue,
        getSessionLog,
        setSessionLog,
        shouldWriteMemoryCache
    } = deps;

    let flushTimer = null;
    let uiSteps = [];

    const appendSessionLogEntry = async (memoryItem) => {
        const row = summarizeMemoryItemForLog(memoryItem);
        if (!row) return;
        const prev = await getSessionLog();
        prev.push(row);
        await setSessionLog(prev);
    };

    const flushQueue = async () => {
        const session = await getSession();
        if (!session?.user) return;
        const queue = await getQueue();
        if (queue.length === 0) return;
        const batch = queue.slice(0, FLUSH_BATCH_MAX);
        const remaining = queue.slice(FLUSH_BATCH_MAX);
        try {
            await requestJson({
                url: buildApiUrl(session.serverUrl, '/api/dspherecli/memory/ingest'),
                method: 'POST',
                headers: buildProfileHeaders(session.user),
                body: {
                    workspaceId: batch[0].workspaceId,
                    userId: session.user.id,
                    items: batch.map((entry) => entry.memoryItem)
                }
            });
            await setQueue(remaining);
        } catch (e) {
            console.warn('[DSphere workflow recorder] ingest failed, will retry:', e);
            return;
        }
        const again = await getQueue();
        if (again.length > 0) {
            void flushQueue();
        }
    };

    const clearFlushTimer = () => {
        if (flushTimer != null) {
            clearInterval(flushTimer);
            flushTimer = null;
        }
    };

    const scheduleFlush = () => {
        clearFlushTimer();
        flushTimer = setInterval(() => {
            void flushQueue();
        }, FLUSH_INTERVAL_MS);
    };

    const resetMemoryCaches = async () => {
        await setQueue([]);
        await setSessionLog([]);
    };

    const captureTabScreenshotDataUrl = async (tabId) => {
        if (tabId == null) return null;
        try {
            const tab = await chrome.tabs.get(tabId);
            if (tab?.windowId == null) return null;
            return await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
        } catch {
            return null;
        }
    };

    const appendUiTimelineStep = async (partial) => {
        const active = await getWorkflowRecordingState();
        if (!active?.active) return;
        if (uiSteps.length >= MAX_UI_STEPS) return;
        const desc = buildUiStepDescription(partial);
        if (!desc) return;
        const p = partial?.payload && typeof partial.payload === 'object' ? partial.payload : {};
        const pageUrl = String(p.url || '').trim().slice(0, MAX_UI_URL);
        if (!pageUrl) return;
        const shot = await captureTabScreenshotDataUrl(partial.tabId ?? null);
        uiSteps.push({
            pageUrl,
            stepDescription: desc.slice(0, MAX_UI_DESC),
            screenshotPngBase64: shot,
            recordedAt: new Date().toISOString(),
            payload: {
                commandName: partial.commandName || null,
                intentKey: partial.intentKey || null,
                type: p.type || null,
                tag: p.tag || null,
                selector: p.selector || null,
                role: p.role || null,
                name: p.name || null,
                href: p.href || null,
                inputKind: p.inputKind || null,
                valueLength: Number.isFinite(Number(p.valueLength)) ? Number(p.valueLength) : null,
                valuePreview: p.valuePreview || null,
                selectedText: p.selectedText || null,
                checked: p.checked === true ? true : (p.checked === false ? false : null),
                changeKind: p.changeKind || null,
                method: p.method || null,
                action: p.action || null,
                transitionType: p.transitionType || null,
                url: p.url || null,
                title: p.title || null,
                locator: p.locator && typeof p.locator === 'object' ? p.locator : null,
                navigatorReplay: buildNavigatorReplayPayload(partial)
            }
        });
    };

    const enqueue = async (partial) => {
        const state = await getWorkflowRecordingState();
        if (!state?.active) return;
        const memoryCacheEnabled = shouldWriteMemoryCache(state);
        let queue = [];
        if (memoryCacheEnabled) {
            const memoryItem = buildMemoryItem(state, partial);
            await appendSessionLogEntry(memoryItem);
            queue = await getQueue();
            queue.push({ workspaceId: state.workspaceId, memoryItem });
            await setQueue(queue);
        }
        await appendUiTimelineStep(partial);
        if (typeof onStepCaptured === 'function') {
            try {
                await onStepCaptured({
                    commandName: partial.commandName || null,
                    intentKey: partial.intentKey || null,
                    payload: partial.payload && typeof partial.payload === 'object' ? partial.payload : {}
                });
            } catch {
                // ignore live step sink errors
            }
        }
        if (memoryCacheEnabled && queue.length >= FLUSH_BATCH_MAX) {
            await flushQueue();
        }
    };

    const recordSessionStartToMemory = async ({ state, taskDescription, goalKey }) => {
        const startItem = buildMemoryItem(state, {
            commandName: 'browser.workflow.session_start',
            intentKey: 'session_start',
            host: null,
            payload: {
                type: 'session_start',
                taskDescription,
                goalKey
            }
        });
        await appendSessionLogEntry(startItem);
        await setQueue([{ workspaceId: state.workspaceId, memoryItem: startItem }]);
        await flushQueue();
        scheduleFlush();
    };

    const recordSessionStopToMemory = async ({
        state,
        browserWorkflowRecordingId,
        stepCount,
        capturedApiRequestCount
    }) => {
        const endItem = buildMemoryItem(state, {
            commandName: 'browser.workflow.session_stop',
            intentKey: 'session_stop',
            payload: {
                type: 'session_stop',
                taskDescription: state.taskDescription,
                browserWorkflowRecordingId: browserWorkflowRecordingId || null,
                stepCount: Number.isFinite(Number(stepCount)) ? Number(stepCount) : 0,
                relayClientRequestId: state.relayClientRequestId || null,
                capturedApiRequestCount: Number.isFinite(Number(capturedApiRequestCount))
                    ? Number(capturedApiRequestCount)
                    : 0
            }
        });
        await appendSessionLogEntry(endItem);
        const queue = await getQueue();
        queue.push({ workspaceId: state.workspaceId, memoryItem: endItem });
        await setQueue(queue);
        return await getSessionLog();
    };

    const flushUntilQueueSettled = async () => {
        await flushQueue();
        let safety = 0;
        while (safety < 20 && (await getQueue()).length > 0) {
            safety += 1;
            await flushQueue();
        }
        return (await getQueue()).length;
    };

    const persistBrowserRecording = async (stateSnapshot, stepsSnapshot) => {
        if (!stateSnapshot?.taskDescription) return null;
        if (!Array.isArray(stepsSnapshot) || stepsSnapshot.length === 0) return null;
        const session = await getSession();
        if (!session?.user) return null;
        try {
            const saved = await requestJson({
                url: buildApiUrl(session.serverUrl, '/api/dspherecli/browser-recordings'),
                method: 'POST',
                headers: buildProfileHeaders(session.user),
                body: {
                    userId: session.user.id,
                    taskDescription: stateSnapshot.taskDescription,
                    workspaceId: stateSnapshot.workspaceId,
                    sessionId: stateSnapshot.sessionId,
                    sourceType: stateSnapshot.sourceType || null,
                    sourceIdentity: stateSnapshot.sourceIdentity || null,
                    steps: stepsSnapshot.map((s) => ({
                        pageUrl: s.pageUrl,
                        stepDescription: s.stepDescription,
                        screenshotPngBase64: s.screenshotPngBase64,
                        recordedAt: s.recordedAt,
                        payload: s.payload
                    }))
                }
            });
            const id = saved && typeof saved === 'object' && saved.id != null ? String(saved.id).trim() : '';
            return id || null;
        } catch (e) {
            console.warn('[DSphere workflow recorder] browser-recording API failed:', e);
            return null;
        }
    };

    const getUiStepsSnapshot = () => [...uiSteps];

    const resetUiSteps = () => {
        uiSteps = [];
    };

    return {
        enqueue,
        flushQueue,
        clearFlushTimer,
        scheduleFlush,
        resetMemoryCaches,
        recordSessionStartToMemory,
        recordSessionStopToMemory,
        flushUntilQueueSettled,
        persistBrowserRecording,
        getUiStepsSnapshot,
        resetUiSteps
    };
};
