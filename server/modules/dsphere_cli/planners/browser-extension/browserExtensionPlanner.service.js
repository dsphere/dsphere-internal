import { TextEncoder } from 'util';
import * as browserWorkflowRecordingService from '../../extension/browserWorkflowRecording.service.js';
import {
    callAiModel,
    getActiveAiModel,
    getAllActiveAiModels,
    getAiModelForModule
} from '../../../../utils/aiModelHelper.js';
import { requireTenantId } from '../../../../utils/tenantScope.js';
import { parseJsonObjectFromText } from '../../shared/dspherecli.shared.js';
import {
    storeExtensionPlannerDom,
    getExtensionPlannerDom,
    normalizePageUrlForPlannerDomCache
} from '../../extension/dspherecli.plannerDomCache.js';
import { storePlannerTerminalTabularForBridge } from '../../extension/dspherecli.plannerTerminalTabular.js';
import { resolveExtensionAutomationMode } from '../../extension/dspherecli.extensionAutomationMode.js';
import { tryExtensionDeterministicExtract } from '../../extension/dspherecli.extensionDeterministicExtract.js';

const EXTENSION_EMIT_MAX_ROWS = 2000;
const EXTENSION_EMIT_MAX_CELL = 8000;
const EXTENSION_EMIT_MAX_COLS = 64;
const EXTENSION_EXTRACTOR_SCRIPT_MAX_LEN = 24000;
const EXTENSION_MICRO_STEP_CACHE_MAX = 300;
const extensionMicroStepCache = new Map();

const resolveExtensionPlanAiTimeoutMs = () => {
    const n = Number(process.env.DSPHERE_EXTENSION_PLAN_AI_TIMEOUT_MS);
    if (Number.isFinite(n) && n >= 30_000) return Math.min(n, 600_000);
    return 240_000;
};

const resolveExtensionPlanAiMaxRetries = () => {
    const n = Number(process.env.DSPHERE_EXTENSION_PLAN_AI_MAX_RETRIES);
    if (Number.isFinite(n) && n >= 0 && n <= 5) return Math.floor(n);
    return 0;
};

const resolvePlannerModelDomMaxUtf8Bytes = () => {
    const n = Number(process.env.DSPHERE_EXTENSION_PLANNER_MODEL_DOM_MAX_UTF8_BYTES);
    if (Number.isFinite(n) && n >= 8_192) return Math.min(Math.floor(n), 2_000_000);
    return 5_000;
};

const truncateUtf8StringToMaxBytes = (str, maxBytes) => {
    const s = String(str ?? '');
    const enc = new TextEncoder();
    const fullLen = enc.encode(s).length;
    if (fullLen <= maxBytes) {
        return { text: s, truncated: false, byteLength: fullLen };
    }
    let lo = 0;
    let hi = s.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (enc.encode(s.slice(0, mid)).length <= maxBytes) lo = mid;
        else hi = mid - 1;
    }
    const text = s.slice(0, lo);
    return { text, truncated: true, byteLength: enc.encode(text).length };
};

const buildExtensionPlannerMicroStepCacheKey = ({
    goal = '',
    pageUrl = '',
    automationMode = '',
    modelDomExtraction = false,
    crawlFanoutMode = false,
    pageContext = {}
} = {}) => {
    const snapshotMeta = pageContext && typeof pageContext === 'object' ? pageContext.domSnapshotMeta : null;
    const domSig = String(
        snapshotMeta?.domHash
        || snapshotMeta?.cleanedDomHash
        || snapshotMeta?.domChecksum
        || ''
    ).trim();
    const domLen = String(pageContext?.domHtml || '').length;
    return JSON.stringify({
        goal: String(goal || '').trim().slice(0, 400),
        pageUrl: String(pageUrl || '').trim().slice(0, 300),
        automationMode: String(automationMode || '').trim(),
        modelDomExtraction: Boolean(modelDomExtraction),
        crawlFanoutMode: Boolean(crawlFanoutMode),
        domSig: domSig || `len:${domLen}`
    });
};

const getExtensionPlannerMicroStepCacheHit = (cacheKey) => {
    const key = String(cacheKey || '').trim();
    if (!key) return null;
    const hit = extensionMicroStepCache.get(key);
    if (!hit || typeof hit !== 'object') return null;
    hit.lastHitAt = Date.now();
    return hit;
};

const _setExtensionPlannerMicroStepCache = (cacheKey, value) => {
    const key = String(cacheKey || '').trim();
    if (!key || !value || typeof value !== 'object') return;
    extensionMicroStepCache.set(key, { ...value, cachedAt: Date.now(), lastHitAt: Date.now() });
    if (extensionMicroStepCache.size <= EXTENSION_MICRO_STEP_CACHE_MAX) return;
    const oldest = [...extensionMicroStepCache.entries()]
        .sort((a, b) => Number(a?.[1]?.lastHitAt || 0) - Number(b?.[1]?.lastHitAt || 0))
        .slice(0, Math.max(1, extensionMicroStepCache.size - EXTENSION_MICRO_STEP_CACHE_MAX));
    for (const [k] of oldest) extensionMicroStepCache.delete(k);
};

const buildPageContextForExtensionPlannerModel = (pageContext, modelDomExtraction) => {
    if (!modelDomExtraction || !pageContext || typeof pageContext !== 'object') {
        return pageContext;
    }
    const enc = new TextEncoder();
    const maxBytes = resolvePlannerModelDomMaxUtf8Bytes();
    const out = { ...pageContext };
    const structured = String(pageContext.domLlmStructuredText || '').trim();
    const md = String(pageContext.domLlmMarkdownText || '').trim();
    const preferred = structured || md;
    const source = structured ? 'domLlmStructuredText' : (md ? 'domLlmMarkdownText' : 'none');
    delete out.domHtml;
    delete out.domHtmlSegments;
    if (!preferred) {
        out.plannerDomModelTruncated = false;
        out.plannerDomModelOriginalUtf8Bytes = 0;
        out.plannerDomModelSentUtf8Bytes = 0;
        out.plannerDomModelSupplyNote = 'No LLM-ready planner DOM text available in this step.';
        return out;
    }
    const origBytes = enc.encode(preferred).length;
    const { text, truncated, byteLength } = truncateUtf8StringToMaxBytes(preferred, maxBytes);
    if (structured) out.domLlmStructuredText = text;
    else out.domLlmMarkdownText = text;
    out.plannerDomModelSource = source;
    out.plannerDomModelTruncated = truncated;
    out.plannerDomModelOriginalUtf8Bytes = origBytes;
    out.plannerDomModelSentUtf8Bytes = byteLength;
    out.plannerDomModelSupplyNote
        = 'Planner payload uses LLM-ready markdown/structured text only; raw domHtml is omitted. Extractor execution still runs on archived full cleaned DOM locally.';
    return out;
};

const yieldEventLoopTick = () => new Promise((resolve) => setImmediate(resolve));

const normalizeExtensionEmitExtractedTable = (columnHeaders, rawRows) => {
    let headers = Array.isArray(columnHeaders)
        ? columnHeaders.map((c) => String(c ?? '').trim()).filter(Boolean).slice(0, EXTENSION_EMIT_MAX_COLS)
        : [];
    const list = Array.isArray(rawRows) ? rawRows.slice(0, EXTENSION_EMIT_MAX_ROWS) : [];
    const rows = [];
    for (const row of list) {
        if (Array.isArray(row)) {
            rows.push(row.map((cell) => String(cell ?? '').trim().slice(0, EXTENSION_EMIT_MAX_CELL)));
            continue;
        }
        if (row && typeof row === 'object') {
            if (headers.length <= 0) {
                headers = Object.keys(row)
                    .map((k) => String(k).trim())
                    .filter(Boolean)
                    .slice(0, EXTENSION_EMIT_MAX_COLS);
            }
            rows.push(headers.map((h) => String(row[h] ?? '').trim().slice(0, EXTENSION_EMIT_MAX_CELL)));
            continue;
        }
        rows.push([]);
    }
    return { columns: headers, rows };
};

const resolveDsphereCliPlannerModel = async (endpointModuleKey, tenantId) => {
    const viaDefault = async () => {
        const { model } = await getAiModelForModule(
            'dsphere_cli_default',
            () => getActiveAiModel('dsphere_cli', tenantId),
            'dsphere_cli',
            tenantId
        );
        return model;
    };
    const { model } = await getAiModelForModule(endpointModuleKey, viaDefault, 'dsphere_cli', tenantId);
    return model;
};

const mergePlannerModelFromActiveList = (model, activeModels) => {
    if (!model || !Array.isArray(activeModels)) return model;
    const found = activeModels.find((m) => m && m.id === model.id);
    return found || model;
};

export const decideBrowserAutomationStep = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'decideBrowserAutomationStep');
    const goal = String(payload?.goal || '').trim();
    if (!goal) throw new Error('goal is required');
    const plan = String(payload?.plan || '').trim();
    const lastError = String(payload?.lastError || '').trim();
    const history = Array.isArray(payload?.history) ? payload.history.slice(-8) : [];
    const snapshot = payload?.snapshot && typeof payload.snapshot === 'object' ? payload.snapshot : {};

    const selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_browser_plan', tid);
    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere Browser Automation decision engine.',
                'You must return strict JSON only.',
                'Return exactly one object with keys: action, result.',
                'action schema:',
                '- type: goto|click|type|wait|extract|finish',
                '- url?: string',
                '- selector?: string',
                '- text?: string',
                '- ms?: number',
                'result schema:',
                '- summary: string',
                '- items: array',
                '- items element schema when returning ranked list data:',
                '  { rank?: number, name: string, handle: string, followers: number, sourceUrl: string }',
                'Rules:',
                '- If target site is unknown, first step should be goto with best URL.',
                '- Use selectors from snapshot only when possible.',
                '- If task is complete, return type=finish with final items.',
                '- Avoid repetitive loops. Do not repeat the same click/type/goto action more than 2 times in a row.',
                '- If repeated actions are failing or no new information is found, switch strategy (new URL/new selector) or finish with best-effort results.',
                '- If evidence already contains 5 or more valid ranked candidates, return finish immediately with top 5 sorted by followers desc.',
                '- Never return markdown fences.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({
                goal,
                plan,
                lastError,
                history,
                snapshot
            })
        }
    ];

    const aiText = await callAiModel(selectedModel, messages, {
        temperature: 0.1,
        max_tokens: 1800,
        _meta: { operation: 'decide_browser_automation_step' }
    });
    const parsed = parseJsonObjectFromText(aiText);
    if (!parsed || typeof parsed !== 'object') {
        throw new Error('AI returned non-JSON response for browser step.');
    }
    const action = parsed?.action && typeof parsed.action === 'object' ? parsed.action : {};
    const result = parsed?.result && typeof parsed.result === 'object' ? parsed.result : {};
    const type = String(action?.type || '').trim().toLowerCase();
    if (!['goto', 'click', 'type', 'wait', 'extract', 'finish'].includes(type)) {
        throw new Error('AI response action.type is invalid.');
    }
    const plannerResult = {
        aiWorker: {
            provider: String(selectedModel?.provider || '').trim() || null,
            modelName: String(selectedModel?.modelName || '').trim() || null
        },
        action: {
            type,
            url: String(action?.url || '').trim(),
            selector: String(action?.selector || '').trim(),
            text: String(action?.text || '').trim(),
            ms: Number.isFinite(Number(action?.ms)) ? Math.max(100, Number(action.ms)) : 1000
        },
        result: {
            summary: String(result?.summary || '').trim(),
            items: Array.isArray(result?.items) ? result.items : []
        },
        raw: String(aiText || '')
    };
    return plannerResult;
};

export const planBrowserAutomationTask = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planBrowserAutomationTask');
    const goal = String(payload?.goal || '').trim();
    if (!goal) throw new Error('goal is required');
    const selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_browser_plan', tid);
    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere Browser Automation planner.',
                'Return strict JSON only with keys:',
                'answer, reasoning, planningConversation, suggestedCommands.',
                'Requirements:',
                '- answer: one-sentence objective understanding.',
                '- reasoning: 2-4 sentences on approach and risks.',
                '- planningConversation: numbered execution steps for agentic browser automation using CDP and DOM-guided decisions.',
                '- planningConversation must include anti-loop rule, ranked output schema, and finish condition when enough evidence is collected.',
                '- suggestedCommands: shell command suggestions (can be empty array).',
                'Do not include markdown fences.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({ goal })
        }
    ];
    const aiResponse = await callAiModel(selectedModel, messages, {
        temperature: 0.2,
        max_tokens: 1400,
        _meta: { operation: 'plan_browser_automation_task' }
    });
    let parsed = null;
    try {
        parsed = JSON.parse(String(aiResponse || '{}'));
    } catch {
        parsed = null;
    }
    return {
        aiWorker: {
            provider: String(selectedModel?.provider || '').trim() || null,
            modelName: String(selectedModel?.modelName || '').trim() || null
        },
        aiAnswer: String(parsed?.answer || '').trim(),
        aiReasoning: String(parsed?.reasoning || '').trim(),
        aiPlan: String(parsed?.planningConversation || '').trim(),
        suggestedCommands: Array.isArray(parsed?.suggestedCommands)
            ? parsed.suggestedCommands.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8)
            : []
    };
};

export const planExtensionBridgeTask = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planExtensionBridgeTask');
    const goal = String(payload?.goal || '').trim();
    if (!goal) throw new Error('goal is required');
    const activeModels = await getAllActiveAiModels(tid);
    if (!Array.isArray(activeModels) || activeModels.length <= 0) {
        throw new Error('No active AI model is configured.');
    }
    const selectedModel = activeModels[0];
    if (!selectedModel) throw new Error('No active AI model is configured.');
    const pageContext = payload?.pageContext && typeof payload.pageContext === 'object' ? payload.pageContext : {};
    const taskPayload = payload?.taskPayload && typeof payload.taskPayload === 'object' ? payload.taskPayload : {};
    const tabUrl = String(payload?.tabUrl || taskPayload?.tabUrl || pageContext?.url || '').trim();
    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere extension-bridge web task planner.',
                'Return strict JSON only with schema:',
                '{"actionType":"dom_extract_csv|noop","reason":string,"tableSelector":string,"rowSelector":string,"columns":[{"name":string,"selector":string,"attr":string}],"output":{"format":"csv","fileName":string},"needsNavigation":boolean,"targetUrl":string}',
                'Rules:',
                '- Prefer dom_extract_csv when goal mentions export/extract/list/table/csv.',
                '- Keep selectors minimal and robust.',
                '- If page context lacks table evidence, still provide best-effort selectors.',
                '- Do not include markdown.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({
                goal,
                tabUrl,
                pageContext,
                taskPayload
            })
        }
    ];
    const aiResponse = await callAiModel(selectedModel, messages, {
        temperature: 0.1,
        max_tokens: 1200,
        _meta: { operation: 'plan_extension_bridge_task' }
    });
    const parsed = parseJsonObjectFromText(aiResponse) || {};
    const columns = Array.isArray(parsed?.columns)
        ? parsed.columns.map((column) => ({
            name: String(column?.name || '').trim(),
            selector: String(column?.selector || '').trim(),
            attr: String(column?.attr || '').trim()
        })).filter((column) => column.name)
        : [];
    const actionType = String(parsed?.actionType || '').trim().toLowerCase() === 'noop'
        ? 'noop'
        : 'dom_extract_csv';
    return {
        aiWorker: {
            provider: String(selectedModel?.provider || '').trim() || null,
            modelName: String(selectedModel?.modelName || '').trim() || null
        },
        plan: {
            actionType,
            reason: String(parsed?.reason || '').trim(),
            tableSelector: String(parsed?.tableSelector || taskPayload?.tableSelector || 'table').trim() || 'table',
            rowSelector: String(parsed?.rowSelector || taskPayload?.rowSelector || 'tbody tr').trim() || 'tbody tr',
            columns,
            output: {
                format: 'csv',
                fileName: String(parsed?.output?.fileName || taskPayload?.outputSpec?.fileName || 'export.csv').trim() || 'export.csv'
            },
            needsNavigation: Boolean(parsed?.needsNavigation),
            targetUrl: String(parsed?.targetUrl || tabUrl).trim()
        }
    };
};

const fingerprintExtensionHistoryAction = (a) => {
    if (!a || typeof a !== 'object') return '';
    const t = String(a.type || '').trim().toLowerCase();
    const sel = String(a.selector || '').trim();
    const txt = String(a.text || '').trim().slice(0, 120);
    const key = String(a.key || '').trim();
    const dir = String(a.direction || '').trim().toLowerCase();
    const amt = Number.isFinite(Number(a.amount)) ? Math.round(Number(a.amount)) : '';
    const sec = Number.isFinite(Number(a.seconds)) ? Number(a.seconds) : '';
    const x = Number.isFinite(Number(a.x)) ? Math.round(Number(a.x)) : '';
    const y = Number.isFinite(Number(a.y)) ? Math.round(Number(a.y)) : '';
    return [t, sel, txt, key, dir, amt, sec, x, y].join('|');
};

const buildExtensionStuckHint = (hist) => {
    if (!Array.isArray(hist) || hist.length < 3) return null;
    const slice = hist.slice(-3);
    const f0 = fingerprintExtensionHistoryAction(slice[0]?.action);
    const f1 = fingerprintExtensionHistoryAction(slice[1]?.action);
    const f2 = fingerprintExtensionHistoryAction(slice[2]?.action);
    if (!f0 || f0 !== f1 || f1 !== f2) return null;
    const t = String(slice[2]?.action?.type || '').trim() || 'unknown';
    return [
        'CRITICAL: The last 3 executed steps repeated the same action fingerprint.',
        `Repeated action type was "${t}".`,
        'You must NOT return the same nextAction again.',
        'If exhibitor or listing data is already in pageContext.domHtml, return extractor_script that returns { columns, rows }.',
        'Otherwise use a different strategy: pagination/load-more, new selectors, click_xy, or scroll with a different amount/direction.'
    ].join(' ');
};

export const planExtensionAutomationStep = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'planExtensionAutomationStep');
    const goal = String(payload?.goal || '').trim();
    if (!goal) throw new Error('goal is required');
    const imageInput = payload?.imageInput && typeof payload.imageInput === 'object'
        ? payload.imageInput
        : null;
    const useVision = Boolean(payload?.useVision);
    const imageBase64 = String(imageInput?.dataBase64 || '').trim();
    const imageMimeType = String(imageInput?.mimeType || 'image/png').trim() || 'image/png';
    const shouldUseVisionModel = useVision && Boolean(imageBase64);
    const shouldAttachImage = shouldUseVisionModel && Boolean(imageBase64);

    const activeModels = await getAllActiveAiModels(tid);
    if (!Array.isArray(activeModels) || activeModels.length <= 0) {
        throw new Error('No active AI model is configured.');
    }
    let selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_extension_plan_step', tid);
    if (!selectedModel) {
        selectedModel = activeModels[0];
    }
    if (!selectedModel) {
        throw new Error('No active AI model is configured.');
    }
    selectedModel = mergePlannerModelFromActiveList(selectedModel, activeModels);

    const pageContext = payload?.pageContext && typeof payload.pageContext === 'object'
        ? { ...payload.pageContext }
        : {};
    const history = Array.isArray(payload?.history) ? payload.history.slice(-14) : [];
    const taskType = String(payload?.taskType || 'bridge.generic.web_task').trim();
    const plannerUserIdRaw = payload?.userId;
    const plannerUserId = (() => {
        const n = parseInt(String(plannerUserIdRaw ?? '').trim(), 10);
        return Number.isFinite(n) && n > 0 ? n : null;
    })();
    const plannerWorkspaceId = String(payload?.workspaceId || '').trim();
    const pageUrlForContext = String(pageContext?.url || payload?.pageUrl || '').trim();
    const bridgeTaskSessionId = String(payload?.bridgeTaskSessionId || '').trim();
    const traceId = String(payload?.traceId || payload?.correlationId || bridgeTaskSessionId || '').trim() || null;
    const plannerDomSupplyRaw = String(payload?.plannerDomSupply || 'full').trim().toLowerCase();
    const plannerDomSupply = plannerDomSupplyRaw === 'reuse_server' ? 'reuse_server' : 'full';
    const domServerCacheOptOut = payload?.plannerDomServerCache === false
        || String(payload?.plannerDomServerCache || '').trim().toLowerCase() === 'false';
    let domCacheInfo = null;
    if (!domServerCacheOptOut && bridgeTaskSessionId && plannerDomSupply === 'reuse_server') {
        const hit = getExtensionPlannerDom(bridgeTaskSessionId, pageUrlForContext || pageContext.url);
        if (hit) {
            pageContext.domHtml = hit.domHtml;
            if (Array.isArray(hit.domHtmlSegments) && hit.domHtmlSegments.length > 1) {
                pageContext.domHtmlSegments = hit.domHtmlSegments;
            }
            pageContext.domSnapshotMeta = { ...hit.domSnapshotMeta, domCacheHit: true };
            domCacheInfo = { status: 'hit' };
        } else {
            return {
                aiWorker: { provider: null, modelName: null },
                route: 'runner.cli.extension.planStep',
                planningMode: shouldUseVisionModel ? 'vision' : 'text',
                traceId,
                llmLatencyMs: 0,
                clientPrompt: '[domCacheMiss: retry planStep with plannerDomSupply full]',
                aiResponse: '',
                done: false,
                reason: '',
                expectedResult: '',
                domCache: { status: 'miss' },
                nextAction: {
                    type: 'wait',
                    selector: '',
                    text: '',
                    key: '',
                    direction: 'down',
                    amount: 500,
                    seconds: 0.25,
                    tableSelector: 'table',
                    rowSelector: 'tbody tr',
                    columns: [],
                    rows: undefined,
                    x: null,
                    y: null
                }
            };
        }
    } else if (plannerDomSupply === 'reuse_server' && (!bridgeTaskSessionId || domServerCacheOptOut)) {
        return {
            aiWorker: { provider: null, modelName: null },
            route: 'runner.cli.extension.planStep',
            planningMode: shouldUseVisionModel ? 'vision' : 'text',
            traceId,
            llmLatencyMs: 0,
            clientPrompt: '[domCacheMiss: reuse_server requires bridgeTaskSessionId and plannerDomServerCache]',
            aiResponse: '',
            done: false,
            reason: '',
            expectedResult: '',
            domCache: { status: 'miss' },
            nextAction: {
                type: 'wait',
                selector: '',
                text: '',
                key: '',
                direction: 'down',
                amount: 500,
                seconds: 0.25,
                tableSelector: 'table',
                rowSelector: 'tbody tr',
                columns: [],
                rows: undefined,
                x: null,
                y: null
            }
        };
    }
    const skipPlannerMemory = Boolean(payload?.skipPlannerMemory);
    let priorContext = null;
    if (!skipPlannerMemory && plannerUserId && plannerWorkspaceId) {
        try {
            priorContext = await browserWorkflowRecordingService.buildExtensionPlannerContext(plannerUserId, {
                workspaceId: plannerWorkspaceId,
                goal,
                pageUrl: pageUrlForContext,
                hintLimit: 8,
                recordingStepLimit: 14,
                memorySucceededOnly: true
            });
        } catch (e) {
            console.warn('[planExtensionAutomationStep] priorContext skipped:', e?.message || e);
        }
    }
    const modelDomExtraction = Boolean(payload?.modelDomExtraction);
    const domDatasetReadyFlag = payload?.domDatasetReady === true
        || String(payload?.domDatasetReady || '').trim().toLowerCase() === 'true';
    const automationMode = resolveExtensionAutomationMode({
        goal,
        automationMode: payload?.automationMode,
        plannerAutomationMode: payload?.plannerAutomationMode,
        modelDomExtraction,
        domDatasetReady: domDatasetReadyFlag
    });
    // Multi-page crawl is CLI-driven (`multiPageCrawlExecutor`); extension runs deterministic actions only.
    const deterministicEnvOn = String(process.env.DSPHERE_EXTENSION_DETERMINISTIC_EXTRACT || '').trim() === '1';
    const deterministicRequested = payload?.deterministicExtraction === true
        || String(payload?.deterministicExtraction || '').trim().toLowerCase() === 'true'
        || deterministicEnvOn;
    const plannerPayloadBase = {
        goal,
        taskType,
        history,
        automationMode,
        domDatasetReady: domDatasetReadyFlag
    };
    const stuckHint = buildExtensionStuckHint(history);
    if (stuckHint) {
        plannerPayloadBase.stuckHint = stuckHint;
    }
    if (modelDomExtraction) {
        plannerPayloadBase.modelDomExtraction = true;
    }
    if (payload?.coordinateFallback) {
        plannerPayloadBase.coordinateFallback = true;
    }
    const ss = payload?.screenshotSize && typeof payload.screenshotSize === 'object' ? payload.screenshotSize : null;
    const ssW = Number(ss?.width);
    const ssH = Number(ss?.height);
    if (Number.isFinite(ssW) && Number.isFinite(ssH) && ssW > 0 && ssH > 0) {
        plannerPayloadBase.screenshotSize = { width: Math.round(ssW), height: Math.round(ssH) };
    }
    if (
        priorContext
        && (priorContext.memoryHints?.length > 0 || priorContext.referenceRecording)
    ) {
        plannerPayloadBase.priorContext = priorContext;
    }
    const dkCtx = payload?.doorkeeperContext;
    if (dkCtx && typeof dkCtx === 'object' && Object.keys(dkCtx).length > 0) {
        plannerPayloadBase.doorkeeperContext = dkCtx;
    }
    plannerPayloadBase.pageContext = buildPageContextForExtensionPlannerModel(pageContext, modelDomExtraction);
    const userContent = shouldAttachImage
        ? [
            {
                type: 'text',
                text: JSON.stringify(plannerPayloadBase)
            },
            {
                type: 'image_url',
                image_url: {
                    url: `data:${imageMimeType};base64,${imageBase64}`
                }
            }
        ]
        : JSON.stringify(plannerPayloadBase);

    const schemaLine = modelDomExtraction
        ? '{"done":boolean,"reason":string,"nextAction":{"type":"click|click_xy|type|press|scroll|wait|extractor_script|finish","selector":string,"text":string,"x":number,"y":number,"key":string,"direction":"up|down","amount":number,"seconds":number,"extractorScript":string},"expectedResult":string}'
        : '{"done":boolean,"reason":string,"nextAction":{"type":"click|click_xy|type|press|scroll|wait|extract_table|finish","selector":string,"text":string,"x":number,"y":number,"key":string,"direction":"up|down","amount":number,"seconds":number,"tableSelector":string,"rowSelector":string,"columns":[{"name":string,"selector":string,"attr":string}]},"expectedResult":string}';

    const modeRuleLines = {
        navigation: [
            '- Mode navigation: prioritize loading the target URL or in-app route before export. Do not return extractor_script until the user is on the page that contains the data, unless the goal is only navigation.'
        ],
        form_fill: [
            '- Mode form_fill: prioritize correct field targeting (selector + nextAction.text), stable waits after navigation, and submit/confirmation. Avoid premature tabular emit.'
        ],
        general_ui: [
            '- Mode general_ui: use clicks, scroll, keyboard, and wait until the goal is satisfied. Use extractor_script only when modelDomExtraction is on and visible listing/table data is in the DOM for export goals.'
        ],
        dom_ready_extraction: [
            '- Mode dom_ready_extraction: domDatasetReady is asserted — visible DOM should already contain the extractable dataset. Prefer extractor_script as soon as rows are visible in pageContext; avoid redundant scroll/wait unless pagination is explicitly required.',
            '- Do not navigate away unless the goal requires multi-page aggregation.'
        ]
    };
    const rulesLines = [].concat(
        modeRuleLines[automationMode] || modeRuleLines.general_ui,
        [
            '- pageContext includes title/url/history plus LLM-ready DOM text (`domLlmStructuredText` preferred, `domLlmMarkdownText` fallback).',
            '- Raw `domHtml` is intentionally omitted from planner model payloads. Use the provided LLM-ready text for reasoning; extractor execution still runs locally against archived DOM.',
            '- When modelDomExtraction is true, follow plannerDomModelSupplyNote and plannerDomModelSource; planner text may be byte-capped.',
            '- When pageContext.domLlmStructuredText is present, it is compact plain text (section headings, label-value lines, list/table cues). Prefer it for extraction reasoning.',
            '- When stuckHint is present in the JSON, treat it as mandatory: the runtime detected repeated identical actions — you must change strategy (never return the same nextAction signature as the last 2–3 history steps).',
            '- Avoid pointless loops: compare proposed nextAction to recent history; if you would repeat the same click/scroll/wait (same targets and parameters), pick extractor_script (if DOM has data), pagination, load-more, click_xy, or a materially different scroll.',
            '- When a screenshot is attached, use image understanding for layout/visuals and reconcile with domHtml.',
            '- Default extension behavior: viewport screenshots may be omitted unless the task enables plannerAttachScreenshot or forceVision, or the extension attaches a recovery/fallback shot; when no image is present, rely on LLM-ready text and history.',
            '- In plannerMinimalContext mode, LLM-ready text may be omitted—rely on screenshots when attached and history.',
            '- When priorContext is present, it may include memoryHints (past succeeded browser_extension automation rows for this user/workspace) and referenceRecording (ordered steps from a similar saved workflow on a matching host/task text). Treat them as soft guidance only; the live DOM may differ.',
            '- Prefer selector-based actions using valid document.querySelector CSS only (no :has-text(), comma-separated selector lists, or text= pseudo). Put the visible control label in nextAction.text when it helps; the extension can match clicks by label or table row text when CSS fails.',
            '- When coordinateFallback is true and a screenshot is attached, recent DOM selector/text clicks failed repeatedly. Prefer nextAction.type "click_xy" with integer x and y as pixel coordinates on the attached screenshot image (origin top-left; 0..imageWidth-1 and 0..imageHeight-1). Target the visual center of the intended control; put its label in nextAction.text. If screenshotSize is present, stay within those width/height bounds.',
            '- When doorkeeperContext is present, the AgentDoorKeeper orchestrator may have run a delegated step (e.g. OS-level click). Treat it as resume metadata only; continue the user goal from the current page state.',
            '- Set done=true when the user goal is fully satisfied without further in-page actions (for modelDomExtraction, returning extractor_script completes the export; you may set done=true on that same response).',
            '- Never include markdown.'
        ]
    );
    const modeRuleCount = (modeRuleLines[automationMode] || modeRuleLines.general_ui).length;
    const modelRulesInsertAt = modeRuleCount + 3;
    if (modelDomExtraction) {
        rulesLines.splice(modelRulesInsertAt, 0,
            '- modelDomExtraction is ON: derive extraction logic ONLY from pageContext.domHtml, domHtmlSegments, domLlmStructuredText (if present), and visible context. Do NOT use extract_table.',
            '- Always read pageContext.plannerDomModelSupplyNote when present: it states whether domHtml in this planner JSON is partial and that extractor_script MUST use the full context.domHtml string provided at runtime to the CLI extractor (jsdom).',
            '- When pageContext.plannerDomModelTruncated is true (or original UTF-8 byte length exceeds sent length), the HTML here is a shortened but structurally real sample; infer selectors and repeating patterns from it, but design the script to walk the full context.domHtml at execution time.',
            '- When listing/table data is present in domHtml, return nextAction.type "extractor_script".',
            '- extractorScript contract: JavaScript FUNCTION BODY only (statements; do NOT wrap in `function (context) { ... }`, `(context) => { ... }`, or `(function () { ... })();` — outer wrappers are stripped when possible, but body-only is best). No markdown fences. Must run as `new Function("context", extractorScript)` and MUST `return { columns, rows }` from that body.',
            '- context object at execution includes: goal (string), domHtml (string, full sanitized page), domHtmlSegments (string[]), url (string), title (string). The script MUST parse `context.domHtml` (the complete sanitized capture, not limited to the planner excerpt) and build rows deterministically.',
            '- Do NOT use require(), import, or CommonJS. The CLI runner exposes globals `context`, `document`, `window`, `DOMParser`, and `URL` only. Parse HTML with `new DOMParser().parseFromString(context.domHtml, "text/html")` or `document` from jsdom — never `require("context")`.',
            '- rows must be an array of row arrays or row objects; columns should be string headers. Every value must be grounded in provided HTML text; do not invent.',
            '- For CSV/TSV export goals with modelDomExtraction, do not return finish or done=true until extractor_script is returned with non-empty intended output (unless goal explicitly requires no table extraction).',
            '- For directory, exhibitor, or vendor listing pages, scan domHtml for repeating card/hit-item patterns OR many stable detail/profile links; return extractor_script once one screen of rows is visible.',
            '- Do not treat one or two huge `section` / `div[class*="grid"]` / `div[class*="list"]` ancestors as the only rows: that often matches page chrome, yields one to two false positives, and blocks link-based extraction that would return tens of rows.',
            '- When `a[href]` includes many URLs for the same listing host (for example `exhibitor-details`, `/exhibitor/`, `/company/`, or a stable slug before a UUID), prefer link-first extraction: normalize `href` (strip `#` and `?...`, resolve relative against `context.url`), deduplicate by URL, pick a short human-readable name from link text or decoded slug — not from long body copy, and not keyed only by description text that repeats across links.',
            '- If `columns` lists Website, Profile URL, Detail URL, Booth/Stand, or similar fields, populate them from the card or listing anchor when the DOM provides them (at minimum put the deduped profile/detail URL in the URL/Website column); avoid returning many headers with only the name column filled.',
            '- Do not treat Website as only off-site URLs: logic that skips links because they stay on the same hostname as the directory (for example conditions like only accepting `href` when it does NOT contain the event or portal brand) will clear the right value — exhibitor profile/detail links are usually on that same host; assign the canonical listing anchor `href` (absolute) to Website or Profile URL.',
            '- Sanitized domHtml may omit `main`, `#main`, or `[class*="listing"]` / `[class*="grid"]` wrappers that exist in DevTools. If your container query matches zero nodes, you must fall back to document-scoped extraction (for example `doc.querySelectorAll(\'a[href*="exhibitor-details"]\')` or the sites detail-path pattern), dedupe by normalized href, and build rows — never populate a fallback link array without a second pass that converts those anchors into `rows`.',
            '- For SPA exhibitor/vendor search (Algolia-style hits, hash routes like `#/`, `refinementList` query params), rows often appear as repeated hit/card nodes; return extractor_script when current page markup is sufficient.',
            '- Use click/type/scroll/wait only until needed content appears in domHtml; stop redundant loops once markup stabilizes.'
        );
    } else {
        rulesLines.splice(modelRulesInsertAt, 0,
            '- For CSV/TSV export goals, do not return finish or done=true until extract_table has produced the tabular data (unless the user goal explicitly requires no table extraction).',
            '- For card/list UIs (Algolia hits, exhibitor grids), rowSelector often must match each card/link at document scope; tableSelector can be a list of container candidates or omitted/loose — the runtime falls back to document.querySelectorAll(rowSelector) when scoped rows are empty.',
            '- If extraction is ready, return extract_table with selectors.'
        );
    }

    if (
        deterministicRequested
        && modelDomExtraction
        && domDatasetReadyFlag
        && !shouldUseVisionModel
    ) {
        const det = await tryExtensionDeterministicExtract({
            payload,
            pageContext,
            goal,
            selectedModel,
            requestTimeoutMs: resolveExtensionPlanAiTimeoutMs(),
            maxRetries: resolveExtensionPlanAiMaxRetries()
        });
        if (det?.columns?.length > 0 && det?.rows?.length > 0) {
            const parsedEmitColumns = det.columns;
            const parsedEmitRows = det.rows;
            const emitRowsHaveData = parsedEmitRows.some(
                (row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim().length > 0)
            );
            const fullDomForStoreEarly = String(pageContext?.domHtml || '').trim();
            if (
                bridgeTaskSessionId
                && plannerDomSupply === 'full'
                && fullDomForStoreEarly
                && !domServerCacheOptOut
            ) {
                storeExtensionPlannerDom(bridgeTaskSessionId, {
                    urlNorm: normalizePageUrlForPlannerDomCache(pageUrlForContext || pageContext.url),
                    domHtml: fullDomForStoreEarly,
                    domHtmlSegments: Array.isArray(pageContext.domHtmlSegments) && pageContext.domHtmlSegments.length > 1
                        ? pageContext.domHtmlSegments
                        : undefined,
                    domLlmStructuredText: String(pageContext.domLlmStructuredText || '').trim() || undefined,
                    domSnapshotMeta: pageContext.domSnapshotMeta && typeof pageContext.domSnapshotMeta === 'object'
                        ? pageContext.domSnapshotMeta
                        : {}
                });
            }
            let plannerTerminalTabularEarly = null;
            if (bridgeTaskSessionId && emitRowsHaveData) {
                const storedOk = storePlannerTerminalTabularForBridge(bridgeTaskSessionId, {
                    columns: parsedEmitColumns,
                    rows: parsedEmitRows,
                    plannerReason: det.reason || 'deterministic_block_extract'
                });
                if (storedOk) {
                    plannerTerminalTabularEarly = {
                        stored: true,
                        rowCount: parsedEmitRows.length,
                        columnCount: parsedEmitColumns.length
                    };
                }
            }
            return {
                aiWorker: {
                    provider: String(selectedModel?.provider || '').trim() || null,
                    modelName: String(selectedModel?.modelName || '').trim() || null
                },
                route: 'runner.cli.extension.planStep',
                planningMode: 'text',
                traceId,
                llmLatencyMs: 0,
                clientPrompt: '[deterministic_extract] Per-block extraction pipeline; full planner skipped.',
                aiResponse: '',
                done: true,
                reason: det.reason || 'deterministic_block_extract',
                expectedResult: '',
                deterministicExtract: true,
                resolvedAutomationMode: automationMode,
                ...(plannerTerminalTabularEarly ? { plannerTerminalTabular: plannerTerminalTabularEarly } : {}),
                nextAction: {
                    type: 'emit_extracted_data',
                    selector: '',
                    text: '',
                    key: '',
                    direction: 'down',
                    amount: 500,
                    seconds: 1.0,
                    tableSelector: 'table',
                    rowSelector: 'tbody tr',
                    columns: parsedEmitColumns,
                    rows: plannerTerminalTabularEarly ? undefined : parsedEmitRows,
                    x: null,
                    y: null
                }
            };
        }
    }

    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere browser-extension planner.',
                'Return strict JSON only with schema:',
                schemaLine,
                'Rules:'
            ].concat(rulesLines).join('\n')
        },
        {
            role: 'user',
            content: userContent
        }
    ];
    const promptUserForLog = Array.isArray(userContent)
        ? userContent.map((item) => {
            const itemType = String(item?.type || '').trim().toLowerCase();
            if (itemType === 'text') return String(item?.text || '').trim();
            if (itemType === 'image_url') return `[image_url:${imageMimeType};base64,<omitted>]`;
            return `[${itemType || 'unknown'}]`;
        }).filter(Boolean).join('\n')
        : String(userContent || '').trim();
    const clientPrompt = [
        'System Prompt:',
        String(messages?.[0]?.content || '').trim(),
        '',
        'User Prompt:',
        promptUserForLog
    ].join('\n');
    const microStepCacheEnabled = payload?.plannerMicroStepCache !== false
        && String(payload?.plannerMicroStepCache || '').trim().toLowerCase() !== 'false';
    const cacheKey = buildExtensionPlannerMicroStepCacheKey({
        goal,
        pageUrl: pageUrlForContext || pageContext?.url,
        automationMode,
        modelDomExtraction,
        crawlFanoutMode: false,
        pageContext
    });
    if (microStepCacheEnabled) {
        const cacheHit = getExtensionPlannerMicroStepCacheHit(cacheKey);
        if (cacheHit?.nextAction && typeof cacheHit.nextAction === 'object') {
            return {
                aiWorker: {
                    provider: String(selectedModel?.provider || '').trim() || null,
                    modelName: String(selectedModel?.modelName || '').trim() || null
                },
                route: 'runner.cli.extension.planStep',
                planningMode: shouldUseVisionModel ? 'vision' : 'text',
                traceId,
                llmLatencyMs: 0,
                cacheHit: true,
                cacheReason: 'micro_step_cache',
                clientPrompt,
                aiResponse: '',
                done: Boolean(cacheHit.done),
                reason: String(cacheHit.reason || '').trim(),
                expectedResult: String(cacheHit.expectedResult || '').trim(),
                nextAction: cacheHit.nextAction
            };
        }
    }

    const envPlanTok = Number(process.env.DSPHERE_EXTENSION_PLAN_MAX_TOKENS);
    const planMaxTokens = modelDomExtraction
        ? Math.min(32000, Math.max(8192, Number.isFinite(envPlanTok) && envPlanTok > 0 ? envPlanTok : 8192))
        : 1400;
    const llmStartedAt = Date.now();
    const aiText = await callAiModel(selectedModel, messages, {
        temperature: 0.1,
        max_tokens: planMaxTokens,
        requestTimeoutMs: resolveExtensionPlanAiTimeoutMs(),
        maxRetries: resolveExtensionPlanAiMaxRetries(),
        _meta: { operation: 'plan_extension_automation_step' }
    });
    const llmLatencyMs = Math.max(0, Date.now() - llmStartedAt);
    if (String(aiText || '').length > 80_000) {
        await yieldEventLoopTick();
    }
    const parsed = parseJsonObjectFromText(aiText) || {};
    const rawType = String(parsed?.nextAction?.type || '').trim().toLowerCase();
    const allowed = modelDomExtraction
        ? new Set([
            'click', 'click_xy', 'type', 'press', 'scroll', 'wait',
            'extractor_script', 'emit_extracted_data', 'finish'
        ])
        : new Set(['click', 'click_xy', 'type', 'press', 'scroll', 'wait', 'extract_table', 'finish']);
    let actionType = allowed.has(rawType) ? rawType : 'wait';
    if (modelDomExtraction && actionType === 'extract_table') {
        actionType = 'wait';
    }
    const rawX = Number(parsed?.nextAction?.x ?? parsed?.nextAction?.clickX);
    const rawY = Number(parsed?.nextAction?.y ?? parsed?.nextAction?.clickY);
    const clampCoord = (n) => {
        if (!Number.isFinite(n)) return null;
        return Math.max(0, Math.min(65535, Math.round(n)));
    };
    const normX = clampCoord(rawX);
    const normY = clampCoord(rawY);
    if (actionType === 'click_xy' && (normX == null || normY == null)) {
        actionType = 'wait';
    }
    const parsedColumns = Array.isArray(parsed?.nextAction?.columns)
        ? parsed.nextAction.columns.map((column) => ({
            name: String(column?.name ?? column ?? '').trim(),
            selector: String(column?.selector || '').trim(),
            attr: String(column?.attr || '').trim()
        })).filter((column) => column.name)
        : [];
    const parsedExtractorScript = String(
        parsed?.nextAction?.extractorScript
        || parsed?.nextAction?.script
        || ''
    ).trim().slice(0, EXTENSION_EXTRACTOR_SCRIPT_MAX_LEN);
    const rawEmitColumnHeaders = Array.isArray(parsed?.nextAction?.columns)
        ? parsed.nextAction.columns.map((c) => String(
            typeof c === 'string' ? c : (c?.name || '')
        ).trim()).filter(Boolean).slice(0, EXTENSION_EMIT_MAX_COLS)
        : [];
    const rawEmitRows = Array.isArray(parsed?.nextAction?.rows)
        ? parsed.nextAction.rows.slice(0, EXTENSION_EMIT_MAX_ROWS)
        : [];
    const { columns: parsedEmitColumns, rows: parsedEmitRows } = normalizeExtensionEmitExtractedTable(
        rawEmitColumnHeaders,
        rawEmitRows
    );
    const emitRowsHaveData = parsedEmitRows.some(
        (row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim().length > 0)
    );
    let wireActionType = actionType;
    if (modelDomExtraction && wireActionType === 'finish' && parsedEmitColumns.length > 0 && emitRowsHaveData) {
        wireActionType = 'emit_extracted_data';
    }
    if (modelDomExtraction && wireActionType === 'finish' && parsedExtractorScript) {
        wireActionType = 'extractor_script';
    }
    const fullDomForStore = String(pageContext?.domHtml || '').trim();
    if (
        bridgeTaskSessionId
        && plannerDomSupply === 'full'
        && fullDomForStore
        && !domServerCacheOptOut
    ) {
        storeExtensionPlannerDom(bridgeTaskSessionId, {
            urlNorm: normalizePageUrlForPlannerDomCache(pageUrlForContext || pageContext.url),
            domHtml: fullDomForStore,
            domHtmlSegments: Array.isArray(pageContext.domHtmlSegments) && pageContext.domHtmlSegments.length > 1
                ? pageContext.domHtmlSegments
                : undefined,
            domLlmStructuredText: String(pageContext.domLlmStructuredText || '').trim() || undefined,
            domSnapshotMeta: pageContext.domSnapshotMeta && typeof pageContext.domSnapshotMeta === 'object'
                ? pageContext.domSnapshotMeta
                : {}
        });
        if (!domCacheInfo) domCacheInfo = { status: 'stored' };
    }
    let plannerTerminalTabular = null;
    if (
        bridgeTaskSessionId
        && modelDomExtraction
        && wireActionType === 'emit_extracted_data'
        && parsedEmitColumns.length > 0
        && emitRowsHaveData
    ) {
        const storedOk = storePlannerTerminalTabularForBridge(bridgeTaskSessionId, {
            columns: parsedEmitColumns,
            rows: parsedEmitRows,
            plannerReason: String(parsed?.reason || '').trim()
        });
        if (storedOk) {
            plannerTerminalTabular = {
                stored: true,
                rowCount: parsedEmitRows.length,
                columnCount: parsedEmitColumns.length
            };
        }
    }
    return {
        aiWorker: {
            provider: String(selectedModel?.provider || '').trim() || null,
            modelName: String(selectedModel?.modelName || '').trim() || null
        },
        route: 'runner.cli.extension.planStep',
        planningMode: shouldUseVisionModel ? 'vision' : 'text',
        traceId,
        llmLatencyMs,
        clientPrompt,
        aiResponse: String(aiText || '').trim(),
        done: Boolean(parsed?.done || actionType === 'finish'),
        reason: String(parsed?.reason || '').trim(),
        expectedResult: String(parsed?.expectedResult || '').trim(),
        ...(domCacheInfo ? { domCache: domCacheInfo } : {}),
        ...(plannerTerminalTabular ? { plannerTerminalTabular } : {}),
        nextAction: {
            type: wireActionType,
            selector: String(parsed?.nextAction?.selector || '').trim(),
            text: String(parsed?.nextAction?.text || '').trim(),
            key: String(parsed?.nextAction?.key || '').trim(),
            direction: String(parsed?.nextAction?.direction || '').trim().toLowerCase() === 'up' ? 'up' : 'down',
            amount: Number.isFinite(Number(parsed?.nextAction?.amount))
                ? Math.max(80, Math.min(2000, Number(parsed.nextAction.amount)))
                : 500,
            seconds: Number.isFinite(Number(parsed?.nextAction?.seconds))
                ? Math.max(0.2, Math.min(8, Number(parsed.nextAction.seconds)))
                : 1.0,
            tableSelector: String(parsed?.nextAction?.tableSelector || '').trim() || 'table',
            rowSelector: String(parsed?.nextAction?.rowSelector || '').trim() || 'tbody tr',
            columns: wireActionType === 'emit_extracted_data' ? parsedEmitColumns : parsedColumns,
            rows: wireActionType === 'emit_extracted_data' && !plannerTerminalTabular ? parsedEmitRows : undefined,
            extractorScript: wireActionType === 'extractor_script' ? parsedExtractorScript : undefined,
            x: wireActionType === 'click_xy' && normX != null ? normX : null,
            y: wireActionType === 'click_xy' && normY != null ? normY : null
        }
    };
};

export const generateBrowserAutomationScript = async (payload = {}, tenantId) => {
    const tid = requireTenantId(tenantId, 'generateBrowserAutomationScript');
    const goal = String(payload?.goal || '').trim();
    if (!goal) throw new Error('goal is required');
    const plan = String(payload?.plan || '').trim();
    const selectedModel = await resolveDsphereCliPlannerModel('dsphere_cli_browser_plan', tid);
    const fallbackGoalLiteral = JSON.stringify(goal);
    const messages = [
        {
            role: 'system',
            content: [
                'You are DSphere Browser Automation script generator.',
                'Return executable JavaScript ESM source code ONLY (no markdown fences, no explanations).',
                'Script requirements:',
                '- Read CLI args: --server --cdp --result --goal and flags --fail-fast --debug-artifacts.',
                '- Emit progress logs using prefix "__AUTO_PROGRESS__:" followed by JSON.',
                '- Write final result JSON to resultPath and also print same JSON to stdout.',
                '- Include top-level error handling and process exit code on failure.',
                `- If --goal is missing, fallback to: ${fallbackGoalLiteral}`
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({
                goal,
                plan
            })
        }
    ];
    const script = await callAiModel(selectedModel, messages, {
        temperature: 0.1,
        max_tokens: 6000,
        _meta: { operation: 'generate_browser_automation_script' }
    });
    return {
        aiWorker: {
            provider: String(selectedModel?.provider || '').trim() || null,
            modelName: String(selectedModel?.modelName || '').trim() || null
        },
        script: String(script || '').trim()
    };
};
