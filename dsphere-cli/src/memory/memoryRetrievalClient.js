import { ApiClient } from '../apiClient.js';
import { config } from '../config.js';
import { readUnsyncedLocalMemoryEnvelopes } from './localMemoryStore.js';

const normalizeString = (value) => String(value || '').trim();

/**
 * Query local QMD collection for semantically similar memory hints.
 * Used when memoryEmbeddingBackend is 'local_qmd'.
 */
export const queryQmdHints = async ({
    workspaceId,
    goal = '',
    limit = 8,
} = {}) => {
    const goalText = normalizeString(goal);
    if (!goalText) return { workspaceId, goal: goalText, hints: [] };

    const { isQmdAvailable, searchQmd, ensureQmdCollection } = await import('./qmdEmbeddingProvider.js');
    if (!isQmdAvailable()) {
        console.error('[memoryRetrieval] QMD is not installed. Install with: npm install -g @tobilu/qmd');
        return null;
    }

    try {
        await ensureQmdCollection({ workspaceDir: config.workspaceDir });
    } catch {
        /* collection may already exist */
    }

    const results = await searchQmd({
        query: goalText,
        limit: Math.max(1, Math.min(32, Number(limit) || 8)),
        mode: 'vsearch',
    });

    return {
        workspaceId,
        goal: goalText,
        hints: results.map((r) => ({
            interactionId: r.interactionId || '',
            commandName: r.commandName || '',
            category: r.category || '',
            summary: r.summary || '(no summary)',
            qualityScore: r._distance != null ? Math.max(0, 1 - r._distance) : 0,
            status: '',
            createdAt: r.timestamp || null,
            _vectorDistance: r._distance,
        }))
    };
};

/**
 * Query local LanceDB vector store for semantically similar memory hints.
 * Returns results in the same shape as queryServerMemoryHints for drop-in use.
 */
export const queryLocalVectorHints = async ({
    workspaceId,
    goal = '',
    limit = 8,
    apiClient = null
} = {}) => {
    const { isLocalQmdBackend } = await import('./embeddingClient.js');
    if (isLocalQmdBackend()) {
        return queryQmdHints({ workspaceId, goal, limit });
    }

    const goalText = normalizeString(goal);
    if (!goalText) return { workspaceId, goal: goalText, hints: [] };

    const { generateEmbedding } = await import('./embeddingClient.js');
    const queryVector = await generateEmbedding(goalText, { apiClient });
    if (!queryVector) return null;

    const { searchMemoryVectors, getVectorStoreStats } = await import('./vectorMemoryStore.js');
    if (!getVectorStoreStats().initialized) {
        const { initVectorStore } = await import('./vectorMemoryStore.js');
        await initVectorStore({ workspaceDir: config.workspaceDir });
    }

    const results = await searchMemoryVectors({
        queryVector,
        workspaceId: normalizeString(workspaceId),
        limit: Math.max(1, Math.min(32, Number(limit) || 8)),
    });

    return {
        workspaceId,
        goal: goalText,
        hints: results.map((r) => ({
            interactionId: r.interactionId || '',
            commandName: r.commandName || '',
            category: r.category || '',
            summary: r.summary || '(no summary)',
            qualityScore: r._distance != null ? Math.max(0, 1 - r._distance) : 0,
            status: '',
            createdAt: r.timestamp || null,
            _vectorDistance: r._distance,
        }))
    };
};

export const queryServerMemoryHints = async ({
    workspaceId,
    goal,
    commandName = '',
    callerType = '',
    automationProfile = null,
    limit = 8,
    apiClient = null
} = {}) => {
    const client = apiClient || new ApiClient();
    return client.request('runner.cli.memory.hints', {
        workspaceId: normalizeString(workspaceId),
        goal: normalizeString(goal),
        commandName: normalizeString(commandName) || null,
        callerType: normalizeString(callerType) || null,
        automationProfile: automationProfile && typeof automationProfile === 'object' ? automationProfile : null,
        limit: Math.max(1, Math.min(32, Number(limit) || 8))
    });
};

export const queryLocalMemoryFallbackHints = async ({
    workspaceId,
    workspaceDir,
    goal = '',
    limit = 8
} = {}) => {
    const goalWords = normalizeString(goal)
        .toLowerCase()
        .split(/[\s,.;:，。；：]+/)
        .map((word) => word.trim())
        .filter((word) => word.length >= 3)
        .slice(0, 10);
    const rows = await readUnsyncedLocalMemoryEnvelopes({
        workspaceId,
        workspaceDir,
        fromSequence: 1,
        limit: 400
    });
    const scored = rows.map((row) => {
        const summary = normalizeString(row?.payload?.summary || row?.payload?.message || '');
        const text = `${summary} ${normalizeString(row?.payload?.goal)}`.toLowerCase();
        let score = Number(row?.qualityScore || 0);
        for (const word of goalWords) {
            if (text.includes(word)) score += 1;
        }
        return {
            row,
            summary,
            score
        };
    });
    scored.sort((a, b) => b.score - a.score || Number(b.row?.localSequence || 0) - Number(a.row?.localSequence || 0));
    return {
        workspaceId,
        goal: normalizeString(goal),
        hints: scored.slice(0, Math.max(1, Math.min(32, Number(limit) || 8))).map((entry) => ({
            interactionId: entry.row?.interactionId || '',
            commandName: entry.row?.commandName || '',
            category: entry.row?.category || '',
            summary: entry.summary || '(no summary)',
            qualityScore: Number(entry.row?.qualityScore || 0),
            status: entry.row?.status || '',
            createdAt: entry.row?.timestamp || null
        }))
    };
};
