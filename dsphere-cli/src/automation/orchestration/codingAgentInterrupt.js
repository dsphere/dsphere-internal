import { resolveCodePlannerWallTimeoutMs } from '../../config.js';
import {
    requestCodePlannerViaWs,
    extractScriptFromCodePlannerResult,
    isProseStyleCodeAgentAnswer,
    parseStrictJsonObjectFromPlannerResult
} from '../../commands/modules/agents/codePlannerRelay.js';
import {
    buildDeterministicExtractorStagePromptText,
    buildExtractorPromptV2,
    parseRequiredFieldsFromGoal,
    EXTRACTOR_RELAY_SEED_SCRIPT_MAX_CHARS
} from '../prompt/codingAgentInterruptPrompt.js';

const DEFAULT_DOM_CHARS = 48_000;
const DEFAULT_TIMEOUT_MS = resolveCodePlannerWallTimeoutMs();

const normalize = (value) => String(value || '').trim();

const truncateText = (value, maxChars) => {
    const text = String(value || '');
    if (!Number.isFinite(maxChars) || maxChars <= 0) return text;
    if (text.length <= maxChars) return text;
    return `${text.slice(0, maxChars)}\n\n/* truncated */`;
};

const buildExtractorRelayPrompt = ({
    goal = '',
    step = 0,
    pageUrl = '',
    pageTitle = '',
    domLlmMarkdownFilePath = '',
    domLlmMarkdownText = '',
    memoryHint = null,
    seedExtractorScript = '',
    contentType = '',
    sampleContent = '',
    structureMeta = null,
    retryFeedback = ''
}) => {
    const cleanGoal = normalize(goal).replace(/\n*\[RETRY INSTRUCTION\][\s\S]*$/i, '');
    const requiredFields = parseRequiredFieldsFromGoal(cleanGoal);
    const seedNorm = normalize(seedExtractorScript);
    const contextPayload = {
        source: 'browser_extension_extractor_script',
        step,
        pageUrl: normalize(pageUrl) || null,
        pageTitle: normalize(pageTitle) || null,
        domLlmMarkdownFilePath: normalize(domLlmMarkdownFilePath) || null,
        domLlmMarkdownText: truncateText(domLlmMarkdownText, DEFAULT_DOM_CHARS) || null,
        requiredFields,
        seedExtractorScript: seedNorm ? truncateText(seedNorm, EXTRACTOR_RELAY_SEED_SCRIPT_MAX_CHARS) : null
    };

    return buildExtractorPromptV2({
        goal,
        contextPayload,
        memoryHint,
        contentType: normalize(contentType) || 'markdown',
        sampleContent: sampleContent || normalize(domLlmMarkdownText).slice(0, DEFAULT_DOM_CHARS),
        structureMeta,
        retryFeedback
    });
};

const buildDeterministicExtractorStagePrompt = ({
    stage = '',
    goal = '',
    step = 0,
    pageUrl = '',
    pageTitle = '',
    domLlmMarkdownFilePath = '',
    domLlmMarkdownText = '',
    memoryHint = null,
    schema = null,
    selectors = null,
    extractionDsl = null,
    validationFeedback = null,
    retryFeedback = null
}) => {
    const contextPayload = {
        source: 'browser_extension_extractor_script',
        step,
        pageUrl: normalize(pageUrl) || null,
        pageTitle: normalize(pageTitle) || null,
        domLlmMarkdownFilePath: normalize(domLlmMarkdownFilePath) || null,
        domLlmMarkdownText: truncateText(domLlmMarkdownText, DEFAULT_DOM_CHARS) || null,
        requiredFields: parseRequiredFieldsFromGoal(goal)
    };
    return buildDeterministicExtractorStagePromptText({
        stage,
        goal,
        contextPayload,
        memoryHint,
        schema,
        selectors,
        extractionDsl,
        validationFeedback,
        retryFeedback
    });
};

const validateSchemaStageOutput = (value) => {
    if (!value || typeof value !== 'object') return 'schema_not_object';
    if (value.type !== 'array') return 'schema_type_must_be_array';
    if (!value.items || typeof value.items !== 'object' || Array.isArray(value.items)) return 'schema_items_invalid';
    const entries = Object.entries(value.items);
    if (entries.length <= 0) return 'schema_items_empty';
    for (const [k, v] of entries) {
        if (!normalize(k)) return 'schema_field_name_empty';
        if (!['string', 'number', 'boolean'].includes(String(v))) return `schema_field_type_invalid:${k}`;
    }
    return null;
};

const validateSelectorStageOutput = (value) => {
    if (!value || typeof value !== 'object') return 'selectors_not_object';
    if (!normalize(value.list_separator)) return 'selectors_list_separator_missing';
    if (!value.fields || typeof value.fields !== 'object' || Array.isArray(value.fields)) return 'selectors_fields_invalid';
    const entries = Object.entries(value.fields).filter(([k]) => normalize(k));
    if (entries.length <= 0) return 'selectors_fields_empty';
    for (const [field, pattern] of entries) {
        if (!normalize(pattern)) return `selectors_field_pattern_empty:${field}`;
    }
    return null;
};

const validateDslStageOutput = (value) => {
    if (!value || typeof value !== 'object') return 'dsl_not_object';
    if (!normalize(value.list)) return 'dsl_list_missing';
    if (!value.fields || typeof value.fields !== 'object' || Array.isArray(value.fields)) return 'dsl_fields_invalid';
    const entries = Object.entries(value.fields).filter(([k]) => normalize(k));
    if (entries.length <= 0) return 'dsl_fields_empty';
    for (const [field, selector] of entries) {
        if (!normalize(selector)) return `dsl_field_selector_empty:${field}`;
    }
    return null;
};

const validateRepairStageOutput = (value) => {
    if (!value || typeof value !== 'object') return 'repair_not_object';
    if (!value.fields || typeof value.fields !== 'object' || Array.isArray(value.fields)) return 'repair_fields_invalid';
    const entries = Object.entries(value.fields).filter(([k]) => normalize(k));
    if (entries.length <= 0) return 'repair_fields_empty';
    for (const [field, selector] of entries) {
        if (!normalize(selector)) return `repair_field_selector_empty:${field}`;
    }
    return null;
};

const convertSelectorsToDsl = (selectors = {}) => ({
    list: normalize(selectors?.list_separator),
    fields: Object.fromEntries(
        Object.entries(selectors?.fields && typeof selectors.fields === 'object' ? selectors.fields : {})
            .map(([k, v]) => [normalize(k), normalize(v)])
            .filter(([k, v]) => k && v)
    )
});

const mergeSelectorRepairs = (selectors = {}, repair = {}) => {
    const listSeparator = normalize(repair?.list_separator) || normalize(selectors?.list_separator);
    const baseFields = selectors?.fields && typeof selectors.fields === 'object' ? selectors.fields : {};
    const patchFields = repair?.fields && typeof repair.fields === 'object' ? repair.fields : {};
    const fields = {
        ...baseFields,
        ...patchFields
    };
    return {
        list_separator: listSeparator,
        fields: Object.fromEntries(
            Object.entries(fields)
                .map(([k, v]) => [normalize(k), normalize(v)])
                .filter(([k, v]) => k && v)
        )
    };
};

const stripHtmlFromArgs = (args) => {
    const clean = { ...args };
    clean.domHtml = '';
    clean.domHtmlSegments = [];
    clean.domHtmlFilePath = '';
    clean.domLlmStructuredFilePath = '';
    clean.domLlmStructuredText = '';
    clean.domCompilerJson = null;
    return clean;
};

const classifyDeterministicAttemptFailure = ({ parsedOk, parsedError, stageError }) => {
    if (!parsedOk) {
        const err = String(parsedError || '');
        if (/json|parse|contract|unexpected/i.test(err)) return 'regex_contract_failure';
        return 'planner_failure';
    }
    if (stageError) return 'validation_failure';
    return 'planner_failure';
};

const runDeterministicStageWithRetry = async ({
    wsRequest,
    userId,
    stage,
    goal,
    step,
    pageUrl,
    pageTitle,
    domLlmMarkdownFilePath,
    domLlmMarkdownText,
    memoryHint,
    schema,
    selectors,
    extractionDsl,
    validationFeedback,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxAttempts = 3,
    workspaceDir = '',
    taskSessionId = '',
    onLog = null
}) => {
    const log = typeof onLog === 'function' ? onLog : () => {};
    log(`[deterministic] stage=${stage} boundary=start`);
    let retryFeedback = '';
    let plannerResult = null;
    const stageAttempts = [];
    for (let attempt = 1; attempt <= Math.max(1, maxAttempts); attempt += 1) {
        const commandText = buildDeterministicExtractorStagePrompt({
            stage,
            goal,
            step,
            pageUrl,
            pageTitle,
            domLlmMarkdownFilePath,
            domLlmMarkdownText,
            memoryHint,
            schema,
            selectors,
            extractionDsl,
            validationFeedback,
            retryFeedback
        });
        const t0 = Date.now();
        let durationMs = 0;
        try {
            plannerResult = await requestCodePlannerViaWs({
                wsRequest,
                userId,
                commandText,
                timeoutMs,
                workspaceDir,
                taskSessionId
            });
        } catch (err) {
            durationMs = Date.now() - t0;
            const errMsg = String(err?.message || err || 'runtime_failure');
            stageAttempts.push({
                stage,
                attempt,
                ok: false,
                durationMs,
                error: errMsg,
                failureType: 'runtime_failure'
            });
            log(`[deterministic] stage=${stage} attempt=${attempt} ok=false failureType=runtime_failure`);
            return {
                ok: false,
                error: `deterministic_stage_failed:${stage}:${errMsg}`,
                plannerResult,
                stageAttempts
            };
        }
        durationMs = Date.now() - t0;
        const parsed = parseStrictJsonObjectFromPlannerResult(plannerResult);
        if (!parsed.ok) {
            const failureType = classifyDeterministicAttemptFailure({
                parsedOk: false,
                parsedError: parsed.error,
                stageError: null
            });
            stageAttempts.push({
                stage,
                attempt,
                ok: false,
                durationMs,
                error: String(parsed.error || 'invalid_planner_json'),
                failureType
            });
            log(`[deterministic] stage=${stage} attempt=${attempt} ok=false failureType=${failureType}`);
            retryFeedback = `Invalid JSON: ${parsed.error}. Return only a JSON object matching contract.`;
            continue;
        }
        const value = parsed.value;
        const stageError = (
            stage === 'infer_schema' ? validateSchemaStageOutput(value)
                : stage === 'generate_selectors' ? validateSelectorStageOutput(value)
                    : stage === 'build_extraction_config' ? validateDslStageOutput(value)
                        : validateRepairStageOutput(value)
        );
        if (!stageError) {
            stageAttempts.push({
                stage,
                attempt,
                ok: true,
                durationMs,
                error: undefined,
                failureType: undefined
            });
            log(`[deterministic] stage=${stage} attempt=${attempt} ok=true`);
            return {
                ok: true,
                value,
                plannerResult,
                attempts: attempt,
                stageAttempts
            };
        }
        const failureType = classifyDeterministicAttemptFailure({
            parsedOk: true,
            parsedError: null,
            stageError
        });
        stageAttempts.push({
            stage,
            attempt,
            ok: false,
            durationMs,
            error: String(stageError),
            failureType
        });
        log(`[deterministic] stage=${stage} attempt=${attempt} ok=false failureType=${failureType}`);
        retryFeedback = `Output failed contract validation: ${stageError}. Return JSON object that strictly matches the contract.`;
    }
    log(`[deterministic] stage=${stage} boundary=failed`);
    return {
        ok: false,
        error: `deterministic_stage_failed:${stage}`,
        plannerResult,
        stageAttempts
    };
};

const DEFAULT_RELAY_MAX_ATTEMPTS = 3;

const classifyRelayAttemptFailure = (plannerResult, script) => {
    const answer = normalize(plannerResult?.answer);
    if (answer && isProseStyleCodeAgentAnswer(answer)) return 'prose_answer';
    if (script && /\bdocument\s*\./i.test(script)) return 'dom_globals';
    if (script && /\bquerySelector(All)?\b/i.test(script)) return 'dom_globals';
    if (script && /\bDOMParser\b/i.test(script)) return 'dom_globals';
    if (!script) return 'no_script';
    return 'unknown';
};

const buildRelayRetryFeedback = (failureType) => {
    if (failureType === 'prose_answer') {
        return 'Previous attempt returned prose/explanation instead of code. Output ONLY executable JavaScript. No markdown fences, no explanation, no comments.';
    }
    if (failureType === 'dom_globals') {
        return 'Previous script used document/DOM/DOMParser APIs which are NOT available in the sandbox. Parse the MARKDOWN TEXT using string operations, regex, or line splitting. Use context.markdownText or fs.readFileSync(context.domLlmMarkdownFilePath).';
    }
    if (failureType === 'no_script') {
        return 'No valid extraction script was found in the previous response. Return a complete JavaScript function body that reads context.markdownText (or context.domLlmMarkdownFilePath via fs), parses it, and returns { columns: string[], rows: any[][] }.';
    }
    return 'Previous attempt failed. Output only executable JavaScript that returns { columns: string[], rows: any[][] }.';
};

/**
 * Relay browser-extension extractor code generation through Code Planner.
 * Only markdown is sent to the AI — no raw HTML.
 * Retries up to `maxAttempts` (default 3) with classified error feedback.
 * @returns {Promise<{ ok: true, script: string, plannerResult: object } | { ok: false, error: string, plannerResult?: object }>}
 */
export const relayExtractorScriptViaCodePlanner = async (rawArgs) => {
    const args = stripHtmlFromArgs(rawArgs);
    const {
        wsRequest,
        userId,
        goal = '',
        step = 0,
        pageUrl = '',
        pageTitle = '',
        domLlmMarkdownFilePath = '',
        domLlmMarkdownText = '',
        memoryHint = null,
        seedExtractorScript = '',
        contentType = '',
        sampleContent = '',
        structureMeta = null,
        timeoutMs = DEFAULT_TIMEOUT_MS,
        workspaceDir = '',
        taskSessionId = '',
        forceInteractionLog = false,
        persistCodePlannerRoundTrip = null,
        maxAttempts = DEFAULT_RELAY_MAX_ATTEMPTS,
        retryFeedback: externalRetryFeedback = ''
    } = args;
    const runPersist = (info) => {
        if (typeof persistCodePlannerRoundTrip !== 'function') return;
        try {
            persistCodePlannerRoundTrip(info);
        } catch { /* non-fatal */ }
    };

    const maxTries = Math.max(1, Math.min(6, Number(maxAttempts) || DEFAULT_RELAY_MAX_ATTEMPTS));
    let lastPlannerResult = null;
    let lastError = '';
    let retryFeedbackText = normalize(externalRetryFeedback);
    const relayAttempts = [];

    for (let attempt = 1; attempt <= maxTries; attempt++) {
        const seedForAttempt = attempt === 1 ? seedExtractorScript : '';
        const goalWithFeedback = retryFeedbackText
            ? `${goal}\n\n[RETRY INSTRUCTION]\n${retryFeedbackText}`
            : goal;

        const commandText = buildExtractorRelayPrompt({
            goal: goalWithFeedback,
            step,
            pageUrl,
            pageTitle,
            domLlmMarkdownFilePath,
            domLlmMarkdownText,
            memoryHint,
            seedExtractorScript: seedForAttempt,
            contentType,
            sampleContent,
            structureMeta,
            retryFeedback: retryFeedbackText
        });

        let plannerResult = null;
        try {
            plannerResult = await requestCodePlannerViaWs({
                wsRequest,
                userId,
                commandText,
                timeoutMs,
                workspaceDir,
                taskSessionId,
                forceInteractionLog
            });
        } catch (err) {
            const errMsg = String(err?.message || err || 'code_planner_relay_failed');
            relayAttempts.push({ attempt, ok: false, error: errMsg, failureType: 'runtime_failure' });
            runPersist({ commandText, plannerResult: null, ok: false, error: errMsg });
            lastError = errMsg;
            lastPlannerResult = null;
            break;
        }
        lastPlannerResult = plannerResult;
        const answerText = normalize(plannerResult?.answer);
        const script = normalize(extractScriptFromCodePlannerResult(plannerResult));
        const failureType = classifyRelayAttemptFailure(plannerResult, script);

        if (answerText && isProseStyleCodeAgentAnswer(answerText) && !script) {
            relayAttempts.push({ attempt, ok: false, error: 'code_planner_prose_answer_blocked', failureType: 'prose_answer' });
            runPersist({ commandText, plannerResult, ok: false, error: 'code_planner_prose_answer_blocked' });
            lastError = 'code_planner_prose_answer_blocked';
            retryFeedbackText = buildRelayRetryFeedback('prose_answer');
            continue;
        }
        if (!script) {
            relayAttempts.push({ attempt, ok: false, error: 'code_planner_no_extractor_script', failureType: 'no_script' });
            runPersist({ commandText, plannerResult, ok: false, error: 'code_planner_no_extractor_script' });
            lastError = 'code_planner_no_extractor_script';
            retryFeedbackText = buildRelayRetryFeedback('no_script');
            continue;
        }
        if (failureType === 'dom_globals') {
            relayAttempts.push({ attempt, ok: false, error: 'code_planner_dom_globals_in_script', failureType: 'dom_globals' });
            runPersist({ commandText, plannerResult, ok: false, error: 'code_planner_dom_globals_in_script' });
            lastError = 'code_planner_dom_globals_in_script';
            retryFeedbackText = buildRelayRetryFeedback('dom_globals');
            continue;
        }

        relayAttempts.push({ attempt, ok: true, error: null, failureType: null });
        runPersist({ commandText, plannerResult, ok: true, error: null, scriptPreview: script.slice(0, 2000) });
        return {
            ok: true,
            script,
            plannerResult,
            commandText,
            relayAttempts
        };
    }

    return {
        ok: false,
        error: lastError || 'code_planner_relay_exhausted',
        plannerResult: lastPlannerResult,
        relayAttempts
    };
};

export const relayDeterministicExtractionPlanViaCodePlanner = async (rawArgs) => {
    const args = stripHtmlFromArgs(rawArgs);
    const {
        wsRequest,
        userId,
        goal = '',
        step = 0,
        pageUrl = '',
        pageTitle = '',
        domLlmMarkdownFilePath = '',
        domLlmMarkdownText = '',
        memoryHint = null,
        timeoutMs = DEFAULT_TIMEOUT_MS,
        workspaceDir = '',
        taskSessionId = '',
        onLog = null
    } = args;
    const mergeAttempts = (...lists) => lists.flatMap((a) => (Array.isArray(a) ? a : []));
    try {
        const schemaStage = await runDeterministicStageWithRetry({
            wsRequest,
            userId,
            stage: 'infer_schema',
            goal,
            step,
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
        if (!schemaStage.ok) {
            return {
                ...schemaStage,
                stageAttempts: mergeAttempts(schemaStage.stageAttempts)
            };
        }
        const selectorStage = await runDeterministicStageWithRetry({
            wsRequest,
            userId,
            stage: 'generate_selectors',
            goal,
            step,
            pageUrl,
            pageTitle,
            domLlmMarkdownFilePath,
            domLlmMarkdownText,
            memoryHint,
            schema: schemaStage.value,
            timeoutMs,
            workspaceDir,
            taskSessionId,
            onLog
        });
        if (!selectorStage.ok) {
            return {
                ...selectorStage,
                stageAttempts: mergeAttempts(schemaStage.stageAttempts, selectorStage.stageAttempts)
            };
        }
        const dslStage = await runDeterministicStageWithRetry({
            wsRequest,
            userId,
            stage: 'build_extraction_config',
            goal,
            step,
            pageUrl,
            pageTitle,
            domLlmMarkdownFilePath,
            domLlmMarkdownText,
            memoryHint,
            schema: schemaStage.value,
            selectors: selectorStage.value,
            timeoutMs,
            workspaceDir,
            taskSessionId,
            onLog
        });
        const pipelineStageAttempts = mergeAttempts(
            schemaStage.stageAttempts,
            selectorStage.stageAttempts,
            dslStage.stageAttempts
        );
        if (!dslStage.ok) {
            return {
                ok: true,
                schema: schemaStage.value,
                selectors: selectorStage.value,
                extractionDsl: convertSelectorsToDsl(selectorStage.value),
                plannerResults: {
                    schema: schemaStage.plannerResult,
                    selectors: selectorStage.plannerResult,
                    dsl: dslStage.plannerResult
                },
                dslFallbackUsed: true,
                stageAttempts: pipelineStageAttempts
            };
        }
        return {
            ok: true,
            schema: schemaStage.value,
            selectors: selectorStage.value,
            extractionDsl: dslStage.value,
            plannerResults: {
                schema: schemaStage.plannerResult,
                selectors: selectorStage.plannerResult,
                dsl: dslStage.plannerResult
            },
            dslFallbackUsed: false,
            stageAttempts: pipelineStageAttempts
        };
    } catch (err) {
        return {
            ok: false,
            error: String(err?.message || err || 'deterministic_extraction_plan_failed'),
            failureType: 'runtime_failure'
        };
    }
};

export const repairDeterministicSelectorsViaCodePlanner = async (rawArgs) => {
    const args = stripHtmlFromArgs(rawArgs);
    const {
        wsRequest,
        userId,
        goal = '',
        step = 0,
        pageUrl = '',
        pageTitle = '',
        domLlmMarkdownFilePath = '',
        domLlmMarkdownText = '',
        memoryHint = null,
        schema = null,
        selectors = null,
        validationFeedback = null,
        timeoutMs = DEFAULT_TIMEOUT_MS,
        workspaceDir = '',
        taskSessionId = '',
        onLog = null
    } = args;
    try {
        const repairStage = await runDeterministicStageWithRetry({
            wsRequest,
            userId,
            stage: 'repair_selectors',
            goal,
            step,
            pageUrl,
            pageTitle,
            domLlmMarkdownFilePath,
            domLlmMarkdownText,
            memoryHint,
            schema,
            selectors,
            validationFeedback,
            timeoutMs,
            workspaceDir,
            taskSessionId,
            onLog
        });
        if (!repairStage.ok) return repairStage;
        const repairedSelectors = mergeSelectorRepairs(selectors, repairStage.value);
        return {
            ok: true,
            selectors: repairedSelectors,
            extractionDsl: convertSelectorsToDsl(repairedSelectors),
            plannerResult: repairStage.plannerResult,
            stageAttempts: repairStage.stageAttempts
        };
    } catch (err) {
        return {
            ok: false,
            error: String(err?.message || err || 'deterministic_selector_repair_failed')
        };
    }
};
