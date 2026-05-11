import crypto from 'crypto';
import { EventEmitter } from 'events';
import { invalidateExtensionPlannerDom } from './dspherecli.plannerDomCache.js';
import {
    enrichBridgeCompleteResultWithTabularArtifact,
    mergePlannerStoredTabularIntoBridgeResult
} from './dspherecli.extensionDelimitedArtifact.js';
import { invalidatePlannerTerminalTabularForBridge } from './dspherecli.plannerTerminalTabular.js';

const taskCompletionEmitter = new EventEmitter();
taskCompletionEmitter.setMaxListeners(200);

const TASK_STATUS = {
    PENDING: 'pending',
    CLAIMED: 'claimed',
    RUNNING: 'running',
    COMPLETED: 'completed',
    FAILED: 'failed',
    EXPIRED: 'expired'
};

const DEFAULT_TASK_TTL_MS = 10 * 60 * 1000;
/** Worker must heartbeat within this window while running; long AI planStep + DOM capture can exceed 3m without a ping. */
const DEFAULT_CLAIM_TTL_MS = 10 * 60 * 1000;
const DEFAULT_WORKER_TTL_MS = 90 * 1000;

const tasks = new Map();
const workers = new Map();

const createBridgeError = (code, message) => {
    const error = new Error(message);
    error.code = code;
    return error;
};

const nowMs = () => Date.now();

const getTaskTtlMs = () => {
    const parsed = Number(process.env.DSPHERE_EXTENSION_BRIDGE_TASK_TTL_MS);
    if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_TASK_TTL_MS;
    return Math.floor(parsed);
};

const getClaimTtlMs = () => {
    const parsed = Number(process.env.DSPHERE_EXTENSION_BRIDGE_CLAIM_TTL_MS);
    if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_CLAIM_TTL_MS;
    return Math.floor(parsed);
};

const getWorkerTtlMs = () => {
    const parsed = Number(process.env.DSPHERE_EXTENSION_BRIDGE_WORKER_TTL_MS);
    if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_WORKER_TTL_MS;
    return Math.floor(parsed);
};

const normalizeUserId = (value) => {
    const normalized = String(value || '').trim();
    if (!normalized) throw createBridgeError('bridge_auth_required', 'userId is required');
    return normalized;
};

/** Accepts any non-empty string; extension workers declare capabilities (e.g. bridge.cli.microPlan). */
const normalizeTaskType = (value) => {
    const normalized = String(value || '').trim();
    if (!normalized) throw createBridgeError('bridge_task_type_required', 'taskType is required');
    return normalized;
};

const normalizeJsonObject = (value, fallback = {}) => (
    value && typeof value === 'object' && !Array.isArray(value) ? value : fallback
);

const normalizeCapabilities = (value) => {
    if (!Array.isArray(value)) return [];
    return value
        .map((entry) => String(entry || '').trim())
        .filter(Boolean);
};

const normalizeProgressEvents = (singleEvent, batchEvents) => {
    const normalizedBatch = Array.isArray(batchEvents) ? batchEvents : [];
    const combined = [];
    if (singleEvent && typeof singleEvent === 'object' && !Array.isArray(singleEvent)) combined.push(singleEvent);
    for (const item of normalizedBatch) {
        if (item && typeof item === 'object' && !Array.isArray(item)) combined.push(item);
    }
    return combined;
};

const appendProgressEvents = (task, singleEvent, batchEvents) => {
    const incoming = normalizeProgressEvents(singleEvent, batchEvents);
    if (incoming.length <= 0) return;
    const nowIso = new Date(nowMs()).toISOString();
    const currentSeq = Number(task.progressSeq || 0);
    const existing = Array.isArray(task.progressEvents) ? task.progressEvents : [];
    let seq = currentSeq;
    for (const event of incoming) {
        const eventPayload = normalizeJsonObject(event?.payload, {});
        const eventTraceId = String(
            event?.traceId
            || eventPayload?.traceId
            || eventPayload?.correlationId
            || task?.traceId
            || task?.correlationId
            || ''
        ).trim() || null;
        seq += 1;
        existing.push({
            seq,
            at: String(event?.at || '').trim() || nowIso,
            type: String(event?.type || '').trim() || 'progress',
            step: Number.isFinite(Number(event?.step)) ? Math.floor(Number(event.step)) : null,
            payload: eventPayload,
            message: String(event?.message || '').trim() || '',
            traceId: eventTraceId
        });
    }
    const capped = existing.slice(-200);
    task.progressEvents = capped;
    task.progressSeq = seq;
};

const getTaskStateUnsafe = (task) => {
    const now = nowMs();
    if (task.status === TASK_STATUS.COMPLETED || task.status === TASK_STATUS.FAILED || task.status === TASK_STATUS.EXPIRED) {
        return task.status;
    }
    if (now > Number(task.expiresAt || 0)) return TASK_STATUS.EXPIRED;
    if (task.status === TASK_STATUS.CLAIMED || task.status === TASK_STATUS.RUNNING) {
        const leaseExpiresAt = Number(task.leaseExpiresAt || 0);
        if (leaseExpiresAt > 0 && leaseExpiresAt < now) return TASK_STATUS.PENDING;
    }
    return task.status;
};

const refreshTaskStates = () => {
    const now = nowMs();
    for (const [taskId, task] of tasks.entries()) {
        const state = getTaskStateUnsafe(task);
        if (state !== task.status) {
            task.status = state;
            if (state === TASK_STATUS.EXPIRED) {
                task.error = { code: 'bridge_task_expired', message: 'Task expired before completion' };
            }
            task.updatedAt = now;
            tasks.set(taskId, task);
        }
    }
    for (const [workerId, worker] of workers.entries()) {
        if (Number(worker.expiresAt || 0) <= now) {
            workers.delete(workerId);
        }
    }
};

const ensureTaskForUser = ({ taskId, userId }) => {
    const task = tasks.get(taskId);
    if (!task) throw createBridgeError('bridge_task_not_found', 'Task session not found');
    if (String(task.createdByUserId) !== String(userId)) {
        throw createBridgeError('bridge_task_forbidden', 'Task session is owned by another user');
    }
    const state = getTaskStateUnsafe(task);
    task.status = state;
    tasks.set(taskId, task);
    return task;
};

const toTaskResponse = (task) => ({
    taskSessionId: task.taskSessionId,
    taskType: task.taskType,
    status: task.status,
    tabUrl: task.tabUrl,
    orchestrationSessionId: task.orchestrationSessionId || null,
    correlationId: task.correlationId,
    traceId: task.traceId || task.correlationId || null,
    outputSpec: task.outputSpec,
    taskPayload: task.taskPayload,
    createdByUserId: task.createdByUserId,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    claimedAt: task.claimedAt,
    startedAt: task.startedAt,
    finishedAt: task.finishedAt,
    expiresAt: task.expiresAt,
    leaseExpiresAt: task.leaseExpiresAt || null,
    claimedByWorkerId: task.claimedByWorkerId || null,
    progressSeq: Number(task.progressSeq || 0),
    progressEvents: Array.isArray(task.progressEvents) ? task.progressEvents : [],
    cancelRequested: Boolean(task.cancelRequested),
    cancelRequestedAt: Number(task.cancelRequestedAt || 0) || null,
    cancelReason: String(task.cancelReason || '').trim() || null,
    result: task.result || null,
    error: task.error || null,
    cliPlannerPending: task.cliPlannerPending ?? null,
    cliPlannerResponse: task.cliPlannerResponse ?? null
});

const capabilityMatches = ({ taskType, capabilities = [] }) => {
    if (!Array.isArray(capabilities) || capabilities.length <= 0) return false;
    if (capabilities.includes('*')) return true;
    return capabilities.includes(String(taskType || '').trim());
};

export const executeActionDirect = async (action, userId, opts = {}) => {
    if (!action || typeof action !== 'object') throw new Error('action is required');
    const uid = String(userId || 'system').trim() || 'system';
    const taskPayload = { action };
    if (opts?.tabUrl) taskPayload.tabUrl = opts.tabUrl;
    const session = createTaskSession(
        {
            taskType: 'bridge.generic.web_task',
            taskPayload,
            tabUrl: opts?.tabUrl || undefined
        },
        { userId: uid }
    );

    const taskId = session.taskSessionId;
    const maxWaitMs = 60_000;
    const eventKey = `task:${taskId}`;

    const already = getTaskSessionById({ taskId }, { userId: uid });
    if (already && ['completed', 'failed', 'expired'].includes(already.status)) {
        return already;
    }

    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            taskCompletionEmitter.removeListener(eventKey, onDone);
            reject(new Error(`Bridge action timed out after ${maxWaitMs}ms`));
        }, maxWaitMs);

        const onDone = (task) => {
            clearTimeout(timer);
            taskCompletionEmitter.removeListener(eventKey, onDone);
            resolve(toTaskResponse(task));
        };
        taskCompletionEmitter.once(eventKey, onDone);
    });
};

export const createTaskSession = (input = {}, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    const taskType = normalizeTaskType(input.taskType);
    const taskPayload = normalizeJsonObject(input.taskPayload, {});
    const outputSpec = normalizeJsonObject(input.outputSpec, {});
    const now = nowMs();
    const taskSessionId = crypto.randomUUID();
    const tabUrl = String(input.tabUrl || '').trim() || null;
    const correlationId = String(input.correlationId || '').trim() || crypto.randomUUID();
    const traceId = String(input.traceId || '').trim() || correlationId;
    const orchestrationSessionId = String(input.orchestrationSessionId || '').trim()
        || String(taskPayload.orchestrationSessionId || '').trim()
        || null;
    const expiresAt = now + getTaskTtlMs();
    const task = {
        taskSessionId,
        taskType,
        taskPayload,
        outputSpec,
        tabUrl,
        orchestrationSessionId,
        correlationId,
        traceId,
        status: TASK_STATUS.PENDING,
        createdByUserId: userId,
        createdByUserEmail: String(actor.userEmail || '').trim() || null,
        createdAt: now,
        updatedAt: now,
        expiresAt,
        leaseExpiresAt: 0,
        claimedByWorkerId: null,
        claimedAt: 0,
        startedAt: 0,
        finishedAt: 0,
        progressSeq: 0,
        progressEvents: [],
        cancelRequested: false,
        cancelRequestedAt: 0,
        cancelReason: '',
        result: null,
        error: null,
        cliPlannerSeq: 0,
        cliPlannerPending: null,
        cliPlannerResponse: null
    };
    tasks.set(taskSessionId, task);
    return toTaskResponse(task);
};

export const registerExtensionWorker = (input = {}, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    const now = nowMs();
    const requestedWorkerId = String(input.workerId || '').trim();
    const workerId = requestedWorkerId || crypto.randomUUID();
    const worker = {
        workerId,
        userId,
        userEmail: String(actor.userEmail || '').trim() || null,
        extensionId: String(input.extensionId || '').trim() || null,
        extensionVersion: String(input.extensionVersion || '').trim() || null,
        capabilities: normalizeCapabilities(input.capabilities),
        createdAt: workers.get(workerId)?.createdAt || now,
        updatedAt: now,
        expiresAt: now + getWorkerTtlMs()
    };
    workers.set(workerId, worker);
    return {
        workerId: worker.workerId,
        capabilities: worker.capabilities,
        expiresAt: worker.expiresAt
    };
};

export const claimNextTaskSession = (input = {}, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    const workerId = String(input.workerId || '').trim();
    const capabilities = normalizeCapabilities(input.capabilities);
    if (!workerId) throw createBridgeError('bridge_worker_id_required', 'workerId is required');
    if (capabilities.length <= 0) throw createBridgeError('bridge_worker_capabilities_required', 'capabilities are required');

    const now = nowMs();
    const claimable = Array.from(tasks.values())
        .filter((task) => String(task.createdByUserId) === String(userId))
        .filter((task) => task.status === TASK_STATUS.PENDING)
        .filter((task) => capabilityMatches({ taskType: task.taskType, capabilities }))
        .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));

    if (claimable.length <= 0) return null;
    const nextTask = claimable[0];
    nextTask.status = TASK_STATUS.CLAIMED;
    nextTask.claimedByWorkerId = workerId;
    nextTask.claimedAt = now;
    nextTask.startedAt = now;
    nextTask.leaseExpiresAt = now + getClaimTtlMs();
    nextTask.updatedAt = now;
    tasks.set(nextTask.taskSessionId, nextTask);
    return toTaskResponse(nextTask);
};

export const heartbeatTaskSession = ({ taskId, workerId, progressEvent, progressEvents }, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    const task = ensureTaskForUser({ taskId, userId });
    if (task.status === TASK_STATUS.PENDING) {
        throw createBridgeError('bridge_task_not_claimed', 'Task must be claimed before heartbeat');
    }
    const heartbeatWorkerId = String(workerId || '').trim();
    if (!heartbeatWorkerId || heartbeatWorkerId !== String(task.claimedByWorkerId || '')) {
        throw createBridgeError('bridge_worker_mismatch', 'workerId does not match claimed worker');
    }
    appendProgressEvents(task, progressEvent, progressEvents);
    if (task.status === TASK_STATUS.CLAIMED) task.status = TASK_STATUS.RUNNING;
    task.leaseExpiresAt = nowMs() + getClaimTtlMs();
    task.updatedAt = nowMs();
    tasks.set(task.taskSessionId, task);
    return toTaskResponse(task);
};

export const cancelTaskSession = ({ taskId, reason, source }, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    const task = ensureTaskForUser({ taskId, userId });
    const now = nowMs();
    const reasonText = String(reason || '').trim() || 'Cancelled by user';
    const sourceText = String(source || '').trim() || 'unknown';
    if (
        task.status === TASK_STATUS.COMPLETED
        || task.status === TASK_STATUS.FAILED
        || task.status === TASK_STATUS.EXPIRED
    ) {
        return toTaskResponse(task);
    }
    appendProgressEvents(task, {
        type: 'user_cancel_requested',
        at: new Date(now).toISOString(),
        message: `Cancel requested (${sourceText}): ${reasonText}`,
        payload: { source: sourceText, reason: reasonText }
    });
    task.cancelRequested = true;
    task.cancelRequestedAt = now;
    task.cancelReason = reasonText;
    if (task.status === TASK_STATUS.PENDING) {
        task.status = TASK_STATUS.FAILED;
        task.error = {
            code: 'user_cancelled',
            message: reasonText,
            details: { source: sourceText }
        };
        task.finishedAt = now;
        task.leaseExpiresAt = 0;
    }
    task.updatedAt = now;
    tasks.set(task.taskSessionId, task);
    return toTaskResponse(task);
};

export const completeTaskSession = ({ taskId, workerId, result }, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    const task = ensureTaskForUser({ taskId, userId });
    const completeWorkerId = String(workerId || '').trim();
    if (!completeWorkerId || completeWorkerId !== String(task.claimedByWorkerId || '')) {
        throw createBridgeError('bridge_worker_mismatch', 'workerId does not match claimed worker');
    }
    /** Same worker retry / double-post after success — avoid 409 noise in extension logs. */
    if (task.status === TASK_STATUS.COMPLETED) {
        return toTaskResponse(task);
    }
    if (![TASK_STATUS.CLAIMED, TASK_STATUS.RUNNING].includes(task.status)) {
        throw createBridgeError('bridge_task_not_runnable', 'Task is not in a runnable state');
    }
    task.status = TASK_STATUS.COMPLETED;
    const incomingForDomPolicy = normalizeJsonObject(result, {});
    const preservePlannerDomForDeferredCli = Boolean(
        incomingForDomPolicy?.output?.metadata?.cliExtractorPending === true
    );
    if (!preservePlannerDomForDeferredCli) {
        invalidateExtensionPlannerDom(task.taskSessionId);
    }
    let normalized = incomingForDomPolicy;
    normalized = mergePlannerStoredTabularIntoBridgeResult(normalized, task);
    const enriched = enrichBridgeCompleteResultWithTabularArtifact(normalized, task);
    invalidatePlannerTerminalTabularForBridge(task.taskSessionId);
    task.result = enriched;
    task.finishedAt = nowMs();
    task.updatedAt = task.finishedAt;
    task.leaseExpiresAt = 0;
    tasks.set(task.taskSessionId, task);
    taskCompletionEmitter.emit(`task:${task.taskSessionId}`, task);
    return toTaskResponse(task);
};

export const failTaskSession = ({ taskId, workerId, error, result }, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    const task = ensureTaskForUser({ taskId, userId });
    const failWorkerId = String(workerId || '').trim();
    if (!failWorkerId || failWorkerId !== String(task.claimedByWorkerId || '')) {
        throw createBridgeError('bridge_worker_mismatch', 'workerId does not match claimed worker');
    }
    /**
     * Terminal races: extension may POST /complete then hit an error path that POSTs /fail
     * (e.g. `finally` threw, or duplicate error reporter). Treat as success — task outcome stays terminal.
     */
    if (
        task.status === TASK_STATUS.COMPLETED
        || task.status === TASK_STATUS.FAILED
        || task.status === TASK_STATUS.EXPIRED
    ) {
        return toTaskResponse(task);
    }
    if (![TASK_STATUS.CLAIMED, TASK_STATUS.RUNNING].includes(task.status)) {
        throw createBridgeError('bridge_task_not_runnable', 'Task is not in a runnable state');
    }
    const normalizedError = normalizeJsonObject(error, {});
    const optionalResult = normalizeJsonObject(result, {});
    invalidateExtensionPlannerDom(task.taskSessionId);
    invalidatePlannerTerminalTabularForBridge(task.taskSessionId);
    task.status = TASK_STATUS.FAILED;
    task.error = {
        code: String(normalizedError.code || 'bridge_task_failed').trim() || 'bridge_task_failed',
        message: String(normalizedError.message || 'Extension task failed').trim() || 'Extension task failed',
        details: normalizedError.details ?? null
    };
    if (optionalResult && Object.keys(optionalResult).length > 0) {
        task.result = optionalResult;
    }
    task.finishedAt = nowMs();
    task.updatedAt = task.finishedAt;
    task.leaseExpiresAt = 0;
    tasks.set(task.taskSessionId, task);
    taskCompletionEmitter.emit(`task:${task.taskSessionId}`, task);
    return toTaskResponse(task);
};

export const getTaskSessionById = ({ taskId }, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    const task = ensureTaskForUser({ taskId, userId });
    return toTaskResponse(task);
};

/**
 * Release server-side planner DOM snapshot for a completed bridge task (e.g. after CLI extractor review).
 */
export const releaseExtensionBridgePlannerDomCache = ({ taskId }, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    ensureTaskForUser({ taskId, userId });
    invalidateExtensionPlannerDom(taskId);
    return { ok: true, taskSessionId: String(taskId || '').trim() };
};

/**
 * Worker posts a planStep payload; DSphere CLI polls GET task, runs `extension.planStep` over WebSocket, POSTs response.
 */
export const submitCliPlannerStepRequest = ({ taskId, workerId, step, domAttempt, planPayload }, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    const task = ensureTaskForUser({ taskId, userId });
    const wid = String(workerId || '').trim();
    if (!wid || wid !== String(task.claimedByWorkerId || '')) {
        throw createBridgeError('bridge_worker_mismatch', 'workerId does not match claimed worker');
    }
    if (![TASK_STATUS.CLAIMED, TASK_STATUS.RUNNING].includes(task.status)) {
        throw createBridgeError('bridge_task_not_runnable', 'Task is not in a runnable state');
    }
    if (task.cliPlannerPending) {
        throw createBridgeError('cli_planner_request_conflict', 'CLI planner step already in flight');
    }
    const seq = Number(task.cliPlannerSeq || 0) + 1;
    task.cliPlannerSeq = seq;
    task.cliPlannerPending = {
        seq,
        step: Math.floor(Number(step) || 0),
        domAttempt: Math.floor(Number(domAttempt) || 0),
        planPayload: normalizeJsonObject(planPayload, {}),
        submittedAt: nowMs()
    };
    task.cliPlannerResponse = null;
    task.updatedAt = nowMs();
    tasks.set(task.taskSessionId, task);
    return { seq };
};

export const submitCliPlannerStepResponse = ({ taskId, seq, plannerResponse, error }, actor = {}) => {
    refreshTaskStates();
    const userId = normalizeUserId(actor.userId);
    const task = ensureTaskForUser({ taskId, userId });
    const pending = task.cliPlannerPending;
    if (!pending || Number(pending.seq) !== Number(seq)) {
        throw createBridgeError('cli_planner_seq_mismatch', 'No matching pending cli planner step');
    }
    const errObj = error && typeof error === 'object' ? error : null;
    task.cliPlannerResponse = {
        seq: Number(seq),
        plannerResponse: errObj ? null : normalizeJsonObject(plannerResponse, {}),
        error: errObj
            ? {
                code: String(errObj.code || 'cli_planner_failed').trim() || 'cli_planner_failed',
                message: String(errObj.message || 'CLI planner step failed').trim() || 'CLI planner step failed'
            }
            : null
    };
    task.cliPlannerPending = null;
    task.updatedAt = nowMs();
    tasks.set(task.taskSessionId, task);
    return toTaskResponse(task);
};

export const __bridgeTestOnly = {
    reset() {
        tasks.clear();
        workers.clear();
    }
};
