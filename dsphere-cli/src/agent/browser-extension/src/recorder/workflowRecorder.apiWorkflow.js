import {
    finishRecordingNetworkCaptureSession,
    startRecordingNetworkCaptureSession
} from '../task-runner/taskRunnerNetworkMonitor.js';

const MAX_CAPTURED_API_REQUESTS = 180;
const MEMORY_CACHE_DISABLED_SOURCE_TYPES = new Set(['product_line_api']);
const MUTATING_HTTP_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const shouldWriteMemoryCache = (state) => {
    const sourceType = String(state?.sourceType || '').trim().toLowerCase();
    return !MEMORY_CACHE_DISABLED_SOURCE_TYPES.has(sourceType);
};

const isSuccessfulNetworkEvent = (evt) => {
    const statusClass = String(evt?.statusClass || '').toLowerCase();
    return statusClass === '2xx' || statusClass === '3xx';
};

const isLikelyApiEvent = (evt) => {
    const urlPattern = String(evt?.urlPattern || '').toLowerCase();
    const method = String(evt?.method || '').toUpperCase();
    const contentType = String(evt?.contentType || '').toLowerCase();
    if (!urlPattern) return false;
    if (urlPattern.includes('/api/')) return true;
    if (urlPattern.includes('/graphql')) return true;
    if (MUTATING_HTTP_METHODS.has(method)) return true;
    if (contentType.includes('json') || contentType.includes('graphql')) return true;
    return false;
};

const extractProductLineIdFromSourceIdentity = (sourceIdentity) => {
    const source = String(sourceIdentity || '').trim();
    if (!source) return null;
    const m = /^product-line-api:([a-z0-9-]{16,64})$/i.exec(source);
    return m ? String(m[1]) : null;
};

const toSchemaKeyValueRows = (keys = []) => {
    if (!Array.isArray(keys)) return [];
    return Array.from(new Set(keys
        .map((k) => String(k || '').trim())
        .filter(Boolean)))
        .map((key) => ({
            key,
            value: '',
            description: '',
            enabled: true
        }));
};

const buildCapturedApiRequests = ({ networkSummary, sourcePageUrls = [] } = {}) => {
    const events = Array.isArray(networkSummary?.events) ? networkSummary.events : [];
    const dedupe = new Set();
    const output = [];
    for (const evt of events) {
        if (!isSuccessfulNetworkEvent(evt)) continue;
        if (!isLikelyApiEvent(evt)) continue;
        const method = String(evt?.method || 'GET').toUpperCase();
        const requestUrl = String(evt?.urlPattern || '').trim();
        if (!requestUrl) continue;
        const key = `${method}|${requestUrl}`;
        if (dedupe.has(key)) continue;
        dedupe.add(key);
        output.push({
            protocol: 'http',
            httpMethod: method,
            requestUrl,
            sourcePageUrls,
            queryParams: toSchemaKeyValueRows(evt?.queryParamKeys),
            headers: toSchemaKeyValueRows(evt?.requestHeaderKeys),
            httpBody: evt?.httpBodySchema && typeof evt.httpBodySchema === 'object'
                ? evt.httpBodySchema
                : null
        });
        if (output.length >= MAX_CAPTURED_API_REQUESTS) break;
    }
    return output;
};

const collectSourcePageUrls = (stepsSnapshot) => Array.from(
    new Set(
        (Array.isArray(stepsSnapshot) ? stepsSnapshot : [])
            .map((step) => String(step?.pageUrl || '').trim())
            .filter(Boolean)
    )
).slice(0, 80);

export const createApiWorkflow = (deps) => {
    const {
        getSession,
        requestJson,
        buildApiUrl,
        buildProfileHeaders
    } = deps;

    const beginCapture = () => {
        const networkCapture = startRecordingNetworkCaptureSession({ maxEvents: 500 });
        return String(networkCapture?.sessionId || '').trim() || null;
    };

    const completeCaptureAndMerge = async ({ state, stepsSnapshot }) => {
        let mergedApiSnapshot = null;
        let mergedApiRequestCount = 0;
        let apiMergeError = null;

        const networkCaptureSummary = finishRecordingNetworkCaptureSession(state?.networkCaptureSessionId || '');
        const capturedApiRequests = buildCapturedApiRequests({
            networkSummary: networkCaptureSummary,
            sourcePageUrls: collectSourcePageUrls(stepsSnapshot)
        });

        const productLineId = extractProductLineIdFromSourceIdentity(state?.sourceIdentity);
        if (productLineId && capturedApiRequests.length > 0) {
            const session = await getSession();
            if (session?.user) {
                try {
                    mergedApiSnapshot = await requestJson({
                        url: buildApiUrl(session.serverUrl, `/api/product-lines/${encodeURIComponent(productLineId)}/api-list/merge-captured`),
                        method: 'POST',
                        headers: buildProfileHeaders(session.user),
                        body: {
                            clientRequestId: state?.relayClientRequestId || null,
                            sourceIdentity: state?.sourceIdentity || null,
                            capturedRequests: capturedApiRequests
                        }
                    });
                    const mergedRequests = Array.isArray(mergedApiSnapshot?.requests) ? mergedApiSnapshot.requests : [];
                    mergedApiRequestCount = mergedRequests.length;
                } catch (e) {
                    apiMergeError = String(e?.message || e || 'api_merge_failed');
                    console.warn('[DSphere workflow recorder] api-list merge-captured failed:', e);
                }
            }
        }

        return {
            networkCaptureSummary,
            capturedApiRequests,
            mergedApiSnapshot,
            mergedApiRequestCount,
            apiMergeError
        };
    };

    return {
        beginCapture,
        completeCaptureAndMerge
    };
};
