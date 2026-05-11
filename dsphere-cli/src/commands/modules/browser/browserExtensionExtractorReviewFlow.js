import fs from 'fs';
import path from 'path';
import { config } from '../../../config.js';
import { applyDeferredModelExtractorToBridgeTaskWithRelay } from '../../../agent/extractor/deferredBridgeExtractor.js';

const RELAY_PROMPT_PREFIX = 'cli_extractor_relay_interaction prompt=';
const RELAY_RESULT_PREFIX = 'cli_extractor_relay_result answer=';
const DOMCLEANER_PROMPT_PREFIX = 'cli_domcleaner_interaction prompt=';
const DOMCLEANER_RESULT_PREFIX = 'cli_domcleaner_result answer=';

const resolveReviewSeedExtractorScript = (task) => {
    const scripts = Array.isArray(task?.result?.planner?.terminalAgentExtractorScripts)
        ? task.result.planner.terminalAgentExtractorScripts
        : [];
    for (let i = scripts.length - 1; i >= 0; i -= 1) {
        const s = String(scripts[i]?.script || '').trim();
        if (s) return s;
    }
    const relay = task?.result?.output?.metadata?.cliExtractorRelay
    && typeof task.result.output.metadata.cliExtractorRelay === 'object'
        ? task.result.output.metadata.cliExtractorRelay
        : {};
    const candidates = [
        relay.appliedScriptFile,
        relay.relayScriptFile,
        relay.seedScriptFile
    ]
        .map((v) => String(v || '').trim())
        .filter(Boolean);
    for (const relPath of candidates) {
        const abs = path.isAbsolute(relPath) ? relPath : path.resolve(config.workspaceDir, relPath);
        try {
            const body = fs.readFileSync(abs, 'utf8');
            if (String(body || '').trim()) return String(body).trim();
        } catch {
            // try next candidate
        }
    }
    return '';
};

const resolveMarkdownFromWorkspaceMeta = (completedTask, workspaceDir) => {
    const meta = completedTask?.result?.output?.metadata;
    const rel = meta && typeof meta === 'object' ? String(meta.cliExtractorDomLlmMarkdownFile || '').trim() : '';
    if (!rel || !workspaceDir) return '';
    try {
        const abs = path.isAbsolute(rel) ? rel : path.resolve(workspaceDir, rel);
        return fs.readFileSync(abs, 'utf8');
    } catch {
        return '';
    }
};

export const runCodeAgentOnlyExtractorReviewRerun = async ({
    completedTask,
    goalTextForBridge,
    replayDomContext
}) => {
    const workspaceDir = String(config.workspaceDir || '').trim();
    const markdownFromDisk = resolveMarkdownFromWorkspaceMeta(completedTask, workspaceDir);
    const domHtml = String(replayDomContext?.domHtml || '').trim();
    const markdownText = String(replayDomContext?.domLlmMarkdownText || '').trim() || markdownFromDisk;
    const hasReplayPayload = Boolean(domHtml || markdownText || String(replayDomContext?.domRawHtml || '').trim());
    if (!hasReplayPayload || !completedTask?.taskSessionId) {
        return { ok: false, reason: 'missing_replay_context' };
    }
    const seedExtractorScript = resolveReviewSeedExtractorScript(completedTask);
    if (!seedExtractorScript) {
        return { ok: false, reason: 'missing_seed_extractor_script' };
    }

    completedTask.result = completedTask.result && typeof completedTask.result === 'object' ? completedTask.result : {};
    completedTask.result.output = completedTask.result.output && typeof completedTask.result.output === 'object'
        ? completedTask.result.output
        : {};
    completedTask.result.planner = completedTask.result.planner && typeof completedTask.result.planner === 'object'
        ? completedTask.result.planner
        : {};
    const outMeta = completedTask.result.output.metadata && typeof completedTask.result.output.metadata === 'object'
        ? completedTask.result.output.metadata
        : {};
    completedTask.result.output.metadata = {
        ...outMeta,
        cliExtractorPending: true,
        extractorScriptDeferredByExtension: true
    };
    completedTask.result.planner.pendingCliExtractor = {
        extractorScript: seedExtractorScript,
        context: {
            goal: String(goalTextForBridge || '').trim(),
            domRawHtml: String(replayDomContext?.domRawHtml || ''),
            domHtml: String(replayDomContext?.domHtml || ''),
            domHtmlSegments: Array.isArray(replayDomContext?.domHtmlSegments) ? replayDomContext.domHtmlSegments : [],
            domLlmMarkdownText: markdownText,
            url: String(replayDomContext?.url || ''),
            title: String(replayDomContext?.title || '')
        }
    };
    completedTask.taskPayload = completedTask.taskPayload && typeof completedTask.taskPayload === 'object'
        ? completedTask.taskPayload
        : {};
    completedTask.taskPayload.relayExtractorViaCodePlanner = true;

    const rerun = await applyDeferredModelExtractorToBridgeTaskWithRelay(completedTask, {
        workspaceDir: config.workspaceDir
    });
    if (!rerun.ok) {
        return { ok: false, reason: String(rerun.error || 'codeagent_rerun_failed'), cliExtractor: rerun };
    }
    return { ok: true, cliExtractor: rerun, task: completedTask };
};

export const createCodeAgentRelayConversationLogger = ({
    taskLogVerbose = false,
    printSection,
    printInfo,
    printStepBlock,
    buildPlannerClientPromptDisplayLines,
    wrapTextLines,
    clipText,
    STEP_BLOCK_WIDTH,
    PLANNER_AI_RESPONSE_CLIP_VERBOSE
}) => {
    const state = {
        sectionPrinted: false,
        domCleanerSectionPrinted: false,
        requestSeq: 0,
        responseSeq: 0,
        domCleanerRequestSeq: 0,
        domCleanerResponseSeq: 0,
        modelLabel: 'codeagent/unknown',
        domCleanerModelLabel: 'domcleaner/unknown'
    };
    const handleRelayLogLine = (line = '') => {
        const text = String(line || '');
        if (text.startsWith('cli_extractor_relay ')) {
            const agentTypeMatch = text.match(/\bagentType=([^\s]+)/i);
            const operationModuleMatch = text.match(/\boperationModule=([^\s]+)/i);
            const agentType = String(agentTypeMatch?.[1] || '').trim();
            const operationModule = String(operationModuleMatch?.[1] || '').trim();
            if (agentType) {
                state.modelLabel = operationModule
                    ? `codeagent/${agentType} (${operationModule})`
                    : `codeagent/${agentType}`;
            }
            return false;
        }
        if (text.startsWith('cli_domcleaner ')) {
            const modelMatch = text.match(/\bmodel=([^\s]+)/i);
            const model = String(modelMatch?.[1] || '').trim();
            if (model) state.domCleanerModelLabel = model;
            return false;
        }
        let kind = '';
        let payload = '';
        let scope = 'relay';
        if (text.startsWith(RELAY_PROMPT_PREFIX)) {
            kind = 'request';
            payload = text.slice(RELAY_PROMPT_PREFIX.length);
        } else if (text.startsWith(RELAY_RESULT_PREFIX)) {
            kind = 'response';
            payload = text.slice(RELAY_RESULT_PREFIX.length);
        } else if (text.startsWith(DOMCLEANER_PROMPT_PREFIX)) {
            kind = 'request';
            scope = 'domcleaner';
            payload = text.slice(DOMCLEANER_PROMPT_PREFIX.length);
        } else if (text.startsWith(DOMCLEANER_RESULT_PREFIX)) {
            kind = 'response';
            scope = 'domcleaner';
            payload = text.slice(DOMCLEANER_RESULT_PREFIX.length);
        } else {
            return false;
        }
        if (scope === 'domcleaner') {
            if (!state.domCleanerSectionPrinted) {
                printSection('DomCleaner Agent Conversation');
                state.domCleanerSectionPrinted = true;
            }
        } else if (!state.sectionPrinted) {
            printSection('Code Agent Conversation (CLI Extractor Relay)');
            state.sectionPrinted = true;
        }
        const body = String(payload || '').trim() || '(empty)';
        if (kind === 'request') {
            if (scope === 'domcleaner') state.domCleanerRequestSeq += 1;
            else state.requestSeq += 1;
            printStepBlock({
                title: `${String(scope === 'domcleaner' ? state.domCleanerRequestSeq : state.requestSeq).padStart(2, '0')} Request`,
                rightBadge: scope === 'domcleaner' ? state.domCleanerModelLabel : state.modelLabel,
                lines: buildPlannerClientPromptDisplayLines(body, taskLogVerbose),
                tone: 'info'
            });
            return true;
        }
        if (scope === 'domcleaner') state.domCleanerResponseSeq += 1;
        else state.responseSeq += 1;
        printStepBlock({
            title: `${String(scope === 'domcleaner' ? state.domCleanerResponseSeq : state.responseSeq).padStart(2, '0')} Response`,
            rightBadge: scope === 'domcleaner' ? state.domCleanerModelLabel : state.modelLabel,
            lines: [
                'AI Response:',
                ...wrapTextLines(
                    clipText(body, taskLogVerbose ? PLANNER_AI_RESPONSE_CLIP_VERBOSE : 2800),
                    STEP_BLOCK_WIDTH
                )
            ],
            tone: 'success'
        });
        return true;
    };

    const emitRelayConversationFromTask = (taskWithRelayMeta) => {
        const relayMeta = taskWithRelayMeta?.result?.output?.metadata?.cliExtractorRelay;
        if (!relayMeta || typeof relayMeta !== 'object') return;
        const mode = String(relayMeta.plannerMode || 'unknown').trim() || 'unknown';
        const ok = String(Boolean(relayMeta.ok));
        const agentType = String(relayMeta.agentType || 'unknown').trim() || 'unknown';
        const operationModule = String(relayMeta.operationModule || 'unknown').trim() || 'unknown';
        const promptChars = Number.isFinite(Number(relayMeta.promptChars))
            ? String(Number(relayMeta.promptChars))
            : 'null';
        const agentPromptChars = Number.isFinite(Number(relayMeta.agentPromptChars))
            ? String(Number(relayMeta.agentPromptChars))
            : 'null';
        const promptFilePath = String(relayMeta.promptFilePath || '').trim() || 'null';
        const attemptedCommand = String(relayMeta.attemptedCommand || '').trim() || 'null';
        const err = String(relayMeta.localRunError || relayMeta.error || '').trim() || 'null';
        handleRelayLogLine(
            `cli_extractor_relay mode=${mode} ok=${ok} agentType=${agentType} operationModule=${operationModule} `
            + `promptChars=${promptChars} agentPromptChars=${agentPromptChars} `
            + `promptFilePath=${promptFilePath} attemptedCommand=${attemptedCommand} error=${err}`
        );
        const promptPreview = String(relayMeta.promptPreview || '').trim();
        if (promptPreview) {
            handleRelayLogLine(`${RELAY_PROMPT_PREFIX}${promptPreview.slice(0, 800)}`);
        }
        const answerPreview = String(relayMeta.answerPreview || '').trim();
        if (answerPreview) {
            handleRelayLogLine(`${RELAY_RESULT_PREFIX}${answerPreview.slice(0, 1200)}`);
        }
        if (Array.isArray(relayMeta.localRunLogs) && relayMeta.localRunLogs.length > 0) {
            for (const line of relayMeta.localRunLogs.slice(0, 8)) {
                printInfo(`[JobExecutor] cli_extractor_relay_log ${String(line || '').slice(0, 300)}`);
            }
        }
        const domCleanerMeta = taskWithRelayMeta?.result?.output?.metadata?.cliDomCleaner;
        if (domCleanerMeta && typeof domCleanerMeta === 'object') {
            const model = `${String(domCleanerMeta.model?.provider || '').trim()}/${String(domCleanerMeta.model?.modelName || '').trim()}`;
            handleRelayLogLine(
                `cli_domcleaner ok=${String(Boolean(domCleanerMeta.ok))} `
                + `finalAttempt=${Number(domCleanerMeta.finalAttempt || 0)} `
                + `model=${model || 'domcleaner/unknown'}`
            );
            const convo = Array.isArray(domCleanerMeta.conversation) ? domCleanerMeta.conversation : [];
            for (const item of convo.slice(0, 8)) {
                const kind = String(item?.kind || '').toLowerCase();
                const text = String(item?.text || '').slice(0, 2000);
                if (kind === 'request') handleRelayLogLine(`${DOMCLEANER_PROMPT_PREFIX}${text}`);
                if (kind === 'response') handleRelayLogLine(`${DOMCLEANER_RESULT_PREFIX}${text}`);
            }
        }
    };

    return {
        handleRelayLogLine,
        emitRelayConversationFromTask
    };
};
