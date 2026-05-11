/**
 * Choose best capture without LLM — score JSON list richness + path signals.
 */

import { API_LIKE_PATH_RE } from './candidateFilter.js';

const pathBoost = (url) => (API_LIKE_PATH_RE.test(String(url || '')) ? 15 : 0);

const arrayDepthScore = (json, depth = 0) => {
    if (depth > 4) return 0;
    if (Array.isArray(json)) {
        if (json.length === 0) return 2;
        const first = json[0];
        if (first && typeof first === 'object' && !Array.isArray(first)) {
            const keys = Object.keys(first).length;
            return 40 + Math.min(40, json.length) + Math.min(20, keys * 2);
        }
        return 10 + Math.min(20, json.length);
    }
    if (json && typeof json === 'object') {
        let best = 0;
        for (const v of Object.values(json)) {
            best = Math.max(best, arrayDepthScore(v, depth + 1));
        }
        return best;
    }
    return 0;
};

export const scoreCandidate = (entry) => {
    if (!entry) return -1;
    let s = pathBoost(entry.url);
    s += Math.min(30, Math.floor((Number(entry.bodyLength) || 0) / 5000));
    if (entry.parsedJson != null) {
        s += arrayDepthScore(entry.parsedJson);
    }
    return s;
};

/**
 * @param {object[]} candidates
 * @returns {object | null}
 */
export const pickBestCandidateHeuristic = (candidates) => {
    let best = null;
    let bestScore = -1;
    for (const c of candidates || []) {
        const sc = scoreCandidate(c);
        if (sc > bestScore) {
            bestScore = sc;
            best = c;
        }
    }
    return best;
};
