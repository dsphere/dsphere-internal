import { ApiClient } from '../apiClient.js';
import { readSession } from '../sessionStore.js';
import { readLocalMemoryAck, readUnsyncedLocalMemoryEnvelopes, updateLocalMemoryAck } from './localMemoryStore.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const PATCH_FIELDS = [
    'status',
    'latencyMs',
    'qualityScore',
    'goalKey',
    'payload',
    'timestamp',
    'contentHash'
];

const cloneObject = (value) => (
    value && typeof value === 'object'
        ? JSON.parse(JSON.stringify(value))
        : value
);

const hasDifferentValue = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

const buildDeltaPayload = (previousEnvelope, currentEnvelope) => {
    const delta = {};
    for (const field of PATCH_FIELDS) {
        if (hasDifferentValue(previousEnvelope?.[field], currentEnvelope?.[field])) {
            delta[field] = cloneObject(currentEnvelope?.[field] ?? null);
        }
    }
    return delta;
};

const buildSyncItems = (pending = []) => {
    const previousByInteraction = new Map();
    const items = [];
    let hasPatchItems = false;
    for (const envelope of pending) {
        const interactionId = String(envelope?.interactionId || '').trim();
        const previous = interactionId ? previousByInteraction.get(interactionId) : null;
        if (!previous) {
            items.push({
                ...envelope,
                deltaMode: 'full'
            });
            if (interactionId) previousByInteraction.set(interactionId, envelope);
            continue;
        }
        const delta = buildDeltaPayload(previous, envelope);
        const changedKeys = Object.keys(delta);
        if (changedKeys.length === 0) {
            continue;
        }
        hasPatchItems = true;
        items.push({
            interactionId,
            workspaceId: envelope.workspaceId,
            localSequence: envelope.localSequence,
            timestamp: envelope.timestamp,
            commandName: envelope.commandName,
            callerType: envelope.callerType,
            sourceChannel: envelope.sourceChannel,
            delta,
            deltaMode: 'patch'
        });
        previousByInteraction.set(interactionId, envelope);
    }
    return { items, hasPatchItems };
};

/**
 * Upload one batch of unsynced local memory envelopes to the server.
 * @param {object} [opts]
 * @param {(evt: { phase: string, [k: string]: unknown }) => void} [opts.onProgress]
 * @param {number} [opts.batchIndex] - 0-based, for progress labels when draining multiple batches
 */
export const syncLocalMemoryBatch = async ({
    workspaceId,
    workspaceDir,
    callerId = '',
    maxBatchSize = 50,
    retries = 2,
    apiClient = null,
    onProgress = null,
    batchIndex = 0
} = {}) => {
    const client = apiClient || new ApiClient();
    const ack = await readLocalMemoryAck({ workspaceId, workspaceDir });
    const pending = await readUnsyncedLocalMemoryEnvelopes({
        workspaceId,
        workspaceDir,
        fromSequence: Number(ack?.lastAckSequence || 0) + 1,
        limit: Math.max(1, Math.min(200, Number(maxBatchSize) || 50))
    });
    if (pending.length <= 0) {
        onProgress?.({ phase: 'idle', pendingInBatch: 0 });
        return {
            synced: 0,
            lastAckSequence: Number(ack?.lastAckSequence || 0)
        };
    }
    onProgress?.({
        phase: 'batch_start',
        pendingInBatch: pending.length,
        batchIndex
    });
    const fullItems = pending.map((envelope) => ({ ...envelope, deltaMode: 'full' }));
    const deltaPayload = buildSyncItems(pending);
    let sendItems = deltaPayload.items;
    let fallbackToFullUsed = false;
    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            if (attempt > 0) {
                onProgress?.({ phase: 'retry', attempt: attempt + 1 });
            }
            const session = readSession();
            const sessionUserId = session?.userId != null ? String(session.userId).trim() : '';
            const response = await client.request('runner.cli.memory.syncBatch', {
                workspaceId,
                callerId: callerId || null,
                userId: sessionUserId || null,
                syncScope: 'global',
                items: sendItems
            });
            const lastAckSequence = Number(response?.lastAckSequence || 0);
            const accepted = Number(response?.accepted || 0);
            const lastAckInteractionId = response?.interactionIds?.[response.interactionIds.length - 1] || null;
            const ackState = await updateLocalMemoryAck({
                workspaceId,
                workspaceDir,
                lastAckSequence,
                lastAckInteractionId,
                serverWatermark: response?.serverWatermark || null
            });
            const resolvedAck = Number(ackState?.lastAckSequence || lastAckSequence);
            onProgress?.({
                phase: 'batch_ok',
                accepted,
                synced: accepted,
                lastAckSequence: resolvedAck,
                batchIndex
            });
            return {
                synced: accepted,
                lastAckSequence: resolvedAck,
                interactionIds: Array.isArray(response?.interactionIds) ? response.interactionIds : []
            };
        } catch (error) {
            if (!fallbackToFullUsed && deltaPayload.hasPatchItems) {
                fallbackToFullUsed = true;
                sendItems = fullItems;
                onProgress?.({ phase: 'fallback_full_sync', pendingInBatch: fullItems.length });
                continue;
            }
            lastError = error;
            if (attempt < retries) {
                await sleep(Math.min(1200 * (attempt + 1), 5000));
            }
        }
    }
    throw lastError || new Error('Failed to sync local memory batch');
};

/**
 * Repeatedly syncs until no pending items remain (or a batch returns 0 accepted).
 * @param {object} [opts] - same as syncLocalMemoryBatch plus onProgress
 * @returns {Promise<{ totalSynced: number, lastAckSequence: number, batches: number }>}
 */
export const syncLocalMemoryAllPending = async ({
    workspaceId,
    workspaceDir,
    callerId = '',
    maxBatchSize = 80,
    retries = 2,
    apiClient = null,
    onProgress = null
} = {}) => {
    let totalSynced = 0;
    let lastAckSequence = 0;
    let batches = 0;
    const sharedClient = apiClient || new ApiClient();

    while (true) {
        const batchIndex = batches;
        const result = await syncLocalMemoryBatch({
            workspaceId,
            workspaceDir,
            callerId,
            maxBatchSize,
            retries,
            apiClient: sharedClient,
            onProgress,
            batchIndex
        });
        if (result.synced <= 0) {
            break;
        }
        totalSynced += result.synced;
        lastAckSequence = result.lastAckSequence;
        batches += 1;
    }

    onProgress?.({
        phase: 'drain_complete',
        totalSynced,
        lastAckSequence,
        batches
    });

    return {
        totalSynced,
        lastAckSequence,
        batches
    };
};
