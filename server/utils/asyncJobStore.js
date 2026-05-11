import { v4 as uuidv4 } from 'uuid';

const jobs = new Map();
const DEFAULT_TTL_MS = 1000 * 60 * 60; // 1 hour

const nowIso = () => new Date().toISOString();

const scheduleCleanup = (jobId, ttlMs = DEFAULT_TTL_MS) => {
    setTimeout(() => {
        jobs.delete(jobId);
    }, ttlMs);
};

export function createAsyncJob(type, payload = {}, options = {}) {
    const id = uuidv4();
    const now = nowIso();
    const job = {
        id,
        type,
        status: 'queued',
        progress: 0,
        payload,
        result: null,
        error: null,
        traceId: options.traceId || null,
        createdAt: now,
        updatedAt: now
    };
    jobs.set(id, job);
    scheduleCleanup(id, options.ttlMs);
    return job;
}

export function updateAsyncJob(id, patch = {}) {
    const current = jobs.get(id);
    if (!current) return null;
    const next = {
        ...current,
        ...patch,
        updatedAt: nowIso()
    };
    jobs.set(id, next);
    return next;
}

export function getAsyncJob(id) {
    return jobs.get(id) || null;
}

export async function runAsyncJob(id, handler) {
    const current = getAsyncJob(id);
    if (!current) return null;
    updateAsyncJob(id, { status: 'running', progress: 5, error: null });
    try {
        const result = await handler({
            setProgress: (progress) => updateAsyncJob(id, { progress }),
            update: (patch) => updateAsyncJob(id, patch)
        });
        return updateAsyncJob(id, {
            status: 'done',
            progress: 100,
            result,
            error: null
        });
    } catch (error) {
        return updateAsyncJob(id, {
            status: 'failed',
            progress: 100,
            error: error?.message || 'unknown_error'
        });
    }
}
