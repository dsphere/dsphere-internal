/**
 * QMD local embedding provider.
 *
 * Integrates the external `qmd` CLI tool (@tobilu/qmd) for on-device
 * semantic search over CLI memory envelopes. QMD uses GGUF models via
 * node-llama-cpp to generate embeddings and perform hybrid BM25+vector search
 * entirely on the local machine.
 *
 * Integration strategy:
 *   1. Memory envelopes → markdown files in a QMD collection directory
 *   2. `qmd embed` generates local embeddings
 *   3. `qmd vsearch --json` / `qmd query --json` for semantic retrieval
 */
import { execSync, spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { config } from '../config.js';

const QMD_COLLECTION_NAME = 'dsphere-memory';
const QMD_DOCS_DIR_NAME = 'qmd-docs';
const IS_WIN = process.platform === 'win32';

let _qmdAvailable = null;
let _collectionDir = '';
let _qmdEntryPoint = null;

const resolveQmdDocsDir = (workspaceDir) => {
    const root = String(workspaceDir || config.workspaceDir || '').trim();
    if (!root) return '';
    return path.join(root, '.dsphere', '.memory', QMD_DOCS_DIR_NAME);
};

/**
 * Resolve the QMD entry point.
 * On Windows the npm `.cmd`/`.ps1` shims are broken (they invoke `/bin/sh`),
 * so we locate the actual JS entry point and run it via `node` directly.
 * On Unix the `qmd` shim works fine.
 */
const resolveQmdCommand = () => {
    if (_qmdEntryPoint) return _qmdEntryPoint;

    if (IS_WIN) {
        const npmGlobalPrefix = process.env.APPDATA
            ? path.join(process.env.APPDATA, 'npm')
            : '';
        const candidates = [
            npmGlobalPrefix && path.join(npmGlobalPrefix, 'node_modules', '@tobilu', 'qmd', 'dist', 'cli', 'qmd.js'),
        ].filter(Boolean);

        for (const candidate of candidates) {
            try {
                if (fs.existsSync(candidate)) {
                    _qmdEntryPoint = { cmd: process.execPath, prefixArgs: [candidate], shell: false };
                    return _qmdEntryPoint;
                }
            } catch { /* continue */ }
        }
    }

    _qmdEntryPoint = { cmd: 'qmd', prefixArgs: [], shell: true };
    return _qmdEntryPoint;
};

/**
 * Check whether QMD is installed and reachable.
 * Result is cached after first probe.
 */
export const isQmdAvailable = () => {
    if (_qmdAvailable !== null) return _qmdAvailable;
    try {
        const { cmd, prefixArgs, shell } = resolveQmdCommand();
        // Use --help instead of 'status' to avoid bug in 'status' command
        // when collection context is null (qmd status throws TypeError)
        const fullArgs = [...prefixArgs, '--help'].join(' ');
        const command = shell ? `${cmd} ${fullArgs}` : `"${cmd}" ${fullArgs}`;
        execSync(command, { stdio: 'pipe', timeout: 30_000, shell: true });
        _qmdAvailable = true;
    } catch {
        _qmdAvailable = false;
    }
    return _qmdAvailable;
};

/**
 * Run a QMD command and collect stdout/stderr.
 */
const runQmd = (args, opts = {}) =>
    new Promise((resolve, reject) => {
        const timeout = opts.timeout || 120_000;
        let stdout = '';
        let stderr = '';
        let done = false;

        const { cmd, prefixArgs, shell } = resolveQmdCommand();
        const child = spawn(cmd, [...prefixArgs, ...args], {
            shell,
            windowsHide: true,
            timeout,
            ...opts,
        });

        child.stdout?.on('data', (d) => { stdout += d; });
        child.stderr?.on('data', (d) => { stderr += d; });

        const finish = (code) => {
            if (done) return;
            done = true;
            if (code !== 0) {
                const err = new Error(`qmd ${args[0]} exited with code ${code}`);
                err.stderr = stderr;
                err.stdout = stdout;
                return reject(err);
            }
            resolve({ stdout, stderr });
        };

        child.on('close', finish);
        child.on('error', (err) => {
            if (done) return;
            done = true;
            err.stderr = stderr;
            reject(err);
        });
    });

/**
 * Ensure the QMD collection directory exists and is registered.
 * Also adds context metadata to improve search quality.
 */
export const ensureQmdCollection = async ({ workspaceDir } = {}) => {
    const dir = resolveQmdDocsDir(workspaceDir);
    if (!dir) throw new Error('workspaceDir is required for QMD collection');

    await fs.promises.mkdir(dir, { recursive: true });
    _collectionDir = dir;

    try {
        const { stdout } = await runQmd(['collection', 'list']);
        if (stdout.includes(QMD_COLLECTION_NAME)) return dir;
    } catch { /* first run, no collections yet */ }

    await runQmd(['collection', 'add', dir, '--name', QMD_COLLECTION_NAME, '--mask', '**/*.md']);

    try {
        await runQmd(['context', 'add', `qmd://${QMD_COLLECTION_NAME}`,
            'DSphere CLI interaction memory: command executions, automation results, goals, and summaries']);
    } catch { /* context add may fail if already exists */ }

    return dir;
};

const SKIP_COMMANDS = new Set([
    'memory', 'memory-health', 'sync-cache', 'help', 'version',
    'login', 'logout', 'config', 'status',
]);

const str = (v) => String(v || '').trim();
const clip = (v, max = 3000) => { const s = str(v); return s.length > max ? s.slice(0, max) + '…' : s; };

/**
 * Write a single memory envelope as a rich markdown document for QMD indexing.
 * Filename: `{interactionId}.md`
 *
 * The content is designed for semantic search: it includes the user's goal,
 * command context, automation profile, event details, errors, and raw input
 * so that QMD can build meaningful embeddings.
 */
export const writeEnvelopeAsMarkdown = async (envelope, { workspaceDir } = {}) => {
    const dir = _collectionDir || resolveQmdDocsDir(workspaceDir);
    if (!dir) return null;
    await fs.promises.mkdir(dir, { recursive: true });

    const id = str(envelope.interactionId);
    if (!id) return null;

    const cmd = str(envelope.commandName);
    if (SKIP_COMMANDS.has(cmd)) return null;

    const payload = envelope.payload && typeof envelope.payload === 'object' ? envelope.payload : {};
    const summary = str(payload.summary || payload.message || envelope.summary);
    const goal = str(envelope.goalKey || payload.goal);
    const category = str(envelope.category);
    const status = str(envelope.status);
    const error = str(payload.error);
    const rawArgs = Array.isArray(payload.rawArgs) ? payload.rawArgs.join(' ') : str(payload.rawArgs);
    const rawInput = str(payload.rawInput || payload.userMessage || payload.input);
    const automationProfile = payload.automationProfile || null;
    const event = payload.event || null;
    const timestamp = str(envelope.timestamp);

    const title = goal || summary || cmd || id;
    const parts = [`# ${title}`];

    const meta = [];
    if (cmd) meta.push(`**Command:** \`${cmd}\``);
    if (category) meta.push(`**Category:** ${category}`);
    if (status) meta.push(`**Status:** ${status}`);
    if (timestamp) meta.push(`**Time:** ${timestamp}`);
    if (meta.length) parts.push(meta.join(' | '));

    if (rawInput) {
        parts.push(`\n## User Input\n\n${clip(rawInput)}`);
    } else if (rawArgs && rawArgs !== cmd) {
        parts.push(`\n## Command Arguments\n\n\`${clip(rawArgs, 500)}\``);
    }

    if (goal && goal !== title) {
        parts.push(`\n## Goal\n\n${clip(goal)}`);
    }

    if (summary && summary !== title && summary !== goal) {
        parts.push(`\n## Summary\n\n${clip(summary)}`);
    }

    if (automationProfile) {
        const ap = automationProfile;
        const profileParts = [
            ap.profileId && `Profile: ${ap.profileId}`,
            ap.route && `Route: ${ap.route}`,
            ap.appScope && `App: ${ap.appScope}`,
            ap.interactionMode && `Mode: ${ap.interactionMode}`,
        ].filter(Boolean);
        if (profileParts.length) {
            parts.push(`\n## Automation Profile\n\n${profileParts.join(' | ')}`);
        }
    }

    if (event) {
        const eventSummary = str(event.summary || event.description || event.action);
        const eventUrl = str(event.url || event.pageUrl);
        const eventType = str(event.type || event.eventType);
        const eventParts = [];
        if (eventType) eventParts.push(`**Type:** ${eventType}`);
        if (eventUrl) eventParts.push(`**URL:** ${eventUrl}`);
        if (eventSummary) eventParts.push(clip(eventSummary));
        if (event.steps && Array.isArray(event.steps)) {
            const stepTexts = event.steps.slice(0, 20).map((s, i) =>
                `${i + 1}. ${str(s.action || s.description || s.summary || JSON.stringify(s)).slice(0, 300)}`
            );
            eventParts.push(stepTexts.join('\n'));
        }
        if (eventParts.length) {
            parts.push(`\n## Event Details\n\n${eventParts.join('\n')}`);
        }
    }

    if (error) {
        parts.push(`\n## Error\n\n${clip(error, 1000)}`);
    }

    const content = parts.join('\n');
    if (content.length < 20) return null;

    const filePath = path.join(dir, `${id}.md`);
    await fs.promises.writeFile(filePath, content, 'utf8');
    return filePath;
};

/**
 * Run `qmd update` to re-index all collections.
 * This picks up new/changed markdown files into SQLite + FTS5.
 * Must be called before `qmd embed` to make new files visible.
 */
export const runQmdUpdate = async () => {
    return runQmd(['update'], { timeout: 300_000 });
};

/**
 * Run `qmd embed` to generate local vector embeddings for indexed documents.
 * Pass `-f` to force re-embed when needed.
 * Note: call `runQmdUpdate()` first to ensure new files are in the index.
 */
export const runQmdEmbed = async ({ force = false } = {}) => {
    const args = ['embed'];
    if (force) args.push('-f');
    return runQmd(args, { timeout: 600_000 });
};

/**
 * Semantic search via `qmd vsearch --json`.
 * Returns results shaped like vectorMemoryStore's searchMemoryVectors output.
 */
export const searchQmd = async ({ query, limit = 10, mode = 'vsearch' } = {}) => {
    const q = String(query || '').trim();
    if (!q) return [];

    const cmd = mode === 'query' ? 'query' : 'vsearch';
    const args = [cmd, q, '--json', '-n', String(limit), '-c', QMD_COLLECTION_NAME];

    let result;
    try {
        result = await runQmd(args, { timeout: 60_000 });
    } catch (err) {
        console.error(`[qmdProvider] search failed: ${err?.message || err}`);
        if (err.stderr) console.error(`[qmdProvider] stderr: ${String(err.stderr).trim().slice(0, 500)}`);
        return [];
    }

    let parsed;
    try {
        parsed = JSON.parse(result.stdout);
    } catch {
        console.error('[qmdProvider] Failed to parse QMD search output');
        if (result.stdout) console.error(`[qmdProvider] raw stdout: ${result.stdout.slice(0, 500)}`);
        return [];
    }

    const items = Array.isArray(parsed) ? parsed : (parsed?.results || []);
    return items.map((item) => {
        const docPath = String(item.path || item.file || '').trim();
        const interactionId = path.basename(docPath, '.md');
        return {
            interactionId,
            workspaceId: '',
            commandName: '',
            category: '',
            summary: String(item.title || item.snippet || '').slice(0, 2000),
            goalKey: '',
            timestamp: 0,
            _distance: item.score != null ? Math.max(0, 1 - item.score) : 1,
        };
    });
};

/**
 * Bulk sync: export all journal envelopes to markdown, register collection, embed.
 *
 * @param {{ workspaceDir: string, envelopes: Array<object>, onProgress?: (msg: string) => void, force?: boolean }} opts
 * @returns {{ written: number, embedded: boolean }}
 */
export const bulkSyncToQmd = async ({ workspaceDir, envelopes, onProgress, force = false }) => {
    const dir = await ensureQmdCollection({ workspaceDir });
    if (onProgress) onProgress(`Collection dir: ${dir}`);

    let written = 0;
    for (const env of envelopes) {
        const fp = await writeEnvelopeAsMarkdown(env, { workspaceDir });
        if (fp) written++;
    }
    if (onProgress) onProgress(`Wrote ${written} markdown files`);

    let embedded = false;
    if (written > 0) {
        if (onProgress) onProgress('Running qmd update (indexing new files into FTS)...');
        try {
            await runQmdUpdate();
            if (onProgress) onProgress('Index update complete');
        } catch (err) {
            if (onProgress) onProgress(`Index update failed: ${err?.message || err}`);
            if (err.stderr) {
                if (onProgress) onProgress(`stderr: ${String(err.stderr).trim().slice(0, 500)}`);
            }
        }

        if (onProgress) onProgress('Running qmd embed (this may take a while on first run as models are downloaded)...');
        try {
            await runQmdEmbed({ force });
            embedded = true;
            if (onProgress) onProgress('Embedding complete');
        } catch (err) {
            if (onProgress) onProgress(`Embedding failed: ${err?.message || err}`);
            if (err.stderr) {
                if (onProgress) onProgress(`stderr: ${String(err.stderr).trim().slice(0, 500)}`);
            }
        }
    }

    return { written, embedded };
};

export const getQmdDocsDir = () => _collectionDir || '';

/**
 * Unregister the QMD collection. Best-effort — swallows errors if the
 * collection doesn't exist or QMD is not installed.
 */
export const removeQmdCollection = async () => {
    try {
        await runQmd(['collection', 'remove', QMD_COLLECTION_NAME]);
    } catch { /* collection may not exist */ }
    _collectionDir = '';
};
