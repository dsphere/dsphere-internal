import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { compileDom } from '../agent/dom-compiler/pipeline.js';
import { config, getCliMemoryWorkspaceId } from '../config.js';
import { readSession } from '../sessionStore.js';
import { appendLocalMemoryEnvelope, readLocalMemoryAck } from './localMemoryStore.js';
import { syncLocalMemoryAllPending } from './memorySyncClient.js';
import { MEMORY_CATEGORY, CALLER_TYPE, SOURCE_CHANNEL } from './memorySchema.js';
import {
    AUTOMATION_BASE_DIR,
    resolveAutomationTaskDir,
    safeAutomationTaskSessionSegment
} from '../automation/taskWorkspacePaths.js';

const MANIFEST_NAME = 'manifest.json';
const MAX_PAYLOAD_CLIP = 4000;
const MAX_PROGRESS_EVENTS_IN_MANIFEST = 500;
const MAX_PLANNER_ROWS_IN_MANIFEST = 120;

const clipJson = (value, max = MAX_PAYLOAD_CLIP) => {
    try {
        const s = typeof value === 'string' ? value : JSON.stringify(value);
        if (s.length <= max) return s;
        return `${s.slice(0, max)}…[truncated ${s.length - max} chars]`;
    } catch {
        return '[unserializable]';
    }
};

export const normalizeBridgeOutcome = (task = {}) => {
    const status = String(task?.status || '').trim().toLowerCase();
    const err = task?.error && typeof task.error === 'object' ? task.error : {};
    const errMsg = String(err?.message || '').toLowerCase();
    if (status === 'completed') return { outcome: 'succeeded', bridgeStatus: 'completed' };
    if (status === 'expired') return { outcome: 'failed', bridgeStatus: 'expired' };
    if (/cancel/.test(errMsg) || /user_cancelled/.test(errMsg) || status === 'cancelled' || status === 'canceled') {
        return { outcome: 'canceled', bridgeStatus: status || 'failed' };
    }
    return { outcome: 'failed', bridgeStatus: status || 'unknown' };
};

const compactProgressEvents = (events) => {
    if (!Array.isArray(events)) return [];
    const cap = Number.isFinite(MAX_PROGRESS_EVENTS_IN_MANIFEST) ? MAX_PROGRESS_EVENTS_IN_MANIFEST : 500;
    const slice = events.length > cap ? events.slice(-cap) : events;
    return slice.map((e) => ({
        seq: e?.seq,
        type: String(e?.type || '').trim(),
        step: e?.step,
        message: String(e?.message || '').trim().slice(0, 500),
        at: String(e?.at || '').trim(),
        payload: e?.payload != null ? clipJson(e.payload, 2400) : null
    }));
};

const compactPlannerConversation = (rows) => {
    if (!Array.isArray(rows)) return [];
    const cap = MAX_PLANNER_ROWS_IN_MANIFEST;
    const slice = rows.length > cap ? rows.slice(-cap) : rows;
    return slice.map((row) => {
        const response = row?.response && typeof row.response === 'object' ? row.response : {};
        const request = row?.request && typeof row.request === 'object' ? row.request : {};
        return {
            step: row?.step,
            nextAction: String(response?.nextAction?.type || '').trim(),
            done: Boolean(response?.done),
            reason: String(response?.reason || '').trim().slice(0, 2000),
            aiResponse: clipJson(String(response?.aiResponse || '').trim(), 3500),
            pageUrl: String(request?.pageUrl || '').trim(),
            route: String(request?.route || '').trim()
        };
    });
};

const buildExecutionGraph = (events) => {
    const rows = Array.isArray(events) ? events : [];
    const byStep = new Map();
    for (const e of rows) {
        const step = Number.isFinite(Number(e?.step)) ? Number(e.step) : null;
        if (step == null) continue;
        const key = String(step);
        const bucket = byStep.get(key) || {
            step,
            eventCount: 0,
            firstAt: null,
            lastAt: null,
            eventTypes: new Set()
        };
        const at = String(e?.at || '').trim() || null;
        bucket.eventCount += 1;
        if (!bucket.firstAt && at) bucket.firstAt = at;
        if (at) bucket.lastAt = at;
        bucket.eventTypes.add(String(e?.type || '').trim() || 'progress');
        byStep.set(key, bucket);
    }
    const nodes = [...byStep.values()]
        .sort((a, b) => a.step - b.step)
        .map((item) => ({
            step: item.step,
            eventCount: item.eventCount,
            firstAt: item.firstAt,
            lastAt: item.lastAt,
            eventTypes: [...item.eventTypes]
        }));
    const edges = [];
    for (let i = 1; i < nodes.length; i += 1) {
        edges.push({ fromStep: nodes[i - 1].step, toStep: nodes[i].step });
    }
    return { nodes, edges };
};

const copyFileIfPresent = (src, dest) => {
    const from = String(src || '').trim();
    if (!from || !fs.existsSync(from)) return null;
    const stat = fs.statSync(from);
    if (!stat.isFile()) return null;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(from, dest);
    return dest;
};

const decodeArtifactBase64ToBuffer = (b64) => {
    const raw = String(b64 || '').trim();
    if (!raw) return null;
    try {
        const buf = Buffer.from(raw, 'base64');
        return buf.length > 0 ? buf : null;
    } catch {
        return null;
    }
};

const safeArtifactFileBaseName = (name, fallback) => {
    const fb = String(fallback || 'export.csv').trim() || 'export.csv';
    const raw = String(name || '').trim();
    if (!raw) return path.basename(fb);
    const norm = raw.replace(/\\/g, '/');
    if (norm.includes('..')) return path.basename(fb);
    const base = path.basename(norm);
    if (!base || base === '.' || base === '..') return path.basename(fb);
    return base;
};

const isTabularArtifactKind = (kind) => {
    const k = String(kind || '').trim().toLowerCase();
    return k === 'csv' || k === 'tsv';
};

/**
 * Decode `task.result.output.artifacts[*].contentBase64` into the task archive folder.
 * Ensures CSV/TSV exists under automation/<id>/artifacts even when the CLI output
 * path is wrong, on another drive, or copy-from-output fails.
 */
const writeBridgeOutputArtifactsIntoArchive = ({
    task,
    artifactsDir,
    wsDir,
    outputPathHint = ''
}) => {
    const artifacts = Array.isArray(task?.result?.output?.artifacts) ? task.result.output.artifacts : [];
    if (artifacts.length <= 0) return { artifactRelative: null, wroteTabular: false };

    const hintBase = String(outputPathHint || '').trim()
        ? path.basename(String(outputPathHint).trim())
        : '';
    const usedLower = new Set();
    let artifactRelative = null;
    let wroteTabular = false;

    for (let i = 0; i < artifacts.length; i += 1) {
        const a = artifacts[i];
        const buf = decodeArtifactBase64ToBuffer(a?.contentBase64);
        if (!buf) continue;

        const kind = String(a?.kind || '').trim().toLowerCase();
        const fallbackStem = `bridge-output-${i + 1}`;
        let defaultFallback = `${fallbackStem}.csv`;
        if (kind === 'tsv') defaultFallback = `${fallbackStem}.tsv`;
        else if (kind === 'png') defaultFallback = `${fallbackStem}.png`;
        else if (kind === 'json') defaultFallback = `${fallbackStem}.json`;

        const preferredFallback = hintBase && i === 0 ? hintBase : defaultFallback;
        let base = safeArtifactFileBaseName(a?.fileName, preferredFallback);

        if (!path.extname(base)) {
            if (kind === 'tsv') base += '.tsv';
            else if (kind === 'png') base += '.png';
            else if (kind === 'json') base += '.json';
            else base += '.csv';
        }

        let destBase = base;
        let n = 1;
        while (usedLower.has(destBase.toLowerCase())) {
            const ext = path.extname(base) || '.csv';
            const stem = base.endsWith(ext) ? base.slice(0, -ext.length) : base;
            destBase = `${stem}-${n}${ext}`;
            n += 1;
        }
        usedLower.add(destBase.toLowerCase());

        const dest = path.join(artifactsDir, destBase);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);

        if (isTabularArtifactKind(kind) || /\.(csv|tsv)$/i.test(destBase)) {
            wroteTabular = true;
            if (!artifactRelative) {
                artifactRelative = path.relative(wsDir, dest).replace(/\\/g, '/');
            }
        }
    }

    return { artifactRelative, wroteTabular };
};

/**
 * Persist last cleaned planner DOM from `result.planner.cleanedPlannerDom` into automation-task artifacts.
 */
const writePlannerDomArchiveArtifacts = async ({ wsDir, artifactsDir, cleaned }) => {
    if (!cleaned || typeof cleaned !== 'object') return null;
    const joinSegments = (segs) => {
        if (!Array.isArray(segs)) return '';
        return segs.filter((s) => typeof s === 'string' && s.length > 0).join('\n\n');
    };
    const html = typeof cleaned.domHtml === 'string' && cleaned.domHtml.length > 0
        ? cleaned.domHtml
        : joinSegments(cleaned.domHtmlSegments);
    const rawHtml = typeof cleaned.domRawHtml === 'string' ? cleaned.domRawHtml : '';
    let structRaw = typeof cleaned.domLlmStructuredText === 'string' ? cleaned.domLlmStructuredText.trim() : '';
    let markdownRaw = typeof cleaned.domLlmMarkdownText === 'string' ? cleaned.domLlmMarkdownText.trim() : '';
    const structuredFromPayload = Boolean(structRaw);
    if (html && !structRaw) {
        try {
            const prof = String(cleaned.domSnapshotMeta?.plannerDomCleanProfile || 'balanced').trim().toLowerCase();
            const profile = ['minimal', 'balanced', 'aggressive'].includes(prof) ? prof : 'balanced';
            const compiled = await compileDom(html, { profile });
            const d = JSON.stringify(compiled.json, null, 2);
            if (d) structRaw = d;
            if (!markdownRaw && compiled.markdown) markdownRaw = compiled.markdown;
        } catch {
            // keep structRaw empty; HTML artifact still useful
        }
    }
    if (!markdownRaw && structRaw) {
        markdownRaw = structRaw;
    }
    if (!rawHtml && !html && !structRaw && !markdownRaw) return null;

    const summary = {
        plannerStep: Number.isFinite(Number(cleaned.step)) ? Number(cleaned.step) : null,
        capturedAt: String(cleaned.capturedAt || '').trim() || null,
        pageUrl: String(cleaned.pageUrl || '').trim() || null,
        pageTitle: String(cleaned.pageTitle || '').trim() || null,
        plannerDomSupply: String(cleaned.plannerDomSupply || '').trim() || null,
        /** When the extension did not send `domLlmStructuredText`, archive may still emit `planner-dom-structured.txt` by deriving from saved HTML (Cheerio, same rules as in-extension cleaner). */
        structuredTextDerived: Boolean(!structuredFromPayload && structRaw),
        domSnapshotMeta: cleaned.domSnapshotMeta != null
            ? clipJson(cleaned.domSnapshotMeta, 8000)
            : null
    };

    const out = {
        ...summary,
        html: null,
        rawHtml: null,
        markdownText: null,
        structuredText: null
    };

    if (rawHtml) {
        const dest = path.join(artifactsDir, 'planner-dom-raw.html');
        await fs.promises.writeFile(dest, rawHtml, 'utf8');
        const rel = path.relative(wsDir, dest).replace(/\\/g, '/');
        let bytes = null;
        try { bytes = fs.statSync(dest).size; } catch { bytes = null; }
        out.rawHtml = { relativePath: rel, bytes };
    }

    if (html) {
        const dest = path.join(artifactsDir, 'planner-dom-cleaned.html');
        await fs.promises.writeFile(dest, html, 'utf8');
        const rel = path.relative(wsDir, dest).replace(/\\/g, '/');
        let bytes = null;
        try {
            bytes = fs.statSync(dest).size;
        } catch {
            bytes = null;
        }
        out.html = { relativePath: rel, bytes };
    }

    if (structRaw) {
        const dest = path.join(artifactsDir, 'planner-dom-structured.txt');
        await fs.promises.writeFile(dest, structRaw, 'utf8');
        const rel = path.relative(wsDir, dest).replace(/\\/g, '/');
        let bytes = null;
        try {
            bytes = fs.statSync(dest).size;
        } catch {
            bytes = null;
        }
        out.structuredText = { relativePath: rel, bytes };
    }
    if (markdownRaw) {
        const dest = path.join(artifactsDir, 'planner-dom-llm.md');
        await fs.promises.writeFile(dest, markdownRaw, 'utf8');
        const rel = path.relative(wsDir, dest).replace(/\\/g, '/');
        let bytes = null;
        try { bytes = fs.statSync(dest).size; } catch { bytes = null; }
        out.markdownText = { relativePath: rel, bytes };
    }
    if (Array.isArray(cleaned.domHtmlSegments) && cleaned.domHtmlSegments.length > 0) {
        const dest = path.join(artifactsDir, 'planner-dom-segments.json');
        await fs.promises.writeFile(dest, `${JSON.stringify(cleaned.domHtmlSegments, null, 2)}\n`, 'utf8');
    }

    return out;
};

/**
 * Persist model `extractor_script` bodies from `result.planner.terminalAgentExtractorScripts` (extension Terminal Agent).
 */
const writeTerminalAgentExtractorArtifacts = async ({ wsDir, artifactsDir, scripts }) => {
    if (!Array.isArray(scripts) || scripts.length <= 0) return null;
    const files = [];
    let ord = 0;
    for (const entry of scripts) {
        const script = String(entry?.script || '').trim();
        if (!script) continue;
        ord += 1;
        const stepRaw = entry?.step;
        const stepNum = Number.isFinite(Number(stepRaw)) ? Math.max(0, Math.floor(Number(stepRaw))) : ord;
        const safeStep = String(stepNum).replace(/[^\d]/g, '') || String(ord);
        const outcome = String(entry?.outcome || '').trim().replace(/[^a-z0-9._-]/gi, '_').slice(0, 48) || 'unknown';
        const dest = path.join(artifactsDir, `terminal-agent-extractor-step-${safeStep}-${ord}-${outcome}.js`);
        const header = [
            '/**',
            ' * DSphere Terminal Agent — model extractor_script (function body for in-tab execution).',
            ` * step: ${stepNum}`,
            ` * outcome: ${String(entry?.outcome || '')}`,
            ` * capturedAt: ${String(entry?.capturedAt || '')}`,
            entry?.errorMessage ? ` * error: ${String(entry.errorMessage).slice(0, 500)}` : '',
            ' */',
            ''
        ].filter(Boolean).join('\n');
        await fs.promises.writeFile(dest, `${header}\n${script}\n`, 'utf8');
        let bytes = null;
        try {
            bytes = fs.statSync(dest).size;
        } catch {
            bytes = null;
        }
        files.push({
            relativePath: path.relative(wsDir, dest).replace(/\\/g, '/'),
            step: stepNum,
            ordinal: ord,
            outcome: String(entry?.outcome || '').trim() || null,
            capturedAt: String(entry?.capturedAt || '').trim() || null,
            errorMessage: entry?.errorMessage
                ? String(entry.errorMessage).slice(0, 500)
                : null,
            columnCount: Number.isFinite(Number(entry?.columnCount)) ? Number(entry.columnCount) : null,
            rowCount: Number.isFinite(Number(entry?.rowCount)) ? Number(entry.rowCount) : null,
            bytes
        });
    }
    return files.length > 0 ? { files } : null;
};

const resolveWorkspaceScopedSourcePath = (wsDir, rawPath) => {
    const v = String(rawPath || '').trim();
    if (!v) return null;
    const wsRoot = path.resolve(String(wsDir || '').trim() || process.cwd());
    const abs = path.isAbsolute(v) ? path.resolve(v) : path.resolve(wsRoot, v);
    const wsPrefix = wsRoot.endsWith(path.sep) ? wsRoot : `${wsRoot}${path.sep}`;
    if (abs !== wsRoot && !abs.startsWith(wsPrefix)) return null;
    if (!fs.existsSync(abs)) return null;
    const st = fs.statSync(abs);
    if (!st.isFile()) return null;
    return abs;
};

const writeCliExtractorIntermediateArtifacts = ({ wsDir, artifactsDir, metadata }) => {
    const md = metadata && typeof metadata === 'object' ? metadata : null;
    if (!md) return null;
    const relay = md.cliExtractorRelay && typeof md.cliExtractorRelay === 'object' ? md.cliExtractorRelay : {};
    const specs = [
        { key: 'cliExtractorDomHtmlFile', pathValue: md.cliExtractorDomHtmlFile, archiveName: 'cli-extractor-planner-dom-cleaned.html' },
        { key: 'cliExtractorDomMetaFile', pathValue: md.cliExtractorDomMetaFile, archiveName: 'cli-extractor-planner-dom-clean-meta.json' },
        { key: 'promptFilePath', pathValue: relay.promptFilePath, archiveName: 'cli-extractor-relay-prompt.txt' },
        { key: 'commandPromptFilePath', pathValue: relay.commandPromptFilePath, archiveName: 'cli-extractor-relay-command-prompt.txt' },
        { key: 'agentPromptFilePath', pathValue: relay.agentPromptFilePath, archiveName: 'cli-extractor-relay-agent-prompt.txt' },
        { key: 'invocationFilePath', pathValue: relay.invocationFilePath, archiveName: 'cli-extractor-relay-agent-invocation.json' },
        { key: 'seedScriptFile', pathValue: relay.seedScriptFile, archiveName: 'cli-extractor-script-seed.js' },
        { key: 'relayScriptFile', pathValue: relay.relayScriptFile, archiveName: 'cli-extractor-script-relay.js' },
        { key: 'appliedScriptFile', pathValue: relay.appliedScriptFile, archiveName: 'cli-extractor-script-applied.js' }
    ];
    const files = [];
    for (const spec of specs) {
        const srcAbs = resolveWorkspaceScopedSourcePath(wsDir, spec.pathValue);
        if (!srcAbs) continue;
        const dest = path.join(artifactsDir, spec.archiveName);
        const copied = copyFileIfPresent(srcAbs, dest);
        if (!copied) continue;
        let bytes = null;
        try {
            bytes = fs.statSync(copied).size;
        } catch {
            bytes = null;
        }
        files.push({
            key: spec.key,
            relativePath: path.relative(wsDir, copied).replace(/\\/g, '/'),
            bytes
        });
    }
    return files.length > 0 ? { files } : null;
};

const writeJsonAtomic = async (targetPath, payload) => {
    const dir = path.dirname(targetPath);
    await fs.promises.mkdir(dir, { recursive: true });
    const temp = `${targetPath}.tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    await fs.promises.writeFile(temp, JSON.stringify(payload, null, 2), 'utf8');
    await fs.promises.rename(temp, targetPath);
};

/**
 * Persist a full browser-extension task under runner-workspace/automation/<taskSessionId>/.
 */
export const writeBrowserExtensionTaskArchive = async ({
    task,
    goalText = '',
    memoryGoalKey = '',
    outputPath = '',
    automationSessionId = '',
    orchestrationSessionId = '',
    workspaceDir
} = {}) => {
    const wsDir = String(workspaceDir || config.workspaceDir || process.cwd() || '').trim();
    const taskSessionId = String(task?.taskSessionId || '').trim();
    if (!taskSessionId) {
        throw new Error('writeBrowserExtensionTaskArchive requires task.taskSessionId');
    }
    const { absPath: taskDir, taskSegment: dirName } = resolveAutomationTaskDir({
        workspaceDir: wsDir,
        taskSessionId
    });
    const artifactsDir = path.join(taskDir, 'artifacts');
    await fs.promises.mkdir(artifactsDir, { recursive: true });

    const bridgeArchiveResult = writeBridgeOutputArtifactsIntoArchive({
        task,
        artifactsDir,
        wsDir,
        outputPathHint: outputPath
    });
    let artifactRelative = bridgeArchiveResult.artifactRelative;

    const out = String(outputPath || '').trim();
    if (!artifactRelative && out && fs.existsSync(out)) {
        const base = path.basename(out);
        const dest = path.join(artifactsDir, base);
        const copied = copyFileIfPresent(out, dest);
        if (copied) {
            artifactRelative = path.relative(wsDir, copied).replace(/\\/g, '/');
        }
    }

    const plannerDomArchive = await writePlannerDomArchiveArtifacts({
        wsDir,
        artifactsDir,
        cleaned: task?.result?.planner?.cleanedPlannerDom
    });

    const terminalAgentScriptsArchive = await writeTerminalAgentExtractorArtifacts({
        wsDir,
        artifactsDir,
        scripts: task?.result?.planner?.terminalAgentExtractorScripts
    });
    const cliExtractorIntermediateArchive = writeCliExtractorIntermediateArtifacts({
        wsDir,
        artifactsDir,
        metadata: task?.result?.output?.metadata
    });

    const { outcome, bridgeStatus } = normalizeBridgeOutcome(task);
    const events = Array.isArray(task?.progressEvents) ? task.progressEvents : [];
    const plannerRows = Array.isArray(task?.result?.planner?.conversation) ? task.result.planner.conversation : [];

    const manifest = {
        schemaVersion: 1,
        kind: 'browser_extension',
        archiveDir: dirName,
        taskSessionId,
        correlationId: String(task?.correlationId || '').trim() || null,
        automationSessionId: String(automationSessionId || '').trim() || null,
        orchestrationSessionId: String(orchestrationSessionId || '').trim() || null,
        goal: String(goalText || memoryGoalKey || '').trim(),
        memoryGoalKey: String(memoryGoalKey || goalText || '').trim() || null,
        bridgeStatus,
        outcome,
        taskType: String(task?.taskType || '').trim() || null,
        tabUrl: String(task?.tabUrl || '').trim() || null,
        updatedAt: String(task?.updatedAt || '').trim() || null,
        createdAt: String(task?.createdAt || '').trim() || null,
        error: task?.error && typeof task.error === 'object'
            ? { message: String(task.error.message || '').slice(0, 4000), code: String(task.error.code || '').trim() || null }
            : null,
        steps: {
            progressEventCount: events.length,
            progressEventsTruncated: events.length > MAX_PROGRESS_EVENTS_IN_MANIFEST,
            progressEvents: compactProgressEvents(events),
            plannerConversationTruncated: plannerRows.length > MAX_PLANNER_ROWS_IN_MANIFEST,
            plannerConversation: compactPlannerConversation(plannerRows),
            executionGraph: buildExecutionGraph(events)
        },
        artifact: artifactRelative
            ? { relativePath: artifactRelative, bytes: (() => {
                try {
                    return fs.statSync(path.join(wsDir, artifactRelative)).size;
                } catch {
                    return null;
                }
            })() }
            : null,
        plannerDomArchive: plannerDomArchive || null,
        terminalAgentScriptsArchive: terminalAgentScriptsArchive || null,
        cliExtractorIntermediateArchive: cliExtractorIntermediateArchive || null,
        resultPreview: {
            planner: task?.result?.planner && typeof task.result.planner === 'object'
                ? {
                    conversationRowCount: Array.isArray(task.result.planner.conversation) ? task.result.planner.conversation.length : 0,
                    aiWorker: task.result.planner.aiWorker || null,
                    cleanedDomArtifacts: Boolean(plannerDomArchive),
                    terminalAgentScriptFiles: Array.isArray(terminalAgentScriptsArchive?.files)
                        ? terminalAgentScriptsArchive.files.length
                        : 0
                }
                : null,
            output: task?.result?.output && typeof task.result.output === 'object'
                ? {
                    format: task.result.output.format,
                    metadata: task.result.output.metadata || null,
                    hasArtifacts: Array.isArray(task.result.output.artifacts) && task.result.output.artifacts.length > 0
                }
                : null
        },
        archivedAt: new Date().toISOString(),
        upload: {
            state: 'pending',
            automationEnvelopeLocalSeq: null,
            lastError: null,
            lastAttemptAt: null,
            syncedAt: null
        }
    };

    const manifestPath = path.join(taskDir, MANIFEST_NAME);
    await writeJsonAtomic(manifestPath, manifest);

    return {
        taskDir,
        manifestPath,
        manifest,
        relativeTaskDir: path.relative(wsDir, taskDir).replace(/\\/g, '/')
    };
};

const readManifest = async (manifestPath) => {
    const raw = await fs.promises.readFile(manifestPath, 'utf8');
    return JSON.parse(raw);
};

const patchManifestUpload = async (manifestPath, patch) => {
    const current = await readManifest(manifestPath);
    const upload = { ...(current.upload || {}), ...patch };
    await writeJsonAtomic(manifestPath, { ...current, upload });
};

const buildMemoryEnvelopeFromManifest = (manifest) => {
    const session = readSession();
    const uid = session?.userId != null ? String(session.userId).trim() : '';
    const workspaceId = getCliMemoryWorkspaceId();
    const status = manifest.outcome === 'succeeded' ? 'succeeded'
        : (manifest.outcome === 'canceled' ? 'canceled' : 'failed');
    const summaryParts = [
        `browser-extension ${manifest.outcome}`,
        manifest.taskSessionId ? `session=${manifest.taskSessionId}` : '',
        manifest.artifact?.relativePath ? `artifact=${manifest.artifact.relativePath}` : ''
    ].filter(Boolean);
    return {
        interactionId: crypto.randomUUID(),
        workspaceId,
        userId: uid || undefined,
        commandName: 'browser-extension',
        callerType: CALLER_TYPE.HUMAN_CLI,
        sourceChannel: SOURCE_CHANNEL.TERMINAL,
        category: MEMORY_CATEGORY.AUTOMATION_EXECUTION,
        status,
        sessionId: manifest.automationSessionId || null,
        goalKey: manifest.memoryGoalKey || manifest.goal || null,
        payload: {
            summary: summaryParts.join(' · '),
            browserExtensionTaskArchive: {
                schemaVersion: manifest.schemaVersion,
                kind: manifest.kind,
                taskSessionId: manifest.taskSessionId,
                correlationId: manifest.correlationId,
                outcome: manifest.outcome,
                bridgeStatus: manifest.bridgeStatus,
                goal: manifest.goal,
                archivedAt: manifest.archivedAt,
                artifact: manifest.artifact,
                plannerDomArchive: manifest.plannerDomArchive || null,
                terminalAgentScriptsArchive: manifest.terminalAgentScriptsArchive || null,
                cliExtractorIntermediateArchive: manifest.cliExtractorIntermediateArchive || null,
                taskDirRelative: path.posix.join(AUTOMATION_BASE_DIR, String(manifest.archiveDir || safeAutomationTaskSessionSegment(manifest.taskSessionId))),
                steps: manifest.steps,
                errorPreview: manifest.error,
                resultPreview: manifest.resultPreview
            }
        }
    };
};

/**
 * Append one consolidated automation_execution envelope (if needed) and sync CLI memory to Technical Center.
 */
export const syncArchivedBrowserExtensionTask = async ({
    manifestPath,
    workspaceDir,
    silent = false
} = {}) => {
    const mp = String(manifestPath || '').trim();
    if (!mp) return { ok: false, error: 'missing manifestPath' };
    const wsDir = String(workspaceDir || config.workspaceDir || '').trim();
    const workspaceId = getCliMemoryWorkspaceId();
    if (!workspaceId) {
        await patchManifestUpload(mp, {
            state: 'pending',
            lastError: 'CLI memory workspaceId is unset',
            lastAttemptAt: new Date().toISOString()
        });
        return { ok: false, error: 'workspaceId unset' };
    }

    let manifest = await readManifest(mp);
    if (String(manifest.upload?.state || '').trim() === 'synced') {
        return { ok: true, skipped: true };
    }

    const ackBefore = await readLocalMemoryAck({ workspaceId, workspaceDir: wsDir });
    let seq = Number(manifest.upload?.automationEnvelopeLocalSeq || 0) || null;

    if (!seq) {
        const envelope = buildMemoryEnvelopeFromManifest(manifest);
        const written = await appendLocalMemoryEnvelope({
            workspaceId,
            workspaceDir: wsDir,
            envelope
        });
        seq = Number(written.localSequence);
        await patchManifestUpload(mp, {
            automationEnvelopeLocalSeq: seq,
            state: 'uploading',
            lastAttemptAt: new Date().toISOString(),
            lastError: null
        });
        manifest = await readManifest(mp);
    }

    try {
        await syncLocalMemoryAllPending({
            workspaceId,
            workspaceDir: wsDir,
            maxBatchSize: 120
        });
    } catch (err) {
        const msg = String(err?.message || err);
        await patchManifestUpload(mp, {
            state: 'pending',
            lastError: msg,
            lastAttemptAt: new Date().toISOString()
        });
        if (!silent) throw err;
        return { ok: false, error: msg };
    }

    const ackAfter = await readLocalMemoryAck({ workspaceId, workspaceDir: wsDir });
    if (Number(ackAfter.lastAckSequence) >= Number(seq)) {
        await patchManifestUpload(mp, {
            state: 'synced',
            syncedAt: new Date().toISOString(),
            lastError: null
        });
        return { ok: true, lastAckSequence: ackAfter.lastAckSequence };
    }

    await patchManifestUpload(mp, {
        state: 'pending',
        lastError: 'memory sync completed but envelope sequence not acked yet',
        lastAttemptAt: new Date().toISOString()
    });
    return { ok: false, error: 'envelope not acked' };
};

const collectManifestPaths = async (rootDir) => {
    const base = path.join(String(rootDir || '').trim(), AUTOMATION_BASE_DIR);
    if (!fs.existsSync(base)) return [];
    const entries = await fs.promises.readdir(base, { withFileTypes: true });
    const out = [];
    for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const mp = path.join(base, ent.name, MANIFEST_NAME);
        if (fs.existsSync(mp)) out.push(mp);
    }
    return out.sort();
};

/**
 * Scan automation/<taskSessionId> directories for manifests not fully synced; retry upload.
 */
export const syncPendingAutomationTaskArchives = async ({
    workspaceDir,
    limit = 30,
    silent = true
} = {}) => {
    const wsDir = String(workspaceDir || config.workspaceDir || '').trim();
    const paths = await collectManifestPaths(wsDir);
    const results = [];
    let n = 0;
    for (const mp of paths) {
        if (n >= limit) break;
        let manifest;
        try {
            manifest = await readManifest(mp);
        } catch {
            continue;
        }
        if (String(manifest.upload?.state || '').trim() === 'synced') continue;
        n += 1;
        const r = await syncArchivedBrowserExtensionTask({ manifestPath: mp, workspaceDir: wsDir, silent });
        results.push({ manifestPath: mp, ...r });
    }
    return { processed: results.length, results };
};
