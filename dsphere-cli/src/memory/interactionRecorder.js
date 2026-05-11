import crypto from 'crypto';
import { config, getCliMemoryWorkspaceId } from '../config.js';
import { readSession } from '../sessionStore.js';
import { appendLocalMemoryEnvelope } from './localMemoryStore.js';
import { syncLocalMemoryBatch } from './memorySyncClient.js';
import { createMemorySyncOnProgress } from './memorySyncProgress.js';
import { CALLER_TYPE, MEMORY_CATEGORY, SOURCE_CHANNEL } from './memorySchema.js';

const normalizeString = (value) => String(value || '').trim();
const normalizeAutomationProfile = (value) => {
    if (!value || typeof value !== 'object') return null;
    const workflow = value?.workflow && typeof value.workflow === 'object' ? value.workflow : {};
    const classification = value?.classification && typeof value.classification === 'object' ? value.classification : {};
    const profileId = normalizeString(workflow.profileId);
    if (!profileId) return null;
    return {
        profileId,
        route: normalizeString(workflow.route || classification.primaryRoute),
        appScope: normalizeString(workflow.appScope || classification.appScope),
        runtimeScope: normalizeString(workflow.runtimeScope || classification.runtimeScope),
        interactionMode: normalizeString(workflow.interactionMode || classification.interactionMode),
        confidence: Number.isFinite(Number(classification.confidence)) ? Number(classification.confidence) : null
    };
};
const subInteractionLastSeen = new Map();
const workspaceSyncState = new Map();

const resolveWorkspaceId = (value = '') => {
    const explicit = normalizeString(value);
    if (explicit) return explicit;
    return normalizeString(getCliMemoryWorkspaceId());
};

export const createInteractionContext = ({
    commandName,
    rawArgs = [],
    callerType = CALLER_TYPE.HUMAN_CLI,
    sourceChannel = SOURCE_CHANNEL.TERMINAL,
    workspaceId = '',
    callerId = ''
} = {}) => {
    const startedAt = Date.now();
    return {
        interactionId: crypto.randomUUID(),
        commandName: normalizeString(commandName) || 'unknown',
        rawArgs: Array.isArray(rawArgs) ? rawArgs.slice() : [],
        callerType: normalizeString(callerType) || CALLER_TYPE.HUMAN_CLI,
        sourceChannel: normalizeString(sourceChannel) || SOURCE_CHANNEL.TERMINAL,
        workspaceId: resolveWorkspaceId(workspaceId),
        callerId: normalizeString(callerId) || null,
        startedAt
    };
};

const enrichEnvelopeWithSessionUserId = (envelope) => {
    if (!envelope || typeof envelope !== 'object') return envelope;
    if (envelope.userId != null && String(envelope.userId).trim() !== '') return envelope;
    const session = readSession();
    const uid = session?.userId != null ? String(session.userId).trim() : '';
    if (!uid) return envelope;
    return { ...envelope, userId: uid };
};

const VECTOR_INDEXABLE_STATUSES = new Set(['succeeded', 'failed', 'running']);
const VECTOR_SKIP_CATEGORIES = new Set([MEMORY_CATEGORY.SYSTEM_TRANSPORT]);
const VECTOR_SKIP_COMMANDS = new Set([
    'memory', 'memory-health', 'sync-cache', 'help', 'version',
    'login', 'logout', 'config', 'status',
]);

const indexViaQmd = async (envelope) => {
    try {
        const { isQmdAvailable, writeEnvelopeAsMarkdown, ensureQmdCollection } = await import('./qmdEmbeddingProvider.js');
        if (!isQmdAvailable()) return;
        await ensureQmdCollection({ workspaceDir: config.workspaceDir });
        await writeEnvelopeAsMarkdown(envelope, { workspaceDir: config.workspaceDir });
    } catch (err) {
        console.error(`[vectorIndex] QMD write failed: ${err?.message || err}`);
    }
};

const indexViaServer = async (envelope) => {
    const summary = String(envelope.payload?.summary || '').trim();
    const goalKey = String(envelope.goalKey || '').trim();
    const textToEmbed = [summary, goalKey].filter(Boolean).join(' | ');
    if (!textToEmbed || textToEmbed.length < 5) return;

    const { generateEmbedding, isLocalQmdBackend } = await import('./embeddingClient.js');
    const vector = await generateEmbedding(textToEmbed);
    if (!vector) {
        if (isLocalQmdBackend()) return;
        console.error('[vectorIndex] Embedding generation returned null — server may not support embeddings or WS is disconnected.');
        return;
    }
    const { upsertMemoryVector, getVectorStoreStats } = await import('./vectorMemoryStore.js');
    if (!getVectorStoreStats().initialized) {
        const { initVectorStore } = await import('./vectorMemoryStore.js');
        await initVectorStore({ workspaceDir: config.workspaceDir });
    }
    await upsertMemoryVector({
        interactionId: envelope.interactionId,
        workspaceId: envelope.workspaceId || '',
        commandName: envelope.commandName || '',
        category: envelope.category || '',
        summary,
        goalKey,
        timestamp: Date.now(),
        vector,
    });
};

let _backendProbed = false;

const indexMemoryEnvelopeInBackground = async (envelope) => {
    if (!envelope || typeof envelope !== 'object') return;
    if (!VECTOR_INDEXABLE_STATUSES.has(envelope.status)) return;
    if (VECTOR_SKIP_CATEGORIES.has(envelope.category)) return;
    if (VECTOR_SKIP_COMMANDS.has(String(envelope.commandName || '').trim())) return;
    try {
        const { isLocalQmdBackend, probeEmbeddingBackend } = await import('./embeddingClient.js');
        if (!_backendProbed) {
            await probeEmbeddingBackend();
            _backendProbed = true;
        }
        if (isLocalQmdBackend()) {
            await indexViaQmd(envelope);
        } else {
            await indexViaServer(envelope);
        }
    } catch (err) {
        console.error(`[vectorIndex] Background indexing failed: ${err?.message || err}`);
    }
};

const writeAndSync = async ({ workspaceId, callerId, envelope, deferSync = false }) => {
    const enrichedEnvelope = enrichEnvelopeWithSessionUserId(envelope);
    await appendLocalMemoryEnvelope({
        workspaceId,
        envelope: enrichedEnvelope
    });
    if (config.memoryVectorIndexEnabled) {
        indexMemoryEnvelopeInBackground(enrichedEnvelope).catch(() => {});
    }
    const syncEveryMs = Math.max(
        300,
        Math.min(30_000, Number(process.env.DSPHERE_MEMORY_SYNC_EVERY_MS || 2500) || 2500)
    );
    if (deferSync) {
        const prev = workspaceSyncState.get(workspaceId) || { lastSyncAt: 0 };
        const now = Date.now();
        if ((now - Number(prev.lastSyncAt || 0)) < syncEveryMs) return;
    }
    await syncLocalMemoryBatch({
        workspaceId,
        callerId: callerId || null,
        maxBatchSize: 80,
        onProgress: createMemorySyncOnProgress()
    }).catch(() => null);
    workspaceSyncState.set(workspaceId, { lastSyncAt: Date.now() });
};

export const recordInteractionStart = async (context) => {
    const safeContext = context || createInteractionContext({ commandName: 'unknown' });
    return writeAndSync({
        workspaceId: safeContext.workspaceId,
        callerId: safeContext.callerId,
        envelope: {
            interactionId: safeContext.interactionId,
            workspaceId: safeContext.workspaceId,
            commandName: safeContext.commandName,
            callerType: safeContext.callerType,
            sourceChannel: safeContext.sourceChannel,
            category: safeContext.commandName === 'unknown'
                ? MEMORY_CATEGORY.UNKNOWN_FALLBACK
                : MEMORY_CATEGORY.CONVERSATIONAL,
            status: 'started',
            payload: {
                summary: `Command started: ${safeContext.commandName}`,
                rawArgs: safeContext.rawArgs
            }
        }
    });
};

export const recordInteractionFinish = async (context, { ok = true, resultSummary = '', error = '' } = {}) => {
    const safeContext = context || createInteractionContext({ commandName: 'unknown' });
    const latencyMs = Math.max(0, Date.now() - Number(safeContext.startedAt || Date.now()));
    const automationCommands = new Set([
        'computer',
        'terminal',
        'file',
        'filesystem',
        'browser-extension',
        'navigate',
        'extractor',
        'crawl',
        'crawl-html',
        'coding-agent',
        'code-plan'
    ]);
    return writeAndSync({
        workspaceId: safeContext.workspaceId,
        callerId: safeContext.callerId,
        envelope: {
            interactionId: crypto.randomUUID(),
            workspaceId: safeContext.workspaceId,
            commandName: safeContext.commandName,
            callerType: safeContext.callerType,
            sourceChannel: safeContext.sourceChannel,
            category: automationCommands.has(safeContext.commandName)
                ? MEMORY_CATEGORY.AUTOMATION_EXECUTION
                : MEMORY_CATEGORY.CONVERSATIONAL,
            status: ok ? 'succeeded' : 'failed',
            latencyMs,
            errorCode: ok ? null : 'command_error',
            payload: {
                summary: normalizeString(resultSummary) || (ok ? `Command succeeded: ${safeContext.commandName}` : `Command failed: ${safeContext.commandName}`),
                error: normalizeString(error) || null
            }
        }
    });
};

export const recordSubInteraction = async ({
    workspaceId = '',
    commandName = '',
    callerType = CALLER_TYPE.HUMAN_CLI,
    sourceChannel = SOURCE_CHANNEL.TERMINAL,
    category = MEMORY_CATEGORY.SYSTEM_TRANSPORT,
    status = 'running',
    payload = {},
    automationProfile = null,
    goalKey = '',
    qualityScore = null,
    sessionId = ''
} = {}) => {
    const safeWorkspaceId = resolveWorkspaceId(workspaceId);
    if (!safeWorkspaceId || !normalizeString(commandName)) return null;
    const throttleMs = Math.max(
        100,
        Math.min(5000, Number(process.env.DSPHERE_SUB_INTERACTION_THROTTLE_MS || 450) || 450)
    );
    const summaryText = normalizeString(payload?.summary || payload?.message || '');
    const dedupeKey = [
        safeWorkspaceId,
        normalizeString(sessionId),
        normalizeString(commandName),
        normalizeString(category),
        normalizeString(status),
        summaryText
    ].join('::');
    const now = Date.now();
    const lastSeen = Number(subInteractionLastSeen.get(dedupeKey) || 0);
    if ((now - lastSeen) < throttleMs) return null;
    subInteractionLastSeen.set(dedupeKey, now);
    const normalizedAutomationProfile = normalizeAutomationProfile(automationProfile);
    const normalizedPayload = payload && typeof payload === 'object' ? { ...payload } : {};
    if (normalizedAutomationProfile) {
        normalizedPayload.automationProfile = normalizedAutomationProfile;
    }
    return writeAndSync({
        workspaceId: safeWorkspaceId,
        deferSync: true,
        envelope: {
            interactionId: crypto.randomUUID(),
            workspaceId: safeWorkspaceId,
            commandName: normalizeString(commandName),
            callerType: normalizeString(callerType),
            sourceChannel: normalizeString(sourceChannel),
            category: normalizeString(category),
            status: normalizeString(status),
            sessionId: normalizeString(sessionId) || null,
            goalKey: normalizeString(goalKey) || null,
            qualityScore: Number.isFinite(Number(qualityScore)) ? Number(qualityScore) : null,
            payload: normalizedPayload
        }
    });
};
