import path from 'path';
import { config } from '../../config.js';
import { resolveWorkspaceMemoryDir } from '../../memory/localMemoryStore.js';

const STORE_FILE_NAME = 'computer-snapshot-profiles.v1.json';
const DEFAULT_PROFILE_TTL_HOURS = 24 * 14;
const DEFAULT_PROFILE_HALF_LIFE_HOURS = 24 * 3;

const sanitize = (value) => String(value || '').trim();

const normalizeGoalKey = (goal) => sanitize(goal)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

const tokenize = (value) => new Set(
    normalizeGoalKey(value)
        .split(' ')
        .map((token) => token.trim())
        .filter((token) => token.length >= 2)
);

const scoreGoalSimilarity = (goalA, goalB) => {
    const a = tokenize(goalA);
    const b = tokenize(goalB);
    if (a.size <= 0 || b.size <= 0) return 0;
    let overlap = 0;
    for (const token of a) {
        if (b.has(token)) overlap += 1;
    }
    return overlap / Math.max(a.size, b.size);
};

const asFiniteNumber = (value, fallback = null) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const resolveNowMs = () => Date.now();

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const parseTimestampMs = (value) => {
    const text = sanitize(value);
    if (!text) return null;
    const ms = Date.parse(text);
    return Number.isFinite(ms) ? ms : null;
};

const resolveProfileAgeHours = (profile = {}, nowMs = resolveNowMs()) => {
    const ts = (
        parseTimestampMs(profile?.updatedAt)
        ?? parseTimestampMs(profile?.lastSnapshot?.capturedAt)
        ?? parseTimestampMs(profile?.createdAt)
    );
    if (!Number.isFinite(ts)) return 0;
    return Math.max(0, (nowMs - ts) / (1000 * 60 * 60));
};

const computeAgeWeight = (ageHours, halfLifeHours) => {
    const safeHalfLife = Math.max(1, Number(halfLifeHours) || DEFAULT_PROFILE_HALF_LIFE_HOURS);
    const decay = Math.pow(0.5, Math.max(0, Number(ageHours) || 0) / safeHalfLife);
    return clamp(decay, 0.05, 1);
};

const computeSnapshotSizeSimilarity = (storedSnapshot = null, targetSnapshot = null) => {
    const sw = Math.max(0, Number(storedSnapshot?.width || 0));
    const sh = Math.max(0, Number(storedSnapshot?.height || 0));
    const tw = Math.max(0, Number(targetSnapshot?.width || 0));
    const th = Math.max(0, Number(targetSnapshot?.height || 0));
    if (sw <= 0 || sh <= 0 || tw <= 0 || th <= 0) return 0.75;
    const widthRatio = Math.min(sw, tw) / Math.max(sw, tw);
    const heightRatio = Math.min(sh, th) / Math.max(sh, th);
    return clamp((widthRatio + heightRatio) / 2, 0.1, 1);
};

const scaleCoordinatesForSnapshot = (action = {}, storedSnapshot = null, targetSnapshot = null) => {
    const out = { ...action };
    const sx = Math.max(0, Number(storedSnapshot?.width || 0));
    const sy = Math.max(0, Number(storedSnapshot?.height || 0));
    const tx = Math.max(0, Number(targetSnapshot?.width || 0));
    const ty = Math.max(0, Number(targetSnapshot?.height || 0));
    if (sx <= 0 || sy <= 0 || tx <= 0 || ty <= 0) return out;
    if (!Number.isFinite(Number(action?.x)) && !Number.isFinite(Number(action?.y))) return out;
    const ratioX = tx / sx;
    const ratioY = ty / sy;
    if (Number.isFinite(Number(action?.x))) out.x = Math.round(Number(action.x) * ratioX);
    if (Number.isFinite(Number(action?.y))) out.y = Math.round(Number(action.y) * ratioY);
    return out;
};

const normalizeActionForReplay = (action = {}) => ({
    type: sanitize(action.type).toLowerCase() || 'wait',
    x: asFiniteNumber(action.x),
    y: asFiniteNumber(action.y),
    button: sanitize(action.button).toLowerCase() || '',
    direction: sanitize(action.direction).toLowerCase() || '',
    text: String(action.text || ''),
    key: sanitize(action.key),
    ms: Math.max(100, Math.min(60_000, asFiniteNumber(action.ms, 800))),
    summary: sanitize(action.summary || ''),
    skipFocusCheck: Boolean(action.skipFocusCheck),
    fieldHint: sanitize(action.fieldHint || '')
});

const normalizeActionForStorage = (action = {}) => {
    const replay = normalizeActionForReplay(action);
    return {
        ...replay,
        // Keep only replay-safe primitives in memory payload.
        app: undefined,
        args: undefined,
        cwd: undefined,
        script: undefined,
        targetAppName: undefined,
        expectedForegroundApp: undefined
    };
};

const readJsonSafe = async (fsPromises, targetPath, fallback) => {
    try {
        const raw = await fsPromises.readFile(targetPath, 'utf8');
        const parsed = JSON.parse(String(raw || ''));
        return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
        return fallback;
    }
};

const writeJsonAtomic = async (fsPromises, targetPath, payload) => {
    const dir = path.dirname(targetPath);
    await fsPromises.mkdir(dir, { recursive: true });
    const tmp = `${targetPath}.tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    await fsPromises.writeFile(tmp, JSON.stringify(payload, null, 2), 'utf8');
    await fsPromises.rename(tmp, targetPath);
};

export const createComputerSnapshotMemory = ({
    fsPromises,
    normalizeAppToken
} = {}) => {
    const resolveStorePath = (workspaceId) => {
        const safeWorkspaceId = sanitize(workspaceId || config.workspaceDir || process.cwd());
        const baseDir = resolveWorkspaceMemoryDir({
            workspaceId: safeWorkspaceId,
            workspaceDir: config.workspaceDir
        });
        return path.join(baseDir, 'snapshot', STORE_FILE_NAME);
    };

    const loadStore = async (workspaceId) => {
        const storePath = resolveStorePath(workspaceId);
        const fallback = {
            schemaVersion: 1,
            updatedAt: new Date().toISOString(),
            apps: {}
        };
        const loaded = await readJsonSafe(fsPromises, storePath, fallback);
        if (!loaded?.apps || typeof loaded.apps !== 'object') loaded.apps = {};
        return { storePath, store: loaded };
    };

    const saveStore = async (storePath, store) => {
        const nextStore = {
            ...(store || {}),
            schemaVersion: 1,
            updatedAt: new Date().toISOString()
        };
        await writeJsonAtomic(fsPromises, storePath, nextStore);
        return nextStore;
    };

    const buildAppKey = (appName) => {
        const normalized = typeof normalizeAppToken === 'function'
            ? sanitize(normalizeAppToken(appName))
            : sanitize(appName).toLowerCase();
        return normalized || sanitize(appName).toLowerCase();
    };

    const loadBestPlan = async ({
        workspaceId,
        appName,
        goal,
        minSimilarity = 0.5,
        targetSnapshot = null
    } = {}) => {
        const safeAppName = sanitize(appName);
        const safeGoal = sanitize(goal);
        if (!safeAppName || !safeGoal) return { ok: false, reason: 'missing_app_or_goal' };
        const appKey = buildAppKey(safeAppName);
        if (!appKey) return { ok: false, reason: 'invalid_app_key' };
        const { store } = await loadStore(workspaceId);
        const appNode = store?.apps?.[appKey];
        if (!appNode?.goals || typeof appNode.goals !== 'object') {
            return { ok: false, reason: 'app_profile_missing' };
        }
        const ttlHours = Math.max(
            1,
            Number(process.env.DSPHERE_COMPUTER_PROFILE_TTL_HOURS || DEFAULT_PROFILE_TTL_HOURS) || DEFAULT_PROFILE_TTL_HOURS
        );
        const halfLifeHours = Math.max(
            1,
            Number(process.env.DSPHERE_COMPUTER_PROFILE_HALF_LIFE_HOURS || DEFAULT_PROFILE_HALF_LIFE_HOURS) || DEFAULT_PROFILE_HALF_LIFE_HOURS
        );
        let best = null;
        let bestScore = 0;
        let bestGoalScore = 0;
        let bestAgeHours = 0;
        let bestSizeSimilarity = 0;
        const nowMs = resolveNowMs();
        const entries = Object.values(appNode.goals);
        for (const entry of entries) {
            if (!entry || !Array.isArray(entry.actions) || entry.actions.length <= 0) continue;
            const goalScore = scoreGoalSimilarity(safeGoal, entry.goal || '');
            if (goalScore <= 0) continue;
            const ageHours = resolveProfileAgeHours(entry, nowMs);
            if (ageHours > ttlHours) continue;
            const ageWeight = computeAgeWeight(ageHours, halfLifeHours);
            const sizeSimilarity = computeSnapshotSizeSimilarity(entry?.lastSnapshot, targetSnapshot);
            const sizeWeight = (0.5 + (0.5 * sizeSimilarity));
            const score = goalScore * ageWeight * sizeWeight;
            if (score > bestScore) {
                best = entry;
                bestScore = score;
                bestGoalScore = goalScore;
                bestAgeHours = ageHours;
                bestSizeSimilarity = sizeSimilarity;
            }
        }
        if (!best || bestScore < Math.max(0.2, Math.min(1, Number(minSimilarity) || 0.5))) {
            return { ok: false, reason: 'no_similar_goal_profile' };
        }
        return {
            ok: true,
            route: 'memory.snapshot_profile',
            similarity: Number(bestScore.toFixed(3)),
            goalSimilarity: Number(bestGoalScore.toFixed(3)),
            ageHours: Number(bestAgeHours.toFixed(2)),
            sizeSimilarity: Number(bestSizeSimilarity.toFixed(3)),
            sourceGoal: sanitize(best.goal),
            appName: sanitize(appNode.appName || safeAppName),
            image: best?.lastSnapshot || null,
            actions: best.actions.map((entry) => scaleCoordinatesForSnapshot(
                normalizeActionForReplay(entry),
                best?.lastSnapshot,
                targetSnapshot
            ))
        };
    };

    const recordStepSnapshot = async ({
        workspaceId,
        appName,
        goal,
        step,
        action,
        screenshot,
        outcome = '',
        stepInstruction = ''
    } = {}) => {
        const safeAppName = sanitize(appName);
        const safeGoal = sanitize(goal);
        const safeStep = Math.max(1, Number(step) || 1);
        if (!safeAppName || !safeGoal) {
            return { ok: false, reason: 'missing_app_or_goal' };
        }
        const actionType = sanitize(action?.type).toLowerCase();
        if (!actionType || actionType === 'finish') {
            return { ok: false, reason: 'skip_non_action_step' };
        }
        const appKey = buildAppKey(safeAppName);
        const goalKey = normalizeGoalKey(safeGoal);
        if (!appKey || !goalKey) return { ok: false, reason: 'invalid_keys' };

        const { storePath, store } = await loadStore(workspaceId);
        if (!store.apps[appKey]) {
            store.apps[appKey] = {
                appName: safeAppName,
                updatedAt: new Date().toISOString(),
                goals: {}
            };
        }
        const appNode = store.apps[appKey];
        if (!appNode.goals[goalKey]) {
            appNode.goals[goalKey] = {
                goal: safeGoal,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                runCount: 0,
                actions: [],
                lastSnapshot: null,
                lastOutcome: ''
            };
        }
        const goalNode = appNode.goals[goalKey];
        if (safeStep === 1) {
            goalNode.runCount = Math.max(0, Number(goalNode.runCount || 0)) + 1;
            goalNode.actions = [];
        }

        const storedAction = normalizeActionForStorage({
            ...action,
            summary: sanitize(action?.summary || stepInstruction || actionType),
            fieldHint: sanitize(stepInstruction || action?.summary || '')
        });
        const index = safeStep - 1;
        goalNode.actions[index] = storedAction;
        if (goalNode.actions.length > 80) {
            goalNode.actions = goalNode.actions.slice(0, 80);
        }

        goalNode.lastSnapshot = {
            width: Math.max(0, Number(screenshot?.width || 0)),
            height: Math.max(0, Number(screenshot?.height || 0)),
            capturedAt: new Date().toISOString(),
            path: sanitize(screenshot?.path || '')
        };
        goalNode.lastOutcome = sanitize(outcome);
        goalNode.updatedAt = new Date().toISOString();
        appNode.updatedAt = new Date().toISOString();

        await saveStore(storePath, store);
        return {
            ok: true,
            appName: safeAppName,
            goal: safeGoal,
            step: safeStep,
            actionType: storedAction.type,
            snapshot: goalNode.lastSnapshot
        };
    };

    return {
        loadBestPlan,
        recordStepSnapshot
    };
};
