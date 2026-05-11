/**
 * Bidirectional sync for CLI memory cache files.
 * Push: upload local cache entries to server (fire-and-forget on writes, bulk on command).
 * Pull: download server entries newer than local sync state.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ApiClient } from '../apiClient.js';
import { config } from '../config.js';
import { readSession } from '../sessionStore.js';

const normalize = (value) => String(value || '').trim();

const resolveWorkspaceRoot = () => {
    const raw = normalize(config.workspaceDir);
    return raw || path.join(process.cwd(), '.runner-workspace');
};

const CACHE_TYPE_DIRS = {
    'navigation-route-cache': ['.dsphere', '.memory', 'navigation-route-cache'],
    'extraction-script-cache': ['.dsphere', '.memory', 'extraction-script-cache'],
    'code-agent-memory': ['.dsphere', '.memory', 'code-agent-memory'],
    'memory-skill': ['memory-skill']
};

const SYNC_STATE_FILE = '.cache-sync-state.json';
const CACHE_HASH_STATE_FILE = '.cache-content-hashes.json';

const resolveSyncStateDir = () => path.join(resolveWorkspaceRoot(), '.dsphere', '.memory');
const resolveSyncStatePath = () => path.join(resolveSyncStateDir(), SYNC_STATE_FILE);
const resolveCacheHashStatePath = () => path.join(resolveSyncStateDir(), CACHE_HASH_STATE_FILE);

const computePayloadHash = (payloadJson) => crypto
    .createHash('sha256')
    .update(String(payloadJson || ''))
    .digest('hex')
    .slice(0, 16);

const readCacheHashState = () => {
    const fp = resolveCacheHashStatePath();
    if (!fs.existsSync(fp)) return {};
    try {
        const raw = JSON.parse(fs.readFileSync(fp, 'utf8') || '{}');
        return raw && typeof raw === 'object' ? raw : {};
    } catch {
        return {};
    }
};

const writeCacheHashState = (hashes) => {
    const dir = resolveSyncStateDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(resolveCacheHashStatePath(), `${JSON.stringify(hashes || {}, null, 2)}\n`, 'utf8');
};

const readSyncState = () => {
    const fp = resolveSyncStatePath();
    if (!fs.existsSync(fp)) return { lastPullVersion: 0, lastPullAt: null, lastPushAt: null };
    try {
        const raw = JSON.parse(fs.readFileSync(fp, 'utf8') || '{}');
        return {
            lastPullVersion: Number(raw.lastPullVersion || 0),
            lastPullAt: raw.lastPullAt || null,
            lastPushAt: raw.lastPushAt || null
        };
    } catch {
        return { lastPullVersion: 0, lastPullAt: null, lastPushAt: null };
    }
};

const writeSyncState = (patch) => {
    const dir = resolveSyncStateDir();
    fs.mkdirSync(dir, { recursive: true });
    const prev = readSyncState();
    const next = { ...prev, ...patch };
    fs.writeFileSync(resolveSyncStatePath(), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
};

const resolveUserId = () => {
    const session = readSession();
    return session?.userId != null ? String(session.userId).trim() : '';
};

const resolveWorkspaceId = () => normalize(config.workspaceDir) || 'default';

/**
 * Push a single cache entry to the server (fire-and-forget).
 */
export const pushCacheEntry = async ({
    cacheType,
    cacheKey,
    payloadJson,
    successCount = 0,
    failCount = 0,
    sourceUrl = null,
    targetLabel = null,
    apiClient = null
} = {}) => {
    try {
        const client = apiClient || new ApiClient();
        const userId = resolveUserId();
        const workspaceId = resolveWorkspaceId();
        if (!userId || !workspaceId) return;
        await client.request('runner.cli.memory.cacheSync', {
            userId,
            workspaceId,
            entries: [{
                cache_type: cacheType,
                cache_key: cacheKey,
                payload_json: typeof payloadJson === 'string' ? payloadJson : JSON.stringify(payloadJson || {}),
                success_count: successCount,
                fail_count: failCount,
                source_url: sourceUrl,
                target_label: targetLabel
            }]
        });
    } catch {
        // fire-and-forget
    }
};

/**
 * Scan all local cache directories and upload every entry.
 */
export const pushAllLocalCacheFiles = async ({ apiClient = null, onLog = () => {} } = {}) => {
    const client = apiClient || new ApiClient();
    const wsRoot = resolveWorkspaceRoot();
    const userId = resolveUserId();
    const workspaceId = resolveWorkspaceId();
    if (!userId || !workspaceId) {
        onLog('skip push: no userId or workspaceId');
        return { pushed: 0 };
    }
    const entries = [];
    const prevHashes = readCacheHashState();
    const nextHashes = { ...prevHashes };
    for (const [cacheType, subPath] of Object.entries(CACHE_TYPE_DIRS)) {
        const dir = path.join(wsRoot, ...subPath);
        if (!fs.existsSync(dir)) continue;
        const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
        for (const file of files) {
            try {
                const fp = path.join(dir, file);
                const raw = JSON.parse(fs.readFileSync(fp, 'utf8') || '{}');
                const cacheKey = normalize(raw.cacheKey || raw.patternKey || path.basename(file, '.json'));
                const payloadJson = JSON.stringify(raw);
                const hashStateKey = `${cacheType}:${cacheKey}`;
                const payloadHash = computePayloadHash(payloadJson);
                if (prevHashes[hashStateKey] === payloadHash) continue;
                entries.push({
                    cache_type: cacheType,
                    cache_key: cacheKey,
                    payload_json: payloadJson,
                    success_count: Number(raw.successCount || raw.hitCount || 0),
                    fail_count: Number(raw.failCount || 0),
                    source_url: normalize(raw.startUrl || raw.pageUrl || raw.url || null) || null,
                    target_label: normalize(raw.target || raw.goal || raw.hint || null)?.slice(0, 512) || null,
                    __hashStateKey: hashStateKey,
                    __payloadHash: payloadHash
                });
            } catch {
                // skip broken files
            }
        }
    }
    if (entries.length === 0) {
        onLog('no local cache files to push');
        return { pushed: 0 };
    }
    const BATCH_SIZE = 50;
    let pushed = 0;
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
        const batch = entries.slice(i, i + BATCH_SIZE);
        try {
            const result = await client.request('runner.cli.memory.cacheSync', {
                userId,
                workspaceId,
                entries: batch.map(({ __hashStateKey, __payloadHash, ...entry }) => entry)
            });
            pushed += result?.upserted || batch.length;
            for (const entry of batch) {
                if (entry.__hashStateKey && entry.__payloadHash) {
                    nextHashes[entry.__hashStateKey] = entry.__payloadHash;
                }
            }
        } catch (err) {
            onLog(`push batch ${i}..${i + batch.length} failed: ${err?.message || err}`);
        }
    }
    writeCacheHashState(nextHashes);
    writeSyncState({ lastPushAt: new Date().toISOString() });
    onLog(`pushed ${pushed} cache entries`);
    return { pushed };
};

/**
 * Push only local cache files modified after the last push timestamp.
 * More efficient than pushAllLocalCacheFiles for startup and periodic sync.
 */
export const pushUnsyncedLocalCacheFiles = async ({ apiClient = null, onLog = () => {} } = {}) => {
    const client = apiClient || new ApiClient();
    const wsRoot = resolveWorkspaceRoot();
    const userId = resolveUserId();
    const workspaceId = resolveWorkspaceId();
    if (!userId || !workspaceId) {
        onLog('skip unsynced push: no userId or workspaceId');
        return { pushed: 0 };
    }
    const state = readSyncState();
    const prevHashes = readCacheHashState();
    const nextHashes = { ...prevHashes };
    const lastPushTime = state.lastPushAt ? new Date(state.lastPushAt).getTime() : 0;
    const entries = [];
    for (const [cacheType, subPath] of Object.entries(CACHE_TYPE_DIRS)) {
        const dir = path.join(wsRoot, ...subPath);
        if (!fs.existsSync(dir)) continue;
        const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
        for (const file of files) {
            try {
                const fp = path.join(dir, file);
                const stat = fs.statSync(fp);
                if (lastPushTime > 0 && stat.mtimeMs <= lastPushTime) continue;
                const raw = JSON.parse(fs.readFileSync(fp, 'utf8') || '{}');
                const cacheKey = normalize(raw.cacheKey || raw.patternKey || path.basename(file, '.json'));
                const payloadJson = JSON.stringify(raw);
                const hashStateKey = `${cacheType}:${cacheKey}`;
                const payloadHash = computePayloadHash(payloadJson);
                if (prevHashes[hashStateKey] === payloadHash) continue;
                entries.push({
                    cache_type: cacheType,
                    cache_key: cacheKey,
                    payload_json: payloadJson,
                    success_count: Number(raw.successCount || raw.hitCount || 0),
                    fail_count: Number(raw.failCount || 0),
                    source_url: normalize(raw.startUrl || raw.pageUrl || raw.url || null) || null,
                    target_label: normalize(raw.target || raw.goal || raw.hint || null)?.slice(0, 512) || null,
                    __hashStateKey: hashStateKey,
                    __payloadHash: payloadHash
                });
            } catch {
                // skip broken files
            }
        }
    }
    if (entries.length === 0) {
        onLog('no unsynced local cache files to push');
        return { pushed: 0 };
    }
    const BATCH_SIZE = 50;
    let pushed = 0;
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
        const batch = entries.slice(i, i + BATCH_SIZE);
        try {
            const result = await client.request('runner.cli.memory.cacheSync', {
                userId,
                workspaceId,
                entries: batch.map(({ __hashStateKey, __payloadHash, ...entry }) => entry)
            });
            pushed += result?.upserted || batch.length;
            for (const entry of batch) {
                if (entry.__hashStateKey && entry.__payloadHash) {
                    nextHashes[entry.__hashStateKey] = entry.__payloadHash;
                }
            }
        } catch (err) {
            onLog(`unsynced push batch ${i}..${i + batch.length} failed: ${err?.message || err}`);
        }
    }
    writeCacheHashState(nextHashes);
    writeSyncState({ lastPushAt: new Date().toISOString() });
    onLog(`pushed ${pushed} unsynced cache entries`);
    return { pushed };
};

/**
 * Pull remote cache entries newer than local sync state.
 * Writes missing/newer entries to the local cache directories.
 */
export const pullRemoteCacheEntries = async ({ apiClient = null, onLog = () => {} } = {}) => {
    const client = apiClient || new ApiClient();
    const userId = resolveUserId();
    const workspaceId = resolveWorkspaceId();
    if (!userId || !workspaceId) {
        onLog('skip pull: no userId or workspaceId');
        return { pulled: 0 };
    }
    const state = readSyncState();
    let pulled = 0;
    const pulledByType = {};
    let maxVersion = state.lastPullVersion;
    const wsRoot = resolveWorkspaceRoot();

    try {
        const entries = await client.request('runner.cli.memory.cachePull', {
            userId,
            workspaceId,
            sinceVersion: state.lastPullVersion,
            limit: 500
        });
        const rows = Array.isArray(entries) ? entries : [];
        for (const entry of rows) {
            const cacheType = normalize(entry.cacheType || entry.cache_type);
            const subPath = CACHE_TYPE_DIRS[cacheType];
            if (!subPath) continue;
            const dir = path.join(wsRoot, ...subPath);
            fs.mkdirSync(dir, { recursive: true });
            const cacheKey = normalize(entry.cacheKey || entry.cache_key);
            if (!cacheKey) continue;

            let payload = entry.payloadJson || entry.payload_json || {};
            if (typeof payload === 'string') {
                try { payload = JSON.parse(payload); } catch { continue; }
            }

            const localFile = path.join(dir, `${cacheKey}.json`);
            let shouldWrite = true;
            if (fs.existsSync(localFile)) {
                try {
                    const local = JSON.parse(fs.readFileSync(localFile, 'utf8') || '{}');
                    const localUpdated = new Date(local.updatedAt || 0).getTime();
                    const remoteUpdated = new Date(entry.updatedAt || entry.updated_at || 0).getTime();
                    if (localUpdated >= remoteUpdated) shouldWrite = false;
                } catch {
                    // overwrite broken
                }
            }
            if (shouldWrite) {
                fs.writeFileSync(localFile, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
                pulled++;
                pulledByType[cacheType] = Number(pulledByType[cacheType] || 0) + 1;
            }
            const ver = Number(entry.version || 0);
            if (ver > maxVersion) maxVersion = ver;
        }
    } catch (err) {
        onLog(`pull failed: ${err?.message || err}`);
    }

    writeSyncState({ lastPullVersion: maxVersion, lastPullAt: new Date().toISOString() });
    onLog(`pulled ${pulled} cache entries (version cursor: ${maxVersion})`);
    return { pulled, pulledByType };
};

// ---------------------------------------------------------------------------
// Background periodic sync
// ---------------------------------------------------------------------------

const DEFAULT_PERIODIC_SYNC_MS = 5 * 60 * 1000; // 5 minutes
const MIN_PERIODIC_SYNC_MS = 30_000;
const MAX_PERIODIC_SYNC_MS = 30 * 60 * 1000;

let periodicSyncTimer = null;
let periodicSyncRunning = false;

const resolvePeriodicIntervalMs = () => {
    const env = Number(process.env.DSPHERE_MEMORY_CACHE_SYNC_INTERVAL_MS || 0);
    if (!env || !Number.isFinite(env)) return DEFAULT_PERIODIC_SYNC_MS;
    return Math.max(MIN_PERIODIC_SYNC_MS, Math.min(MAX_PERIODIC_SYNC_MS, env));
};

const periodicSyncLog = () => {};

const runPeriodicSyncCycle = async () => {
    if (periodicSyncRunning) return;
    periodicSyncRunning = true;
    try {
        await pushUnsyncedLocalCacheFiles({ onLog: periodicSyncLog });
        await pullRemoteCacheEntries({ onLog: periodicSyncLog });
    } catch {
        // periodic sync is best-effort
    } finally {
        periodicSyncRunning = false;
    }
};

/**
 * Start a background timer that periodically pushes unsynced local cache and pulls remote updates.
 * Safe to call multiple times — only one timer runs.
 * The timer is unref'd so it does not prevent the Node process from exiting.
 */
export const startPeriodicSync = () => {
    if (periodicSyncTimer != null) return;
    const intervalMs = resolvePeriodicIntervalMs();
    periodicSyncTimer = setInterval(() => {
        void runPeriodicSyncCycle();
    }, intervalMs);
    if (typeof periodicSyncTimer.unref === 'function') {
        periodicSyncTimer.unref();
    }
};

/**
 * Stop the periodic sync timer.
 */
export const stopPeriodicSync = () => {
    if (periodicSyncTimer != null) {
        clearInterval(periodicSyncTimer);
        periodicSyncTimer = null;
    }
};
