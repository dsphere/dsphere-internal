import fs from 'fs/promises';
import path from 'path';
import { config } from '../../config.js';

const MEMORY_RELATIVE_PATH = path.join('.dsphere', '.agentic-memory.json');

const nowIso = () => new Date().toISOString();
const normalizeString = (value) => String(value || '').trim();
const safeJsonParse = (value, fallback) => {
    try { return JSON.parse(String(value || '')); } catch { return fallback; }
};

const ensureDir = async (targetPath) => { await fs.mkdir(targetPath, { recursive: true }); };
const ensureParentDir = async (filePath) => { await ensureDir(path.dirname(filePath)); };

const sanitizeHostCandidate = (value) => {
    let host = normalizeString(value).toLowerCase();
    if (!host) return '';
    host = host.replace(/^[\s"'`(<\[（【「『]+/, '');
    host = host.replace(/[\s"'`>\])）】」』]+$/, '');
    while (/[),，。；;:!?）】]+$/.test(host)) {
        host = host.replace(/[),，。；;:!?）】]+$/, '');
    }
    host = host.replace(/\/+$/, '');
    host = host.replace(/^\.+|\.+$/g, '');
    return host;
};

export const sanitizeSessionId = (value) => normalizeString(value).replace(/[^a-zA-Z0-9._:-]/g, '_').slice(0, 80) || 'default';
export const normalizeGoalKey = (goal) => normalizeString(goal).toLowerCase().replace(/\s+/g, ' ').slice(0, 200);
export const ensureRecord = (value, fallback = {}) => (value && typeof value === 'object' ? value : fallback);

const defaultMemoryState = () => ({
    version: 2,
    updatedAt: nowIso(),
    sessions: {},
    goals: {},
    hosts: {},
    profiles: { byHostAndIntent: {} },
    runLedger: { recent: [] }
});

const normalizeMemoryState = (parsed) => {
    const root = ensureRecord(parsed, {});
    return {
        version: 2,
        updatedAt: normalizeString(root.updatedAt) || nowIso(),
        sessions: ensureRecord(root.sessions, {}),
        goals: ensureRecord(root.goals, {}),
        hosts: ensureRecord(root.hosts, {}),
        profiles: {
            byHostAndIntent: ensureRecord(root?.profiles?.byHostAndIntent, {})
        },
        runLedger: {
            recent: Array.isArray(root?.runLedger?.recent) ? root.runLedger.recent : []
        }
    };
};

export const resolveMemoryFilePath = (context = {}) => {
    const configured = normalizeString(context.memoryPath);
    if (configured) return path.isAbsolute(configured) ? configured : path.resolve(config.workspaceDir, configured);
    return path.resolve(config.workspaceDir, MEMORY_RELATIVE_PATH);
};

export const loadMemory = async (memoryPath) => {
    try {
        const parsed = safeJsonParse(await fs.readFile(memoryPath, 'utf8'), null);
        if (!parsed || typeof parsed !== 'object') return defaultMemoryState();
        return normalizeMemoryState(parsed);
    } catch {
        return defaultMemoryState();
    }
};

export const saveMemory = async (memoryPath, memory) => {
    await ensureParentDir(memoryPath);
    await fs.writeFile(memoryPath, JSON.stringify({ ...normalizeMemoryState(memory), version: 2, updatedAt: nowIso() }, null, 2), 'utf8');
};

export const ensureSessionMemory = (memory, sessionId) => {
    if (!memory.sessions[sessionId]) {
        memory.sessions[sessionId] = { createdAt: nowIso(), updatedAt: nowIso(), tasks: [], recentUrls: [] };
    }
    return memory.sessions[sessionId];
};

export const ensureGoalMemory = (memory, goalKey) => {
    if (!memory.goals[goalKey]) {
        memory.goals[goalKey] = {
            createdAt: nowIso(),
            updatedAt: nowIso(),
            attempts: 0,
            successCount: 0,
            failureCount: 0,
            recentStrategies: [],
            recentErrors: []
        };
    }
    return memory.goals[goalKey];
};

export const ensureHostMemory = (memory, host) => {
    const hostKey = sanitizeHostCandidate(host);
    if (!hostKey) return null;
    if (!memory.hosts[hostKey]) {
        memory.hosts[hostKey] = {
            createdAt: nowIso(),
            updatedAt: nowIso(),
            intentPatterns: {}
        };
    }
    return memory.hosts[hostKey];
};

export const ensureProfileMemory = (memory, host, intentKey) => {
    const hostKey = sanitizeHostCandidate(host);
    const safeIntent = normalizeString(intentKey).toLowerCase().replace(/[^a-z0-9_:-]/g, '_').slice(0, 80) || 'general';
    if (!hostKey) return null;
    memory.profiles = ensureRecord(memory.profiles, {});
    memory.profiles.byHostAndIntent = ensureRecord(memory.profiles.byHostAndIntent, {});
    const profileKey = `${hostKey}::${safeIntent}`;
    if (!memory.profiles.byHostAndIntent[profileKey]) {
        memory.profiles.byHostAndIntent[profileKey] = {
            createdAt: nowIso(),
            updatedAt: nowIso(),
            attempts: 0,
            successCount: 0,
            failureCount: 0,
            topStrategies: [],
            antiPatterns: [],
            selectorPriors: {},
            authSignals: {
                detectedCount: 0,
                recent: []
            }
        };
    }
    return memory.profiles.byHostAndIntent[profileKey];
};

export const ensureRunLedger = (memory) => {
    memory.runLedger = ensureRecord(memory.runLedger, {});
    if (!Array.isArray(memory.runLedger.recent)) memory.runLedger.recent = [];
    return memory.runLedger;
};
