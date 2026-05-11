/**
 * File-backed API discovery memory (plan §13) — domain + intent → cached endpoint.
 */

import fs from 'fs/promises';
import path from 'path';
import { config } from '../../config.js';

const DEFAULT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const normIntent = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

export const similarity = (a, b) => {
    const x = normIntent(a);
    const y = normIntent(b);
    if (!x || !y) return 0;
    if (x === y) return 1;
    if (x.includes(y) || y.includes(x)) return 0.85;
    const ax = new Set(x.split(' '));
    const by = new Set(y.split(' '));
    let inter = 0;
    for (const w of ax) if (w.length > 2 && by.has(w)) inter++;
    const union = ax.size + by.size - inter;
    return union > 0 ? inter / union : 0;
};

const defaultMemoryPath = () => path.join(config.workspaceDir, 'api-discovery-memory.json');

const emptyStore = () => ({ version: 1, domains: {} });

export async function loadApiMemory(memoryPath) {
    const p = memoryPath || defaultMemoryPath();
    try {
        const raw = await fs.readFile(p, 'utf8');
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') return emptyStore();
        if (!data.domains || typeof data.domains !== 'object') return emptyStore();
        return data;
    } catch {
        return emptyStore();
    }
}

export async function saveApiMemory(store, memoryPath) {
    const p = memoryPath || defaultMemoryPath();
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
}

/**
 * @returns {object | null}
 */
export function findCachedEndpoint(store, domain, intent, minSimilarity = 0.8) {
    const d = String(domain || '').toLowerCase();
    const bucket = store?.domains?.[d];
    if (!Array.isArray(bucket)) return null;
    let best = null;
    let bestScore = 0;
    for (const e of bucket) {
        const sc = similarity(e.intent, intent);
        if (sc >= minSimilarity && sc > bestScore) {
            bestScore = sc;
            best = e;
        }
    }
    if (!best) return null;
    const verified = String(best.last_verified || '');
    const ts = verified ? Date.parse(verified) : 0;
    if (Number.isFinite(ts) && Date.now() - ts > DEFAULT_TTL_MS) {
        return null;
    }
    return best;
}

export async function upsertEndpointMemory(store, domain, record) {
    const d = String(domain || '').toLowerCase();
    if (!store.domains[d]) store.domains[d] = [];
    const intent = normIntent(record.intent);
    const list = store.domains[d];
    const idx = list.findIndex((x) => similarity(x.intent, intent) >= 0.95);
    const next = {
        ...record,
        intent,
        last_verified: new Date().toISOString(),
        confidence: Number(record.confidence) > 0 ? Number(record.confidence) : 0.7
    };
    if (idx >= 0) list[idx] = { ...list[idx], ...next };
    else list.push(next);
}

export { DEFAULT_TTL_MS };
