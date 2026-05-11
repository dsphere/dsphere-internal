/**
 * General per-page HTML processing: fetch (optional), extract record, weak-HTML browser fallback, validate.
 * Used by multi-page crawl (per URL) and single-page listing fallback (preloaded HTML).
 */
import crypto from 'node:crypto';
import { fetchPage, classifyHtmlForPageExtraction } from './pageFetcher.js';
import { extractRecordFromHtml, mergeSeedWithRecord } from '../../agent/extractor/pageRecordExtractor.js';
import { validateExtractedRecordQuality } from '../../agent/extractor/extractionQualityGate.js';
import { compileDomCached } from '../../agent/dom-compiler/compileCache.js';
import { relayExtractorScriptViaCodePlanner } from '../../automation/orchestration/codingAgentInterrupt.js';
import {
    requestCodePlannerViaWs,
    parseStrictJsonObjectFromPlannerResult
} from '../../commands/modules/agents/codePlannerRelay.js';
import { buildPageFingerprint } from '../../agent/extractor/pageFingerprint.js';
import {
    lookupCachedScript,
    writeCachedScript,
    recordScriptOutcome,
    computeCacheKey
} from '../../agent/extractor/extractionScriptCache.js';
import { runModelExtractorScriptInNode } from '../../agent/extractor/runModelExtractorScriptInNode.js';
import {
    normalizeModelExtractedTable,
    parseExtensionPlannerJsonFromText
} from '../../agent/browser-extension/src/task-runner/taskRunnerPlannerModel.js';
import { resolveCodePlannerWallTimeoutMs } from '../../config.js';
import { requestThroughDoorkeeperIfEnabled } from '../../agentDoorkeeper/wsInvoke.js';

const truncateText = (value, maxChars = 6000) => {
    const text = String(value || '');
    const max = Number.isFinite(Number(maxChars)) ? Math.max(0, Math.floor(Number(maxChars))) : 6000;
    if (max <= 0 || text.length <= max) return text;
    return `${text.slice(0, max)}\n\n/* truncated */`;
};
const withHardTimeout = async (promiseFactory, timeoutMs, label = 'timeout') => {
    const ms = Number.isFinite(Number(timeoutMs)) ? Math.max(1, Math.floor(Number(timeoutMs))) : 30_000;
    let timer = null;
    try {
        return await Promise.race([
            Promise.resolve().then(() => promiseFactory()),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error(`${label}:${ms}ms`)), ms);
            })
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
};
const summarizeUrlForLog = (value, maxChars = 96) => {
    const text = String(value || '').trim();
    const max = Number.isFinite(Number(maxChars)) ? Math.max(24, Math.floor(Number(maxChars))) : 96;
    if (!text || text.length <= max) return text;
    const head = Math.max(24, Math.floor(max * 0.58));
    const tail = Math.max(16, max - head - 3);
    return `${text.slice(0, head)}...${text.slice(-tail)}`;
};
/** @type {Map<string, Promise<{ relayOutcome: any, runOutcome: any, script: string, lastRelayError: string }>>} */
const inFlightPlannerScriptByCacheKey = new Map();

/**
 * Best-effort parse for planner direct-data fallback:
 * 1) strict JSON in `answer`
 * 2) relaxed JSON object recovery from mixed prose (`answer`, `aiResponse`, etc.)
 * 3) direct table-like payload in top-level planner result
 */
const parsePlannerTabularPayload = (plannerResult = {}) => {
    const strict = parseStrictJsonObjectFromPlannerResult(plannerResult);
    if (strict.ok && strict.value) return { ok: true, value: strict.value, mode: 'strict' };

    const candidates = [
        plannerResult?.answer,
        plannerResult?.aiResponse,
        plannerResult?.planningConversation,
        plannerResult?.reasoning
    ];
    for (const text of candidates) {
        const parsed = parseExtensionPlannerJsonFromText(String(text || ''));
        if (parsed && typeof parsed === 'object') {
            return { ok: true, value: parsed, mode: 'relaxed' };
        }
    }

    // Some planners can return table payload directly at top-level.
    if (plannerResult && typeof plannerResult === 'object') {
        const maybeTable = normalizeModelExtractedTable(plannerResult);
        if (
            Array.isArray(maybeTable.columns)
            && maybeTable.columns.length > 0
            && Array.isArray(maybeTable.rows)
            && maybeTable.rows.length > 0
        ) {
            return {
                ok: true,
                value: {
                    columns: maybeTable.columns,
                    rows: maybeTable.rows
                },
                mode: 'top_level'
            };
        }
    }
    return {
        ok: false,
        error: strict.error || 'planner_answer_invalid_json'
    };
};

/**
 * @param {{
 *   html?: string,
 *   url: string,
 *   finalUrl?: string,
 *   extractionSchema?: object,
 *   taskPayload?: object,
 *   extractionDsl?: object|null,
 *   fetchOptions?: {
 *     crawlSpecDetail?: object,
 *     browserFallback?: boolean,
 *     browserFallbackCapture?: ((url: string) => Promise<{ html?: string, finalUrl?: string }|null>)|null
 *   },
 *   qualityOptions?: { minNonEmptyFields?: number, minUsefulFieldRatio?: number|null },
 *   workspace?: {
 *     writeUrlArtifact?: (url: string, file: string, content: string) => void,
 *     readUrlArtifact?: (url: string, file: string) => string|null,
 *     resolvePageArtifactAbsPath?: (url: string, file: string) => string
 *   }|null,
 *   onLog?: (s: string) => void,
 *   maxRetries?: number,
 *   attemptsBeforeExtract?: number
 * }} opts
 * @returns {Promise<{
 *   success: boolean,
 *   record: Record<string, unknown>|null,
 *   validation: { valid: boolean, errors: string[], fieldCoverage?: Record<string, number> },
 *   qualityResult: { valid: boolean, errors: string[], fieldCoverage?: Record<string, number> }|null,
 *   extractResult: object|null,
 *   fetchRes: object|null,
 *   fetchFailed: boolean,
 *   browserFallbackCountDelta: number
 * }>}
 */
export const processHtmlPage = async ({
    html = '',
    url = '',
    finalUrl = '',
    extractionSchema = {},
    taskPayload = {},
    extractionDsl = null,
    fetchOptions = {},
    qualityOptions = {},
    workspace = null,
    onLog = () => {},
    maxRetries = 2,
    attemptsBeforeExtract = 0
} = {}) => {
    const canonicalUrl = String(url || '').trim();
    const crawlSpecDetail = fetchOptions.crawlSpecDetail && typeof fetchOptions.crawlSpecDetail === 'object'
        ? fetchOptions.crawlSpecDetail
        : {};
    const browserFallback = fetchOptions.browserFallback !== false;
    const browserFallbackCapture = typeof fetchOptions.browserFallbackCapture === 'function'
        ? fetchOptions.browserFallbackCapture
        : null;

    const minNonEmptyFields = qualityOptions.minNonEmptyFields !== undefined && qualityOptions.minNonEmptyFields !== null
        ? Number(qualityOptions.minNonEmptyFields)
        : 1;
    const rawRatio = Object.prototype.hasOwnProperty.call(qualityOptions || {}, 'minUsefulFieldRatio')
        ? qualityOptions.minUsefulFieldRatio
        : 0.3;
    const ratioArg = rawRatio == null || !Number.isFinite(Number(rawRatio))
        ? undefined
        : Number(rawRatio);

    let browserFallbackCountDelta = 0;
    let resumedFromArtifact = false;

    const pageT0 = Date.now();
    const urlShort = summarizeUrlForLog(canonicalUrl);
    const elapsed = () => `${((Date.now() - pageT0) / 1000).toFixed(1)}s`;

    const htmlIn = String(html || '').trim();
    let fetchRes;
    if (htmlIn) {
        fetchRes = {
            ok: true,
            html: htmlIn,
            finalUrl: String(finalUrl || url || '').trim() || canonicalUrl,
            fetchStrategy: 'preloaded'
        };
        onLog(`[page] fetch preloaded (${(htmlIn.length / 1024).toFixed(0)}KB) ${urlShort}`);
    } else {
        onLog(`[page] fetch via browser ${urlShort}`);
        fetchRes = await fetchPage({
            url: canonicalUrl,
            browserFallbackCapture
        });
        if (String(fetchRes.fetchStrategy || '') === 'browser') {
            browserFallbackCountDelta += 1;
        }
        const htmlLen = String(fetchRes.html || '').length;
        onLog(`[page] fetch ${fetchRes.ok ? 'ok' : 'FAIL'} (${(htmlLen / 1024).toFixed(0)}KB, ${elapsed()}) ${urlShort}`);
    }

    if (!fetchRes.ok || !String(fetchRes.html || '').trim()) {
        const validation = { valid: false, errors: [String(fetchRes.error || 'fetch_failed')] };
        onLog(`[page] fetch failed: ${fetchRes.error || 'empty'} (${elapsed()}) ${urlShort}`);
        return {
            success: false,
            record: null,
            validation,
            qualityResult: null,
            extractResult: null,
            fetchRes,
            fetchFailed: true,
            browserFallbackCountDelta
        };
    }

    const dsl = extractionDsl != null ? extractionDsl : crawlSpecDetail.extractionDsl;

    const relayExtractor = crawlSpecDetail.enableRelayExtraction === true && typeof crawlSpecDetail.relayExtractor === 'function'
        ? crawlSpecDetail.relayExtractor
        : null;
    const relayRatio = ratioArg != null && Number.isFinite(Number(ratioArg))
        ? Number(ratioArg)
        : 0.3;

    const fieldNamesForHash = (Array.isArray(extractionSchema?.fields) ? extractionSchema.fields : [])
        .map((f) => String(f?.name || '').trim())
        .filter(Boolean);
    const dslKeys = dsl?.fields && typeof dsl.fields === 'object'
        ? Object.keys(dsl.fields).map((k) => String(k).trim()).filter(Boolean).sort().join('|')
        : '';
    const extractionGoalForHash = String(crawlSpecDetail.extractionGoal || '').trim();
    const crawlCodePlannerOn = Boolean(crawlSpecDetail.crawlCodePlanner?.ws);
    /** Crawl path: extraction must come from Code Planner (`runner.cli.code.plan`), not local heuristics. */
    const codePlannerExtractionOnly = crawlCodePlannerOn;
    const configHash = crypto.createHash('sha256')
        .update(JSON.stringify({
            url: canonicalUrl,
            fieldNames: fieldNamesForHash,
            minNonEmptyFields,
            minUsefulFieldRatio: ratioArg ?? null,
            dslKeys,
            enableRelay: Boolean(relayExtractor),
            extractionGoal: extractionGoalForHash,
            crawlCodePlanner: crawlCodePlannerOn ? 'on' : 'off'
        }))
        .digest('hex')
        .slice(0, 32);

    if (workspace?.readUrlArtifact) {
        const prevRaw = workspace.readUrlArtifact(canonicalUrl, 'extraction.json');
        if (prevRaw) {
            try {
                const prev = JSON.parse(prevRaw);
                if (
                    prev.configHash === configHash
                    && prev.validation?.valid === true
                    && prev.record
                    && typeof prev.record === 'object'
                ) {
                    const validation = {
                        valid: true,
                        errors: Array.isArray(prev.validation.errors) ? prev.validation.errors : [],
                        fieldCoverage: prev.validation.fieldCoverage || {}
                    };
                    const strat = String(prev.extractionStrategy || prev.strategy || '').trim() || 'resume_cache';
                    return {
                        success: true,
                        record: prev.record,
                        validation,
                        qualityResult: validation,
                        extractResult: {
                            ok: true,
                            record: prev.record,
                            strategy: strat,
                            compiledMarkdown: '',
                            compiledJson: null
                        },
                        fetchRes,
                        fetchFailed: false,
                        browserFallbackCountDelta,
                        resumedFromArtifact: true
                    };
                }
            } catch { /* continue full extract */ }
        }
    }

    const writeArtifacts = (htmlStr, extractResult, opts = {}) => {
        const { browserFb = false } = opts;
        if (!workspace?.writeUrlArtifact) return;
        try {
            workspace.writeUrlArtifact(canonicalUrl, browserFb ? 'raw-browser-fallback.html' : 'raw.html', htmlStr);
            if (extractResult.compiledMarkdown) {
                workspace.writeUrlArtifact(canonicalUrl, 'compiled.md', extractResult.compiledMarkdown);
            }
            if (extractResult.compiledJson) {
                workspace.writeUrlArtifact(
                    canonicalUrl,
                    'compiled.json',
                    JSON.stringify(extractResult.compiledJson, null, 2)
                );
            }
        } catch { /* non-fatal */ }
    };

    const seedRow = { SourceURL: canonicalUrl };
    const extractionGoalText = extractionGoalForHash
        || (fieldNamesForHash.length > 0 ? `Extract: ${fieldNamesForHash.join(', ')}` : 'Extract structured fields from this page per the schema.');

    const persistCodePlannerPageArtifacts = (info) => {
        if (!workspace?.writeUrlArtifact) return;
        try {
            workspace.writeUrlArtifact(canonicalUrl, 'code-planner.request.txt', String(info?.commandText || ''));
            let plannerJson = '';
            try {
                plannerJson = JSON.stringify(info?.plannerResult ?? null, null, 2);
            } catch {
                plannerJson = JSON.stringify({ error: 'planner_result_not_serializable' });
            }
            workspace.writeUrlArtifact(canonicalUrl, 'code-planner.planner-result.json', plannerJson);
            workspace.writeUrlArtifact(
                canonicalUrl,
                'code-planner.round-trip.meta.json',
                `${JSON.stringify({
                    ok: Boolean(info?.ok),
                    error: info?.error != null ? String(info.error) : null,
                    at: new Date().toISOString(),
                    scriptPreviewChars: info?.scriptPreview ? String(info.scriptPreview).length : 0
                }, null, 2)}\n`
            );
        } catch { /* non-fatal */ }
    };

    const mergeTableFirstRowToRecord = (columns, rows) => {
        const rowObj = {};
        const first = Array.isArray(rows) ? rows[0] : null;
        if (!Array.isArray(columns) || columns.length <= 0 || !first) return rowObj;
        if (Array.isArray(first)) {
            for (let i = 0; i < columns.length; i++) {
                const k = String(columns[i] || '').trim();
                if (k) rowObj[k] = first[i] != null ? String(first[i]) : '';
            }
        } else if (first && typeof first === 'object') {
            for (const k of columns) {
                const key = String(k || '').trim();
                if (key) rowObj[key] = first[key] != null ? String(first[key]) : '';
            }
        }
        return rowObj;
    };

    const tryCrawlCodePlannerExtract = async (htmlStr) => {
        const cp = crawlSpecDetail.crawlCodePlanner;
        if (!cp?.ws || typeof cp.ws.request !== 'function') return null;
        if (!workspace?.writeUrlArtifact || typeof workspace.resolvePageArtifactAbsPath !== 'function') return null;
        try {
            onLog(`[page] compile DOM → markdown (${elapsed()}) ${urlShort}`);
            const profile = String(taskPayload?.plannerDomCleanProfile || 'balanced').trim();
            const compiled = await compileDomCached(String(htmlStr || ''), { profile });
            const markdown = String(compiled?.markdown || '');
            if (!markdown.trim()) return null;
            onLog(`[page] DOM compiled (${(markdown.length / 1024).toFixed(0)}KB md, ${elapsed()}) ${urlShort}`);
            const mdRelName = 'code-planner-dom.md';
            workspace.writeUrlArtifact(canonicalUrl, mdRelName, markdown);
            const mdAbsPath = workspace.resolvePageArtifactAbsPath(canonicalUrl, mdRelName);
            const timeoutMs = Number.isFinite(Number(cp.timeoutMs)) && Number(cp.timeoutMs) >= 30_000
                ? Number(cp.timeoutMs)
                : resolveCodePlannerWallTimeoutMs();
            const fallbackPlannerHardTimeoutMs = Number.isFinite(Number(crawlSpecDetail?.fallbackPlannerHardTimeoutMs))
                ? Math.max(1_000, Math.min(timeoutMs, Math.floor(Number(crawlSpecDetail.fallbackPlannerHardTimeoutMs))))
                : Math.max(8_000, Math.min(timeoutMs, 45_000));
            const forceLog = crawlSpecDetail.forceCodePlannerInteractionLog !== false;
            const workspaceDirForCache = String(
                cp.workspaceDir || taskPayload?.extractionScriptCacheWorkspaceDir || ''
            ).trim();
            const extractionScriptCacheEnabled = taskPayload?.extractionScriptCacheEnabled !== false;
            const codePlannerSelfHealRounds = Number.isFinite(Number(crawlSpecDetail?.codePlannerSelfHealRounds))
                ? Math.max(1, Math.min(6, Math.floor(Number(crawlSpecDetail.codePlannerSelfHealRounds))))
                : 3;
            const fingerprint = buildPageFingerprint(canonicalUrl, compiled, extractionGoalText);
            const cacheKey = computeCacheKey(fingerprint);
            const plannerInFlightKey = `${fingerprint.urlPatternKey}|${fingerprint.goalHash}`;
            let seedExtractorScript = '';

            const runExtractorAndMerge = async (extractorScript) => {
                const exec = await runModelExtractorScriptInNode({
                    extractorScript,
                    contextPayload: {
                        goal: extractionGoalText,
                        url: canonicalUrl,
                        title: String(taskPayload?.pageTitle || '').trim(),
                        domLlmMarkdownText: markdown,
                        requiredFields: fieldNamesForHash
                    },
                    domLlmMarkdownFilePath: mdAbsPath,
                    timeoutMs: Math.min(120_000, Math.max(5_000, timeoutMs / 4))
                });
                if (!exec.ok) {
                    return { ok: false, error: String(exec.error || 'exec'), columns: [], rows: [] };
                }
                const { columns, rows } = normalizeModelExtractedTable(exec.output || {});
                if (!Array.isArray(columns) || columns.length <= 0 || !Array.isArray(rows) || rows.length <= 0) {
                    return { ok: false, error: 'no_tabular_rows', columns: [], rows: [] };
                }
                const rowObj = mergeTableFirstRowToRecord(columns, rows);
                const merged = mergeSeedWithRecord(seedRow, rowObj);
                if (!String(merged.SourceURL || '').trim()) merged.SourceURL = canonicalUrl;
                return { ok: true, merged, columns, rows };
            };

            const persistTopAiPlannerPageArtifacts = (info) => {
                if (!workspace?.writeUrlArtifact) return;
                try {
                    workspace.writeUrlArtifact(canonicalUrl, 'top-ai-planner.request.txt', String(info?.commandText || ''));
                    let plannerJson = '';
                    try {
                        plannerJson = JSON.stringify(info?.plannerResult ?? null, null, 2);
                    } catch {
                        plannerJson = JSON.stringify({ error: 'planner_result_not_serializable' });
                    }
                    workspace.writeUrlArtifact(canonicalUrl, 'top-ai-planner.result.json', plannerJson);
                    workspace.writeUrlArtifact(
                        canonicalUrl,
                        'top-ai-planner.meta.json',
                        `${JSON.stringify({
                            ok: Boolean(info?.ok),
                            reason: String(info?.reason || ''),
                            error: info?.error != null ? String(info.error) : null,
                            at: new Date().toISOString()
                        }, null, 2)}\n`
                    );
                } catch { /* non-fatal */ }
            };

            const normalizeTopAiParsedTable = (value) => {
                if (!value || typeof value !== 'object') return { columns: [], rows: [] };
                if (Array.isArray(value.columns) || Array.isArray(value.rows)) {
                    return normalizeModelExtractedTable(value);
                }
                if (value.data && typeof value.data === 'object') {
                    return normalizeTopAiParsedTable(value.data);
                }
                if (Array.isArray(value.records) && value.records.length > 0) {
                    const columns = fieldNamesForHash.length > 0
                        ? fieldNamesForHash
                        : Object.keys(value.records[0] || {}).map((k) => String(k || '').trim()).filter(Boolean);
                    const rows = value.records.map((row) => (
                        columns.map((k) => row && typeof row === 'object' ? String(row[k] ?? '') : '')
                    ));
                    return normalizeModelExtractedTable({ columns, rows });
                }
                return { columns: [], rows: [] };
            };

            const tryTopAiPlannerDirectParse = async (reason = '') => {
                let lastError = '';
                const maxAttempts = 3;
                for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
                    const directPrompt = [
                        `Goal: ${extractionGoalText}`,
                        '',
                        'Fallback mode: extractor_script generation/execution failed.',
                        'Read the FULL page markdown from context.domLlmMarkdownFilePath (preferred) or context.domLlmMarkdownText.',
                        'Return parsed tabular data directly as strict JSON object ONLY (no prose, no code fences):',
                        '{"columns":["FieldA","FieldB"],"rows":[["v1","v2"]]}',
                        '',
                        `context.domLlmMarkdownFilePath: ${mdAbsPath}`,
                        `context.domLlmMarkdownText (preview): ${truncateText(markdown, 6000)}`,
                        `requiredFields: ${JSON.stringify(fieldNamesForHash)}`,
                        '',
                        `attempt: ${attempt}/${maxAttempts}`,
                        attempt > 1
                            ? `IMPORTANT RETRY: Previous response was invalid (${lastError || 'non_json'}). Return ONLY a JSON object, starting with "{" and ending with "}".`
                            : 'IMPORTANT: Return JSON only.'
                    ].join('\n');
                    try {
                        onLog(`[page] extractor fallback → Top AI planner direct parse attempt ${attempt}/${maxAttempts} (${elapsed()}) ${urlShort}`);
                        const plannerResult = await withHardTimeout(
                            () => requestCodePlannerViaWs({
                                wsRequest: (action, payload, timeout) =>
                                    requestThroughDoorkeeperIfEnabled(cp.ws, action, payload, timeout),
                                userId: cp.userId ?? null,
                                commandText: directPrompt,
                                timeoutMs,
                                workspaceDir: String(cp.workspaceDir || '').trim(),
                                taskSessionId: String(cp.taskSessionId || '').trim(),
                                forceInteractionLog: forceLog
                            }),
                            fallbackPlannerHardTimeoutMs,
                            'top_ai_planner_hard_timeout'
                        );
                        const parsed = parsePlannerTabularPayload(plannerResult);
                        if (!parsed.ok) {
                            lastError = String(parsed.error || 'planner_answer_invalid_json');
                            persistTopAiPlannerPageArtifacts({
                                commandText: directPrompt,
                                plannerResult,
                                ok: false,
                                reason,
                                error: `attempt_${attempt}:${lastError}`
                            });
                            continue;
                        }
                        const { columns, rows } = normalizeTopAiParsedTable(parsed.value);
                        if (!Array.isArray(columns) || columns.length <= 0 || !Array.isArray(rows) || rows.length <= 0) {
                            lastError = 'no_tabular_rows';
                            persistTopAiPlannerPageArtifacts({
                                commandText: directPrompt,
                                plannerResult,
                                ok: false,
                                reason,
                                error: `attempt_${attempt}:${lastError}`
                            });
                            continue;
                        }
                        const rowObj = mergeTableFirstRowToRecord(columns, rows);
                        const merged = mergeSeedWithRecord(seedRow, rowObj);
                        if (!String(merged.SourceURL || '').trim()) merged.SourceURL = canonicalUrl;
                        persistTopAiPlannerPageArtifacts({
                            commandText: directPrompt,
                            plannerResult,
                            ok: true,
                            reason,
                            error: null
                        });
                        onLog(`[page] Top AI planner direct parse ok (attempt ${attempt}/${maxAttempts}, ${elapsed()}) ${urlShort}`);
                        return {
                            ok: true,
                            record: merged,
                            columns,
                            strategy: 'crawl_top_ai_planner_data',
                            compiledMarkdown: markdown,
                            compiledJson: compiled?.json ?? null
                        };
                    } catch (err) {
                        lastError = String(err?.message || err || 'top_ai_planner_direct_parse_failed');
                        if (lastError.includes('top_ai_planner_hard_timeout')) {
                            onLog(
                                `[page] Top AI planner direct parse timeout attempt ${attempt}/${maxAttempts} `
                                + `(${fallbackPlannerHardTimeoutMs}ms) ${urlShort}`
                            );
                        }
                        persistTopAiPlannerPageArtifacts({
                            commandText: directPrompt,
                            plannerResult: null,
                            ok: false,
                            reason,
                            error: `attempt_${attempt}:${lastError}`
                        });
                    }
                }
                onLog(`[page] Top AI planner direct parse FAIL (${lastError || 'unknown'}) ${urlShort}`);
                return null;
            };

            if (extractionScriptCacheEnabled && workspaceDirForCache) {
                const cached = lookupCachedScript(fingerprint, workspaceDirForCache);
                if (cached?.script) {
                    const kind = cached.fromFuzzy ? 'fuzzy' : 'exact';
                    onLog(`[page] extraction script cache HIT (${kind}, ${elapsed()}) ${urlShort}`);
                    const cachedRun = await runExtractorAndMerge(cached.script);
                    if (cachedRun.ok) {
                        const vQuick = validateExtractedRecordQuality({
                            record: cachedRun.merged,
                            extractionSchema,
                            minNonEmptyFields,
                            minUsefulFieldRatio: ratioArg
                        });
                        if (vQuick.valid) {
                            recordScriptOutcome(cached.cacheKey, true, workspaceDirForCache);
                            return {
                                ok: true,
                                record: cachedRun.merged,
                                columns: cachedRun.columns,
                                strategy: 'crawl_code_planner',
                                compiledMarkdown: markdown,
                                compiledJson: compiled?.json ?? null,
                                extractorScript: cached.script,
                                pageFingerprint: fingerprint,
                                cacheKey: cached.cacheKey,
                                extractionScriptCacheHit: true,
                                extractionScriptCacheWrite: false,
                                extractionScriptCacheWorkspaceDir: workspaceDirForCache
                            };
                        }
                        onLog(
                            `[page] cached script quality FAIL (${vQuick.errors.join(', ')}) → Code Planner (${elapsed()}) ${urlShort}`
                        );
                        recordScriptOutcome(cached.cacheKey, false, workspaceDirForCache);
                    } else {
                        onLog(
                            `[page] cached script exec FAIL (${cachedRun.error}) → Code Planner (${elapsed()}) ${urlShort}`
                        );
                        recordScriptOutcome(cached.cacheKey, false, workspaceDirForCache);
                    }
                    seedExtractorScript = cached.script;
                }
            }

            const trySharedScript = async (sharedScript, sourceLabel) => {
                const scriptText = String(sharedScript || '').trim();
                if (!scriptText) return null;
                onLog(`[page] ${sourceLabel} extractor script ready (${elapsed()}) ${urlShort}`);
                const sharedRun = await runExtractorAndMerge(scriptText);
                if (!sharedRun.ok) {
                    onLog(
                        `[page] ${sourceLabel} extractor script exec FAIL `
                        + `(${String(sharedRun.error || 'exec')}, ${elapsed()}) ${urlShort}`
                    );
                    return {
                        ok: false,
                        script: scriptText,
                        error: String(sharedRun.error || 'exec')
                    };
                }
                const sharedQuality = validateExtractedRecordQuality({
                    record: sharedRun.merged,
                    extractionSchema,
                    minNonEmptyFields,
                    minUsefulFieldRatio: ratioArg
                });
                if (!sharedQuality.valid) {
                    onLog(
                        `[page] ${sourceLabel} extractor quality FAIL `
                        + `(${sharedQuality.errors.join('; ')}, ${elapsed()}) ${urlShort}`
                    );
                    return {
                        ok: false,
                        script: scriptText,
                        error: sharedQuality.errors.join('; ')
                    };
                }
                return {
                    ok: true,
                    runOutcome: sharedRun,
                    script: scriptText
                };
            };
            const runPlannerSelfHeal = async (initialSeed = '') => {
                let runOutcome = null;
                let relayOutcome = null;
                let repairFeedback = '';
                let relayGoal = extractionGoalText;
                let lastRelayError = '';
                let localSeedExtractorScript = String(initialSeed || '');
                for (let round = 1; round <= codePlannerSelfHealRounds; round += 1) {
                    if (repairFeedback) {
                        relayGoal = [
                            extractionGoalText,
                            '',
                            `[Self-heal Correction ${round - 1}]`,
                            truncateText(repairFeedback, 1200)
                        ].join('\n');
                    }
                    onLog(
                        `[page] AI Code Planner relay → server round ${round}/${codePlannerSelfHealRounds} `
                        + `(${elapsed()}) ${urlShort}`
                    );
                    const relay = await relayExtractorScriptViaCodePlanner({
                        wsRequest: (action, payload, timeout) =>
                            requestThroughDoorkeeperIfEnabled(cp.ws, action, payload, timeout),
                        userId: cp.userId ?? null,
                        goal: relayGoal,
                        step: round,
                        pageUrl: canonicalUrl,
                        pageTitle: String(taskPayload?.pageTitle || '').trim(),
                        domLlmMarkdownFilePath: mdAbsPath,
                        domLlmMarkdownText: markdown,
                        memoryHint: { requiredFields: fieldNamesForHash },
                        seedExtractorScript: localSeedExtractorScript,
                        timeoutMs,
                        workspaceDir: String(cp.workspaceDir || '').trim(),
                        taskSessionId: String(cp.taskSessionId || '').trim(),
                        forceInteractionLog: forceLog,
                        persistCodePlannerRoundTrip: persistCodePlannerPageArtifacts
                    });
                    relayOutcome = relay;
                    if (!relay?.ok || !String(relay.script || '').trim()) {
                        lastRelayError = String(relay?.error || 'no_script');
                        onLog(
                            `[page] Code Planner relay FAIL round ${round}/${codePlannerSelfHealRounds} `
                            + `(${elapsed()}): ${lastRelayError} ${urlShort}`
                        );
                        if (round >= codePlannerSelfHealRounds) break;
                        repairFeedback = [
                            `Previous response did not include a valid extractor script (${lastRelayError}).`,
                            'Return only executable JavaScript extractor function body.',
                            'Do not output prose or JSON status objects.',
                            `Required fields: ${fieldNamesForHash.join(', ') || '(infer from goal)'}`
                        ].join(' ');
                        continue;
                    }
                    onLog(
                        `[page] Code Planner script received round ${round}/${codePlannerSelfHealRounds} `
                        + `(${String(relay.script || '').length} chars, ${elapsed()}) → executing ${urlShort}`
                    );
                    const freshRun = await runExtractorAndMerge(relay.script);
                    if (!freshRun.ok) {
                        onLog(
                            `[page] extractor script FAIL round ${round}/${codePlannerSelfHealRounds} `
                            + `(${elapsed()}): ${String(freshRun.error || 'exec')} ${urlShort}`
                        );
                        localSeedExtractorScript = String(relay.script || '');
                        repairFeedback = [
                            `Previous extractor script failed at runtime: ${String(freshRun.error || 'exec_failed')}.`,
                            'Revise the same script and return full replacement function body.',
                            `Required fields: ${fieldNamesForHash.join(', ') || '(infer from goal)'}`
                        ].join(' ');
                        if (round >= codePlannerSelfHealRounds) {
                            runOutcome = freshRun;
                            break;
                        }
                        continue;
                    }
                    const quality = validateExtractedRecordQuality({
                        record: freshRun.merged,
                        extractionSchema,
                        minNonEmptyFields,
                        minUsefulFieldRatio: ratioArg
                    });
                    if (!quality.valid) {
                        onLog(
                            `[page] extractor quality FAIL round ${round}/${codePlannerSelfHealRounds} `
                            + `(${elapsed()}): ${quality.errors.join('; ')} ${urlShort}`
                        );
                        localSeedExtractorScript = String(relay.script || '');
                        repairFeedback = [
                            `Previous extractor output failed quality checks: ${quality.errors.join('; ')}.`,
                            'Revise extraction logic to return non-empty tabular rows with required fields populated.',
                            `Required fields: ${fieldNamesForHash.join(', ') || '(infer from goal)'}`
                        ].join(' ');
                        if (round >= codePlannerSelfHealRounds) {
                            runOutcome = freshRun;
                            break;
                        }
                        continue;
                    }
                    runOutcome = freshRun;
                    localSeedExtractorScript = String(relay.script || localSeedExtractorScript || '');
                    break;
                }
                return {
                    relayOutcome,
                    runOutcome,
                    script: String(relayOutcome?.script || localSeedExtractorScript || ''),
                    lastRelayError
                };
            };

            let runOutcome = null;
            let relayOutcome = null;
            const sharedPlannerRun = plannerInFlightKey ? inFlightPlannerScriptByCacheKey.get(plannerInFlightKey) : null;
            if (sharedPlannerRun) {
                onLog(`[page] wait for in-flight extractor script (${elapsed()}) ${urlShort}`);
                const sharedResult = await sharedPlannerRun.catch(() => null);
                const sharedAttempt = await trySharedScript(sharedResult?.script, 'in-flight');
                if (sharedAttempt?.ok) {
                    runOutcome = sharedAttempt.runOutcome;
                    relayOutcome = sharedResult?.relayOutcome || relayOutcome;
                } else if (sharedAttempt?.script) {
                    seedExtractorScript = sharedAttempt.script;
                }
            }

            if (!runOutcome) {
                let plannerRunPromise = null;
                if (plannerInFlightKey) {
                    plannerRunPromise = Promise.resolve().then(() => runPlannerSelfHeal(seedExtractorScript));
                    inFlightPlannerScriptByCacheKey.set(plannerInFlightKey, plannerRunPromise);
                }
                let plannerRunResult = null;
                try {
                    plannerRunResult = plannerRunPromise
                        ? await plannerRunPromise
                        : await runPlannerSelfHeal(seedExtractorScript);
                } finally {
                    if (plannerRunPromise && inFlightPlannerScriptByCacheKey.get(plannerInFlightKey) === plannerRunPromise) {
                        inFlightPlannerScriptByCacheKey.delete(plannerInFlightKey);
                    }
                }
                relayOutcome = plannerRunResult?.relayOutcome || relayOutcome;
                const localPlannerScript = String(plannerRunResult?.script || '');
                if (plannerRunResult?.runOutcome?.ok) {
                    runOutcome = plannerRunResult.runOutcome;
                } else if (localPlannerScript) {
                    seedExtractorScript = localPlannerScript;
                }
            }
            if (!runOutcome?.ok) {
                const fallbackReason = !relayOutcome?.ok || !String(relayOutcome?.script || '').trim()
                    ? 'code_planner_no_script'
                    : 'code_planner_script_exec_failed';
                const fallback = await tryTopAiPlannerDirectParse(fallbackReason);
                return fallback || null;
            }
            onLog(`[page] extractor script ok (${elapsed()}) ${urlShort}`);
            return {
                ok: true,
                record: runOutcome.merged,
                columns: runOutcome.columns,
                strategy: 'crawl_code_planner',
                compiledMarkdown: markdown,
                compiledJson: compiled?.json ?? null,
                extractorScript: String(relayOutcome?.script || ''),
                pageFingerprint: fingerprint,
                cacheKey,
                extractionScriptCacheHit: false,
                extractionScriptCacheWrite: Boolean(workspaceDirForCache),
                extractionScriptCacheWorkspaceDir: workspaceDirForCache
            };
        } catch (err) {
            onLog(`[processHtmlPage] crawl Code Planner error: ${String(err?.message || err)}`);
            return null;
        }
    };

    onLog(`[page] extract via ${crawlCodePlannerOn ? 'Code Planner' : 'heuristic'} (${elapsed()}) ${urlShort}`);
    let extractResult = await tryCrawlCodePlannerExtract(fetchRes.html);
    if (!extractResult && !codePlannerExtractionOnly) {
        onLog(`[page] Code Planner unavailable, heuristic extract (${elapsed()}) ${urlShort}`);
        extractResult = await extractRecordFromHtml({
            html: fetchRes.html,
            url: canonicalUrl,
            finalUrl: fetchRes.finalUrl,
            extractionSchema,
            seedRow,
            taskPayload,
            extractionDsl: dsl,
            relayExtractor,
            relayMinUsefulFieldRatio: relayRatio
        });
    }
    if (!extractResult && codePlannerExtractionOnly) {
        let md = '';
        let cj = null;
        try {
            const prof = String(taskPayload?.plannerDomCleanProfile || 'balanced').trim();
            const compiled = await compileDomCached(String(fetchRes.html || ''), { profile: prof });
            md = String(compiled?.markdown || '');
            cj = compiled?.json ?? null;
        } catch { /* keep empty */ }
        extractResult = {
            ok: false,
            record: { ...seedRow },
            strategy: 'crawl_code_planner_failed',
            compiledMarkdown: md,
            compiledJson: cj
        };
        onLog(`[page] Code Planner required but failed; no heuristic fallback (${elapsed()}) ${urlShort}`);
    }
    const strategy = String(extractResult?.strategy || '').trim();
    onLog(`[page] extract done strategy=${strategy} (${elapsed()}) ${urlShort}`);
    let rec = extractResult.record;
    let usedBrowserFallbackArtifact = false;
    writeArtifacts(String(fetchRes.html || ''), extractResult, { browserFb: false });

    onLog(`[page] validate quality (${elapsed()}) ${urlShort}`);
    let validation = validateExtractedRecordQuality({
        record: rec,
        extractionSchema,
        minNonEmptyFields,
        minUsefulFieldRatio: ratioArg
    });
    onLog(`[page] validate ${validation.valid ? 'PASS' : 'FAIL'} (${elapsed()}) ${urlShort}`);

    const cls = classifyHtmlForPageExtraction(String(fetchRes.html || ''));
    const weakHtml = cls === 'sparse' || cls === 'empty' || cls === 'client_rendered_hint';
    const qualityFallbackEligible = !validation.valid && !weakHtml;
    const htmlLen = String(fetchRes.html || '').length;
    const mdLen = String(extractResult.compiledMarkdown || '').length;
    const thinContent = htmlLen > 10000 && mdLen < 200;
    if (
        (weakHtml || qualityFallbackEligible || thinContent)
        && typeof browserFallbackCapture === 'function'
        && (attemptsBeforeExtract || 0) < maxRetries
        && String(fetchRes.fetchStrategy || '') !== 'browser_fallback'
    ) {
        try {
            const reason = weakHtml ? 'weak HTML' : thinContent ? 'thin content' : 'quality fallback';
            onLog(`[page] ${reason} → browser re-fetch (${elapsed()}) ${urlShort}`);
            const fb = await browserFallbackCapture(canonicalUrl);
            const fbHtml = String(fb?.html || '').trim();
            if (fbHtml) {
                browserFallbackCountDelta += 1;
                onLog(`[page] browser re-fetch ok (${(fbHtml.length / 1024).toFixed(0)}KB, ${elapsed()}) → re-extract ${urlShort}`);
                const fbPlanner = await tryCrawlCodePlannerExtract(fbHtml);
                if (fbPlanner) {
                    extractResult = fbPlanner;
                } else if (!codePlannerExtractionOnly) {
                    extractResult = await extractRecordFromHtml({
                        html: fbHtml,
                        url: canonicalUrl,
                        finalUrl: String(fb?.finalUrl || fetchRes.finalUrl),
                        extractionSchema,
                        seedRow,
                        taskPayload,
                        extractionDsl: dsl,
                        relayExtractor,
                        relayMinUsefulFieldRatio: relayRatio
                    });
                } else {
                    let md = '';
                    let cj = null;
                    try {
                        const prof = String(taskPayload?.plannerDomCleanProfile || 'balanced').trim();
                        const compiled = await compileDomCached(String(fbHtml || ''), { profile: prof });
                        md = String(compiled?.markdown || '');
                        cj = compiled?.json ?? null;
                    } catch { /* */ }
                    extractResult = {
                        ok: false,
                        record: { ...seedRow },
                        strategy: 'crawl_code_planner_failed',
                        compiledMarkdown: md,
                        compiledJson: cj
                    };
                }
                rec = extractResult.record;
                validation = validateExtractedRecordQuality({
                    record: rec,
                    extractionSchema,
                    minNonEmptyFields,
                    minUsefulFieldRatio: ratioArg
                });
                usedBrowserFallbackArtifact = true;
                writeArtifacts(fbHtml, extractResult, { browserFb: true });
            }
        } catch { /* ignore */ }
    }

    if (
        validation.valid
        && extractResult?.extractorScript
        && extractResult?.extractionScriptCacheWrite
        && extractResult?.pageFingerprint
        && String(extractResult?.extractionScriptCacheWorkspaceDir || '').trim()
    ) {
        try {
            writeCachedScript({
                fingerprint: extractResult.pageFingerprint,
                script: extractResult.extractorScript,
                columns: extractResult.columns,
                validationStats: {
                    valid: validation.valid,
                    errors: validation.errors,
                    fieldCoverage: validation.fieldCoverage || {}
                }
            }, extractResult.extractionScriptCacheWorkspaceDir);
        } catch { /* non-fatal */ }
    }

    if (workspace?.writeUrlArtifact) {
        try {
            workspace.writeUrlArtifact(canonicalUrl, 'extraction.json', JSON.stringify({
                record: rec,
                strategy: extractResult.strategy,
                extractionStrategy: extractResult.strategy,
                url: canonicalUrl,
                browserFallback: usedBrowserFallbackArtifact,
                configHash,
                validation: {
                    valid: validation.valid,
                    errors: validation.errors,
                    fieldCoverage: validation.fieldCoverage || {}
                },
                at: new Date().toISOString()
            }, null, 2));
        } catch { /* non-fatal */ }
    }

    if (workspace?.writeUrlArtifact) {
        try {
            workspace.writeUrlArtifact(
                canonicalUrl,
                'extractor-pipeline.json',
                `${JSON.stringify({
                    extractionStrategy: extractResult.strategy,
                    fetchStrategy: fetchRes?.fetchStrategy || null,
                    browserFallbackArtifact: usedBrowserFallbackArtifact,
                    resumedFromArtifact,
                    configHash,
                    url: canonicalUrl,
                    extractionScriptCacheHit: Boolean(extractResult.extractionScriptCacheHit),
                    extractionScriptCacheWrite: Boolean(extractResult.extractionScriptCacheWrite),
                    at: new Date().toISOString()
                }, null, 2)}\n`
            );
        } catch { /* non-fatal */ }
    }

    return {
        success: Boolean(validation.valid),
        record: rec,
        validation,
        qualityResult: validation,
        extractResult,
        fetchRes,
        fetchFailed: false,
        browserFallbackCountDelta,
        resumedFromArtifact
    };
};

/**
 * Turn Code Planner tabular output into absolute URLs (url-listing crawl).
 * @param {string[]} columns
 * @param {unknown[]} rows
 * @param {string} baseUrl
 * @returns {string[]}
 */
export const collectUrlsFromPlannerTable = (columns, rows, baseUrl) => {
    const cols = Array.isArray(columns) ? columns.map((c) => String(c || '').trim()) : [];
    const preferIdx = cols.findIndex((c) => /^url$/i.test(c) || /^link$/i.test(c) || /href/i.test(c));
    const idx = preferIdx >= 0 ? preferIdx : 0;
    let origin = '';
    try {
        origin = new URL(String(baseUrl || '').trim()).origin;
    } catch {
        origin = '';
    }
    const seen = new Set();
    const out = [];
    for (const row of rows || []) {
        let cell = '';
        if (Array.isArray(row)) {
            cell = row[idx] != null ? row[idx] : (row[0] != null ? row[0] : '');
        } else if (row && typeof row === 'object') {
            const key = cols[idx] || cols[0];
            if (key) cell = row[key];
        }
        let u = String(cell || '').trim();
        if (!u) continue;
        if (u.startsWith('//')) u = `https:${u}`;
        if (u.startsWith('/') && origin) u = `${origin}${u.split('#')[0]}`;
        else u = u.split('#')[0];
        if (!/^https?:\/\//i.test(u)) continue;
        if (seen.has(u)) continue;
        seen.add(u);
        out.push(u);
    }
    return out;
};

/**
 * Code Planner path for **url-listing** strategy: one relay that returns many `{ URL }` rows from listing markdown.
 * Persists `url-listing.extractor-script.js` and Code Planner artifacts under the crawl workspace page slug.
 * @param {{
 *   html: string,
 *   pageUrl: string,
 *   userGoal: string,
 *   crawlCodePlanner: object,
 *   taskPayload?: object,
 *   workspace: object,
 *   onLog?: (s: string) => void
 * }} opts
 * @returns {Promise<{ ok: boolean, urls: string[], script?: string, error?: string }>}
 */
export const extractUrlListViaCodePlannerFromHtml = async ({
    html = '',
    pageUrl = '',
    userGoal = '',
    crawlCodePlanner = null,
    taskPayload = {},
    workspace = null,
    onLog = () => {}
} = {}) => {
    const canonicalUrl = String(pageUrl || '').trim();
    const htmlStr = String(html || '').trim();
    if (!htmlStr || !canonicalUrl) {
        return { ok: false, urls: [], error: 'missing_html_or_url' };
    }
    const cp = crawlCodePlanner;
    if (!cp?.ws || typeof cp.ws.request !== 'function') {
        return { ok: false, urls: [], error: 'no_code_planner' };
    }
    if (!workspace?.writeUrlArtifact || typeof workspace.resolvePageArtifactAbsPath !== 'function') {
        return { ok: false, urls: [], error: 'no_workspace' };
    }

    const extractionGoalText = [
        String(userGoal || '').trim(),
        '',
        'Task: Write a JavaScript extractor that runs in Node and returns `{ columns: ["URL"], rows: [[url1], [url2], ...] }`.',
        'Each row is one absolute https URL for a distinct detail / exhibitor / profile page linked from this listing.',
        'Exclude the listing page itself, login/register/cart/checkout, and duplicates. Use only context.domLlmMarkdownText.'
    ].join('\n');

    const persistCodePlannerPageArtifacts = (info) => {
        try {
            workspace.writeUrlArtifact(canonicalUrl, 'code-planner.request.txt', String(info?.commandText || ''));
            let plannerJson = '';
            try {
                plannerJson = JSON.stringify(info?.plannerResult ?? null, null, 2);
            } catch {
                plannerJson = JSON.stringify({ error: 'planner_result_not_serializable' });
            }
            workspace.writeUrlArtifact(canonicalUrl, 'code-planner.planner-result.json', plannerJson);
            workspace.writeUrlArtifact(
                canonicalUrl,
                'code-planner.round-trip.meta.json',
                `${JSON.stringify({
                    ok: Boolean(info?.ok),
                    error: info?.error != null ? String(info.error) : null,
                    kind: 'url_listing',
                    at: new Date().toISOString()
                }, null, 2)}\n`
            );
        } catch { /* non-fatal */ }
    };

    const persistTopAiPlannerPageArtifacts = (info) => {
        try {
            workspace.writeUrlArtifact(canonicalUrl, 'top-ai-planner.request.txt', String(info?.commandText || ''));
            let plannerJson = '';
            try {
                plannerJson = JSON.stringify(info?.plannerResult ?? null, null, 2);
            } catch {
                plannerJson = JSON.stringify({ error: 'planner_result_not_serializable' });
            }
            workspace.writeUrlArtifact(canonicalUrl, 'top-ai-planner.result.json', plannerJson);
            workspace.writeUrlArtifact(
                canonicalUrl,
                'top-ai-planner.meta.json',
                `${JSON.stringify({
                    ok: Boolean(info?.ok),
                    reason: String(info?.reason || ''),
                    error: info?.error != null ? String(info.error) : null,
                    kind: 'url_listing',
                    at: new Date().toISOString()
                }, null, 2)}\n`
            );
        } catch { /* non-fatal */ }
    };

    try {
        const profile = String(taskPayload?.plannerDomCleanProfile || 'balanced').trim();
        const compiled = await compileDomCached(htmlStr, { profile });
        const markdown = String(compiled?.markdown || '');
        if (!markdown.trim()) {
            return { ok: false, urls: [], error: 'empty_markdown' };
        }
        const mdRel = 'code-planner-dom.md';
        workspace.writeUrlArtifact(canonicalUrl, mdRel, markdown);
        const mdAbsPath = workspace.resolvePageArtifactAbsPath(canonicalUrl, mdRel);
        const timeoutMs = Number.isFinite(Number(cp.timeoutMs)) && Number(cp.timeoutMs) >= 30_000
            ? Number(cp.timeoutMs)
            : resolveCodePlannerWallTimeoutMs();
        const fallbackPlannerHardTimeoutMs = Number.isFinite(Number(cp?.fallbackPlannerHardTimeoutMs))
            ? Math.max(1_000, Math.min(timeoutMs, Math.floor(Number(cp.fallbackPlannerHardTimeoutMs))))
            : Math.max(8_000, Math.min(timeoutMs, 45_000));
        const forceLog = cp.forceCodePlannerInteractionLog !== false;

        const tryTopAiPlannerDirectUrlParse = async (reason = '') => {
            let lastError = '';
            const maxAttempts = 3;
            for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
                const directPrompt = [
                    `Goal: ${extractionGoalText}`,
                    '',
                    'Fallback mode: extractor_script generation/execution failed.',
                    'Read the full page markdown from context.domLlmMarkdownFilePath (preferred) or context.domLlmMarkdownText.',
                    'Return strict JSON object ONLY (no prose, no code fences):',
                    '{"columns":["URL"],"rows":[["https://example.com/detail"]]}',
                    '',
                    `context.domLlmMarkdownFilePath: ${mdAbsPath}`,
                    `context.domLlmMarkdownText (preview): ${truncateText(markdown, 6000)}`,
                    'requiredFields: ["URL"]',
                    '',
                    `attempt: ${attempt}/${maxAttempts}`,
                    attempt > 1
                        ? `IMPORTANT RETRY: Previous response was invalid (${lastError || 'non_json'}). Return ONLY a JSON object.`
                        : 'IMPORTANT: Return JSON only.'
                ].join('\n');
                try {
                    const plannerResult = await withHardTimeout(
                        () => requestCodePlannerViaWs({
                            wsRequest: (action, payload, timeout) =>
                                requestThroughDoorkeeperIfEnabled(cp.ws, action, payload, timeout),
                            userId: cp.userId ?? null,
                            commandText: directPrompt,
                            timeoutMs,
                            workspaceDir: String(cp.workspaceDir || '').trim(),
                            taskSessionId: String(cp.taskSessionId || '').trim(),
                            forceInteractionLog: forceLog
                        }),
                        fallbackPlannerHardTimeoutMs,
                        'top_ai_planner_hard_timeout'
                    );
                    const parsed = parsePlannerTabularPayload(plannerResult);
                    if (!parsed.ok) {
                        lastError = String(parsed.error || 'planner_answer_invalid_json');
                        persistTopAiPlannerPageArtifacts({
                            commandText: directPrompt,
                            plannerResult,
                            ok: false,
                            reason,
                            error: `attempt_${attempt}:${lastError}`
                        });
                        continue;
                    }
                    const { columns, rows } = normalizeModelExtractedTable(parsed.value || {});
                    const urls = collectUrlsFromPlannerTable(columns, rows, canonicalUrl);
                    if (urls.length <= 0) {
                        lastError = 'no_urls_in_table';
                        persistTopAiPlannerPageArtifacts({
                            commandText: directPrompt,
                            plannerResult,
                            ok: false,
                            reason,
                            error: `attempt_${attempt}:${lastError}`
                        });
                        continue;
                    }
                    persistTopAiPlannerPageArtifacts({
                        commandText: directPrompt,
                        plannerResult,
                        ok: true,
                        reason,
                        error: null
                    });
                    return { ok: true, urls };
                } catch (err) {
                    lastError = String(err?.message || err || 'top_ai_url_parse_failed');
                    if (lastError.includes('top_ai_planner_hard_timeout')) {
                        onLog(
                            `[url-listing CP] Top AI planner direct parse timeout attempt ${attempt}/${maxAttempts} `
                            + `(${fallbackPlannerHardTimeoutMs}ms) ${summarizeUrlForLog(canonicalUrl)}`
                        );
                    }
                    persistTopAiPlannerPageArtifacts({
                        commandText: directPrompt,
                        plannerResult: null,
                        ok: false,
                        reason,
                        error: `attempt_${attempt}:${lastError}`
                    });
                }
            }
            return { ok: false, urls: [], error: lastError || 'top_ai_parse_failed' };
        };

        const relay = await relayExtractorScriptViaCodePlanner({
            wsRequest: (action, payload, timeout) =>
                requestThroughDoorkeeperIfEnabled(cp.ws, action, payload, timeout),
            userId: cp.userId ?? null,
            goal: extractionGoalText,
            step: 1,
            pageUrl: canonicalUrl,
            pageTitle: String(taskPayload?.pageTitle || '').trim(),
            domLlmMarkdownFilePath: mdAbsPath,
            domLlmMarkdownText: markdown,
            memoryHint: { requiredFields: ['URL'] },
            seedExtractorScript: '',
            timeoutMs,
            workspaceDir: String(cp.workspaceDir || '').trim(),
            taskSessionId: String(cp.taskSessionId || '').trim(),
            forceInteractionLog: forceLog,
            persistCodePlannerRoundTrip: persistCodePlannerPageArtifacts
        });
        if (!relay?.ok || !String(relay.script || '').trim()) {
            onLog(`[url-listing CP] relay failed: ${String(relay?.error || 'no_script')}`);
            const fallback = await tryTopAiPlannerDirectUrlParse('code_planner_no_script');
            if (fallback.ok) return { ok: true, urls: fallback.urls, script: '' };
            return { ok: false, urls: [], error: String(relay?.error || fallback.error || 'relay_failed') };
        }
        workspace.writeUrlArtifact(canonicalUrl, 'url-listing.extractor-script.js', String(relay.script));
        const exec = await runModelExtractorScriptInNode({
            extractorScript: relay.script,
            contextPayload: {
                goal: extractionGoalText,
                url: canonicalUrl,
                title: String(taskPayload?.pageTitle || '').trim(),
                domLlmMarkdownText: markdown,
                requiredFields: ['URL']
            },
            domLlmMarkdownFilePath: mdAbsPath,
            timeoutMs: Math.min(120_000, Math.max(5_000, timeoutMs / 4))
        });
        if (!exec.ok) {
            onLog(`[url-listing CP] script exec failed: ${String(exec.error || 'exec')}`);
            const fallback = await tryTopAiPlannerDirectUrlParse('code_planner_script_exec_failed');
            if (fallback.ok) return { ok: true, urls: fallback.urls, script: String(relay.script || '') };
            return { ok: false, urls: [], error: String(exec.error || fallback.error || 'exec_failed') };
        }
        const { columns, rows } = normalizeModelExtractedTable(exec.output || {});
        const urls = collectUrlsFromPlannerTable(columns, rows, canonicalUrl);
        if (urls.length <= 0) {
            onLog('[url-listing CP] table had no URL rows');
            return { ok: false, urls: [], error: 'no_urls_in_table' };
        }
        return { ok: true, urls, script: String(relay.script || '') };
    } catch (err) {
        const msg = String(err?.message || err);
        onLog(`[url-listing CP] ${msg.slice(0, 240)}`);
        return { ok: false, urls: [], error: msg };
    }
};
