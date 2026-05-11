/**
 * After the bridge task returns, persist compiled markdown-first artifacts under the runner workspace,
 * then run deferred `extractor_script` in Node (see `runModelExtractorScriptInNode.js`) against
 * `context.domLlmMarkdownText` / markdown file paths (no browser `document` / `DOMParser`), and attach
 * columns, rows, and CSV/TSV artifact to `task.result`.
 */
import { runModelExtractorDslInNode, runModelExtractorScriptInNode } from './runModelExtractorScriptInNode.js';
import {
    writeDeferredExtractorDomArtifactBundle,
    writeDeferredExtractorJsonArtifact,
    writeDeferredExtractorTextArtifact
} from './deferredExtractorWorkspace.js';
import { WsClient } from '../../wsClient.js';
import { requestThroughDoorkeeperIfEnabled } from '../../agentDoorkeeper/wsInvoke.js';
import { resolveCodePlannerWallTimeoutMs, resolveMinFieldCoverage } from '../../config.js';
import { getSessionUserId } from '../../sessionStore.js';
import { validateExtractedTableQuality, estimateExpectedItemCount } from './extractionQualityGate.js';
import {
    relayDeterministicExtractionPlanViaCodePlanner,
    repairDeterministicSelectorsViaCodePlanner
} from '../../automation/orchestration/codingAgentInterrupt.js';
import { parseRequiredFieldsFromGoal } from '../../automation/prompt/codingAgentInterruptPrompt.js';
import {
    readCodeAgentExtractorMemoryHint,
    writeCodeAgentExtractorMemoryHint
} from './codeAgentExtractorMemory.js';
import {
    normalizeModelExtractedTable,
    enrichPlannerResponseFromAiResponse,
    recoverExtractorScriptFromPlannerResponse,
    recoverEmitExtractedTableFromPlannerResponse,
    modelExtractPayloadHasNonEmptyCells,
    normalizeExtractorScriptBodyForNewFunction
} from '../browser-extension/src/task-runner/taskRunnerPlannerModel.js';
import { encodeBase64Utf8, rowsToCsv, rowsToTsv } from '../browser-extension/src/task-runner/taskRunnerCsv.js';
import { compileDomCached } from '../dom-compiler/compileCache.js';
import { lookupDomFragment, storeDomFragment } from './domFragmentCache.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolveAutomationTaskDir } from '../../automation/taskWorkspacePaths.js';

const resolveArtifactFileName = (task, format) => {
    const payload = task?.taskPayload && typeof task.taskPayload === 'object' ? task.taskPayload : {};
    const outSpecTask = task?.outputSpec && typeof task.outputSpec === 'object' ? task.outputSpec : {};
    const nested = payload?.outputSpec && typeof payload.outputSpec === 'object' ? payload.outputSpec : {};
    const raw = String(nested?.fileName || outSpecTask?.fileName || '').trim();
    if (raw) return raw;
    return format === 'tsv' ? 'export.tsv' : 'export.csv';
};

const toPositiveInt = (value) => {
    const n = Number.parseInt(String(value ?? '').trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
};

const normalize = (value) => String(value || '').trim();

const runDomCompilerDeterministic = async (rawHtml, profile = 'balanced') => {
    const result = await compileDomCached(rawHtml, { profile });
    return {
        ok: true,
        cleanedHtml: result.cleanedHtml || '',
        llmMarkdownText: result.markdown || '',
        llmStructuredText: JSON.stringify(result.json, null, 2),
        domHtmlSegments: [],
        metadata: result.metadata || {},
        json: result.json || {}
    };
};

const resolveRelayUserId = (task) => {
    const candidates = [
        task?.createdByUserId,
        task?.taskPayload?.userId,
        task?.taskPayload?.actorUserId,
        task?.userId,
        getSessionUserId()
    ];
    for (const value of candidates) {
        const id = toPositiveInt(value);
        if (id) return id;
    }
    return null;
};

const isEnabledFlag = (value) => value === true || String(value || '').trim().toLowerCase() === 'true';

const resolveDeterministicExtractorPipelineEnabled = (task) => {
    const payload = task?.taskPayload && typeof task.taskPayload === 'object' ? task.taskPayload : {};
    const meta = task?.result?.output?.metadata && typeof task.result.output.metadata === 'object'
        ? task.result.output.metadata
        : {};
    return (
        isEnabledFlag(payload?.deterministicExtractorPipeline)
        || isEnabledFlag(payload?.deterministicExtractionPipeline)
        || isEnabledFlag(payload?.deterministicExtraction)
        || isEnabledFlag(meta?.deterministicExtractorPipeline)
        || isEnabledFlag(meta?.deterministicExtractionPipeline)
    );
};

/** Heuristic: dom-compiler JSON suggests repeated list/table-like regions suitable for deterministic DSL. */
const domCompilerJsonSuggestsTabularExtraction = (domCompilerJson) => {
    if (!domCompilerJson || typeof domCompilerJson !== 'object') return false;
    const meta = domCompilerJson.metadata && typeof domCompilerJson.metadata === 'object'
        ? domCompilerJson.metadata
        : {};
    if (Number(meta.collectionsDetected) > 0) return true;
    const walk = (node) => {
        if (!node || typeof node !== 'object') return false;
        if (String(node.type || '').toLowerCase() === 'collection') return true;
        const kids = Array.isArray(node.children) ? node.children : [];
        const sec = Array.isArray(node.sections) ? node.sections : [];
        return kids.some(walk) || sec.some(walk);
    };
    if (Array.isArray(domCompilerJson.sections) && domCompilerJson.sections.some(walk)) return true;
    return false;
};

const resolveDeterministicPipelineEnabledForRelay = (task, domCompilerJson) => (
    resolveDeterministicExtractorPipelineEnabled(task)
    || domCompilerJsonSuggestsTabularExtraction(domCompilerJson)
);

const extractFirstCodeFence = (text) => {
    const source = String(text || '');
    if (!source) return '';
    const m = source.match(/```(?:javascript|js|typescript|ts)?\s*([\s\S]*?)```/i);
    return String(m?.[1] || '').trim();
};

/** Deferred CLI vm has no browser globals — reject DOM-style scripts before execution. */
const containsForbiddenDomGlobals = (script) => {
    const s = String(script || '');
    if (!s.trim()) return false;
    if (/\bdocument\s*\./i.test(s)) return true;
    if (/\bwindow\s*\./i.test(s)) return true;
    if (/\bDOMParser\b/i.test(s)) return true;
    if (/\bquerySelector(All)?\b/i.test(s)) return true;
    if (/\bgetElementById\b/i.test(s)) return true;
    if (/\bgetElementsBy/i.test(s)) return true;
    return false;
};

const isLikelyExecutableExtractorScript = (script) => {
    const s = String(script || '').trim();
    if (!s) return false;
    if (containsForbiddenDomGlobals(s)) return false;
    if (s.includes('```')) return false;
    if (/\b(cursor|technical center|open cursor|implement or plan)\b/i.test(s)) return false;
    if (!/\breturn\b/i.test(s)) return false;
    try {
        // Parse-only gate to block prose / invalid JS before vm execution.
        // eslint-disable-next-line no-new-func
        new Function('context', s);
    } catch {
        return false;
    }
    return true;
};

const hashDomSource = (rawHtml) => crypto.createHash('sha256')
    .update(String(rawHtml || ''), 'utf8')
    .digest('hex')
    .slice(0, 32);

const tryReadDomCompilerCache = ({ workspaceDir, taskSessionId, domHash }) => {
    if (!workspaceDir || !taskSessionId || !domHash) return null;
    try {
        const { absPath } = resolveAutomationTaskDir({ workspaceDir, taskSessionId });
        const metaPath = path.join(absPath, 'planner-dom-clean-meta.json');
        const mdPath = path.join(absPath, 'planner-dom-llm.md');
        if (!fs.existsSync(metaPath) || !fs.existsSync(mdPath)) return null;
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        if (!meta || String(meta.domSourceHash || '') !== String(domHash)) return null;
        const llmMarkdownText = fs.readFileSync(mdPath, 'utf8');
        let llmStructuredText = '';
        const stPath = path.join(absPath, 'planner-dom-structured.txt');
        if (fs.existsSync(stPath)) {
            llmStructuredText = fs.readFileSync(stPath, 'utf8');
        }
        let cleanedHtml = '';
        const cleanedPath = path.join(absPath, 'planner-dom-cleaned.html');
        if (fs.existsSync(cleanedPath)) {
            cleanedHtml = fs.readFileSync(cleanedPath, 'utf8');
        }
        let domCompilerJson = null;
        const snapPath = path.join(absPath, 'planner-dom-compiler-snapshot.json');
        if (fs.existsSync(snapPath)) {
            try {
                domCompilerJson = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
            } catch {
                domCompilerJson = null;
            }
        }
        return {
            cleanedHtml,
            llmMarkdownText,
            llmStructuredText,
            domCompilerJson: domCompilerJson && typeof domCompilerJson === 'object' ? domCompilerJson : null
        };
    } catch {
        return null;
    }
};

const normalizeExecutableExtractorScript = (raw) => {
    const primary = String(raw || '').trim();
    if (isLikelyExecutableExtractorScript(primary)) return primary;
    const fenced = extractFirstCodeFence(primary);
    if (isLikelyExecutableExtractorScript(fenced)) return fenced;
    const normalizedBody = String(normalizeExtractorScriptBodyForNewFunction(primary) || '').trim();
    if (isLikelyExecutableExtractorScript(normalizedBody)) return normalizedBody;
    if (
        primary
        && /\breturn\b/i.test(primary)
        && /\b(context|markdownText|domLlmMarkdownText|split|match|regex)\b/i.test(primary)
        && !containsForbiddenDomGlobals(primary)
        && !/^\s*(?:here(?:'s| is)\b|sure\b|below is\b|###|\* |- )/im.test(primary)
    ) {
        return primary;
    }
    return '';
};

/**
 * Compile DOM, update pending context, write workspace bundle for relay path.
 * @returns {Promise<{ ok: true, ctx: object, domCompilerJson: object|null, domCleanerMeta: object, paths: object } | { ok: false, error: string }>}
 */
export const prepareDomArtifactsForDeferredRelay = async (task, {
    workspaceDir,
    taskSessionId,
    pending
}) => {
    const ctx = pending?.context && typeof pending.context === 'object' ? pending.context : {};
    let domCompilerJson = null;
    let domCleanerMeta = null;
    let relayDomSourceHash = '';
    const hasAnyDomInput = Boolean(
        String(ctx.domRawHtml || '').trim()
        || String(ctx.domHtml || '').trim()
    );
    if (workspaceDir && hasAnyDomInput) {
        const rawHtml = String(ctx.domRawHtml || ctx.domHtml || '');
        relayDomSourceHash = hashDomSource(rawHtml);
        const domHash = relayDomSourceHash;
        const goalFp = String(ctx.goal || '').trim();
        const memCached = lookupDomFragment(domHash, goalFp);
        if (memCached) {
            ctx.domHtml = String(memCached.cleanedHtml || '');
            ctx.domLlmMarkdownText = String(memCached.llmMarkdownText || '');
            ctx.domLlmStructuredText = String(memCached.llmStructuredText || '');
            ctx.domHtmlSegments = [];
            domCompilerJson = memCached.domCompilerJson || null;
            domCleanerMeta = {
                ok: true,
                source: 'dom_fragment_memory_cache',
                metadata: { domSourceHash: domHash }
            };
        }
        if (!memCached) {
        const cached = tryReadDomCompilerCache({ workspaceDir, taskSessionId, domHash });
        if (cached) {
            ctx.domHtml = String(cached.cleanedHtml || '');
            ctx.domLlmMarkdownText = String(cached.llmMarkdownText || '');
            ctx.domLlmStructuredText = String(cached.llmStructuredText || '');
            ctx.domHtmlSegments = [];
            domCompilerJson = cached.domCompilerJson;
            domCleanerMeta = {
                ok: true,
                source: 'dom_compiler_cache_hit',
                metadata: { domSourceHash: domHash }
            };
            storeDomFragment(domHash, goalFp, {
                cleanedHtml: ctx.domHtml,
                llmMarkdownText: ctx.domLlmMarkdownText,
                llmStructuredText: ctx.domLlmStructuredText,
                domCompilerJson
            });
            const outMetaHit = task?.result?.output?.metadata;
            if (outMetaHit && typeof outMetaHit === 'object') {
                outMetaHit.domCompilerCache = { hit: true, domSourceHash: domHash };
            }
        } else {
            try {
                const compiled = await runDomCompilerDeterministic(rawHtml);
                ctx.domHtml = String(compiled.cleanedHtml || '');
                ctx.domLlmMarkdownText = String(compiled.llmMarkdownText || '');
                ctx.domLlmStructuredText = String(compiled.llmStructuredText || '');
                ctx.domHtmlSegments = [];
                domCompilerJson = compiled.json && typeof compiled.json === 'object' ? compiled.json : null;
                domCleanerMeta = {
                    ok: true,
                    source: 'dom_compiler_deterministic',
                    metadata: compiled.metadata || null
                };
                storeDomFragment(domHash, goalFp, {
                    cleanedHtml: ctx.domHtml,
                    llmMarkdownText: ctx.domLlmMarkdownText,
                    llmStructuredText: ctx.domLlmStructuredText,
                    domCompilerJson
                });
                if (workspaceDir && taskSessionId && domCompilerJson) {
                    try {
                        const { absPath } = resolveAutomationTaskDir({ workspaceDir, taskSessionId });
                        fs.mkdirSync(absPath, { recursive: true });
                        const snapPath = path.join(absPath, 'planner-dom-compiler-snapshot.json');
                        fs.writeFileSync(snapPath, `${JSON.stringify(domCompilerJson)}\n`, 'utf8');
                    } catch {
                        // non-fatal
                    }
                }
            } catch (compileErr) {
                const outMeta = task?.result?.output?.metadata;
                if (outMeta && typeof outMeta === 'object') {
                    outMeta.cliDomCleaner = {
                        ok: false,
                        error: String(compileErr?.message || 'dom_compiler_failed'),
                        source: 'dom_compiler_deterministic'
                    };
                }
                return {
                    ok: false,
                    error: `dom_compiler_failed: ${String(compileErr?.message || compileErr)}`
                };
            }
        }
        } // end if (!memCached)
    }

    let relayDomHtmlFilePath = '';
    let relayDomHtmlRelPath = null;
    let relayDomRawHtmlRelPath = null;
    let relayDomMarkdownFilePath = '';
    let relayDomMarkdownRelPath = null;
    let relayDomStructuredFilePath = '';
    let relayDomStructuredRelPath = null;
    let relayDomMetaRelPath = null;

    if (
        workspaceDir
        && (
            String(ctx.domRawHtml || '').trim()
            || String(ctx.domHtml || '').trim()
            || String(ctx.domLlmMarkdownText || '').trim()
            || String(ctx.domLlmStructuredText || '').trim()
            || (Array.isArray(ctx.domHtmlSegments) && ctx.domHtmlSegments.length > 0)
        )
    ) {
        try {
            const prewritten = writeDeferredExtractorDomArtifactBundle({
                workspaceDir,
                taskSessionId,
                rawDomHtml: String(ctx.domRawHtml || ''),
                cleanedDomHtml: String(ctx.domHtml || ''),
                llmMarkdownText: String(ctx.domLlmMarkdownText || ''),
                llmStructuredText: String(ctx.domLlmStructuredText || ''),
                domSegments: Array.isArray(ctx.domHtmlSegments) ? ctx.domHtmlSegments : [],
                meta: {
                    url: ctx.url,
                    title: ctx.title,
                    goal: ctx.goal,
                    prewrittenForRelay: true,
                    writtenAt: new Date().toISOString(),
                    ...(relayDomSourceHash ? { domSourceHash: relayDomSourceHash } : {})
                },
                debugMode: false
            });
            relayDomHtmlFilePath = String(prewritten?.['planner-dom-cleaned.html']?.absPath || '');
            relayDomHtmlRelPath = String(prewritten?.['planner-dom-cleaned.html']?.relPath || '').trim() || null;
            relayDomRawHtmlRelPath = String(prewritten?.['planner-dom-raw.html']?.relPath || '').trim() || null;
            relayDomMarkdownFilePath = String(prewritten?.['planner-dom-llm.md']?.absPath || '');
            relayDomMarkdownRelPath = String(prewritten?.['planner-dom-llm.md']?.relPath || '').trim() || null;
            relayDomStructuredFilePath = String(prewritten?.['planner-dom-structured.txt']?.absPath || '');
            relayDomStructuredRelPath = String(prewritten?.['planner-dom-structured.txt']?.relPath || '').trim() || null;
            relayDomMetaRelPath = String(prewritten?.['planner-dom-clean-meta.json']?.relPath || '').trim() || null;
        } catch {
            relayDomHtmlFilePath = '';
        }
    }

    return {
        ok: true,
        ctx,
        domCompilerJson,
        domCleanerMeta,
        paths: {
            relayDomHtmlFilePath,
            relayDomHtmlRelPath,
            relayDomRawHtmlRelPath,
            relayDomMarkdownFilePath,
            relayDomMarkdownRelPath,
            relayDomStructuredFilePath,
            relayDomStructuredRelPath,
            relayDomMetaRelPath
        }
    };
};

/**
 * Snapshot DOM + goal from extension `pendingCliExtractor` **before** `applyDeferredModelExtractorToBridgeTask`
 * clears it (used for CLI-side hot replay after user review).
 */
export const captureReplayDomFromPendingBridgeTask = (task) => {
    const pending = task?.result?.planner?.pendingCliExtractor;
    const ctx = pending?.context && typeof pending.context === 'object' ? pending.context : null;
    if (!ctx) return null;
    const hasReplayPayload = Boolean(
        String(ctx.domHtml || '').trim()
        || String(ctx.domLlmMarkdownText || '').trim()
        || String(ctx.domRawHtml || '').trim()
    );
    if (!hasReplayPayload) return null;
    return {
        domRawHtml: String(ctx.domRawHtml || ''),
        domHtml: String(ctx.domHtml || ''),
        domHtmlSegments: Array.isArray(ctx.domHtmlSegments)
            ? ctx.domHtmlSegments.map((s) => String(s ?? ''))
            : [],
        domLlmMarkdownText: String(ctx.domLlmMarkdownText || ''),
        url: String(ctx.url || ''),
        title: String(ctx.title || ''),
        goal: String(ctx.goal || '')
    };
};

const INLINE_BASE64_MAX_BYTES = 2 * 1024 * 1024;

const resolveOffloadThreshold = () => {
    const envVal = Number(process.env.DSPHERE_EXTRACTOR_INLINE_MAX_BYTES);
    if (Number.isFinite(envVal) && envVal > 0) return envVal;
    return INLINE_BASE64_MAX_BYTES;
};

/**
 * Write large row sets as chunked JSONL parts for lazy materialization.
 * Returns paths array or null if workspaceDir is not available.
 */
const writeChunkedRowsJsonl = ({ workspaceDir, taskSessionId, columns, rows, chunkSize = 5000 }) => {
    if (!workspaceDir || !Array.isArray(rows) || rows.length === 0) return null;
    const parts = [];
    try {
        const { absPath: dir, taskSegment: seg } = resolveAutomationTaskDir({ workspaceDir, taskSessionId: taskSessionId || 'unknown' });
        fs.mkdirSync(dir, { recursive: true });
        const rel = (name) => path.join('automation', seg, name).split(path.sep).join('/');
        for (let i = 0; i < rows.length; i += chunkSize) {
            const partIndex = Math.floor(i / chunkSize);
            const partName = `rows.part-${String(partIndex).padStart(4, '0')}.jsonl`;
            const chunk = rows.slice(i, i + chunkSize);
            const lines = chunk.map((r) => JSON.stringify(r)).join('\n') + '\n';
            const absPath = path.join(dir, partName);
            fs.writeFileSync(absPath, lines, 'utf8');
            parts.push({ absPath, relPath: rel(partName), rowCount: chunk.length });
        }
        const headerPath = path.join(dir, 'rows-manifest.json');
        fs.writeFileSync(headerPath, JSON.stringify({ columns, totalRows: rows.length, parts: parts.map((p) => p.relPath) }, null, 2) + '\n', 'utf8');
        parts.unshift({ absPath: headerPath, relPath: rel('rows-manifest.json'), rowCount: 0 });
    } catch {
        return null;
    }
    return parts;
};

/**
 * Write normalized columns/rows + artifact to `task.result` (shared by deferred script path and hot replay emit).
 * Large payloads are offloaded to a file-backed artifact instead of inline base64.
 * @returns {{ ok: true, applied: true, columns: string[], rows: unknown[][], columnCount: number, rowCount: number } | { ok: false, error: string }}
 */
export const commitTabularExtractToBridgeTask = (task, columns, rows, extraMetadata = {}) => {
    const out = task?.result?.output;
    if (!out || typeof out !== 'object') return { ok: false, error: 'task.result.output_missing' };
    const meta = out.metadata && typeof out.metadata === 'object' ? out.metadata : {};
    const fmt = String(out.format || 'csv').trim().toLowerCase();
    const useTsv = fmt === 'tsv';
    const body = useTsv ? rowsToTsv({ columns, rows }) : rowsToCsv({ columns, rows });
    const fileName = resolveArtifactFileName(task, useTsv ? 'tsv' : 'csv');
    const mimeType = useTsv ? 'text/tab-separated-values' : 'text/csv';
    const bodyByteLength = Buffer.byteLength(body, 'utf8');
    const threshold = resolveOffloadThreshold();

    out.columns = columns;
    out.rows = rows;
    out.format = useTsv ? 'tsv' : 'csv';

    const extraMeta = extraMetadata && typeof extraMetadata === 'object' ? extraMetadata : {};
    const workspaceDir = String(extraMeta._workspaceDir || '').trim();
    const taskSessionId = String(extraMeta._taskSessionId || '').trim();

    let offloaded = false;
    if (bodyByteLength > threshold && workspaceDir) {
        try {
            const { absPath: dir, taskSegment: seg } = resolveAutomationTaskDir({
                workspaceDir,
                taskSessionId: taskSessionId || 'unknown'
            });
            fs.mkdirSync(dir, { recursive: true });
            const bomPrefix = Buffer.from([0xEF, 0xBB, 0xBF]);
            const absPath = path.join(dir, fileName);
            fs.writeFileSync(absPath, Buffer.concat([bomPrefix, Buffer.from(body, 'utf8')]));
            const relPath = path.join('automation', seg, fileName).split(path.sep).join('/');
            out.artifacts = [{
                kind: useTsv ? 'tsv' : 'csv',
                fileName,
                mimeType,
                artifactRef: relPath,
                artifactAbsPath: absPath,
                sizeBytes: bodyByteLength + 3,
                offloaded: true
            }];
            offloaded = true;
        } catch {
            /* fall through to inline path */
        }
    }
    if (!offloaded) {
        out.artifacts = [{
            kind: useTsv ? 'tsv' : 'csv',
            fileName,
            mimeType,
            contentBase64: encodeBase64Utf8(body, { withBom: true })
        }];
    }

    if (bodyByteLength > threshold && workspaceDir) {
        writeChunkedRowsJsonl({ workspaceDir, taskSessionId, columns, rows });
    }

    out.metadata = {
        ...meta,
        cliExtractorPending: false,
        extractorScriptApplied: true,
        cliExtractorRan: true,
        ...extraMeta,
        ...(offloaded ? { artifactOffloaded: true, artifactSizeBytes: bodyByteLength + 3 } : {})
    };
    delete out.metadata._workspaceDir;
    delete out.metadata._taskSessionId;

    if (task.result.planner && typeof task.result.planner === 'object') {
        const nextPlanner = { ...task.result.planner };
        delete nextPlanner.pendingCliExtractor;
        task.result.planner = nextPlanner;
        const scripts = nextPlanner.terminalAgentExtractorScripts;
        if (Array.isArray(scripts) && scripts.length > 0) {
            const last = scripts[scripts.length - 1];
            if (String(last?.outcome || '') === 'deferred_cli') {
                Object.assign(last, {
                    outcome: 'success',
                    columnCount: columns.length,
                    rowCount: rows.length,
                    errorMessage: null
                });
            }
        }
    }

    return {
        ok: true,
        applied: true,
        columns,
        rows,
        columnCount: columns.length,
        rowCount: rows.length
    };
};

const executeDeterministicDslWithRepairs = async ({
    ws,
    uid,
    goal = '',
    pageUrl = '',
    pageTitle = '',
    domLlmMarkdownFilePath = '',
    domLlmMarkdownText = '',
    domHtmlFilePath = '',
    memoryHint = null,
    timeoutMs = resolveCodePlannerWallTimeoutMs(),
    workspaceDir = '',
    taskSessionId = '',
    minRows = 1,
    minFieldCoverage = resolveMinFieldCoverage(),
    maxRepairAttempts = 4,
    onLog = null
}) => {
    const persistStageJson = (fileName, value) => {
        if (!workspaceDir) return null;
        try {
            return writeDeferredExtractorJsonArtifact({
                workspaceDir,
                taskSessionId,
                fileName,
                value
            });
        } catch {
            return null;
        }
    };
    const plan = await relayDeterministicExtractionPlanViaCodePlanner({
        wsRequest: (action, payload, timeout) =>
            requestThroughDoorkeeperIfEnabled(ws, action, payload, timeout),
        userId: uid,
        goal,
        step: 1,
        pageUrl,
        pageTitle,
        domLlmMarkdownFilePath,
        domLlmMarkdownText,
        memoryHint,
        timeoutMs,
        workspaceDir,
        taskSessionId,
        onLog
    });
    const planStageAttempts = Array.isArray(plan?.stageAttempts) ? plan.stageAttempts.slice() : [];
    if (!plan?.ok) {
        return {
            ok: false,
            error: String(plan?.error || 'deterministic_plan_failed'),
            plan,
            deterministicExtractorValidation: {
                stageAttempts: planStageAttempts,
                validationDeltas: [],
                failureType: 'planner_failure'
            }
        };
    }
    persistStageJson('stage-infer-schema.json', plan.schema || null);
    persistStageJson('stage-generate-selectors.json', plan.selectors || null);
    persistStageJson('stage-build-dsl.json', plan.extractionDsl || null);
    let selectors = plan.selectors && typeof plan.selectors === 'object' ? plan.selectors : null;
    let extractionDsl = plan.extractionDsl && typeof plan.extractionDsl === 'object' ? plan.extractionDsl : null;
    const schema = plan.schema && typeof plan.schema === 'object' ? plan.schema : null;
    const requiredFields = Array.isArray(memoryHint?.requiredFields)
        ? memoryHint.requiredFields
        : (schema?.items && typeof schema.items === 'object' ? Object.keys(schema.items) : []);
    const attempts = [];
    const repairPipelineStageAttempts = [...planStageAttempts];
    const maxAttempts = Math.max(1, Number(maxRepairAttempts) || 4);
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const run = runModelExtractorDslInNode({
            extractionDsl,
            contextPayload: {
                goal,
                url: pageUrl,
                title: pageTitle,
                domLlmMarkdownText
            },
            domLlmMarkdownFilePath: domLlmMarkdownFilePath || undefined,
            domHtmlFilePath: domHtmlFilePath || undefined
        });
        if (!run.ok) {
            return {
                ok: false,
                error: String(run.error || 'deterministic_dsl_execution_failed'),
                plan,
                attempts,
                deterministicExtractorValidation: {
                    stageAttempts: repairPipelineStageAttempts,
                    validationDeltas: attempts,
                    failureType: 'runtime_failure'
                }
            };
        }
        const { columns, rows } = normalizeModelExtractedTable(run.output || {});
        const validation = validateExtractedTableQuality({
            columns,
            rows,
            requiredFields,
            minRows,
            minFieldCoverage
        });
        attempts.push({
            attempt,
            columns: columns.length,
            rows: rows.length,
            validation
        });
        persistStageJson(`stage-validation-${attempt}.json`, validation);
        if (validation.valid) {
            return {
                ok: true,
                columns,
                rows,
                schema,
                selectors,
                extractionDsl,
                validation,
                attempts,
                plan,
                deterministicExtractorValidation: {
                    ...validation,
                    stageAttempts: repairPipelineStageAttempts,
                    validationDeltas: attempts
                }
            };
        }
        if (attempt >= maxAttempts) {
            return {
                ok: false,
                error: 'deterministic_validation_failed_after_repair',
                schema,
                selectors,
                extractionDsl,
                validation,
                attempts,
                plan,
                deterministicExtractorValidation: {
                    ...validation,
                    stageAttempts: repairPipelineStageAttempts,
                    validationDeltas: attempts,
                    failureType: 'validation_failure'
                }
            };
        }
        const repair = await repairDeterministicSelectorsViaCodePlanner({
            wsRequest: (action, payload, timeout) =>
                requestThroughDoorkeeperIfEnabled(ws, action, payload, timeout),
            userId: uid,
            goal,
            step: attempt + 1,
            pageUrl,
            pageTitle,
            domLlmMarkdownFilePath,
            domLlmMarkdownText,
            memoryHint,
            schema,
            selectors,
            validationFeedback: validation,
            timeoutMs,
            workspaceDir,
            taskSessionId,
            onLog
        });
        if (!repair?.ok) {
            return {
                ok: false,
                error: String(repair?.error || 'deterministic_repair_failed'),
                schema,
                selectors,
                extractionDsl,
                validation,
                attempts,
                plan,
                deterministicExtractorValidation: {
                    ...validation,
                    stageAttempts: [
                        ...repairPipelineStageAttempts,
                        ...(Array.isArray(repair?.stageAttempts) ? repair.stageAttempts : [])
                    ],
                    validationDeltas: attempts,
                    failureType: 'planner_failure'
                }
            };
        }
        if (Array.isArray(repair.stageAttempts) && repair.stageAttempts.length > 0) {
            repairPipelineStageAttempts.push(...repair.stageAttempts);
        }
        selectors = repair.selectors;
        extractionDsl = repair.extractionDsl;
        persistStageJson(`stage-repair-selectors-${attempt}.json`, repair.selectors || null);
    }
    return {
        ok: false,
        error: 'deterministic_pipeline_unreachable',
        plan,
        attempts,
        deterministicExtractorValidation: {
            stageAttempts: repairPipelineStageAttempts,
            validationDeltas: attempts,
            failureType: 'runtime_failure'
        }
    };
};

/**
 * After user corrects CLI extractor output, run one `planExtensionAutomationStep` from the CLI with
 * `reuse_server` DOM (same `taskSessionId`) and apply `extractor_script` / `emit_extracted_data` without a new bridge task.
 * @returns {ReturnType<applyDeferredModelExtractorToBridgeTask> | { ok: false, needsExtension: true, error?: string }}
 */
export const applyHotReplayPlannerForCliExtractorReview = async (task, plannerResponse, replayDomContext, options = {}) => {
    enrichPlannerResponseFromAiResponse(plannerResponse);
    const action = plannerResponse?.nextAction && typeof plannerResponse.nextAction === 'object'
        ? plannerResponse.nextAction
        : {};
    const actionType = String(action?.type || '').trim().toLowerCase();

    if (actionType === 'emit_extracted_data' || (actionType === 'finish' && modelExtractPayloadHasNonEmptyCells(action))) {
        let { columns, rows } = normalizeModelExtractedTable(action);
        let hasNonEmptyCell = Array.isArray(rows) && rows.some(
            (row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim().length > 0)
        );
        if (!hasNonEmptyCell || columns.length <= 0) {
            const recovered = recoverEmitExtractedTableFromPlannerResponse(plannerResponse, action);
            if (recovered) {
                columns = recovered.columns;
                rows = recovered.rows;
                hasNonEmptyCell = true;
            }
        }
        if (!hasNonEmptyCell || columns.length <= 0) {
            return { ok: false, needsExtension: false, error: 'hot_replay_emit_empty' };
        }
        return commitTabularExtractToBridgeTask(task, columns, rows);
    }

    const extractorScript = recoverExtractorScriptFromPlannerResponse(plannerResponse, action);
    if (extractorScript) {
        task.result = task.result || {};
        task.result.planner = task.result.planner && typeof task.result.planner === 'object' ? task.result.planner : {};
        task.result.output = task.result.output && typeof task.result.output === 'object' ? task.result.output : {};
        const outMeta = task.result.output.metadata && typeof task.result.output.metadata === 'object'
            ? task.result.output.metadata
            : {};
        task.result.output.metadata = {
            ...outMeta,
            cliExtractorPending: true
        };
        task.result.planner.pendingCliExtractor = {
            extractorScript,
            context: {
                goal: String(replayDomContext.goal || ''),
                domRawHtml: String(replayDomContext.domRawHtml || ''),
                domHtml: String(replayDomContext.domHtml || ''),
                domHtmlSegments: Array.isArray(replayDomContext.domHtmlSegments) ? replayDomContext.domHtmlSegments : [],
                domLlmMarkdownText: String(replayDomContext.domLlmMarkdownText || ''),
                url: String(replayDomContext.url || ''),
                title: String(replayDomContext.title || '')
            }
        };
        return await applyDeferredModelExtractorToBridgeTask(task, options);
    }

    const browserAction = ['click', 'click_xy', 'type', 'press', 'scroll', 'wait', 'extract_table'].includes(actionType);
    if (browserAction) {
        return { ok: false, needsExtension: true, error: `hot_replay_browser_action:${actionType}` };
    }

    return { ok: false, needsExtension: true, error: 'hot_replay_no_extractor' };
};

// ---------------------------------------------------------------------------
// Post-extraction spot-check: verify that extracted cell values actually
// appear in the source content, flagging phantom/hallucinated data.
// ---------------------------------------------------------------------------

/**
 * Pick N random rows and verify that non-empty cell values appear verbatim
 * in the source markdown/text. Returns a diagnostic object.
 * @param {{ columns: string[], rows: any[][], sourceText: string, sampleSize?: number }} opts
 */
export const spotCheckExtractedRows = ({ columns = [], rows = [], sourceText = '', sampleSize = 3 } = {}) => {
    const text = String(sourceText || '');
    if (!text || !Array.isArray(rows) || rows.length === 0) {
        return { checked: 0, passed: 0, failed: 0, issues: [], ratio: 1 };
    }
    const safeColumns = Array.isArray(columns) ? columns : [];
    const n = Math.min(Math.max(1, sampleSize), rows.length);
    const indices = [];
    if (rows.length <= n) {
        for (let i = 0; i < rows.length; i++) indices.push(i);
    } else {
        const step = Math.floor(rows.length / n);
        for (let i = 0; i < n; i++) indices.push(Math.min(i * step, rows.length - 1));
    }

    let checked = 0;
    let passed = 0;
    const issues = [];

    for (const idx of indices) {
        const row = Array.isArray(rows[idx]) ? rows[idx] : [];
        for (let ci = 0; ci < row.length; ci++) {
            const cell = String(row[ci] || '').trim();
            if (!cell || cell.length < 2) continue;
            checked++;
            const needle = cell.length > 80 ? cell.slice(0, 80) : cell;
            if (text.includes(needle)) {
                passed++;
            } else {
                issues.push({
                    rowIndex: idx,
                    column: safeColumns[ci] || `col_${ci}`,
                    value: cell.slice(0, 120),
                    reason: 'value_not_found_in_source'
                });
            }
        }
    }

    const failed = checked - passed;
    const ratio = checked > 0 ? passed / checked : 1;
    return { checked, passed, failed, issues: issues.slice(0, 20), ratio };
};

/**
 * Combined verification: expected count + spot-check + empty-cell density.
 * Returns `{ valid, errors, spotCheck, countEstimate }`.
 */
export const verifyExtractionResult = ({
    columns = [],
    rows = [],
    sourceText = '',
    markdownText = '',
    domCompilerJson = null,
    contentType = 'markdown',
    spotCheckSampleSize = 3,
    expectedCountMinRatio = 0.4,
    spotCheckMinRatio = 0.6,
    maxEmptyCellDensity = 0.5
} = {}) => {
    const errors = [];
    const safeRows = Array.isArray(rows) ? rows : [];
    const safeCols = Array.isArray(columns) ? columns : [];

    const countEstimate = estimateExpectedItemCount({
        markdownText: markdownText || sourceText,
        domCompilerJson,
        contentType
    });

    if (countEstimate.count > 0 && safeRows.length > 0) {
        const ratio = safeRows.length / countEstimate.count;
        if (ratio < expectedCountMinRatio) {
            errors.push(`row_count_below_expected:${safeRows.length}/${countEstimate.count}:${ratio.toFixed(3)}`);
        }
    }

    const source = sourceText || markdownText || '';
    const spotCheck = spotCheckExtractedRows({
        columns: safeCols,
        rows: safeRows,
        sourceText: source,
        sampleSize: spotCheckSampleSize
    });
    if (spotCheck.checked > 0 && spotCheck.ratio < spotCheckMinRatio) {
        errors.push(`spot_check_failed:${spotCheck.passed}/${spotCheck.checked}:${spotCheck.ratio.toFixed(3)}`);
    }

    if (safeCols.length > 0 && safeRows.length > 0) {
        let totalCells = 0;
        let emptyCells = 0;
        for (const row of safeRows) {
            const r = Array.isArray(row) ? row : [];
            for (let i = 0; i < safeCols.length; i++) {
                totalCells++;
                if (!String(r[i] ?? '').trim()) emptyCells++;
            }
        }
        const density = totalCells > 0 ? emptyCells / totalCells : 0;
        if (density > maxEmptyCellDensity) {
            errors.push(`high_empty_cell_density:${density.toFixed(3)}`);
        }
    }

    return {
        valid: errors.length === 0,
        errors,
        spotCheck,
        countEstimate
    };
};

/**
 * @param {object} task bridge task with `result`
 * @param {{ workspaceDir?: string }} [options]
 * @returns {
 *   | { ok: true, skipped: true }
 *   | { ok: true, applied: true, columns: string[], rows: unknown[][], columnCount: number, rowCount: number }
 *   | { ok: false, error: string }
 * }
 */
export const applyDeferredModelExtractorToBridgeTask = async (task, options = {}) => {
    const pending = task?.result?.planner?.pendingCliExtractor;
    const meta = task?.result?.output?.metadata;
    if (!pending?.extractorScript || !meta?.cliExtractorPending) {
        return { ok: true, skipped: true };
    }
    const workspaceDir = String(options.workspaceDir || '').trim();
    const taskSessionId = String(
        task?.taskSessionId
        || task?.result?.taskSessionId
        || ''
    ).trim();
    const ctx = pending.context && typeof pending.context === 'object' ? { ...pending.context } : {};
    const domRawHtml = String(ctx.domRawHtml || '');
    const domHtml = String(ctx.domHtml || '');
    const domLlmMarkdownText = String(ctx.domLlmMarkdownText || '');
    const domLlmStructuredText = String(ctx.domLlmStructuredText || '');
    let domHtmlFilePath = null;
    let domLlmMarkdownFilePath = null;
    let domLlmStructuredFilePath = null;
    let workspaceRelHtml = null;
    let workspaceRelRawHtml = null;
    let workspaceRelMarkdown = null;
    let workspaceRelStructured = null;
    let workspaceRelMeta = null;
    if (
        workspaceDir
        && (
            domRawHtml
            || domHtml
            || domLlmMarkdownText
            || domLlmStructuredText
            || (Array.isArray(ctx.domHtmlSegments) && ctx.domHtmlSegments.length > 0)
        )
    ) {
        try {
            const written = writeDeferredExtractorDomArtifactBundle({
                workspaceDir,
                taskSessionId: taskSessionId || 'unknown',
                rawDomHtml: domRawHtml,
                cleanedDomHtml: domHtml,
                llmMarkdownText: domLlmMarkdownText,
                llmStructuredText: domLlmStructuredText,
                domSegments: Array.isArray(ctx.domHtmlSegments) ? ctx.domHtmlSegments : [],
                meta: {
                    url: ctx.url,
                    title: ctx.title,
                    goal: ctx.goal,
                    domHtmlSegmentsCount: Array.isArray(ctx.domHtmlSegments) ? ctx.domHtmlSegments.length : 0,
                    writtenAt: new Date().toISOString()
                },
                debugMode: Boolean(options.debugExtractorArtifacts)
            });
            domHtmlFilePath = String(written?.['planner-dom-cleaned.html']?.absPath || '');
            domLlmMarkdownFilePath = String(written?.['planner-dom-llm.md']?.absPath || '');
            domLlmStructuredFilePath = String(written?.['planner-dom-structured.txt']?.absPath || '');
            workspaceRelHtml = String(written?.['planner-dom-cleaned.html']?.relPath || '');
            workspaceRelRawHtml = String(written?.['planner-dom-raw.html']?.relPath || '');
            workspaceRelMarkdown = String(written?.['planner-dom-llm.md']?.relPath || '');
            workspaceRelStructured = String(written?.['planner-dom-structured.txt']?.relPath || '');
            workspaceRelMeta = String(written?.['planner-dom-clean-meta.json']?.relPath || '');
        } catch (e) {
            return { ok: false, error: String(e?.message || e || 'deferred_extractor_workspace_write_failed').slice(0, 500) };
        }
    }
    const contextPayload = domHtmlFilePath
        ? {
            goal: ctx.goal,
            url: ctx.url,
            title: ctx.title,
            domHtmlSegments: Array.isArray(ctx.domHtmlSegments) ? ctx.domHtmlSegments : [],
            domLlmMarkdownText,
            domLlmStructuredText
        }
        : ctx;
    const exec = await runModelExtractorScriptInNode({
        extractorScript: pending.extractorScript,
        contextPayload,
        domHtmlFilePath: domHtmlFilePath || undefined,
        domLlmMarkdownFilePath: domLlmMarkdownFilePath || undefined,
        domLlmStructuredFilePath: domLlmStructuredFilePath || undefined
    });
    const persistDebugArtifactsOnFailure = () => {
        if (!workspaceDir) return;
        try {
            writeDeferredExtractorDomArtifactBundle({
                workspaceDir,
                taskSessionId: taskSessionId || 'unknown',
                rawDomHtml: domRawHtml,
                cleanedDomHtml: domHtml,
                llmMarkdownText: domLlmMarkdownText,
                llmStructuredText: domLlmStructuredText,
                domSegments: Array.isArray(ctx.domHtmlSegments) ? ctx.domHtmlSegments : [],
                meta: {
                    url: ctx.url,
                    title: ctx.title,
                    goal: ctx.goal,
                    domHtmlSegmentsCount: Array.isArray(ctx.domHtmlSegments) ? ctx.domHtmlSegments.length : 0,
                    writtenAt: new Date().toISOString(),
                    debugArtifactsReason: 'extraction_failure'
                },
                debugMode: true
            });
        } catch {
            /* ignore */
        }
    };

    if (!exec.ok) {
        persistDebugArtifactsOnFailure();
        return { ok: false, error: String(exec.error || 'cli_extractor_failed') };
    }
    const { columns, rows } = normalizeModelExtractedTable(exec.output || {});
    const memoryHintLocal = workspaceDir
        ? readCodeAgentExtractorMemoryHint({
            workspaceDir,
            pageUrl: String(ctx.url || ''),
            goal: String(ctx.goal || '')
        })
        : null;
    const requiredFromGoal = parseRequiredFieldsFromGoal(String(ctx.goal || ''));
    const requiredFields = Array.isArray(memoryHintLocal?.requiredFields) && memoryHintLocal.requiredFields.length > 0
        ? memoryHintLocal.requiredFields
        : requiredFromGoal;
    const validationSummary = validateExtractedTableQuality({
        columns,
        rows,
        requiredFields,
        minRows: 1,
        minFieldCoverage: resolveMinFieldCoverage()
    });
    const outMetaRef = task?.result?.output?.metadata;
    if (outMetaRef && typeof outMetaRef === 'object') {
        outMetaRef.extractorValidationSummary = validationSummary;
    }
    if (!validationSummary.valid) {
        persistDebugArtifactsOnFailure();
        return {
            ok: false,
            error: `extractor_script_validation_failed:${validationSummary.errors.join(',')}`
        };
    }

    return commitTabularExtractToBridgeTask(task, columns, rows, {
        ...(workspaceRelRawHtml ? { cliExtractorDomRawHtmlFile: workspaceRelRawHtml } : {}),
        ...(workspaceRelHtml ? { cliExtractorDomHtmlFile: workspaceRelHtml } : {}),
        ...(workspaceRelMarkdown ? { cliExtractorDomLlmMarkdownFile: workspaceRelMarkdown } : {}),
        ...(workspaceRelStructured ? { cliExtractorDomStructuredFile: workspaceRelStructured } : {}),
        ...(workspaceRelMeta ? { cliExtractorDomMetaFile: workspaceRelMeta } : {}),
        llmInputSource: workspaceRelStructured ? 'structured_text_file' : (workspaceRelMarkdown ? 'markdown_file' : 'none'),
        extractorValidationSummary: validationSummary,
        _workspaceDir: workspaceDir,
        _taskSessionId: taskSessionId
    });
};

const persistRelayMetadataToTask = (task, relayMeta, domCleanerMeta) => {
    try {
        const outMeta = task?.result?.output?.metadata;
        if (outMeta && typeof outMeta === 'object') {
            outMeta.cliExtractorRelay = relayMeta;
            if (domCleanerMeta) outMeta.cliDomCleaner = domCleanerMeta;
        }
    } catch {
        // ignore
    }
};

/**
 * CLI-side enhanced deferred extractor: optionally relay extractor generation through
 * Code Planner first (which can run local `codeagent_local` via cursor-agent), then execute
 * the resulting script in Node (markdown-first vm sandbox).
 *
 * @param {object} task
 * @param {{ workspaceDir?: string, timeoutMs?: number }} [options]
 * @returns {Promise<ReturnType<typeof applyDeferredModelExtractorToBridgeTask>>}
 */
export const applyDeferredModelExtractorToBridgeTaskWithRelay = async (task, options = {}) => {
    const pending = task?.result?.planner?.pendingCliExtractor;
    const meta = task?.result?.output?.metadata;
    if (!pending?.extractorScript || !meta?.cliExtractorPending) {
        return { ok: true, skipped: true };
    }
    const seedExtractorScript = String(pending.extractorScript || '');
    const onLog = typeof options.onLog === 'function' ? options.onLog : () => {};
    const attemptedStrategies = [];
    const extensionPriorAttempts = Array.isArray(meta?.attemptedStrategies) ? meta.attemptedStrategies : [];
    for (const entry of extensionPriorAttempts) {
        if (typeof entry === 'string' && entry.trim()) {
            attemptedStrategies.push({ strategy: entry.trim(), ok: true, source: 'extension' });
        } else if (entry && typeof entry === 'object' && String(entry.strategy || '').trim()) {
            attemptedStrategies.push({ ...entry, source: entry.source || 'extension' });
        }
    }
    let selectedStrategy = null;
    let fallbackReason = meta?.fallbackReason != null ? String(meta.fallbackReason) : null;

    const relayFlagRaw = task?.taskPayload?.relayExtractorViaCodePlanner;
    const relayFlag = relayFlagRaw === true || String(relayFlagRaw || '').trim().toLowerCase() === 'true';
    const deferredByExtension = (
        meta?.extractorScriptDeferredByExtension === true
        || String(meta?.extractorScriptDeferredByExtension || '').trim().toLowerCase() === 'true'
    );
    const relayEnabled = relayFlag || deferredByExtension;
    const uid = resolveRelayUserId(task);
    const hasUserId = Number.isFinite(uid) && uid > 0;
    const timeoutMs = Math.max(60_000, Number(options?.timeoutMs || resolveCodePlannerWallTimeoutMs()));
    const workspaceDir = String(options.workspaceDir || '').trim();
    const taskSessionId = String(
        task?.taskSessionId
        || task?.result?.taskSessionId
        || ''
    ).trim() || 'unknown';

    const prep = await prepareDomArtifactsForDeferredRelay(task, {
        workspaceDir,
        taskSessionId,
        pending
    });
    if (!prep.ok) {
        return { ok: false, error: prep.error };
    }
    const {
        ctx,
        domCompilerJson,
        domCleanerMeta,
        paths: {
            relayDomHtmlFilePath,
            relayDomHtmlRelPath,
            relayDomRawHtmlRelPath,
            relayDomMarkdownFilePath,
            relayDomMarkdownRelPath,
            relayDomStructuredFilePath,
            relayDomStructuredRelPath,
            relayDomMetaRelPath
        }
    } = prep;

    const deterministicPipelineEnabled = false;

    const persistIntermediateScript = (fileName, scriptBody) => {
        const text = String(scriptBody || '').trim();
        if (!workspaceDir || !text) return null;
        try {
            return writeDeferredExtractorTextArtifact({
                workspaceDir,
                taskSessionId,
                fileName,
                body: text
            });
        } catch {
            return null;
        }
    };

    let relayMeta = null;
    let relayAcceptedScript = '';
    const memoryHint = readCodeAgentExtractorMemoryHint({
        workspaceDir,
        pageUrl: String(ctx.url || ''),
        goal: String(ctx.goal || '')
    });

    if (relayEnabled && hasUserId) {
        const ws = new WsClient();
        try {
            if (deterministicPipelineEnabled) {
                onLog('[extractor] strategy_attempt strategy=deterministic_markdown_dsl');
                const deterministic = await executeDeterministicDslWithRepairs({
                    ws,
                    uid,
                    goal: String(ctx.goal || ''),
                    pageUrl: String(ctx.url || ''),
                    pageTitle: String(ctx.title || ''),
                    domLlmMarkdownFilePath: relayDomMarkdownFilePath,
                    domLlmMarkdownText: String(ctx.domLlmMarkdownText || ''),
                    domHtmlFilePath: relayDomHtmlFilePath,
                    memoryHint,
                    timeoutMs,
                    workspaceDir,
                    taskSessionId,
                    onLog
                });
                attemptedStrategies.push({
                    strategy: 'deterministic_markdown_dsl',
                    ok: Boolean(deterministic?.ok),
                    error: deterministic?.ok ? undefined : String(deterministic?.error || 'deterministic_pipeline_failed')
                });
                onLog(`[extractor] strategy_result strategy=deterministic_markdown_dsl ok=${Boolean(deterministic?.ok)}`);
                const detValMeta = deterministic?.deterministicExtractorValidation && typeof deterministic.deterministicExtractorValidation === 'object'
                    ? deterministic.deterministicExtractorValidation
                    : null;
                relayMeta = {
                    enabled: true,
                    deterministicPipeline: true,
                    ok: Boolean(deterministic?.ok),
                    error: deterministic?.ok ? null : String(deterministic?.error || 'deterministic_pipeline_failed'),
                    stageAttempts: Array.isArray(detValMeta?.stageAttempts) ? detValMeta.stageAttempts.slice(0, 64) : [],
                    dslValidationAttempts: Array.isArray(deterministic?.attempts) ? deterministic.attempts.slice(0, 8) : [],
                    schemaFields: Object.keys(deterministic?.schema?.items && typeof deterministic.schema.items === 'object'
                        ? deterministic.schema.items
                        : {}).slice(0, 24),
                    selectorFieldCount: Object.keys(deterministic?.selectors?.fields && typeof deterministic.selectors.fields === 'object'
                        ? deterministic.selectors.fields
                        : {}).length,
                    validation: deterministic?.validation || null,
                    validationSummary: deterministic?.validation || null,
                    schema: deterministic?.schema || null,
                    selectors: deterministic?.selectors || null,
                    extractionDsl: deterministic?.extractionDsl || null,
                    deterministicExtractorValidation: detValMeta || (deterministic?.validation
                        ? { ...deterministic.validation, validationDeltas: deterministic.attempts || [] }
                        : null),
                    attemptedStrategies: attemptedStrategies.slice(),
                    selectedStrategy: null,
                    fallbackReason: null
                };
                if (deterministic?.ok) {
                    const committed = commitTabularExtractToBridgeTask(task, deterministic.columns, deterministic.rows, {
                        ...(relayDomRawHtmlRelPath ? { cliExtractorDomRawHtmlFile: relayDomRawHtmlRelPath } : {}),
                        ...(relayDomHtmlRelPath ? { cliExtractorDomHtmlFile: relayDomHtmlRelPath } : {}),
                        ...(relayDomStructuredRelPath ? { cliExtractorDomStructuredFile: relayDomStructuredRelPath } : {}),
                        ...(relayDomMarkdownRelPath ? { cliExtractorDomLlmMarkdownFile: relayDomMarkdownRelPath } : {}),
                        ...(relayDomMetaRelPath ? { cliExtractorDomMetaFile: relayDomMetaRelPath } : {}),
                        deterministicExtractorPipeline: true,
                        deterministicExtractorValidation: deterministic.deterministicExtractorValidation
                            || {
                                ...deterministic.validation,
                                validationDeltas: deterministic.attempts || []
                            },
                        extractorValidationSummary: deterministic.validation || null,
                        llmInputSource: relayDomStructuredRelPath ? 'structured_text_file'
                            : (relayDomMarkdownRelPath ? 'markdown_file' : 'none'),
                        _workspaceDir: workspaceDir,
                        _taskSessionId: taskSessionId
                    });
                    if (committed?.ok) {
                        const dslArtifact = relayMeta?.extractionDsl && workspaceDir
                            ? writeDeferredExtractorJsonArtifact({
                                workspaceDir,
                                taskSessionId,
                                fileName: 'extractor-dsl-applied.json',
                                value: relayMeta.extractionDsl
                            })
                            : null;
                        const previewArtifact = workspaceDir
                            ? writeDeferredExtractorJsonArtifact({
                                workspaceDir,
                                taskSessionId,
                                fileName: 'final-output-preview.json',
                                value: {
                                    columns: Array.isArray(committed.columns) ? committed.columns : [],
                                    rowCount: Number.isFinite(Number(committed.rowCount)) ? Number(committed.rowCount) : 0,
                                    sampleRows: Array.isArray(committed.rows) ? committed.rows.slice(0, 5) : []
                                }
                            })
                            : null;
                        try {
                            writeCodeAgentExtractorMemoryHint({
                                workspaceDir,
                                pageUrl: String(ctx.url || ''),
                                goal: String(ctx.goal || ''),
                                columns: Array.isArray(committed.columns) ? committed.columns : [],
                                rowCount: Number.isFinite(Number(committed.rowCount)) ? Number(committed.rowCount) : 0,
                                script: String(seedExtractorScript || ''),
                                schema: deterministic.schema || null,
                                selectors: deterministic.selectors || null,
                                extractionDsl: deterministic.extractionDsl || null,
                                lastValidation: deterministic.validation || null
                            });
                            relayMeta.memoryHintUpdated = true;
                        } catch {
                            relayMeta.memoryHintUpdated = false;
                        }
                        const outMeta = task?.result?.output?.metadata;
                        if (outMeta && typeof outMeta === 'object') {
                            if (dslArtifact?.relPath) outMeta.cliExtractorDslFile = dslArtifact.relPath;
                            if (previewArtifact?.relPath) outMeta.cliExtractorOutputPreviewFile = previewArtifact.relPath;
                            relayMeta.selectedStrategy = 'deterministic_markdown_dsl';
                            relayMeta.attemptedStrategies = attemptedStrategies.slice();
                            outMeta.cliExtractorRelay = relayMeta;
                            if (domCleanerMeta) outMeta.cliDomCleaner = domCleanerMeta;
                        }
                        onLog('[extractor] selectedStrategy=deterministic_markdown_dsl');
                        return committed;
                    }
                    fallbackReason = fallbackReason || 'deterministic_commit_failed';
                    onLog(`[extractor] fallback transition reason=${fallbackReason}`);
                } else {
                    fallbackReason = fallbackReason || 'deterministic_markdown_dsl_failed';
                    onLog(`[extractor] fallback transition reason=${fallbackReason}`);
                }
            }
            onLog('[extractor] strategy_attempt strategy=planner_pipeline');
            let plannerPipelineResult = null;
            try {
                const { runExtractorPlannerPipeline } = await import('./extractorPlannerPipeline.js');
                plannerPipelineResult = await runExtractorPlannerPipeline({
                    wsRequest: (action, payload, timeout) =>
                        requestThroughDoorkeeperIfEnabled(ws, action, payload, timeout),
                    userId: uid,
                    goal: String(ctx.goal || ''),
                    markdownText: String(ctx.domLlmMarkdownText || ''),
                    markdownFilePath: relayDomMarkdownFilePath,
                    contentType: 'markdown',
                    sampleBlocks: [],
                    structureMeta: null,
                    timeoutMs,
                    workspaceDir,
                    taskSessionId,
                    maxRetries: 3,
                    onLog
                });
            } catch (plannerErr) {
                onLog(`[extractor] planner_pipeline error: ${plannerErr?.message || plannerErr}`);
            }
            if (plannerPipelineResult?.ok && plannerPipelineResult.script) {
                attemptedStrategies.push({ strategy: 'planner_pipeline', ok: true });
                onLog(`[extractor] planner_pipeline ok rows=${plannerPipelineResult.rows?.length}`);
                relayAcceptedScript = String(plannerPipelineResult.script).trim();
                pending.extractorScript = relayAcceptedScript;
                relayMeta = {
                    ...(relayMeta && typeof relayMeta === 'object' ? relayMeta : {}),
                    enabled: true,
                    ok: true,
                    plannerPipeline: true,
                    selectedStrategy: 'planner_pipeline',
                    attemptedStrategies: attemptedStrategies.slice()
                };
            } else {
                attemptedStrategies.push({
                    strategy: 'planner_pipeline',
                    ok: false,
                    error: String(plannerPipelineResult?.error || 'planner_pipeline_failed')
                });
                onLog(`[extractor] planner_pipeline failed: ${plannerPipelineResult?.error || 'unknown'}`);
            }
            if (!relayAcceptedScript) {
                relayMeta = {
                    ...(relayMeta && typeof relayMeta === 'object' ? relayMeta : {}),
                    enabled: true,
                    ok: false,
                    error: String(plannerPipelineResult?.error || 'planner_pipeline_failed'),
                    attemptedStrategies: attemptedStrategies.slice(),
                    selectedStrategy: null,
                    fallbackReason: 'planner_pipeline_failed_no_legacy_fallback'
                };
                persistRelayMetadataToTask(task, relayMeta, domCleanerMeta);
                return {
                    ok: false,
                    error: `extractor_agent_pipeline_failed:${String(plannerPipelineResult?.error || 'no_script')}`
                };
            }
        } catch (e) {
            relayMeta = {
                enabled: true,
                ok: false,
                error: String(e?.message || e || 'relay_exception')
            };
        } finally {
            try { ws.socket?.close(1000, 'deferred-extractor-relay-done'); } catch { /* ignore */ }
            if (ws.closeTimer) clearTimeout(ws.closeTimer);
        }
    } else {
        relayMeta = {
            enabled: relayEnabled,
            ok: false,
            error: !relayEnabled ? 'relay_disabled' : 'missing_user_id'
        };
        attemptedStrategies.push({
            strategy: 'planner_pipeline',
            ok: false,
            error: !relayEnabled ? 'relay_disabled' : 'missing_user_id'
        });
        onLog(`[extractor] strategy_skip strategy=planner_pipeline reason=${relayMeta.error}`);
    }

    const relayCandidateScript = normalizeExecutableExtractorScript(relayAcceptedScript);
    if (relayCandidateScript) {
        pending.extractorScript = relayCandidateScript;
        relayMeta = {
            ...(relayMeta && typeof relayMeta === 'object' ? relayMeta : {}),
            scriptDecision: 'planner_pipeline'
        };
    } else {
        persistRelayMetadataToTask(task, relayMeta, domCleanerMeta);
        return {
            ok: false,
            error: 'extractor_script_not_executable_after_planner_pipeline'
        };
    }
    const appliedScript = String(pending.extractorScript || '').trim();
    const seedScript = String(seedExtractorScript || '').trim();
    const relayScript = String(relayCandidateScript || '').trim();
    const appliedScriptArtifact = persistIntermediateScript('extractor-script-applied.js', appliedScript);
    const seedScriptArtifact = seedScript && seedScript !== appliedScript
        ? persistIntermediateScript('extractor-script-seed.js', seedScript)
        : null;
    const relayScriptArtifact = relayScript
        && relayScript !== appliedScript
        && relayScript !== seedScript
        ? persistIntermediateScript('extractor-script-relay.js', relayScript)
        : null;
    if (relayMeta && typeof relayMeta === 'object') {
        relayMeta.seedScriptFile = seedScriptArtifact?.relPath || null;
        relayMeta.relayScriptFile = relayScriptArtifact?.relPath || null;
        relayMeta.appliedScriptFile = appliedScriptArtifact?.relPath || null;
        relayMeta.artifactDeduped = true;
    }

    let out = await applyDeferredModelExtractorToBridgeTask(task, options);
    if (out?.ok && out?.applied && Array.isArray(out.columns) && Array.isArray(out.rows)) {
        const sourceForVerify = String(ctx.domLlmMarkdownText || '');
        const verification = verifyExtractionResult({
            columns: out.columns,
            rows: out.rows,
            sourceText: sourceForVerify,
            markdownText: sourceForVerify,
            domCompilerJson,
            contentType: 'markdown'
        });
        if (workspaceDir) {
            try {
                writeDeferredExtractorJsonArtifact({
                    workspaceDir, taskSessionId,
                    fileName: 'extraction-verification.json',
                    value: verification
                });
            } catch { /* non-fatal */ }
        }
        if (!verification.valid) {
            onLog(`[extractor] verification_failed: ${verification.errors.join(', ')}`);
            if (relayMeta && typeof relayMeta === 'object') {
                relayMeta.verificationResult = verification;
            }
        } else {
            onLog('[extractor] verification_passed');
        }
    }

    if (relayMeta && typeof relayMeta === 'object' && out?.ok && out?.applied) {
        if (String(relayMeta.scriptDecision || '') === 'planner_pipeline') {
            relayMeta.selectedStrategy = 'planner_pipeline';
        }
        onLog(`[extractor] selectedStrategy=${String(relayMeta.selectedStrategy || 'unknown')}`);
    }

    if (out?.ok && out?.applied) {
        const previewArtifact = workspaceDir
            ? writeDeferredExtractorJsonArtifact({
                workspaceDir,
                taskSessionId,
                fileName: 'final-output-preview.json',
                value: {
                    columns: Array.isArray(out.columns) ? out.columns : [],
                    rowCount: Number.isFinite(Number(out.rowCount)) ? Number(out.rowCount) : 0,
                    sampleRows: Array.isArray(out.rows) ? out.rows.slice(0, 5) : []
                }
            })
            : null;
        try {
            writeCodeAgentExtractorMemoryHint({
                workspaceDir,
                pageUrl: String(ctx.url || ''),
                goal: String(ctx.goal || ''),
                columns: Array.isArray(out.columns) ? out.columns : [],
                rowCount: Number.isFinite(Number(out.rowCount)) ? Number(out.rowCount) : 0,
                script: String(pending.extractorScript || ''),
                schema: relayMeta?.schema || null,
                selectors: relayMeta?.selectors || null,
                extractionDsl: relayMeta?.extractionDsl || null,
                lastValidation: task?.result?.output?.metadata?.extractorValidationSummary
                    || relayMeta?.validation
                    || null
            });
            relayMeta = {
                ...(relayMeta && typeof relayMeta === 'object' ? relayMeta : {}),
                memoryHintUpdated: true,
                outputPreviewFile: previewArtifact?.relPath || null,
                validationSummary: task?.result?.output?.metadata?.extractorValidationSummary
                    ?? relayMeta?.validationSummary
                    ?? null
            };
        } catch {
            relayMeta = {
                ...(relayMeta && typeof relayMeta === 'object' ? relayMeta : {}),
                memoryHintUpdated: false,
                outputPreviewFile: previewArtifact?.relPath || null
            };
        }
    }

    if (relayMeta && typeof relayMeta === 'object') {
        relayMeta.attemptedStrategies = attemptedStrategies.slice();
    }

    persistRelayMetadataToTask(task, relayMeta, domCleanerMeta);
    return out;
};
