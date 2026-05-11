/**
 * Heuristic filtering for XHR/fetch captures (analytics noise vs API-like traffic).
 */

const NOISE_URL_RE = /google-analytics|googletagmanager|doubleclick|facebook\.net|fbcdn|segment\.(io|com)|hotjar|sentry\.io|clarity\.ms|intercom|zendesk|datadog|newrelic|mixpanel|amplitude|heap\.com|fullstory|cdn\.ampproject|optimizely|browser-intake/i;

export const API_LIKE_PATH_RE = /\/api\/|\/graphql|\/v\d+\/|\/search|\/list|\/directory|\/query|\/data|\/items|\/records|\/entities/i;

const MIN_JSON_BODY = 24;

export const isLikelyNoiseUrl = (url) => {
    const u = String(url || '');
    if (!u) return true;
    try {
        const parsed = new URL(u);
        if (NOISE_URL_RE.test(parsed.hostname) || NOISE_URL_RE.test(parsed.pathname)) return true;
    } catch {
        return true;
    }
    return false;
};

const looksLikeJsonContentType = (ct) => {
    const s = String(ct || '').toLowerCase();
    return s.includes('application/json') || s.includes('+json');
};

const responseLooksStructured = (parsedJson) => {
    if (parsedJson == null) return false;
    if (Array.isArray(parsedJson)) return parsedJson.length > 0;
    if (typeof parsedJson === 'object') return Object.keys(parsedJson).length > 0;
    return false;
};

/**
 * @param {object} entry
 * @param {{ minBodyLength?: number }} [options]
 * @returns {boolean}
 */
export const passesApiCandidateHeuristics = (entry, options = {}) => {
    const minLen = Number(options.minBodyLength) > 0 ? Number(options.minBodyLength) : MIN_JSON_BODY;
    if (!entry || typeof entry !== 'object') return false;
    if (isLikelyNoiseUrl(entry.url)) return false;
    const status = Number(entry.status);
    if (!Number.isFinite(status) || status < 200 || status >= 400) return false;
    const ct = entry.contentType || '';
    const hasJsonCt = looksLikeJsonContentType(ct);
    const pathBoost = API_LIKE_PATH_RE.test(String(entry.url || ''));
    if (!entry.parsedJson && !hasJsonCt && !pathBoost) return false;
    const bodyLen = Number(entry.bodyLength) || 0;
    if (bodyLen < minLen && !pathBoost) return false;
    if (entry.parsedJson != null && !responseLooksStructured(entry.parsedJson)) return false;
    return true;
};

/**
 * @param {object[]} entries
 * @param {{ minBodyLength?: number, limit?: number }} [options]
 * @returns {object[]}
 */
export const filterApiCandidates = (entries, options = {}) => {
    const limit = Number(options.limit) > 0 ? Math.floor(Number(options.limit)) : 500;
    const out = [];
    for (const e of entries || []) {
        if (passesApiCandidateHeuristics(e, options)) out.push(e);
        if (out.length >= limit) break;
    }
    return out;
};
