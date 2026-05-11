import fs from 'node:fs';
import path from 'node:path';
import { config, resolveCodePlannerWallTimeoutMs } from '../../../config.js';
import { getSessionUserId } from '../../../sessionStore.js';
import {
    printRole,
    printBody,
    printMeta,
    printSection,
    printDivider,
    printInfo,
    renderConversationBlock,
    c,
    DIM,
    GRAY,
    BR_GREEN,
    BR_CYAN,
    BR_RED,
    WHITE
} from '../../commandHandlers.js';
import {
    resolveCodeAgentOpsFromPlannerResult,
    SUPPORTED_CODE_AGENT_TYPES
} from '../../../agent/codeAgentOps/index.js';
import {
    parseExtensionPlannerJsonFromText,
    recoverExtractorScriptFromPlannerResponse
} from '../../../agent/browser-extension/src/task-runner/taskRunnerPlannerModel.js';
import { resolveAutomationTaskDir } from '../../../automation/taskWorkspacePaths.js';

const DEFAULT_TIMEOUT_MS = resolveCodePlannerWallTimeoutMs();
const DEFAULT_SCRIPT_CANDIDATE_MAX_CHARS = 24_000;
const WINDOWS_INLINE_PROMPT_MAX_CHARS = 3500;

const normalize = (value) => String(value || '').trim();
const resolveRelayWorkspaceDir = (workspaceDir = '') =>
    String(workspaceDir || config.workspaceDir || '').trim() || path.join(process.cwd(), '.runner-workspace');
const clipText = (value, max = 600) => {
    const text = String(value || '').trim();
    if (!text) return '';
    return text.length > max ? `${text.slice(0, max)}${c(DIM, ` … ${(text.length - max).toLocaleString()} more`)}` : text;
};

const safePersistRelayArtifactFile = (options = {}) => {
    try {
        return persistRelayArtifactFile(options);
    } catch {
        return null;
    }
};

const isUsableAbsoluteFilePath = (filePath) => {
    const p = normalize(filePath);
    if (!p) return false;
    if (!path.isAbsolute(p)) return false;
    try {
        return fs.existsSync(p);
    } catch {
        return false;
    }
};

export const buildFileTransportPrompt = (filePath) => {
    const abs = normalize(filePath);
    if (!abs) return '';
    return `Read and follow the full instruction from this absolute file path exactly: "${abs}". Return only the final answer.`;
};

const persistRelayArtifactFile = ({
    body = '',
    workspaceDir = '',
    taskSessionId = '',
    fileNamePrefix = 'relay-prompt',
    extension = 'txt'
} = {}) => {
    const wsDir = resolveRelayWorkspaceDir(workspaceDir);
    const resolved = resolveAutomationTaskDir({
        workspaceDir: wsDir,
        taskSessionId: String(taskSessionId || '').trim() || 'adhoc'
    });
    const dir = path.join(resolved.absPath, 'code-agent-relay-prompts');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const safeExt = String(extension || 'txt').replace(/[^a-z0-9]/gi, '') || 'txt';
    const safePrefix = String(fileNamePrefix || 'relay-prompt').replace(/[^a-z0-9._-]/gi, '_') || 'relay-prompt';
    const filePath = path.join(dir, `${safePrefix}-${stamp}.${safeExt}`);
    fs.writeFileSync(filePath, String(body || ''), 'utf8');
    return filePath;
};

const decodeJsonStringLiteral = (text) => {
    try {
        return JSON.parse(`"${String(text || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);
    } catch {
        return '';
    }
};

const stripAnsiCodes = (value) =>
    String(value || '').replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '');

const stripTerminalLogPrefixes = (line) => {
    let out = String(line || '');
    out = out.replace(/^\[[0-9]{4}\/[0-9]{2}\/[0-9]{2}[^\]]*\]\s*/, '');
    out = out.replace(/^\s*[|│>]+\s*/, '');
    return out;
};

const isLikelyCodeLine = (line) => {
    const t = String(line || '').trim();
    if (!t) return true;
    if (/^(?:const|let|var|if|for|while|switch|try|catch|finally|return|function|class|throw|break|continue)\b/.test(t)) return true;
    if (/^(?:\/\/|\/\*|\*\/|\*)/.test(t)) return true;
    if (/^[{}()[\],.;]/.test(t)) return true;
    if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\s*(?:=|\(|\[)/.test(t)) return true;
    if (/[;{}]$/.test(t)) return true;
    return false;
};

const recoverExecutableScriptFromNoisyText = (text) => {
    const cleaned = stripAnsiCodes(text).replace(/\r\n?/g, '\n');
    if (!cleaned) return '';
    const lines = cleaned.split('\n').map((line) => stripTerminalLogPrefixes(line));
    const blockedMeta = /^(?:[•\-\u2022]+|\[relay-prompt\]|invocation logs|automation archive|module\s|prompt\s|transport\s|session\s|url\s|type\s)/i;
    const chunks = [];
    let current = [];
    for (const rawLine of lines) {
        const line = String(rawLine || '');
        const trimmed = line.trim();
        if (trimmed && blockedMeta.test(trimmed) && !isLikelyCodeLine(trimmed)) {
            if (current.length > 0) {
                chunks.push(current.join('\n').trim());
                current = [];
            }
            continue;
        }
        if (isLikelyCodeLine(line)) {
            current.push(line);
            continue;
        }
        if (current.length > 0) {
            chunks.push(current.join('\n').trim());
            current = [];
        }
    }
    if (current.length > 0) chunks.push(current.join('\n').trim());
    for (const chunk of chunks) {
        if (isLikelyExecutableExtractorScript(chunk)) return chunk;
    }
    return '';
};

const extractJsonEncodedExtractorScript = (text) => {
    const source = String(text || '');
    if (!source) return '';
    const m = source.match(/"extractorScript"\s*:\s*"((?:\\.|[^"\\])*)"/);
    if (!m?.[1]) return '';
    return decodeJsonStringLiteral(m[1]);
};

const isLikelyExecutableExtractorScript = (script) => {
    const s = normalize(script);
    if (!s) return false;
    if (s.includes('```')) return false;
    if (/<think>/i.test(s)) return false;
    if (!/\breturn\b/i.test(s)) return false;
    try {
        // Parse-only gate to avoid prose/non-JS fragments.
        // eslint-disable-next-line no-new-func
        new Function('context', s);
    } catch {
        return false;
    }
    return true;
};

export const isProseStyleCodeAgentAnswer = (answer) => {
    const text = String(answer || '').trim();
    if (!text) return false;
    const startsWithProse = /^(?:here(?:'s| is)\b|sure\b|below is\b|i can\b|this is\b|let me\b)/i.test(text);
    const hasMarkdownHeading = /^\s{0,3}#{1,6}\s+\S+/m.test(text);
    const hasBullets = /^\s{0,3}(?:[-*]|\d+\.)\s+\S+/m.test(text);
    const hasFence = /```/.test(text);
    const hasNarrativeMarkers = /\b(?:contract|example body|compatible|how it works|explanation)\b/i.test(text);
    const hasCodeLike = /\b(?:return|const|let|var|function)\b|=>|DOMParser|document\./.test(text);
    if (startsWithProse && (hasFence || hasMarkdownHeading || hasBullets || hasNarrativeMarkers)) return true;
    if ((hasMarkdownHeading || hasBullets) && hasNarrativeMarkers && hasCodeLike) return true;
    if (startsWithProse && hasCodeLike && hasFence) return true;
    return false;
};

const resolveForcedCursorAgentPath = (result = {}) => {
    const cliPath = normalize(result?.codeAgent?.agentCliPath);
    if (!cliPath) return undefined;
    return path.isAbsolute(cliPath) ? cliPath : undefined;
};

const runLocalCodeAgentIfNeeded = async ({
    plannerResult,
    commandText,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    workspaceDir = '',
    taskSessionId = ''
}) => {
    const mode = normalize(plannerResult?.plannerMode).toLowerCase();
    if (mode !== 'codeagent_local') {
        return { ok: false, skipped: true, reason: 'not_codeagent_local' };
    }
    const prompt = normalize(commandText);
    if (!prompt) {
        return { ok: false, skipped: true, reason: 'empty_prompt' };
    }
    const runnerWorkspaceDir = resolveRelayWorkspaceDir(workspaceDir);
    try {
        fs.mkdirSync(runnerWorkspaceDir, { recursive: true });
    } catch {
        // non-fatal; runPrint will surface cwd errors if unavailable
    }
    let promptForAgent = prompt;
    let promptFilePath = null;
    let promptTransport = 'inline';
    let promptTransportReason = 'inline_default';
    const commandPromptFilePath = safePersistRelayArtifactFile({
        body: prompt,
        workspaceDir,
        taskSessionId,
        fileNamePrefix: 'cli-extractor-relay-command-prompt',
        extension: 'txt'
    });
    const promptPreview = clipText(promptForAgent, 800);
    if (process.platform === 'win32' && prompt.length > WINDOWS_INLINE_PROMPT_MAX_CHARS) {
        const persistedPromptPath = safePersistRelayArtifactFile({
            body: prompt,
            workspaceDir,
            taskSessionId,
            fileNamePrefix: 'cli-extractor-relay-prompt',
            extension: 'txt'
        });
        if (isUsableAbsoluteFilePath(persistedPromptPath)) {
            promptFilePath = persistedPromptPath;
            promptTransport = 'file';
            promptTransportReason = 'windows_long_prompt';
            promptForAgent = buildFileTransportPrompt(promptFilePath);
        } else {
            promptTransport = 'inline';
            promptTransportReason = 'prompt_file_unavailable';
        }
    }
    const agentPromptFilePath = safePersistRelayArtifactFile({
        body: promptForAgent,
        workspaceDir,
        taskSessionId,
        fileNamePrefix: 'cli-extractor-relay-agent-prompt',
        extension: 'txt'
    });
    const invocationFilePath = safePersistRelayArtifactFile({
        body: JSON.stringify({
            mode,
            cwd: runnerWorkspaceDir,
            timeoutMs: Math.max(30_000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS),
            forcedAgentCliPath: resolveForcedCursorAgentPath(plannerResult) || null,
            promptTransport,
            promptTransportReason,
            usedPromptFilePath: promptFilePath || null,
            commandPromptChars: prompt.length,
            agentPromptChars: promptForAgent.length
        }, null, 2),
        workspaceDir,
        taskSessionId,
        fileNamePrefix: 'cli-extractor-relay-agent-invocation',
        extension: 'json'
    });
    const { agentType, ops } = resolveCodeAgentOpsFromPlannerResult(plannerResult);
    if (!ops) {
        return {
            ok: false,
            error: `unsupported_code_agent_type:${agentType || 'unknown'}`,
            stderr: '',
            code: null,
            agentType: agentType || 'unknown',
            operationModule: null,
            supportedAgentTypes: SUPPORTED_CODE_AGENT_TYPES
        };
    }
    const localRunLogs = [];
    const onLog = (line) => {
        const text = normalize(line);
        if (!text) return;
        const cap = shouldLogCliCodePlannerInteraction() ? 50_000 : 300;
        localRunLogs.push(text.slice(0, cap));
    };
    localRunLogs.push(`[relay-prompt] transport=${promptTransport} reason=${promptTransportReason}`);
    if (commandPromptFilePath) localRunLogs.push(`[relay-prompt] commandPromptFilePath=${commandPromptFilePath}`);
    if (agentPromptFilePath) localRunLogs.push(`[relay-prompt] agentPromptFilePath=${agentPromptFilePath}`);
    if (promptFilePath) localRunLogs.push(`[relay-prompt] promptFilePath=${promptFilePath}`);
    const printed = await ops.runPrint({
        prompt: promptForAgent,
        cwd: runnerWorkspaceDir,
        forcedAgentCliPath: resolveForcedCursorAgentPath(plannerResult),
        timeoutMs: Math.max(30_000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS),
        outputFormat: 'text',
        onLog
    });
    if (!printed?.ok) {
        return {
            ok: false,
            error: normalize(printed?.error) || 'codeagent_local_print_failed',
            stderr: normalize(printed?.stderr),
            code: Number.isFinite(Number(printed?.code)) ? Number(printed.code) : null,
            attemptedCommand: normalize(printed?.attemptedCommand) || null,
            agentType: agentType || 'unknown',
            operationModule: ops.operationId || null,
            promptFilePath,
            commandPromptFilePath,
            agentPromptFilePath,
            invocationFilePath,
            promptChars: prompt.length,
            agentPromptChars: promptForAgent.length,
            promptPreview,
            promptTransport,
            promptTransportReason,
            logs: localRunLogs.slice(0, 16)
        };
    }
    const stdout = normalize(printed?.stdout);
    if (!stdout) {
        return {
            ok: false,
            error: 'codeagent_local_empty_stdout',
            stderr: normalize(printed?.stderr),
            code: Number.isFinite(Number(printed?.code)) ? Number(printed.code) : null,
            attemptedCommand: normalize(printed?.attemptedCommand) || null,
            agentType: agentType || 'unknown',
            operationModule: ops.operationId || null,
            promptFilePath,
            commandPromptFilePath,
            agentPromptFilePath,
            invocationFilePath,
            promptChars: prompt.length,
            agentPromptChars: promptForAgent.length,
            promptPreview,
            promptTransport,
            promptTransportReason,
            logs: localRunLogs.slice(0, 16)
        };
    }
    return {
        ok: true,
        answer: stdout,
        answerPreview: clipText(stdout, 1200),
        stderr: normalize(printed?.stderr),
        code: Number.isFinite(Number(printed?.code)) ? Number(printed.code) : 0,
        attemptedCommand: normalize(printed?.attemptedCommand) || null,
        agentType: agentType || 'unknown',
        operationModule: ops.operationId || null,
        promptFilePath,
        commandPromptFilePath,
        agentPromptFilePath,
        invocationFilePath,
        promptChars: prompt.length,
        agentPromptChars: promptForAgent.length,
        promptPreview,
        promptTransport,
        promptTransportReason,
        logs: localRunLogs.slice(0, 16)
    };
};

export const readRelayContextJson = (rawValue, cwd = process.cwd()) => {
    const raw = normalize(rawValue);
    if (!raw) return null;
    if (raw.startsWith('{') || raw.startsWith('[')) {
        return JSON.parse(raw);
    }
    const abs = path.isAbsolute(raw) ? raw : path.resolve(cwd, raw);
    const body = fs.readFileSync(abs, 'utf8');
    return JSON.parse(body);
};

export const shouldLogCliCodePlannerInteraction = () =>
    Boolean(config.verbose || config.printAiConversation);

const logCliCodePlannerInteraction = ({
    commandText = '',
    plannerResult = null,
    localOutcome = null,
    suppressInteractionLog = false,
    forceInteractionLog = false
} = {}) => {
    if (suppressInteractionLog || (!forceInteractionLog && !shouldLogCliCodePlannerInteraction())) return;

    const pr = plannerResult && typeof plannerResult === 'object' ? plannerResult : {};
    const plannerMode = normalize(pr.plannerMode) || 'remote';
    const provider = normalize(pr.aiWorker?.provider);
    const modelName = normalize(pr.aiWorker?.modelName);
    const modelBadge = provider || modelName
        ? `${provider || 'planner'}/${modelName || plannerMode}`
        : plannerMode;

    printSection('Code Planner');

    renderConversationBlock({
        speaker: 'You',
        model: modelBadge,
        labelColor: BR_CYAN,
        borderColor: GRAY,
        bodyColor: WHITE,
        text: String(commandText || '').trim() || '(empty)'
    });

    if (normalize(pr.error)) {
        renderConversationBlock({
            speaker: 'Planner Error',
            model: modelBadge,
            labelColor: BR_RED,
            borderColor: BR_RED,
            bodyColor: WHITE,
            text: String(pr.error)
        });
    }
    for (const key of ['answer', 'reasoning', 'planningConversation']) {
        const t = String(pr[key] ?? '').trim();
        if (t) {
            const labelMap = { answer: 'AI Answer', reasoning: 'Reasoning', planningConversation: 'Steps' };
            renderConversationBlock({
                speaker: labelMap[key] || key,
                model: modelBadge,
                labelColor: BR_GREEN,
                borderColor: BR_GREEN,
                bodyColor: WHITE,
                text: t
            });
        }
    }

    const loc = localOutcome;
    if (!loc || loc.skipped) {
        printInfo(c(GRAY, 'local code agent skipped'));
    } else if (!loc.ok) {
        const agentLabel = `${loc.agentType || 'code-agent'}/${loc.operationModule || 'unknown'}`;
        renderConversationBlock({
            speaker: 'Code Agent Error',
            model: agentLabel,
            labelColor: BR_RED,
            borderColor: BR_RED,
            bodyColor: WHITE,
            text: [
                loc.error || 'agent_failed',
                ...(normalize(loc.stderr) ? [loc.stderr] : []),
                ...(Array.isArray(loc.logs) ? loc.logs.map(String) : [])
            ].join('\n')
        });
    } else {
        const agentLabel = `${loc.agentType || 'code-agent'}/${loc.operationModule || 'unknown'}`;
        const bodyParts = [String(loc.answer || '').trim() || '(empty)'];
        if (normalize(loc.stderr)) bodyParts.push(`\nstderr:\n${loc.stderr}`);
        if (Array.isArray(loc.logs) && loc.logs.length > 0) {
            bodyParts.push(`\nlogs:\n${loc.logs.join('\n')}`);
        }
        renderConversationBlock({
            speaker: 'Code Agent',
            model: agentLabel,
            labelColor: BR_GREEN,
            borderColor: BR_GREEN,
            bodyColor: WHITE,
            text: bodyParts.join('\n')
        });
    }

    printDivider();
};

export const buildRelayCommandText = ({ goal = '', relayContext = null, contextHeader = 'relay_context' } = {}) => {
    const safeGoal = normalize(goal);
    if (!safeGoal) return '';
    if (!relayContext || typeof relayContext !== 'object') return safeGoal;
    return [
        safeGoal,
        '',
        `[${normalize(contextHeader) || 'relay_context'}]`,
        JSON.stringify(relayContext)
    ].join('\n');
};

/**
 * @param {{
 *   wsRequest: (action: string, payload?: object, timeoutMs?: number) => Promise<object>,
 *   commandText: string,
 *   userId?: string | number | null,
 *   cliHelpCatalog?: string,
 *   timeoutMs?: number,
 *   workspaceDir?: string,
 *   taskSessionId?: string,
 *   suppressInteractionLog?: boolean,
 *   forceInteractionLog?: boolean
 * }} input
 */
export const requestCodePlannerViaWs = async ({
    wsRequest,
    commandText,
    userId = getSessionUserId(),
    cliHelpCatalog = '',
    timeoutMs = DEFAULT_TIMEOUT_MS,
    workspaceDir = '',
    taskSessionId = '',
    suppressInteractionLog = false,
    forceInteractionLog = false
}) => {
    if (typeof wsRequest !== 'function') {
        throw new Error('wsRequest is required');
    }
    const safeCommandText = normalize(commandText);
    if (!safeCommandText) {
        throw new Error('commandText is required');
    }
    const payload = {
        userId: userId ?? null,
        commandText: safeCommandText
    };
    const help = normalize(cliHelpCatalog);
    if (help) payload.cliHelpCatalog = help;
    const plannerResult = await wsRequest('runner.cli.code.plan', payload, timeoutMs);
    const local = await runLocalCodeAgentIfNeeded({
        plannerResult,
        commandText: safeCommandText,
        timeoutMs,
        workspaceDir,
        taskSessionId
    });
    logCliCodePlannerInteraction({
        commandText: safeCommandText,
        plannerResult,
        localOutcome: local,
        suppressInteractionLog,
        forceInteractionLog
    });
    if (!local.ok) {
        if (local.skipped) return plannerResult;
        return {
            ...plannerResult,
            localCodeAgentRun: {
                ok: false,
                error: local.error || 'codeagent_local_run_failed',
                stderr: local.stderr || '',
                code: local.code,
                attemptedCommand: local.attemptedCommand || null,
                agentType: local.agentType || null,
                operationModule: local.operationModule || null,
                promptFilePath: local.promptFilePath || null,
                commandPromptFilePath: local.commandPromptFilePath || null,
                agentPromptFilePath: local.agentPromptFilePath || null,
                invocationFilePath: local.invocationFilePath || null,
                promptChars: Number.isFinite(Number(local.promptChars)) ? Number(local.promptChars) : undefined,
                agentPromptChars: Number.isFinite(Number(local.agentPromptChars)) ? Number(local.agentPromptChars) : undefined,
                promptPreview: local.promptPreview || '',
                promptTransport: local.promptTransport || null,
                promptTransportReason: local.promptTransportReason || null,
                logs: Array.isArray(local.logs) ? local.logs : undefined,
                supportedAgentTypes: Array.isArray(local.supportedAgentTypes) ? local.supportedAgentTypes : undefined
            }
        };
    }
    return {
        ...plannerResult,
        answer: local.answer,
        localCodeAgentRun: {
            ok: true,
            code: local.code,
            stderr: local.stderr || '',
            attemptedCommand: local.attemptedCommand || null,
            agentType: local.agentType || null,
            operationModule: local.operationModule || null,
            promptFilePath: local.promptFilePath || null,
            commandPromptFilePath: local.commandPromptFilePath || null,
            agentPromptFilePath: local.agentPromptFilePath || null,
            invocationFilePath: local.invocationFilePath || null,
            promptChars: Number.isFinite(Number(local.promptChars)) ? Number(local.promptChars) : undefined,
            agentPromptChars: Number.isFinite(Number(local.agentPromptChars)) ? Number(local.agentPromptChars) : undefined,
            promptPreview: local.promptPreview || '',
            answerPreview: local.answerPreview || '',
            promptTransport: local.promptTransport || null,
            promptTransportReason: local.promptTransportReason || null,
            logs: Array.isArray(local.logs) ? local.logs : undefined
        }
    };
};

const collectPlannerTexts = (result = {}) => {
    const out = [];
    const keys = ['answer', 'planningConversation', 'reasoning'];
    for (const key of keys) {
        const text = normalize(result?.[key]);
        if (text) out.push(text);
    }
    return out.join('\n\n');
};

export const parseStrictJsonObjectFromPlannerResult = (result = {}) => {
    const answer = normalize(result?.answer);
    if (!answer) {
        return { ok: false, error: 'planner_answer_empty', value: null };
    }
    if (answer.includes('```')) {
        return { ok: false, error: 'planner_answer_contains_code_fence', value: null };
    }
    try {
        const parsed = JSON.parse(answer);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return { ok: false, error: 'planner_answer_not_json_object', value: null };
        }
        return { ok: true, error: null, value: parsed };
    } catch (e) {
        return { ok: false, error: `planner_answer_invalid_json:${String(e?.message || e)}`, value: null };
    }
};

export const extractScriptFromCodePlannerResult = (result = {}, maxChars = DEFAULT_SCRIPT_CANDIDATE_MAX_CHARS) => {
    const answerText = normalize(result?.answer);
    const answerLooksLikeProse = Boolean(answerText && isProseStyleCodeAgentAnswer(answerText));
    const joined = collectPlannerTexts(result);
    if (!joined) return '';
    const parsed = parseExtensionPlannerJsonFromText(joined);
    if (parsed && typeof parsed === 'object') {
        const parsedAction = parsed.nextAction && typeof parsed.nextAction === 'object'
            ? parsed.nextAction
            : {};
        const recovered = normalize(
            recoverExtractorScriptFromPlannerResponse(
                { aiResponse: joined, nextAction: parsedAction },
                parsedAction
            )
        );
        if (recovered) {
            return recovered.slice(0, Math.max(4000, maxChars));
        }
    }
    const jsonEncoded = normalize(extractJsonEncodedExtractorScript(joined));
    if (jsonEncoded && isLikelyExecutableExtractorScript(jsonEncoded)) {
        return jsonEncoded.slice(0, Math.max(4000, maxChars));
    }
    const noisyRecovered = normalize(recoverExecutableScriptFromNoisyText(joined));
    if (noisyRecovered && isLikelyExecutableExtractorScript(noisyRecovered)) {
        return noisyRecovered.slice(0, Math.max(4000, maxChars));
    }
    const codeBlocks = [];
    const re = /```(?:javascript|js|typescript|ts)?\s*([\s\S]*?)```/gi;
    let m;
    while ((m = re.exec(joined)) !== null) {
        const body = normalize(m[1]);
        if (body) codeBlocks.push(body);
    }
    const candidates = codeBlocks.length > 0 ? codeBlocks : [joined];
    const hit = candidates.find((c) => (
        /\breturn\b/.test(c)
        && (
            /\bfunction\b/.test(c)
            || /=>/.test(c)
            || /\bconst\s+\w+\s*=\s*\(/.test(c)
        )
    )) || candidates[0];
    const trimmed = normalize(hit);
    if (answerLooksLikeProse && !/```/.test(joined) && !isLikelyExecutableExtractorScript(trimmed)) return '';
    if (!isLikelyExecutableExtractorScript(trimmed)) return '';
    return trimmed.slice(0, Math.max(4000, maxChars));
};
