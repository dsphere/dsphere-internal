const TRACKER_VERSION = 1;
const DEFAULT_MAX_EVENTS = 40;
const MAX_EVENTS_CAP = 200;
const MAX_EXPECTED_FINGERPRINTS = 10;
const STALE_PENDING_MS = 90_000;
const NETWORK_TYPES = new Set(['fetch', 'xmlhttprequest']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const STATIC_ASSET_RE = /\.(?:js|css|mjs|map|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|mp4|webm|mp3|wav|ogg)(?:$|[?#])/i;
const ANALYTICS_HINT_RE = /analytics|tracking|telemetry|metrics|beacon|segment|mixpanel|amplitude|doubleclick|googletagmanager|google-analytics|sentry|datadog|newrelic|hotjar|fullstory|clarity/i;
const POLLING_HINT_RE = /heartbeat|poll|longpoll|status|health|keepalive|ping/i;
const UUID_SEGMENT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LONG_HEX_RE = /^[0-9a-f]{10,}$/i;
const LONG_TOKEN_RE = /^[a-z0-9_-]{16,}$/i;

const monitorState = {
    listenersReady: false,
    sequence: 0,
    windowsById: new Map(),
    recordingSessionsById: new Map(),
    tabToWindowIds: new Map(),
    pendingByRequestKey: new Map(),
    lastPendingSweepAt: 0
};

const clampInt = (value, fallback, min, max) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.floor(n)));
};

const normalizeMethod = (raw) => String(raw || 'GET').trim().toUpperCase().slice(0, 12) || 'GET';

const normalizeStatusClass = (statusCode, error = '') => {
    if (error) return 'error';
    const code = Number(statusCode);
    if (!Number.isFinite(code) || code <= 0) return 'unknown';
    const major = Math.floor(code / 100);
    if (major >= 1 && major <= 5) return `${major}xx`;
    return 'unknown';
};

const normalizeDurationBucket = (durationMs) => {
    const n = Number(durationMs);
    if (!Number.isFinite(n) || n < 0) return 'unknown';
    if (n < 200) return 'lt_200ms';
    if (n < 1000) return 'lt_1s';
    if (n < 5000) return 'lt_5s';
    return 'gte_5s';
};

const normalizePathSegment = (segment) => {
    const s = String(segment || '').trim();
    if (!s) return '';
    if (/^\d+$/.test(s)) return ':id';
    if (UUID_SEGMENT_RE.test(s)) return ':uuid';
    if (LONG_HEX_RE.test(s)) return ':hex';
    if (LONG_TOKEN_RE.test(s)) return ':token';
    return s.toLowerCase();
};

const normalizeUrlPattern = (rawUrl) => {
    const input = String(rawUrl || '').trim();
    if (!input) return '';
    try {
        const url = new URL(input);
        const rawSegments = String(url.pathname || '/').split('/');
        const normalizedPath = rawSegments
            .map((segment) => normalizePathSegment(segment))
            .join('/')
            .replace(/\/{2,}/g, '/');
        const path = normalizedPath || '/';
        return `${String(url.origin || '').toLowerCase()}${path}`.slice(0, 300);
    } catch {
        return input
            .replace(/[?#].*$/, '')
            .replace(/\/{2,}/g, '/')
            .toLowerCase()
            .slice(0, 300);
    }
};

const extractContentType = (responseHeaders = []) => {
    if (!Array.isArray(responseHeaders)) return '';
    for (const header of responseHeaders) {
        const name = String(header?.name || '').trim().toLowerCase();
        if (name !== 'content-type') continue;
        const value = String(header?.value || '').trim().toLowerCase();
        if (!value) return '';
        return value.split(';')[0].trim().slice(0, 80);
    }
    return '';
};

const safeDecodeURIComponent = (rawValue = '') => {
    const value = String(rawValue || '').trim();
    if (!value) return '';
    // application/x-www-form-urlencoded commonly uses "+" for spaces.
    const normalized = value.replace(/\+/g, '%20');
    try {
        return decodeURIComponent(normalized);
    } catch {
        return value;
    }
};

const extractQueryParamKeys = (rawUrl = '') => {
    const url = String(rawUrl || '').trim();
    if (!url) return [];
    try {
        const parsed = new URL(url);
        const keys = Array.from(new Set(Array.from(parsed.searchParams.keys())
            .map((key) => String(key || '').trim())
            .filter(Boolean)));
        return keys.slice(0, 50);
    } catch {
        const query = url.includes('?') ? url.split('?')[1] : '';
        if (!query) return [];
        const keys = Array.from(new Set(query
            .split('&')
            .map((part) => String(part || '').split('=')[0])
            .map((key) => safeDecodeURIComponent(key))
            .filter(Boolean)));
        return keys.slice(0, 50);
    }
};

const extractRequestHeaderKeys = (requestHeaders = []) => {
    if (!Array.isArray(requestHeaders)) return [];
    const keys = Array.from(
        new Set(
            requestHeaders
                .map((header) => String(header?.name || '').trim().toLowerCase())
                .filter(Boolean)
        )
    );
    return keys.slice(0, 80);
};

const toSchemaPlaceholder = (value, depth = 0) => {
    if (depth > 6) return '<max-depth>';
    if (value === null || value === undefined) return null;
    if (Array.isArray(value)) {
        if (value.length < 1) return [];
        return [toSchemaPlaceholder(value[0], depth + 1)];
    }
    const t = typeof value;
    if (t === 'string') return '<string>';
    if (t === 'number') return 0;
    if (t === 'boolean') return false;
    if (t === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            out[String(k)] = toSchemaPlaceholder(v, depth + 1);
        }
        return out;
    }
    return `<${t}>`;
};

const stringifySchemaBody = (schema, fallback = '{\n  "_": "<value>"\n}') => {
    try {
        return JSON.stringify(schema, null, 2);
    } catch {
        return fallback;
    }
};

const decodeRawRequestBodyText = (rawEntries = []) => {
    if (!Array.isArray(rawEntries) || rawEntries.length < 1) return '';
    const first = rawEntries[0];
    const bytes = first?.bytes;
    if (!bytes) return '';
    try {
        return new TextDecoder('utf-8').decode(bytes).trim();
    } catch {
        return '';
    }
};

const sanitizeRequestBodySchema = (requestBody = null) => {
    if (!requestBody || typeof requestBody !== 'object') return null;
    if (requestBody.formData && typeof requestBody.formData === 'object') {
        const schema = {};
        for (const key of Object.keys(requestBody.formData)) {
            if (!key) continue;
            schema[key] = '<string>';
        }
        return {
            format: 'json',
            raw: stringifySchemaBody(schema)
        };
    }
    const rawText = decodeRawRequestBodyText(requestBody.raw);
    if (!rawText) return null;
    try {
        const parsed = JSON.parse(rawText);
        return {
            format: 'json',
            raw: stringifySchemaBody(toSchemaPlaceholder(parsed))
        };
    } catch {
        const urlEncodedLike = rawText.includes('=') && (rawText.includes('&') || /^[^=]+=/.test(rawText));
        if (urlEncodedLike) {
            const schema = {};
            rawText.split('&').forEach((part) => {
                const k = safeDecodeURIComponent(String(part || '').split('=')[0] || '').trim();
                if (!k) return;
                schema[k] = '<string>';
            });
            return {
                format: 'json',
                raw: stringifySchemaBody(schema)
            };
        }
        return {
            format: 'text',
            raw: '<redacted>'
        };
    }
};

const requestKeyFromDetails = (details = {}) => {
    const tabId = Number(details.tabId);
    return `${Number.isFinite(tabId) ? tabId : -1}:${String(details.requestId || '')}`;
};

const normalizeExpectedStatusClass = (raw) => {
    const value = String(raw || '').trim().toLowerCase();
    if (value === 'error') return value;
    const m = /^([1-5])xx$/.exec(value);
    return m ? `${m[1]}xx` : '';
};

const normalizeExpectedRequestType = (raw) => {
    const value = String(raw || '').trim().toLowerCase();
    return NETWORK_TYPES.has(value) ? value : '';
};

const normalizeFingerprintPattern = (raw) => {
    const value = String(raw || '').trim();
    if (!value) return '';
    if (value.includes('*')) {
        return value.toLowerCase().replace(/[?#].*$/, '').slice(0, 300);
    }
    if (/^https?:\/\//i.test(value)) {
        return normalizeUrlPattern(value);
    }
    return value.toLowerCase().replace(/[?#].*$/, '').slice(0, 240);
};

const normalizeExpectedFingerprints = (rawFingerprints) => {
    const out = [];
    const list = Array.isArray(rawFingerprints) ? rawFingerprints : [];
    for (let i = 0; i < list.length; i++) {
        const row = list[i];
        if (!row || typeof row !== 'object') continue;
        const methodRaw = String(row.method || '').trim();
        const method = methodRaw ? normalizeMethod(methodRaw) : '';
        const urlPattern = normalizeFingerprintPattern(row.urlPattern || row.urlContains || row.pathPattern);
        const statusClass = normalizeExpectedStatusClass(row.statusClass || row.expectedStatusClass);
        const requestType = normalizeExpectedRequestType(row.requestType || row.type);
        const minCount = clampInt(row.minCount, 1, 1, 10);
        if (!urlPattern && !statusClass && !requestType && !method) continue;
        out.push({
            id: String(row.id || `fp_${i + 1}`).slice(0, 40),
            method,
            urlPattern,
            statusClass,
            requestType,
            minCount,
            required: row.required !== false
        });
        if (out.length >= MAX_EXPECTED_FINGERPRINTS) break;
    }
    return out;
};

const wildcardToRegExp = (pattern) => {
    const escaped = String(pattern || '')
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`, 'i');
};

const eventMatchesFingerprint = (event, fingerprint) => {
    if (!event || !fingerprint) return false;
    if (fingerprint.method && event.method !== fingerprint.method) return false;
    if (fingerprint.requestType && event.requestType !== fingerprint.requestType) return false;
    if (fingerprint.statusClass && event.statusClass !== fingerprint.statusClass) return false;
    if (fingerprint.urlPattern) {
        const eventPattern = String(event.urlPattern || '').toLowerCase();
        const expected = String(fingerprint.urlPattern || '').toLowerCase();
        if (expected.includes('*')) {
            if (!wildcardToRegExp(expected).test(eventPattern)) return false;
        } else if (!eventPattern.includes(expected)) {
            return false;
        }
    }
    return true;
};

const computeFingerprintMatches = (events, expectedFingerprints) => {
    if (!Array.isArray(expectedFingerprints) || expectedFingerprints.length < 1) return null;
    const rows = [];
    let requiredCount = 0;
    let requiredMatched = 0;
    for (const fp of expectedFingerprints) {
        const count = events.filter((evt) => eventMatchesFingerprint(evt, fp)).length;
        const satisfied = count >= (fp.minCount || 1);
        if (fp.required) {
            requiredCount += 1;
            if (satisfied) requiredMatched += 1;
        }
        rows.push({
            id: fp.id,
            method: fp.method || null,
            urlPattern: fp.urlPattern || null,
            statusClass: fp.statusClass || null,
            requestType: fp.requestType || null,
            required: fp.required !== false,
            minCount: fp.minCount || 1,
            count,
            satisfied
        });
    }
    const misses = rows.filter((row) => row.required && !row.satisfied);
    return {
        required: requiredCount,
        matched: requiredMatched,
        allMatched: requiredCount > 0 ? requiredMatched === requiredCount : rows.every((row) => row.satisfied),
        matches: rows.filter((row) => row.satisfied),
        misses
    };
};

const shouldDropAsNoise = (event) => {
    const method = String(event?.method || '').toUpperCase();
    const urlPattern = String(event?.urlPattern || '').toLowerCase();
    if (!urlPattern) return true;
    if (STATIC_ASSET_RE.test(urlPattern)) return true;
    if (ANALYTICS_HINT_RE.test(urlPattern)) return true;
    if (method === 'GET' && POLLING_HINT_RE.test(urlPattern)) return true;
    return false;
};

const isHighSignalEvent = (event) => {
    const method = String(event?.method || '').toUpperCase();
    const statusClass = String(event?.statusClass || '').toLowerCase();
    const contentType = String(event?.contentType || '').toLowerCase();
    const success = statusClass === '2xx' || statusClass === '3xx';
    if (!success) return false;
    if (MUTATING_METHODS.has(method)) return true;
    if (contentType.includes('json') || contentType.includes('graphql')) return true;
    return false;
};

const sweepStalePending = (now = Date.now()) => {
    if ((now - monitorState.lastPendingSweepAt) < 5000) return;
    monitorState.lastPendingSweepAt = now;
    for (const [key, pending] of monitorState.pendingByRequestKey.entries()) {
        const startedAt = Number(pending?.startedAt || 0);
        if (!Number.isFinite(startedAt) || (now - startedAt) > STALE_PENDING_MS) {
            monitorState.pendingByRequestKey.delete(key);
        }
    }
};

const appendEventToWindow = (windowId, event) => {
    const win = monitorState.windowsById.get(windowId);
    if (!win) return;
    const startedAt = Number(win.startedAt || 0);
    const requestStartedAt = Number(event?.requestStartedAt || 0);
    if (!Number.isFinite(requestStartedAt) || requestStartedAt < startedAt) return;
    win.events.push(event);
    const maxBuffered = Math.max(win.maxEvents * 4, 80);
    if (win.events.length > maxBuffered) {
        win.events.splice(0, win.events.length - maxBuffered);
    }
};

const appendEventToActionWindows = (tabId, event) => {
    const ids = monitorState.tabToWindowIds.get(tabId);
    if (!ids || ids.size < 1) return;
    for (const id of ids.values()) {
        appendEventToWindow(id, event);
    }
};

const appendEventToRecordingSessions = (event) => {
    if (!monitorState.recordingSessionsById || monitorState.recordingSessionsById.size < 1) return;
    for (const sessionState of monitorState.recordingSessionsById.values()) {
        sessionState.events.push(event);
        const maxBuffered = Math.max(sessionState.maxEvents * 4, 120);
        if (sessionState.events.length > maxBuffered) {
            sessionState.events.splice(0, sessionState.events.length - maxBuffered);
        }
    }
};

const toNetworkEvent = (base, details = {}, overrides = {}) => {
    const startedAt = Number(base?.startedAt || details.timeStamp || Date.now());
    const completedAt = Number(details.timeStamp || Date.now());
    const durationMs = Math.max(0, Math.round(completedAt - startedAt));
    const method = normalizeMethod(base?.method || details.method || 'GET');
    const urlPattern = normalizeUrlPattern(base?.url || details.url || '');
    const requestType = normalizeExpectedRequestType(base?.requestType || details.type || '');
    const statusCode = Number.isFinite(Number(details.statusCode)) ? Number(details.statusCode) : null;
    const error = String(overrides.error || '').trim();
    const contentType = extractContentType(details.responseHeaders);
    const statusClass = normalizeStatusClass(statusCode, error);
    const ok = (statusClass === '2xx' || statusClass === '3xx') && !error;
    return {
        seq: ++monitorState.sequence,
        requestType,
        method,
        urlPattern,
        queryParamKeys: Array.isArray(base?.queryParamKeys) ? base.queryParamKeys : [],
        requestHeaderKeys: Array.isArray(base?.requestHeaderKeys) ? base.requestHeaderKeys : [],
        httpBodySchema: base?.httpBodySchema && typeof base.httpBodySchema === 'object'
            ? base.httpBodySchema
            : null,
        status: statusCode,
        statusClass,
        ok,
        contentType,
        durationMs,
        durationBucket: normalizeDurationBucket(durationMs),
        requestStartedAt: startedAt,
        completedAt,
        ...(error ? { error: error.slice(0, 160) } : {})
    };
};

const onBeforeRequest = (details) => {
    const tabId = Number(details?.tabId);
    const requestType = normalizeExpectedRequestType(details?.type || '');
    if (!Number.isFinite(tabId) || tabId < 0 || !requestType) return;
    sweepStalePending(Date.now());
    monitorState.pendingByRequestKey.set(requestKeyFromDetails(details), {
        tabId,
        startedAt: Number(details?.timeStamp || Date.now()),
        method: normalizeMethod(details?.method || 'GET'),
        url: String(details?.url || ''),
        requestType,
        queryParamKeys: extractQueryParamKeys(details?.url),
        requestHeaderKeys: [],
        httpBodySchema: sanitizeRequestBodySchema(details?.requestBody)
    });
};

const onBeforeSendHeaders = (details) => {
    const tabId = Number(details?.tabId);
    if (!Number.isFinite(tabId) || tabId < 0) return;
    const key = requestKeyFromDetails(details);
    const prev = monitorState.pendingByRequestKey.get(key) || {
        tabId,
        startedAt: Number(details?.timeStamp || Date.now()),
        method: normalizeMethod(details?.method || 'GET'),
        url: String(details?.url || ''),
        requestType: normalizeExpectedRequestType(details?.type || ''),
        queryParamKeys: extractQueryParamKeys(details?.url),
        requestHeaderKeys: [],
        httpBodySchema: null
    };
    prev.requestHeaderKeys = extractRequestHeaderKeys(details?.requestHeaders);
    monitorState.pendingByRequestKey.set(key, prev);
};

const onCompleted = (details) => {
    const tabId = Number(details?.tabId);
    if (!Number.isFinite(tabId) || tabId < 0) return;
    const key = requestKeyFromDetails(details);
    const base = monitorState.pendingByRequestKey.get(key) || {
        startedAt: Number(details?.timeStamp || Date.now()),
        method: normalizeMethod(details?.method || 'GET'),
        url: String(details?.url || ''),
        requestType: normalizeExpectedRequestType(details?.type || '')
    };
    monitorState.pendingByRequestKey.delete(key);
    const event = toNetworkEvent(base, details);
    if (!event.requestType) return;
    appendEventToActionWindows(tabId, event);
    appendEventToRecordingSessions(event);
};

const onErrorOccurred = (details) => {
    const tabId = Number(details?.tabId);
    if (!Number.isFinite(tabId) || tabId < 0) return;
    const key = requestKeyFromDetails(details);
    const base = monitorState.pendingByRequestKey.get(key) || {
        startedAt: Number(details?.timeStamp || Date.now()),
        method: normalizeMethod(details?.method || 'GET'),
        url: String(details?.url || ''),
        requestType: normalizeExpectedRequestType(details?.type || '')
    };
    monitorState.pendingByRequestKey.delete(key);
    const event = toNetworkEvent(base, details, {
        error: String(details?.error || 'request_failed')
    });
    if (!event.requestType) return;
    appendEventToActionWindows(tabId, event);
    appendEventToRecordingSessions(event);
};

const ensureListeners = () => {
    if (monitorState.listenersReady) return;
    if (!chrome?.webRequest?.onBeforeRequest || !chrome?.webRequest?.onCompleted || !chrome?.webRequest?.onErrorOccurred) {
        return;
    }
    chrome.webRequest.onBeforeRequest.addListener(onBeforeRequest, { urls: ['<all_urls>'] }, ['requestBody']);
    if (chrome?.webRequest?.onBeforeSendHeaders) {
        chrome.webRequest.onBeforeSendHeaders.addListener(onBeforeSendHeaders, { urls: ['<all_urls>'] }, ['requestHeaders']);
    }
    chrome.webRequest.onCompleted.addListener(onCompleted, { urls: ['<all_urls>'] }, ['responseHeaders']);
    chrome.webRequest.onErrorOccurred.addListener(onErrorOccurred, { urls: ['<all_urls>'] });
    monitorState.listenersReady = true;
};

const summarizeWindow = (windowState, endedAt) => {
    const observed = Array.isArray(windowState?.events) ? windowState.events.slice() : [];
    observed.sort((a, b) => {
        const t1 = Number(a?.completedAt || 0);
        const t2 = Number(b?.completedAt || 0);
        if (t1 !== t2) return t1 - t2;
        return Number(a?.seq || 0) - Number(b?.seq || 0);
    });
    const filtered = observed.filter((evt) => !shouldDropAsNoise(evt));
    const truncated = filtered.length > windowState.maxEvents;
    const events = truncated
        ? filtered.slice(filtered.length - windowState.maxEvents)
        : filtered;
    const successCount = events.filter((evt) => evt.statusClass === '2xx' || evt.statusClass === '3xx').length;
    const errorCount = events.filter((evt) => evt.statusClass === '4xx' || evt.statusClass === '5xx' || evt.statusClass === 'error').length;
    const mutatingCount = events.filter((evt) => MUTATING_METHODS.has(String(evt.method || '').toUpperCase())).length;
    const jsonCount = events.filter((evt) => String(evt.contentType || '').includes('json')).length;
    const highSignalCount = events.filter((evt) => isHighSignalEvent(evt)).length;
    const fingerprintMatches = computeFingerprintMatches(events, windowState.expectedFingerprints);
    const summary = {
        version: TRACKER_VERSION,
        actionType: windowState.actionType || null,
        window: {
            tabId: windowState.tabId,
            startedAt: windowState.startedAt,
            endedAt,
            durationMs: Math.max(0, endedAt - windowState.startedAt),
            totalObserved: observed.length,
            filteredCount: filtered.length,
            ignoredCount: Math.max(0, observed.length - filtered.length),
            truncated
        },
        metrics: {
            total: events.length,
            successCount,
            errorCount,
            mutatingCount,
            jsonCount,
            highSignalCount
        },
        events
    };
    if (windowState.expectedFingerprints.length > 0) {
        summary.expectedFingerprints = windowState.expectedFingerprints;
    }
    if (fingerprintMatches) {
        summary.fingerprintMatches = fingerprintMatches;
    }
    return summary;
};

/**
 * Begin one action-scoped network capture window.
 * Captures only fetch/xhr metadata and stores normalized URL fingerprints.
 * No raw headers/cookies/query/body are captured.
 */
export const startActionNetworkWindow = ({
    tabId,
    actionType = '',
    expectedFingerprints = [],
    maxEvents = DEFAULT_MAX_EVENTS
} = {}) => {
    const safeTabId = Number(tabId);
    if (!Number.isFinite(safeTabId) || safeTabId < 0) return null;
    ensureListeners();
    if (!monitorState.listenersReady) return null;
    const id = `nw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const normalizedFingerprints = normalizeExpectedFingerprints(expectedFingerprints);
    const windowState = {
        id,
        tabId: safeTabId,
        actionType: String(actionType || '').trim().toLowerCase(),
        startedAt: Date.now(),
        expectedFingerprints: normalizedFingerprints,
        maxEvents: clampInt(maxEvents, DEFAULT_MAX_EVENTS, 1, MAX_EVENTS_CAP),
        events: []
    };
    monitorState.windowsById.set(id, windowState);
    if (!monitorState.tabToWindowIds.has(safeTabId)) {
        monitorState.tabToWindowIds.set(safeTabId, new Set());
    }
    monitorState.tabToWindowIds.get(safeTabId).add(id);
    return {
        windowId: id,
        startedAt: windowState.startedAt,
        expectedFingerprintCount: normalizedFingerprints.length
    };
};

/**
 * Finish an action-scoped network capture window and return normalized summary.
 */
export const finishActionNetworkWindow = (windowId) => {
    const id = String(windowId || '').trim();
    if (!id) return null;
    const windowState = monitorState.windowsById.get(id);
    if (!windowState) return null;
    monitorState.windowsById.delete(id);
    const tabSet = monitorState.tabToWindowIds.get(windowState.tabId);
    if (tabSet) {
        tabSet.delete(id);
        if (tabSet.size < 1) {
            monitorState.tabToWindowIds.delete(windowState.tabId);
        }
    }
    return summarizeWindow(windowState, Date.now());
};

const summarizeRecordingSession = (sessionState, endedAt = Date.now()) => {
    const observed = Array.isArray(sessionState?.events) ? sessionState.events : [];
    const filtered = observed.filter((evt) => !shouldDropAsNoise(evt));
    const truncated = filtered.length > sessionState.maxEvents;
    const events = truncated
        ? filtered.slice(filtered.length - sessionState.maxEvents)
        : filtered;
    const successCount = events.filter((evt) => evt.statusClass === '2xx' || evt.statusClass === '3xx').length;
    const errorCount = events.filter((evt) => evt.statusClass === '4xx' || evt.statusClass === '5xx' || evt.statusClass === 'error').length;
    const mutatingCount = events.filter((evt) => MUTATING_METHODS.has(String(evt.method || '').toUpperCase())).length;
    const jsonCount = events.filter((evt) => String(evt.contentType || '').includes('json')).length;
    const highSignalCount = events.filter((evt) => isHighSignalEvent(evt)).length;
    return {
        version: TRACKER_VERSION,
        window: {
            startedAt: sessionState.startedAt,
            endedAt,
            durationMs: Math.max(0, endedAt - sessionState.startedAt),
            totalObserved: observed.length,
            filteredCount: filtered.length,
            ignoredCount: Math.max(0, observed.length - filtered.length),
            truncated
        },
        metrics: {
            total: events.length,
            successCount,
            errorCount,
            mutatingCount,
            jsonCount,
            highSignalCount
        },
        events
    };
};

export const startRecordingNetworkCaptureSession = ({ maxEvents = 400 } = {}) => {
    ensureListeners();
    if (!monitorState.listenersReady) return null;
    const sessionId = `recnw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const sessionState = {
        id: sessionId,
        startedAt: Date.now(),
        maxEvents: clampInt(maxEvents, 400, 50, 1200),
        events: []
    };
    monitorState.recordingSessionsById.set(sessionId, sessionState);
    return {
        sessionId,
        startedAt: sessionState.startedAt
    };
};

export const finishRecordingNetworkCaptureSession = (sessionId) => {
    const id = String(sessionId || '').trim();
    if (!id) return null;
    const sessionState = monitorState.recordingSessionsById.get(id);
    if (!sessionState) return null;
    monitorState.recordingSessionsById.delete(id);
    return summarizeRecordingSession(sessionState, Date.now());
};

