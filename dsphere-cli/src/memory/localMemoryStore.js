import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { config } from '../config.js';
import { validateMemoryEnvelope } from './memorySchema.js';

const readJsonSafe = async (targetPath, fallback = null) => {
    try {
        const raw = await fs.promises.readFile(targetPath, 'utf8');
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
};

const writeJsonAtomic = async (targetPath, payload) => {
    const dir = path.dirname(targetPath);
    await fs.promises.mkdir(dir, { recursive: true });
    const temp = `${targetPath}.tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    await fs.promises.writeFile(temp, JSON.stringify(payload, null, 2), 'utf8');
    await fs.promises.rename(temp, targetPath);
};

const appendLine = async (targetPath, line) => {
    await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.promises.appendFile(targetPath, `${line}\n`, 'utf8');
};

const parseJsonLineSafe = (line) => {
    try {
        return JSON.parse(String(line || ''));
    } catch {
        return null;
    }
};

const hashWorkspaceId = (value) => crypto.createHash('sha256').update(String(value || '')).digest('hex').slice(0, 16);
const hashPayloadContent = (payload) => crypto
    .createHash('sha256')
    .update(JSON.stringify(payload && typeof payload === 'object' ? payload : {}))
    .digest('hex')
    .slice(0, 16);

export const resolveLocalMemoryBaseDir = ({ workspaceDir } = {}) => {
    const root = String(workspaceDir || config.workspaceDir || '').trim();
    return path.join(root, '.dsphere', '.memory');
};

export const resolveWorkspaceMemoryDir = ({ workspaceId, workspaceDir } = {}) => {
    const safeWorkspaceId = String(workspaceId || '').trim() || 'default';
    return path.join(resolveLocalMemoryBaseDir({ workspaceDir }), hashWorkspaceId(safeWorkspaceId));
};

export const ensureLocalMemoryLayout = async ({ workspaceId, workspaceDir } = {}) => {
    const memoryDir = resolveWorkspaceMemoryDir({ workspaceId, workspaceDir });
    const dirs = {
        memoryDir,
        journalDir: path.join(memoryDir, 'journal'),
        snapshotDir: path.join(memoryDir, 'snapshot'),
        queueDir: path.join(memoryDir, 'queue'),
        ackDir: path.join(memoryDir, 'ack'),
        locksDir: path.join(memoryDir, 'locks'),
        metaDir: path.join(memoryDir, 'meta')
    };
    await Promise.all(Object.values(dirs).map((dir) => fs.promises.mkdir(dir, { recursive: true })));
    const manifestPath = path.join(dirs.metaDir, 'manifest.json');
    const manifest = (await readJsonSafe(manifestPath, null)) || {
        schemaVersion: 1,
        activeSegment: 'active.jsonl',
        nextLocalSequence: 1,
        updatedAt: new Date().toISOString()
    };
    await writeJsonAtomic(manifestPath, manifest);
    const ackPath = path.join(dirs.ackDir, 'last-ack.json');
    const ack = (await readJsonSafe(ackPath, null)) || {
        lastAckSequence: 0,
        lastAckInteractionId: null,
        lastSyncAt: null,
        serverWatermark: null
    };
    await writeJsonAtomic(ackPath, ack);
    return { ...dirs, manifestPath, ackPath };
};

export const appendLocalMemoryEnvelope = async ({ workspaceId, workspaceDir, envelope }) => {
    const layout = await ensureLocalMemoryLayout({ workspaceId, workspaceDir });
    const manifest = await readJsonSafe(layout.manifestPath, null);
    const nextLocalSequence = Number(manifest?.nextLocalSequence || 1);
    const normalized = validateMemoryEnvelope({
        ...envelope,
        workspaceId,
        localSequence: nextLocalSequence,
        contentHash: String(envelope?.contentHash || '').trim() || hashPayloadContent(envelope?.payload),
        timestamp: envelope?.timestamp || new Date().toISOString()
    });
    const segmentName = String(manifest?.activeSegment || 'active.jsonl');
    const segmentPath = path.join(layout.journalDir, segmentName);
    await appendLine(segmentPath, JSON.stringify(normalized));
    await writeJsonAtomic(layout.manifestPath, {
        ...(manifest || {}),
        nextLocalSequence: nextLocalSequence + 1,
        updatedAt: new Date().toISOString()
    });
    return normalized;
};

export const readUnsyncedLocalMemoryEnvelopes = async ({
    workspaceId,
    workspaceDir,
    fromSequence = null,
    limit = 100
} = {}) => {
    const layout = await ensureLocalMemoryLayout({ workspaceId, workspaceDir });
    const ack = await readJsonSafe(layout.ackPath, { lastAckSequence: 0 });
    const floor = Number.isFinite(Number(fromSequence))
        ? Number(fromSequence)
        : Number(ack?.lastAckSequence || 0) + 1;
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    const entries = await fs.promises.readdir(layout.journalDir, { withFileTypes: true });
    const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.jsonl')).map((entry) => entry.name).sort();
    const out = [];
    for (const fileName of files) {
        if (out.length >= safeLimit) break;
        const fullPath = path.join(layout.journalDir, fileName);
        const raw = await fs.promises.readFile(fullPath, 'utf8').catch(() => '');
        const lines = String(raw || '').split(/\r?\n/).filter(Boolean);
        for (const line of lines) {
            if (out.length >= safeLimit) break;
            const parsed = parseJsonLineSafe(line);
            if (!parsed || typeof parsed !== 'object') continue;
            const seq = Number(parsed.localSequence || 0);
            if (!Number.isFinite(seq) || seq < floor) continue;
            out.push(parsed);
        }
    }
    return out;
};

export const updateLocalMemoryAck = async ({
    workspaceId,
    workspaceDir,
    lastAckSequence,
    lastAckInteractionId = null,
    serverWatermark = null
} = {}) => {
    const layout = await ensureLocalMemoryLayout({ workspaceId, workspaceDir });
    const current = await readJsonSafe(layout.ackPath, { lastAckSequence: 0 });
    const nextSequence = Math.max(Number(current?.lastAckSequence || 0), Number(lastAckSequence || 0));
    const next = {
        ...(current || {}),
        lastAckSequence: nextSequence,
        lastAckInteractionId: lastAckInteractionId || current?.lastAckInteractionId || null,
        lastSyncAt: new Date().toISOString(),
        serverWatermark: serverWatermark || current?.serverWatermark || null
    };
    await writeJsonAtomic(layout.ackPath, next);
    return next;
};

export const readLocalMemoryAck = async ({ workspaceId, workspaceDir } = {}) => {
    const layout = await ensureLocalMemoryLayout({ workspaceId, workspaceDir });
    return readJsonSafe(layout.ackPath, { lastAckSequence: 0, lastAckInteractionId: null, lastSyncAt: null, serverWatermark: null });
};

/**
 * Permanently delete all local memory data for a workspace.
 * Removes the hashed journal tree, vector index, QMD docs, caches, and sync state.
 * Returns a list of paths that were successfully removed.
 */
export const purgeLocalMemory = async ({ workspaceId, workspaceDir } = {}) => {
    const baseDir = resolveLocalMemoryBaseDir({ workspaceDir });
    const wsDir = resolveWorkspaceMemoryDir({ workspaceId, workspaceDir });
    const rmOpts = { recursive: true, force: true };

    const targets = [
        wsDir,
        path.join(baseDir, 'vector'),
        path.join(baseDir, 'qmd-docs'),
        path.join(baseDir, 'navigation-route-cache'),
        path.join(baseDir, 'extraction-script-cache'),
        path.join(baseDir, 'code-agent-memory'),
        path.join(baseDir, '.cache-sync-state.json'),
    ];

    const removed = [];
    for (const target of targets) {
        try {
            await fs.promises.rm(target, rmOpts);
            removed.push(target);
        } catch { /* path may not exist */ }
    }
    return removed;
};
