import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { config } from '../../../config.js';
import { getSessionUserId, resolveSessionPath } from '../../../sessionStore.js';
import { WsClient } from '../../../wsClient.js';
import { queryLocalMemoryFallbackHints, queryLocalVectorHints, queryServerMemoryHints } from '../../../memory/memoryRetrievalClient.js';
import { buildAutomationProfile } from '../../../automation/taskClassifier.js';
import { hasDeterministicFilesystemCandidate } from '../../../agent/filesystem/filesystemPlanner.js';
import {
    withLoading,
    printJson,
    printError,
    printHint,
    printWarn,
    printInfo,
    printSection,
    printKv,
    c,
    S,
    BOLD,
    DIM,
    WHITE,
    GRAY,
    BR_GREEN,
    BR_YELLOW,
    BR_CYAN,
    BR_RED
} from '../../commandHandlers.js';
import { buildCliPlannerHelpCatalogFromEntries } from '../../cliPlannerHelpCatalog.js';
import {
    buildMessageTaskSpec,
    parsePlannerSuggestedCommands,
    splitShellLikeArgs,
    isMultiAgentWorkflowIntent,
    buildMultiAgentFallbackRunnableCommands,
    dedupeRunnableBySignature,
    runMessagePlannerWithLoading,
    TopAiPlanner,
    JobExecutor,
    readCommandChainCheckpoint,
    clearCommandChainCheckpoint
} from '../../../automation/executor/index.js';
import {
    isRelayProgress,
    printRelayPlannerTrace,
    relayTeeChildChunk,
    TOP_LEVEL_COMMAND_ALLOWLIST,
    FILE_FAST_ROUTE_CONFIDENCE,
    MULTI_AGENT_MAX_COMMANDS,
    SINGLE_AGENT_MAX_COMMANDS,
    MESSAGE_COMPUTER_BROWSER_MAX_STEPS,
    buildFallbackRunnableCommands,
    buildExtensionBridgeFallbackRunnableCommands,
    buildComputerFallbackRunnableCommands,
    buildTerminalFallbackRunnableCommands,
    buildFilesystemFallbackRunnableCommands,
    buildCodingAgentRunnableCommand,
    analyzeCodeGenerationIntent,
    buildMessageParserCommandHelpContext,
    hasManualIntent,
    isCodingAgentCommandName,
    isBrowserExtensionCommandName,
    isCrawlCommandName,
    runnableHasBrowserExtensionStep,
    extractPrimaryPageUrl,
    hasWebExtractionCrawlIntent,
    hasCrawlBrowserChainIntent,
    hasAdaptiveBrowserIntent,
    buildCrawlRunnableCommand,
    buildNavigatorRunnableCommand,
    isComputerBrowserRunnable,
    appendBrowserExtensionPassthroughArgsFromMessageFlags
} from './naturalLanguageCommand.helpers.js';
import { runAdaptiveBrowserLoop } from '../browser/adaptiveBrowserLoop.js';
import { createShutdownGuard } from '../../ui/processCleanup.js';
import {
    runCommandInProcess,
    inProcessResultToExecution,
    setCommandRegistry
} from '../../../automation/pipeline/inProcessCommandRunner.js';
import { resolveCommandHandler } from '../../commandRegistry.js';

let _cachedCommandEntries = null;

/**
 * Subprocesses that prompt (e.g. browser-extension `--review-cli-extractor`) need inherited stdin when the parent has a TTY.
 * When stdin is piped, keep `ignore` so review falls back to `\\.\CONIN$` / `/dev/tty` inside the child.
 */
const spawnStdioForCliChild = () => {
    const stdinMode = process.stdin.isTTY ? 'inherit' : 'ignore';
    return [stdinMode, 'pipe', 'pipe'];
};

const buildMemoryHintsForMessageParser = async (messageText, automationProfile = null) => {
    const workspaceId = String(config.workspaceDir || process.cwd() || '').trim();
    if (!workspaceId || !String(messageText || '').trim()) return [];
    let hintPayload = null;

    if (config.memoryVectorIndexEnabled) {
        try {
            hintPayload = await queryLocalVectorHints({
                workspaceId,
                goal: messageText,
                limit: 8
            });
        } catch {
            hintPayload = null;
        }
    }

    if (!hintPayload || !Array.isArray(hintPayload.hints) || hintPayload.hints.length <= 0) {
        try {
            hintPayload = await queryServerMemoryHints({
                workspaceId,
                goal: messageText,
                commandName: 'message',
                callerType: 'human_cli',
                automationProfile,
                limit: 8
            });
        } catch {
            hintPayload = null;
        }
    }
    if (!hintPayload || !Array.isArray(hintPayload.hints) || hintPayload.hints.length <= 0) {
        hintPayload = await queryLocalMemoryFallbackHints({
            workspaceId,
            workspaceDir: config.workspaceDir,
            goal: messageText,
            limit: 8
        }).catch(() => null);
    }
    const hints = Array.isArray(hintPayload?.hints) ? hintPayload.hints : [];
    return hints
        .map((hint, idx) => {
            const commandName = String(hint?.commandName || '').trim();
            const summary = String(hint?.summary || '').trim().replace(/\s+/g, ' ');
            if (!summary) return '';
            return `${idx + 1}. ${commandName || 'unknown'} -> ${summary.slice(0, 260)}`;
        })
        .filter(Boolean)
        .slice(0, 6);
};

const hasArgFlag = (args = [], flagName) => {
    const target = String(flagName || '').trim().toLowerCase();
    if (!target) return false;
    return Array.isArray(args) && args.some((arg) => {
        const raw = String(arg || '').trim().toLowerCase();
        return raw === target || raw.startsWith(`${target}=`);
    });
};

const toPositiveInt = (value, fallback) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.floor(n);
};

const getMessageCheckpointStorePath = () =>
    path.join(config.workspaceDir, 'message-multi-agent-checkpoints.json');

const ensureMessageCheckpointStoreDir = () => {
    try {
        fs.mkdirSync(path.dirname(getMessageCheckpointStorePath()), { recursive: true });
    } catch {
        // ignore
    }
};

const loadMessageCheckpointStore = () => {
    ensureMessageCheckpointStoreDir();
    try {
        const storePath = getMessageCheckpointStorePath();
        if (!fs.existsSync(storePath)) return { version: 1, tasks: {} };
        const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
        return {
            version: Number(parsed?.version || 1),
            tasks: parsed?.tasks && typeof parsed.tasks === 'object' ? parsed.tasks : {}
        };
    } catch {
        return { version: 1, tasks: {} };
    }
};

const saveMessageCheckpointStore = (store = {}) => {
    ensureMessageCheckpointStoreDir();
    const safeStore = {
        version: 1,
        tasks: store?.tasks && typeof store.tasks === 'object' ? store.tasks : {}
    };
    fs.writeFileSync(getMessageCheckpointStorePath(), JSON.stringify(safeStore, null, 2), 'utf8');
};

const messageCheckpointKey = (messageText = '') => crypto
    .createHash('sha1')
    .update(String(messageText || '').trim().toLowerCase())
    .digest('hex');

const runnableSignature = (item = {}) => (
    `${String(item?.commandName || '').toLowerCase()}::${JSON.stringify(Array.isArray(item?.args) ? item.args : [])}`
);

const parseCsvPathFromExecution = (execution = {}) => {
    const raw = `${String(execution?.stdout || '')}\n${String(execution?.stderr || '')}`;
    const matches = raw.match(/([a-zA-Z]:\\[^"\r\n]*?\.csv|\/[^"\r\n]*?\.csv)/g) || [];
    if (matches.length <= 0) return '';
    return String(matches[matches.length - 1] || '').trim();
};

const stripAnsi = (s = '') => String(s || '').replace(/\x1B\[[0-9;]*m/g, '');

export const parseTaskSessionIdFromExecution = (execution = {}) => {
    const raw = stripAnsi(`${String(execution?.stdout || '')}\n${String(execution?.stderr || '')}`);
    const patterns = [
        /"taskSessionId"\s*:\s*"([^"]+)"/i,
        /\btaskSessionId\s*[=:]\s*([A-Za-z0-9._:-]{8,})/i,
        /\bTask\s+Session\s*[:=]\s*([A-Za-z0-9._:-]{8,})/i,
        /\bTask Session\b[^A-Za-z0-9._:-]*([A-Za-z0-9._:-]{8,})/i,
        /(?:^|\b)automation[\\/]+([A-Za-z0-9._:-]{3,})[\\/]+(?:page-crawl\b|manifest\.json\b|automation\.log\b)/i,
        /\bAutomation Archive\b[^\r\n]*\bautomation\/([A-Za-z0-9._:-]{3,})\b/i
    ];
    for (const rx of patterns) {
        const m = raw.match(rx);
        const sid = String(m?.[1] || '').trim();
        if (sid) return sid;
    }
    return '';
};

const pickArchiveTaskIdFromExecutions = (executions = [], initialTaskId = '') => {
    const initial = String(initialTaskId || '').trim();
    const rows = Array.isArray(executions) ? executions : [];
    let lastAny = '';
    let lastNonMsg = '';
    for (const row of rows) {
        const sid = String(row?.taskSessionId || parseTaskSessionIdFromExecution(row) || '').trim();
        if (!sid) continue;
        lastAny = sid;
        if (!sid.startsWith('msg-')) lastNonMsg = sid;
    }
    if (lastNonMsg && lastNonMsg !== initial) return lastNonMsg;
    if (lastAny && lastAny !== initial) return lastAny;
    return '';
};

const buildCheckpointProgressPayload = (state = {}) => {
    const stageDone = Array.isArray(state?.stageDone) ? state.stageDone : [];
    const payload = {
        csv_path: String(state?.csvPath || '').trim()
    };
    stageDone.forEach((done, idx) => {
        payload[`stage${idx + 1}_done`] = Boolean(done);
    });
    return payload;
};

const initOrReuseTaskCheckpoint = ({ messageText, commands = [], reset = false }) => {
    const store = loadMessageCheckpointStore();
    const key = messageCheckpointKey(messageText);
    const signatures = commands.map((item) => runnableSignature(item));
    const now = new Date().toISOString();
    if (reset) {
        delete store.tasks[key];
        saveMessageCheckpointStore(store);
    }
    const existing = reset ? null : store.tasks[key];
    const reusable = existing
        && Array.isArray(existing.signatures)
        && JSON.stringify(existing.signatures) === JSON.stringify(signatures);
    const checkpoint = reusable
        ? {
            ...existing,
            stageDone: Array.isArray(existing.stageDone) ? existing.stageDone : signatures.map(() => false),
            csvPath: String(existing.csvPath || '').trim()
        }
        : {
            message: String(messageText || '').trim(),
            createdAt: now,
            updatedAt: now,
            signatures,
            stageDone: signatures.map(() => false),
            csvPath: ''
        };
    checkpoint.updatedAt = now;
    store.tasks[key] = checkpoint;
    saveMessageCheckpointStore(store);
    const persist = (nextCheckpoint, { clear = false } = {}) => {
        const latest = loadMessageCheckpointStore();
        if (clear) {
            delete latest.tasks[key];
            saveMessageCheckpointStore(latest);
            return;
        }
        latest.tasks[key] = {
            ...nextCheckpoint,
            updatedAt: new Date().toISOString()
        };
        saveMessageCheckpointStore(latest);
    };
    return { key, checkpoint, persist };
};

const runDsphereCommand = async ({ commandName, args = [], source, flags, automationSessionId = '' }) => {
    const currentFile = fileURLToPath(import.meta.url);
    const cliPath = path.resolve(path.dirname(currentFile), '../../../cli.js');
    const startedAt = Date.now();
    const baseEnv = { ...process.env };
    if (!baseEnv.DSPHERE_SESSION_FILE) {
        try {
            const resolved = resolveSessionPath();
            if (resolved) baseEnv.DSPHERE_SESSION_FILE = resolved;
        } catch { /* non-fatal */ }
    }
    if (String(automationSessionId || '').trim()) {
        baseEnv.DSPHERE_CLI_AUTOMATION_SESSION_ID = String(automationSessionId).trim();
    }
    const childEnv = baseEnv;
    let childArgs = isBrowserExtensionCommandName(commandName)
        ? appendBrowserExtensionPassthroughArgsFromMessageFlags(args, flags)
        : [...args];
    const taskSessionFlag = String(flags?.['task-session-id'] || '').trim();
    if (taskSessionFlag && !childArgs.includes('--task-session-id')) {
        childArgs.push('--task-session-id', taskSessionFlag);
    }
    return await new Promise((resolve) => {
        const child = spawn(process.execPath, [cliPath, commandName, ...childArgs], {
            cwd: process.cwd(),
            env: childEnv,
            windowsHide: true,
            stdio: spawnStdioForCliChild(flags)
        });
        let stdout = '';
        let stderr = '';
        child.stdout?.on('data', (chunk) => {
            stdout += String(chunk || '');
            teeChildChunk(process.stdout, chunk, flags);
        });
        child.stderr?.on('data', (chunk) => {
            stderr += String(chunk || '');
            teeChildChunk(process.stderr, chunk, flags);
        });
        child.once('exit', (code, signal) => {
            const result = {
                source: source || `${commandName} ${childArgs.join(' ')}`.trim(),
                commandName,
                args: childArgs,
                code: Number.isFinite(code) ? code : 1,
                signal: signal || null,
                elapsedMs: Date.now() - startedAt,
                stdout: stdout.trim(),
                stderr: stderr.trim()
            };
            resolve({
                ...result,
                taskSessionId: parseTaskSessionIdFromExecution(result) || null
            });
        });
        child.once('error', (spawnError) => {
            resolve({
                source: source || `${commandName} ${childArgs.join(' ')}`.trim(),
                commandName,
                args: childArgs,
                code: 1,
                signal: null,
                elapsedMs: Date.now() - startedAt,
                stdout: '',
                stderr: String(spawnError?.message || spawnError)
            });
        });
    });
};

let _registryInitialized = false;
const runMessageChainCommand = async (opts) => {
    if (config.inProcessCommandChainEnabled) {
        if (!_registryInitialized) {
            setCommandRegistry({ resolveCommandHandler });
            _registryInitialized = true;
        }
        const ip = await runCommandInProcess(opts);
        if (ip !== null) {
            return inProcessResultToExecution(
                { commandName: opts.commandName, effectiveArgs: ip.effectiveArgs, source: opts.source },
                ip
            );
        }
    }
    return runDsphereCommand(opts);
};

const printPlannerFailureForFallback = ({ error, ok }) => {
    if (ok) return;
    printWarn(`Planner failed: ${String(error?.message || error)}`);
};

const printFallbackUsageInfo = ({ ok, flags, message }) => {
    if (!ok || Boolean(flags?.debug)) {
        printInfo(String(message || '').trim());
    }
};

const printExecutorLog = ({ flags, line }) => {
    if (flags?.json) return;
    printInfo(`[JobExecutor] ${String(line || '')}`);
};

const redactCommandArgsForDisplay = ({ commandName = '', args = [] } = {}) => {
    const safeArgs = Array.isArray(args) ? args : [];
    const loweredCmd = String(commandName || '').trim().toLowerCase();
    if (loweredCmd !== 'coding-agent') return safeArgs.map((item) => String(item));
    const out = [];
    for (let i = 0; i < safeArgs.length; i += 1) {
        const current = String(safeArgs[i] || '');
        out.push(current);
        const lowered = current.toLowerCase();
        if (['--goal', '--prompt', '--task'].includes(lowered) && i + 1 < safeArgs.length) {
            const rawValue = String(safeArgs[i + 1] || '');
            out.push(`<goal_redacted:${rawValue.length}chars>`);
            i += 1;
            continue;
        }
        if (lowered === '--relay-context-json' && i + 1 < safeArgs.length) {
            const rawValue = String(safeArgs[i + 1] || '');
            out.push(`<relay_context_json:${rawValue.length}chars>`);
            i += 1;
        }
    }
    return out;
};

const formatPlannedCommandForDisplay = (item = {}) => {
    const commandName = String(item?.commandName || '').trim();
    const redactedArgs = redactCommandArgsForDisplay({
        commandName,
        args: Array.isArray(item?.args) ? item.args : []
    });
    return `${commandName}${redactedArgs.length > 0 ? ` ${redactedArgs.join(' ')}` : ''}`.trim();
};

const summarizeInputForDisplay = ({ messageText = '', isAgenticWorkspace = false } = {}) => {
    if (!isAgenticWorkspace) return String(messageText || '');
    return '[AGENTIC WORKSPACE TASK] <content redacted for execution log>';
};

const printPlannedSteps = ({ commands, flags }) => {
    if (flags?.json) return;
    const safe = Array.isArray(commands) ? commands : [];
    if (safe.length === 0) return;
    console.log('');
    console.log(`  ${c(BR_CYAN + BOLD, S.diamond)}  ${c(BOLD + WHITE, 'Execution Plan')} ${c(GRAY, `(${safe.length} step${safe.length > 1 ? 's' : ''})`)}`);
    console.log(`  ${c(GRAY, S.boxH.repeat(54))}`);
    for (let i = 0; i < safe.length; i++) {
        const item = safe[i];
        const stepNum = c(BR_YELLOW, `Step ${String(i + 1).padStart(2)}`);
        const displayCommand = formatPlannedCommandForDisplay(item);
        console.log(`    ${stepNum}  ${c(DIM, S.arrow)}  ${c(BR_CYAN, 'dsphere')} ${c(WHITE, displayCommand)}`);
    }
    console.log(`  ${c(GRAY, S.boxH.repeat(54))}`);
    console.log('');
};

const teeChildChunk = (stream, chunk, flags) => {
    if (flags?.json) {
        relayTeeChildChunk(stream, chunk);
        return;
    }
    try {
        stream.write(chunk);
    } catch {
        /* ignore */
    }
};

const isAgenticWorkspaceTaskMessage = (messageText = '') =>
    /^\s*\[AGENTIC WORKSPACE TASK\]/i.test(String(messageText || '').trim());

const parseAgenticWorkspaceTaskMessage = (messageText = '') => {
    const text = String(messageText || '').replace(/\r/g, '');
    const lines = text.split('\n');
    const readField = (prefix) => {
        const hit = lines.find((line) => line.trim().toLowerCase().startsWith(prefix));
        if (!hit) return '';
        return String(hit.split(':').slice(1).join(':') || '').trim();
    };
    const readMultilineField = (prefixes, stopPrefixes = []) => {
        const normalizedPrefixes = (Array.isArray(prefixes) ? prefixes : [prefixes])
            .map((item) => String(item || '').trim().toLowerCase())
            .filter(Boolean);
        if (normalizedPrefixes.length <= 0) return '';
        const normalizedStops = (Array.isArray(stopPrefixes) ? stopPrefixes : [stopPrefixes])
            .map((item) => String(item || '').trim().toLowerCase())
            .filter(Boolean);
        const startIdx = lines.findIndex((line) => {
            const lower = String(line || '').trim().toLowerCase();
            return normalizedPrefixes.some((prefix) => lower.startsWith(prefix));
        });
        if (startIdx < 0) return '';
        const firstLine = String(lines[startIdx] || '');
        const parts = [String(firstLine.split(':').slice(1).join(':') || '').trim()];
        for (let i = startIdx + 1; i < lines.length; i += 1) {
            const row = String(lines[i] || '');
            const lower = row.trim().toLowerCase();
            if (normalizedStops.some((prefix) => lower.startsWith(prefix))) break;
            parts.push(row);
        }
        return parts.join('\n').trim();
    };
    const taskType = readField('task type:');
    const title = readField('title:');
    const instruction = readMultilineField(
        ['instruction:'],
        ['local project path:', 'working directory:', 'code agent:', 'git repos:']
    ) || readField('instruction:');
    const localProjectPath = readField('local project path:');
    const workingDirectory = readField('working directory:');
    const codeAgent = readField('code agent:');
    const gitRepos = [];
    const repoHeaderIdx = lines.findIndex((line) => line.trim().toLowerCase().startsWith('git repos:'));
    if (repoHeaderIdx >= 0) {
        for (let i = repoHeaderIdx + 1; i < lines.length; i++) {
            const row = String(lines[i] || '').trim();
            if (!row.startsWith('- ')) break;
            gitRepos.push(row.slice(2).trim());
        }
    }
    const normalizedInstruction = String(instruction || title || '').trim() || String(messageText || '').trim();
    const isGenericTask = String(taskType || '').trim().toLowerCase() === 'generic';
    const resolvedWorkingDir = String(workingDirectory || '').trim();
    return {
        taskType: String(taskType || '').trim(),
        isGenericTask,
        title: String(title || '').trim(),
        instruction: normalizedInstruction,
        localProjectPath: String(localProjectPath || '').trim(),
        workingDirectory: resolvedWorkingDir,
        workspacePath: resolvedWorkingDir,
        codeAgent: String(codeAgent || '').trim(),
        gitRepos
    };
};

const runMultiAgentWithCheckpoint = async ({ messageText, commands = [], flags, resetCheckpoint = false }) => {
    const safeCommands = Array.isArray(commands) ? commands : [];
    const executions = [];
    if (safeCommands.length <= 0) {
        return {
            ok: false,
            executions,
            checkpoint: { csv_path: '' }
        };
    }
    const { key, checkpoint, persist } = initOrReuseTaskCheckpoint({
        messageText,
        commands: safeCommands,
        reset: resetCheckpoint
    });
    const stageDone = Array.isArray(checkpoint.stageDone) ? checkpoint.stageDone.slice() : safeCommands.map(() => false);
    let csvPath = String(checkpoint.csvPath || '').trim();
    const sharedAutomationSessionId = crypto.randomUUID();
    printExecutorLog({
        flags,
        line: `task_start kind=message taskId=${key} steps=${safeCommands.length} path=${safeCommands.map((item) => String(item?.commandName || 'unknown')).join(' -> ') || '(empty)'}`
    });

    for (let index = 0; index < safeCommands.length; index++) {
        const item = safeCommands[index];
        const stageNumber = index + 1;
        if (stageDone[index]) {
            executions.push({
                source: `checkpoint stage${stageNumber} skipped`,
                commandName: item.commandName,
                args: item.args,
                code: 0,
                signal: null,
                elapsedMs: 0,
                stdout: '',
                stderr: '',
                skipped: true
            });
            continue;
        }
        printExecutorLog({
            flags,
            line: `step_start stage=${stageNumber} command=${String(item?.commandName || '')} args=${Array.isArray(item?.args) ? item.args.length : 0}`
        });
        const execution = await runDsphereCommand({
            commandName: item.commandName,
            args: item.args,
            source: item.source,
            flags,
            automationSessionId: sharedAutomationSessionId
        });
        executions.push(execution);
        printExecutorLog({
            flags,
            line: `step_end stage=${stageNumber} command=${String(item?.commandName || '')} code=${Number(execution?.code ?? 1)} elapsedMs=${Number(execution?.elapsedMs || 0)}`
        });

        if (execution.code === 0) {
            stageDone[index] = true;
            const hit = parseCsvPathFromExecution(execution);
            if (hit) csvPath = hit;
            persist({ ...checkpoint, stageDone, csvPath });
            continue;
        }
        persist({ ...checkpoint, stageDone, csvPath });
        printExecutorLog({
            flags,
            line: `task_end kind=message taskId=${key} ok=false executed=${executions.length}`
        });
        return {
            ok: false,
            executions,
            checkpoint: buildCheckpointProgressPayload({ stageDone, csvPath })
        };
    }

    persist({ ...checkpoint, stageDone, csvPath }, { clear: true });
    printExecutorLog({
        flags,
        line: `task_end kind=message taskId=${key} ok=true executed=${executions.length}`
    });
    return {
        ok: true,
        executions,
        checkpoint: buildCheckpointProgressPayload({ stageDone, csvPath })
    };
};

export const cmdMessage = async ({ flags, positional }) => {
    const messageText = String(flags?.message || flags?.text || '').trim()
        || (Array.isArray(positional) ? positional.join(' ').trim() : '');
    if (!messageText) {
        if (flags?.json) {
            printJson({ ok: false, error: 'missing_message', message: 'Use --message "<text>" or positional text.' });
            return;
        }
        printError('Missing message text.');
        printHint('Use: dsphere message --message "show my runner status and config"');
        return;
    }
    const ws = new WsClient();
    const guard = createShutdownGuard({ label: 'Stopping message command', silent: flags?.json });
    guard.register(() => { try { ws.socket?.terminate(); } catch { /* ignore */ } });
    const dryRun = Boolean(flags?.['dry-run']);
    const resetCheckpoint = Boolean(flags?.['reset-checkpoint']);
    const showSkillSuggestions = !flags?.json && !flags?.['no-skill-hints'];
    const automationProfile = buildAutomationProfile({ goal: messageText, commandName: 'message' });

    // Suggest relevant skills (non-blocking, best-effort)
    if (showSkillSuggestions) {
        try {
            const userId = getSessionUserId();
            if (userId) {
                const skillMatches = await ws.request('runner.cli.skills.match', {
                    goal: messageText,
                    userId,
                    limit: 2
                }, 5000).catch(() => null);
                if (skillMatches?.matches?.length > 0) {
                    console.log(c(DIM, `  ${S.bullet} Suggested skills:`));
                    for (const match of skillMatches.matches.slice(0, 2)) {
                        const name = c(BR_CYAN, match.name || match.skillId || 'Unknown');
                        const desc = match.description ? c(GRAY, ` - ${String(match.description).slice(0, 50)}`) : '';
                        console.log(c(DIM, `    ${S.bullet} ${name}${desc}`));
                    }
                    console.log('');
                }
            }
        } catch {
            // Skill suggestions are best-effort, don't block on failure
        }
    }
    const taskSpec = buildMessageTaskSpec({ messageText, flags, positional });
    const taskFlags = taskSpec.taskId ? { ...flags, 'task-session-id': taskSpec.taskId } : flags;
    const agenticWorkspacePayload = isAgenticWorkspaceTaskMessage(messageText)
        ? parseAgenticWorkspaceTaskMessage(messageText)
        : null;
    if (resetCheckpoint && config.commandChainCheckpointEnabled) {
        clearCommandChainCheckpoint({ workspaceDir: config.workspaceDir, taskId: taskSpec.taskId });
    }
    const relayJobFlag = String(flags?.['relay-job-id'] || flags?.relayJobId || '').trim();
    const existingCommandChainCk = config.commandChainCheckpointEnabled
        ? readCommandChainCheckpoint({ workspaceDir: config.workspaceDir, taskId: taskSpec.taskId })
        : null;
    const resumeCommandChain = Boolean(flags?.['resume-checkpoint'])
        || Boolean(relayJobFlag && existingCommandChainCk);
    const commandChainCheckpointOpts = {
        resumeFromCheckpoint: resumeCommandChain,
        enableCommandChainCheckpoint: config.commandChainCheckpointEnabled
    };
    const topAiPlanner = new TopAiPlanner({ ws });
    const jobExecutor = new JobExecutor({
        runCommand: runMessageChainCommand,
        workspaceDir: config.workspaceDir,
        logger: (line) => {
            if (flags?.json) return;
            printInfo(`[JobExecutor] ${line}`);
        }
    });
    jobExecutor.enableLogArchive({ taskId: taskSpec.taskId });
    let relocationTaskId = '';

    if (agenticWorkspacePayload) {
        const codingAgentArgs = [
            '--goal',
            agenticWorkspacePayload.instruction,
            '--relay-context-json',
            JSON.stringify({
                source: 'agentic_workspace_relay',
                taskType: 'AGENTIC_WORKSPACE_TASK',
                ...agenticWorkspacePayload
            })
        ];
        if (relayJobFlag) {
            codingAgentArgs.push('--relay-job-id', relayJobFlag);
        }
        const runnable = [{
            source: `coding-agent --goal ${agenticWorkspacePayload.instruction}`,
            commandName: 'coding-agent',
            args: codingAgentArgs
        }];
        if (dryRun) {
            const payload = {
                ok: true,
                dryRun: true,
                message: messageText,
                fallbackReason: 'agentic_workspace_direct_execution',
                routedBy: 'agentic_workspace',
                plannedCommands: runnable
            };
            if (flags?.json) {
                printJson(payload);
                return;
            }
            printSection('Message Translation Preview');
            printKv('Input', c(WHITE, summarizeInputForDisplay({ messageText, isAgenticWorkspace: true })));
            printKv('Classified Route', c(BR_CYAN, 'agentic_workspace -> coding-agent'));
            printKv('Cmd 1', c(BR_CYAN, `dsphere ${formatPlannedCommandForDisplay(runnable[0])}`));
            console.log('');
            return;
        }

        printPlannedSteps({ commands: runnable, flags });
        const executionResult = await jobExecutor.executeCommandChain({
            taskSpec,
            commands: runnable,
            flags: taskFlags,
            resumeFromCheckpoint: false,
            enableCommandChainCheckpoint: false
        });
        const executions = executionResult.executions;
        relocationTaskId = pickArchiveTaskIdFromExecutions(executions, taskSpec.taskId);
        const ok = executionResult.ok;
        const payload = {
            ok,
            message: messageText,
            fallbackReason: 'agentic_workspace_direct_execution',
            routedBy: 'agentic_workspace',
            executedCount: executions.length,
            executions
        };
        if (!ok) process.exitCode = 1;
        if (flags?.json) {
            printJson(payload);
            return;
        }
        printSection('Message Command Execution');
        printKv('Input', c(WHITE, summarizeInputForDisplay({ messageText, isAgenticWorkspace: true })));
        printKv('Executed', c(WHITE, String(executions.length)));
        printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'partial failure'));
        if (!ok) {
            const failed = executions.find((item) => item.code !== 0);
            if (failed) printKv('Failed', c(BR_RED, `dsphere ${failed.commandName}`));
        }
        console.log('');
        return;
    }

    const automationPreferredCommand = automationProfile.classification.isAutomationTask
        ? automationProfile.classification.primaryRoute
        : '';
    const crawlBrowserChainIntent = hasCrawlBrowserChainIntent(messageText);
    const multiAgentIntent = crawlBrowserChainIntent || isMultiAgentWorkflowIntent({ messageText, automationProfile });
    const extensionBridgeDryRunPlan = buildExtensionBridgeFallbackRunnableCommands(messageText);
    if (dryRun && automationProfile.classification.isAutomationTask && extensionBridgeDryRunPlan.length > 0) {
        const crawlOnlyPlan = extensionBridgeDryRunPlan.every((item) => isCrawlCommandName(item?.commandName));
        const navigatePlan = extensionBridgeDryRunPlan.some((item) => item?.commandName === 'navigate');
        const primaryCmd = String(extensionBridgeDryRunPlan[0]?.commandName || '').trim().toLowerCase();
        const routedByEarly = crawlOnlyPlan ? 'crawl_heuristic' : 'web_csv_navigate';
        const fallbackReasonEarly = crawlOnlyPlan ? 'web_extraction_crawl_route' : 'navigate_csv_dry_run';
        const payload = {
            ok: true,
            dryRun: true,
            message: messageText,
            fallbackReason: fallbackReasonEarly,
            routedBy: routedByEarly,
            resolvedExecutionCommand: primaryCmd || null,
            resolvedExecutionRoute: crawlOnlyPlan ? 'crawl' : 'navigate',
            resolvedBy: crawlOnlyPlan ? 'crawl_csv_url_preflight' : 'navigate_csv_dry_run',
            plannedCommands: extensionBridgeDryRunPlan,
            automationProfile
        };
        if (flags?.json) {
            printJson(payload);
            return;
        }
        printSection('Message Translation Preview');
        printKv('Input', c(WHITE, messageText));
        printKv(
            'Classified Route',
            c(
                BR_CYAN,
                crawlOnlyPlan
                    ? 'crawl (multi-page / listing extraction)'
                    : navigatePlan
                        ? 'navigate (browser interaction via AI agent)'
                        : `${primaryCmd} (web extraction)`
            )
        );
        extensionBridgeDryRunPlan.forEach((item, idx) => {
            printKv(`Cmd ${idx + 1}`, c(BR_CYAN, `dsphere ${item.commandName} ${item.args.join(' ')}`));
        });
        printHint(
            crawlOnlyPlan
                ? 'Runs `dsphere crawl` with --url and --goal from your message (AI strategy policy applies on live runs; dry-run uses deterministic preview).'
                : navigatePlan
                    ? 'Runs `dsphere navigate` to drive the browser via Plan-Execute-Verify loop.'
                    : 'Runs the resolved command(s) from your message.'
        );
        console.log('');
        return;
    }
    if (dryRun && automationProfile.classification.isAutomationTask && !multiAgentIntent) {
        const planned = [{
            source: `${automationPreferredCommand} --goal ${messageText}`,
            commandName: automationPreferredCommand,
            args: ['--goal', messageText]
        }];
        const payload = {
            ok: true,
            dryRun: true,
            message: messageText,
            fallbackReason: `task_classification_${automationPreferredCommand}_direct`,
            routedBy: 'classification',
            plannedCommands: planned,
            automationProfile
        };
        if (flags?.json) {
            printJson(payload);
            return;
        }
        printSection('Message Translation Preview');
        printKv('Input', c(WHITE, messageText));
        printKv('Classified Route', c(BR_CYAN, automationPreferredCommand));
        printKv('Cmd 1', c(BR_CYAN, `dsphere ${planned[0].commandName} ${planned[0].args.join(' ')}`));
        console.log('');
        return;
    }
    if (!flags?.json && automationProfile.classification.isAutomationTask) {
        printInfo(`Task classification: route=${automationProfile.workflow.route}, profile=${automationProfile.workflow.profileId}`);
    }
    const adaptiveBrowserIntent = hasAdaptiveBrowserIntent(messageText);
    if (adaptiveBrowserIntent && !dryRun) {
        const primaryUrl = extractPrimaryPageUrl(messageText);
        if (!flags?.json) {
            printInfo(`Adaptive browser intent detected → iterative plan-execute loop`);
        }
        try {
            const adaptiveResult = await runAdaptiveBrowserLoop({
                goal: messageText,
                initialUrl: primaryUrl,
                flags
            });
            const ok = Boolean(adaptiveResult.ok);
            if (flags?.json) {
                printJson({
                    ok,
                    message: messageText,
                    fallbackReason: 'adaptive_browser_loop',
                    routedBy: 'adaptive',
                    automationProfile,
                    steps: adaptiveResult.steps,
                    extractedRows: adaptiveResult.extractedRows || 0,
                    csvData: adaptiveResult.csvData ? '(present)' : null
                });
            }
            if (!ok) process.exitCode = 1;
            return;
        } catch (err) {
            printError(`Adaptive browser loop failed: ${err.message}`);
            if (!flags?.json) {
                printHint('Falling back to static planner...');
            }
        }
    }

    const manualIntentDetected = hasManualIntent(messageText);

    const browserFastPathUrl = extractPrimaryPageUrl(messageText);
    const shouldUsePrePlannerBrowserFastPath = (
        config.browserNavigateFastPathEnabled
        && !dryRun
        && !multiAgentIntent
        && !manualIntentDetected
        && (automationPreferredCommand === 'browser' || automationPreferredCommand === 'navigator')
        && Number(automationProfile?.classification?.confidence || 0) >= 0.6
        && browserFastPathUrl
    );
    if (shouldUsePrePlannerBrowserFastPath) {
        const item = buildNavigatorRunnableCommand(messageText) || {
            source: `navigate "${browserFastPathUrl}" --target "${messageText}"`,
            commandName: 'navigate',
            args: [browserFastPathUrl, '--target', messageText]
        };
        if (!flags?.json) {
            printInfo('Using pre-planner browser navigate fast path (skipping LLM translation).');
        }
        let execution;
        try {
            execution = await runMessageChainCommand({
                commandName: item.commandName,
                args: item.args,
                source: item.source,
                flags: taskFlags,
                automationSessionId: taskSpec.taskId || ''
            });
        } catch (chainErr) {
            printError(`Browser fast-path command failed: ${chainErr.message}`);
            execution = {
                source: item.source,
                commandName: item.commandName,
                args: item.args,
                code: 1,
                signal: null,
                elapsedMs: 0,
                stdout: '',
                stderr: String(chainErr.message || chainErr)
            };
        }
        const ok = execution.code === 0;
        const fallbackReason = 'task_classification_browser_navigate_preplanner_fast_path';
        if (flags?.json) {
            printJson({
                ok,
                message: messageText,
                fallbackReason,
                routedBy: 'deterministic',
                automationProfile,
                executedCount: 1,
                executions: [execution]
            });
            if (!ok) process.exitCode = 1;
            return;
        }
        printSection('Message Command Execution');
        printKv('Input', c(WHITE, messageText));
        printKv('Executed', c(WHITE, '1'));
        printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'failure'));
        if (!ok) {
            const errDetail = String(execution.stderr || '').trim();
            if (errDetail) printError(errDetail);
        }
        console.log('');
        if (!ok) process.exitCode = 1;
        return;
    }

    const prePlannerComputerFallback = buildComputerFallbackRunnableCommands(messageText);
    const shouldUsePrePlannerComputerFastPath = (
        !dryRun
        && !multiAgentIntent
        && !manualIntentDetected
        && automationPreferredCommand === 'computer'
        && Number(automationProfile?.classification?.confidence || 0) >= 0.8
        && prePlannerComputerFallback.length > 0
    );
    if (shouldUsePrePlannerComputerFastPath) {
        const item = prePlannerComputerFallback[0];
        const execution = await runMessageChainCommand({
            commandName: item.commandName,
            args: item.args,
            source: item.source,
            flags: taskFlags
        });
        const ok = execution.code === 0;
        const fallbackReason = 'task_classification_computer_preplanner_fast_path';
        if (flags?.json) {
            printJson({
                ok,
                message: messageText,
                fallbackReason,
                routedBy: 'deterministic',
                automationProfile,
                executedCount: 1,
                executions: [execution]
            });
            if (!ok) process.exitCode = 1;
            return;
        }
        printInfo('Using pre-planner computer fast path.');
        printSection('Message Command Execution');
        printKv('Input', c(WHITE, messageText));
        printKv('Executed', c(WHITE, '1'));
        printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'failure'));
        if (!ok) {
            const errDetail = String(execution.stderr || '').trim();
            if (errDetail) printError(errDetail);
        }
        console.log('');
        if (!ok) process.exitCode = 1;
        return;
    }
    const prePlannerFilesystemFallback = buildFilesystemFallbackRunnableCommands(messageText);
    const hasDeterministicFileRoute = hasDeterministicFilesystemCandidate({
        goal: messageText,
        workspaceDir: process.cwd(),
        history: []
    });
    const shouldUsePrePlannerFilesystemFastPath = (
        !dryRun
        && !multiAgentIntent
        && !manualIntentDetected
        && (automationPreferredCommand === 'file' || automationPreferredCommand === 'filesystem')
        && Number(automationProfile?.classification?.confidence || 0) >= FILE_FAST_ROUTE_CONFIDENCE
        && (prePlannerFilesystemFallback.length > 0 || hasDeterministicFileRoute)
    );
    if (shouldUsePrePlannerFilesystemFastPath) {
        const item = prePlannerFilesystemFallback[0] || {
            source: `file --goal ${messageText}`,
            commandName: 'file',
            args: ['--goal', messageText]
        };
        const execution = await runMessageChainCommand({
            commandName: item.commandName,
            args: item.args,
            source: item.source,
            flags: taskFlags
        });
        const ok = execution.code === 0;
        const fallbackReason = 'task_classification_file_preplanner_fast_path';
        if (flags?.json) {
            printJson({
                ok,
                message: messageText,
                fallbackReason,
                routedBy: 'deterministic',
                automationProfile,
                executedCount: 1,
                executions: [execution]
            });
            if (!ok) process.exitCode = 1;
            return;
        }
        printInfo('Using pre-planner file fast path.');
        printSection('Message Command Execution');
        printKv('Input', c(WHITE, messageText));
        printKv('Executed', c(WHITE, '1'));
        printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'failure'));
        if (!ok) {
            const errDetail = String(execution.stderr || '').trim();
            if (errDetail) printError(errDetail);
        }
        console.log('');
        if (!ok) process.exitCode = 1;
        return;
    }
    try {
        const commandCatalog = Array.from(TOP_LEVEL_COMMAND_ALLOWLIST)
            .filter((name) => name !== 'message')
            .join(', ');
        const commandHelpContext = buildMessageParserCommandHelpContext();
        const [memoryHintLines, { commandEntries }] = await Promise.all([
            buildMemoryHintsForMessageParser(messageText, automationProfile),
            _cachedCommandEntries || import('../../commandRegistry.js')
        ]);
        if (!_cachedCommandEntries) _cachedCommandEntries = { commandEntries };
        const cliHelpCatalog = buildCliPlannerHelpCatalogFromEntries(commandEntries);
        const plan = await runMessagePlannerWithLoading({
            withLoading,
            topAiPlanner,
            plannerPayload: {
                userId: getSessionUserId(),
                cliHelpCatalog,
                commandText: [
                    `User message: ${messageText}`,
                    `Return only dsphere commands using this command list: ${commandCatalog}`,
                    multiAgentIntent
                        ? 'This is a multi-agent workflow intent. Decompose into ordered runnable DSphere commands across browser/computer/file/terminal as needed. Keep command order by execution dependencies.'
                        : 'If single-domain intent, return one best runnable command.',
                    crawlBrowserChainIntent
                        ? [
                            'IMPORTANT: This task combines page capture with browser interaction. Use this exact pattern:',
                            '1. dsphere crawl html --init (start capture session)',
                            '2. dsphere browser-extension navigate --url "<URL>" (open the target page)',
                            '3. dsphere browser-extension wait --seconds 5 (let page load)',
                            '4. dsphere browser-extension click --selector "<css>" (interact with page elements; guess the CSS selector from context)',
                            '5. dsphere browser-extension scroll --direction down --amount 800 (repeat with wait --seconds 2 between scrolls for batch loading)',
                            '6. dsphere crawl html --finalize (stop session, archive captured pages)',
                            'Use browser-extension action subcommands (navigate, click, scroll, wait) for page interaction. Repeat scroll+wait pairs for each batch.',
                            'Do NOT use computer browser for this pattern.'
                        ].join('\n')
                        : '',
                    '',
                    commandHelpContext,
                    '',
                    memoryHintLines.length > 0
                        ? `Historical memory hints (soft priors; may be stale):\n${memoryHintLines.join('\n')}`
                        : 'Historical memory hints: (none)'
                ].join('\n'),
                preferredCategory: 'plan',
                automationProfile
            },
            flags,
            isRelayProgress: isRelayProgress()
        });
        const suggestions = Array.isArray(plan?.suggestedCommands)
            ? plan.suggestedCommands.map((item) => String(item || '').trim()).filter(Boolean)
            : [];
        printRelayPlannerTrace(plan, suggestions, flags);

        if (!flags?.json && plan?.aiWorker) {
            const planModel = [plan.aiWorker.provider, plan.aiWorker.modelName].filter(Boolean).join('/');
            if (planModel) {
                printKv('AI Model', c(BR_CYAN, planModel));
            }
        }

        let fallbackReason = null;
        const browserFallback = buildFallbackRunnableCommands(messageText);
        const extensionBridgeFallback = buildExtensionBridgeFallbackRunnableCommands(messageText);
        const extensionBridgeIntentDetected = extensionBridgeFallback.length > 0;
        const browserIntentDetected = browserFallback.length > 0;
        const computerFallback = buildComputerFallbackRunnableCommands(messageText);
        const computerIntentDetected = computerFallback.length > 0;
        const filesystemFallback = buildFilesystemFallbackRunnableCommands(messageText);
        const filesystemIntentDetected = filesystemFallback.length > 0;
        const terminalFallback = buildTerminalFallbackRunnableCommands(messageText);
        const terminalIntentDetected = terminalFallback.length > 0;
        const manualIntentDetected = hasManualIntent(messageText);
        const shouldPreferComputer = automationPreferredCommand === 'computer';
        const shouldPreferFilesystem = automationPreferredCommand === 'file' || automationPreferredCommand === 'filesystem';
        const shouldPreferTerminal = automationPreferredCommand === 'terminal';
        let runnable = parsePlannerSuggestedCommands({
            suggestions,
            splitShellLikeArgs,
            allowlist: TOP_LEVEL_COMMAND_ALLOWLIST,
            messageText,
            browserIntentDetected,
            manualIntentDetected
        })
            .filter(Boolean)
            .slice(0, multiAgentIntent ? MULTI_AGENT_MAX_COMMANDS : SINGLE_AGENT_MAX_COMMANDS);

        runnable = dedupeRunnableBySignature(runnable);

        const BROWSER_EXT_ACTION_SUBS = new Set([
            'navigate', 'open-tab', 'switch-tab', 'search', 'close-tab',
            'screenshot', 'scroll', 'replace-text', 'click', 'type',
            'press', 'wait', 'extract-table', 'record', 'run'
        ]);
        runnable = runnable.map((item) => {
            if (!isBrowserExtensionCommandName(item?.commandName)) return item;
            const firstArg = String(item?.args?.[0] || '').trim().toLowerCase();
            if (BROWSER_EXT_ACTION_SUBS.has(firstArg)) return item;
            const url = extractPrimaryPageUrl(messageText);
            if (url) {
                return {
                    source: `navigator_intent navigate "${url}" --target "${messageText}"`,
                    commandName: 'navigate',
                    args: [url, '--target', messageText]
                };
            }
            return {
                source: `computer browser --goal "${messageText}" --computer-max-steps ${MESSAGE_COMPUTER_BROWSER_MAX_STEPS}`,
                commandName: 'computer',
                args: ['browser', '--goal', messageText, '--computer-max-steps', MESSAGE_COMPUTER_BROWSER_MAX_STEPS]
            };
        });
        runnable = dedupeRunnableBySignature(runnable);

        if (isRelayProgress()) {
            const relayUrl = extractPrimaryPageUrl(messageText);
            runnable = runnable.map((item) => {
                if (!isComputerBrowserRunnable(item)) return item;
                const goalText = (() => {
                    const a = Array.isArray(item.args) ? item.args : [];
                    const gi = a.indexOf('--goal');
                    return gi >= 0 && gi + 1 < a.length ? String(a[gi + 1] || '') : messageText;
                })();
                const url = relayUrl || extractPrimaryPageUrl(goalText);
                if (url) {
                    return {
                        source: `navigator_intent navigate "${url}" --target "${goalText}"`,
                        commandName: 'navigate',
                        args: [url, '--target', goalText]
                    };
                }
                const crawlCmd = buildCrawlRunnableCommand(goalText);
                if (crawlCmd) return crawlCmd;
                return {
                    source: `navigator_intent navigate "${goalText}" --target "${goalText}"`,
                    commandName: 'navigate',
                    args: [goalText, '--target', goalText]
                };
            });
            runnable = dedupeRunnableBySignature(runnable);
        }

        const codeIntent = analyzeCodeGenerationIntent(messageText);
        const normalizedCodingRelayRunnable = runnable.map((item) => {
            const cmd = String(item?.commandName || '').trim().toLowerCase();
            if (cmd === 'code-plan' || cmd === 'codeplan' || cmd === 'code:plan') {
                const args = Array.isArray(item?.args) ? item.args : [];
                const hasGoalArg = args.some((arg) => {
                    const v = String(arg || '').trim().toLowerCase();
                    return v === '--goal' || v.startsWith('--goal=');
                });
                return {
                    ...item,
                    commandName: 'coding-agent',
                    args: hasGoalArg ? args : ['--goal', messageText]
                };
            }
            return item;
        });
        runnable = dedupeRunnableBySignature(normalizedCodingRelayRunnable);
        const hasAutomationStep = runnable.some((item) => {
            const cmd = String(item?.commandName || '').trim().toLowerCase();
            return isBrowserExtensionCommandName(cmd)
                || cmd === 'file'
                || cmd === 'filesystem'
                || cmd === 'computer'
                || cmd === 'terminal';
        });
        const shouldAutoInsertCodingAgent = codeIntent.detected
            && !runnable.some((item) => isCodingAgentCommandName(item?.commandName))
            && (!hasAutomationStep || codeIntent.explicit);
        if (shouldAutoInsertCodingAgent) {
            const codingStep = buildCodingAgentRunnableCommand(messageText);
            if (codingStep) {
                runnable = dedupeRunnableBySignature([codingStep, ...runnable]);
                fallbackReason = fallbackReason || 'code_generation_intent_inserts_coding_agent';
            }
        }
        const primaryPageUrl = extractPrimaryPageUrl(messageText);

        // URL + extraction/crawl intent → route to `dsphere crawl` instead of
        // browser-extension --goal (which no longer accepts NL goals).
        const crawlIntentDetected = hasWebExtractionCrawlIntent(messageText);
        if (crawlIntentDetected && primaryPageUrl) {
            const crawlCmd = buildCrawlRunnableCommand(messageText);
            if (crawlCmd) {
                runnable = [crawlCmd];
                fallbackReason = 'web_extraction_crawl_route';
            }
        }

        // For URL-driven browser tasks that didn't match crawl intent, collapse to navigate.
        if (
            !crawlIntentDetected
            && !crawlBrowserChainIntent
            && primaryPageUrl
            && !runnableHasBrowserExtensionStep(runnable)
        ) {
            const navCmd = buildNavigatorRunnableCommand(messageText);
            if (navCmd) {
                runnable = [navCmd];
                fallbackReason = fallbackReason || 'navigate_url_primary';
            }
        }

        if (
            extensionBridgeIntentDetected
            && !runnable.some((item) => isBrowserExtensionCommandName(item?.commandName))
            && !runnable.some((item) => isCrawlCommandName(item?.commandName))
        ) {
            runnable = extensionBridgeFallback;
            fallbackReason = 'web_csv_bridge_override';
        }

        const alreadyRoutedToCrawl = runnable.some((item) => isCrawlCommandName(item?.commandName));
        if (!multiAgentIntent && (computerIntentDetected || shouldPreferComputer)) {
            if (!runnableHasBrowserExtensionStep(runnable)) {
                const firstComputerCommand = runnable.find((item) => item.commandName === 'computer') || null;
                if (firstComputerCommand) {
                    runnable = [firstComputerCommand];
                    fallbackReason = fallbackReason || (shouldPreferComputer ? 'task_classification_computer_single_command' : 'computer_intent_single_command');
                }
            }
        }
        if (!multiAgentIntent && (filesystemIntentDetected || shouldPreferFilesystem)) {
            const firstFilesystemCommand = runnable.find((item) => item.commandName === 'file' || item.commandName === 'filesystem') || null;
            if (firstFilesystemCommand) {
                runnable = [{ ...firstFilesystemCommand, commandName: 'file' }];
                fallbackReason = fallbackReason || (shouldPreferFilesystem ? 'task_classification_file_single_command' : 'file_intent_single_command');
            }
        }
        if (!multiAgentIntent && (terminalIntentDetected || shouldPreferTerminal)) {
            const firstTerminalCommand = runnable.find((item) => item.commandName === 'terminal') || null;
            if (firstTerminalCommand) {
                runnable = [firstTerminalCommand];
                fallbackReason = fallbackReason || (shouldPreferTerminal ? 'task_classification_terminal_single_command' : 'terminal_intent_single_command');
            }
        }
        if (computerIntentDetected && runnable.length > 0 && !runnable.some((item) => item.commandName === 'computer')) {
            runnable = computerFallback; 
            fallbackReason = 'computer_intent_override';
        }
        if (filesystemIntentDetected && runnable.length > 0 && !runnable.some((item) => item.commandName === 'file' || item.commandName === 'filesystem')) {
            runnable = filesystemFallback;
            fallbackReason = 'file_intent_override';
        }
        if (runnable.length <= 0 && shouldPreferComputer) {
            runnable = computerFallback.length > 0
                ? computerFallback
                : [{
                    source: `computer --goal ${messageText}`,
                    commandName: 'computer',
                    args: ['--goal', messageText]
                }];
            fallbackReason = 'task_classification_computer_fallback';
        }
        if (runnable.length <= 0 && shouldPreferFilesystem) {
            runnable = filesystemFallback.length > 0
                ? filesystemFallback
                : [{
                    source: `file --goal ${messageText}`,
                    commandName: 'file',
                    args: ['--goal', messageText]
                }];
            fallbackReason = 'task_classification_file_fallback';
        }
        if (runnable.length <= 0 && shouldPreferTerminal) {
            runnable = terminalFallback.length > 0
                ? terminalFallback
                : [{
                    source: `terminal --goal ${messageText}`,
                    commandName: 'terminal',
                    args: ['--goal', messageText]
                }];
            fallbackReason = 'task_classification_terminal_fallback';
        }
        if (runnable.length <= 0) {
            if (extensionBridgeFallback.length > 0) {
                runnable = extensionBridgeFallback;
                fallbackReason = 'web_csv_bridge_fallback';
            }
            if (multiAgentIntent) {
                runnable = buildMultiAgentFallbackRunnableCommands(messageText);
                if (runnable.length > 0) fallbackReason = 'multi_agent_intent_fallback';
            }
            if (runnable.length <= 0 && browserFallback.length > 0) {
                runnable = browserFallback;
                fallbackReason = 'browser_intent_fallback';
            }
            if (runnable.length <= 0 && computerFallback.length > 0) {
                runnable = computerFallback;
                fallbackReason = 'computer_intent_fallback';
            }
            if (runnable.length <= 0 && filesystemFallback.length > 0) {
                runnable = filesystemFallback;
                fallbackReason = 'file_intent_fallback';
            }
            if (runnable.length <= 0 && terminalFallback.length > 0) {
                runnable = terminalFallback;
                fallbackReason = 'terminal_intent_fallback';
            }
        }

        if (crawlBrowserChainIntent && runnable.length > 0) {
            const hasCrawlInit = runnable.some((item) =>
                isCrawlCommandName(item?.commandName) && Array.isArray(item?.args) && item.args.includes('--init')
            );
            const hasCrawlFinalize = runnable.some((item) =>
                isCrawlCommandName(item?.commandName) && Array.isArray(item?.args) && item.args.includes('--finalize')
            );
            if (!hasCrawlInit) {
                runnable.unshift({
                    source: 'crawl html --init',
                    commandName: 'crawl',
                    args: ['html', '--init']
                });
            }
            if (!hasCrawlFinalize) {
                runnable.push({
                    source: 'crawl html --finalize',
                    commandName: 'crawl',
                    args: ['html', '--finalize']
                });
            }
            const hasNavigate = runnable.some((item) =>
                isBrowserExtensionCommandName(item?.commandName)
                && Array.isArray(item?.args) && item.args[0] === 'navigate'
            );
            if (!hasNavigate && primaryPageUrl) {
                const initIdx = runnable.findIndex((item) =>
                    isCrawlCommandName(item?.commandName) && Array.isArray(item?.args) && item.args.includes('--init')
                );
                runnable.splice(initIdx + 1, 0, {
                    source: `browser-extension navigate --url "${primaryPageUrl}"`,
                    commandName: 'browser-extension',
                    args: ['navigate', '--url', primaryPageUrl]
                }, {
                    source: 'browser-extension wait --seconds 5',
                    commandName: 'browser-extension',
                    args: ['wait', '--seconds', '5']
                });
            }
            fallbackReason = fallbackReason || 'crawl_browser_chain_wrap';
        }

        if (runnable.length <= 0) {
            const payload = {
                ok: false,
                message: messageText,
                answer: String(plan?.answer || '').trim(),
                reasoning: String(plan?.reasoning || '').trim(),
                planningConversation: String(plan?.planningConversation || '').trim(),
                suggestedCommands: suggestions
            };
            if (flags?.json) {
                printJson(payload);
                return;
            }
            printWarn('No runnable dsphere commands were produced.');
            if (payload.answer) printHint(payload.answer);
            return;
        }

        if (dryRun) {
            const finalIsCrawl = runnable.some((item) => isCrawlCommandName(item?.commandName));
            const crawlHeuristic = fallbackReason === 'web_extraction_crawl_route';
            const routedByDry = crawlHeuristic ? 'crawl_heuristic' : (multiAgentIntent ? 'planner' : 'classification');
            const primaryPlanned = String(runnable[0]?.commandName || '').trim().toLowerCase();
            const workflowRoute = String(automationProfile?.workflow?.route || '').trim() || null;
            const payload = {
                ok: true,
                dryRun: true,
                message: messageText,
                fallbackReason,
                routedBy: routedByDry,
                resolvedExecutionCommand: primaryPlanned || null,
                resolvedExecutionRoute: finalIsCrawl ? 'crawl' : workflowRoute,
                resolvedBy: crawlHeuristic
                    ? 'crawl_intent_heuristic'
                    : (multiAgentIntent ? 'planner' : 'task_classification'),
                multiAgentFlow: multiAgentIntent,
                plannedCommands: runnable,
                automationProfile
            };
            if (flags?.json) {
                printJson(payload);
                return;
            }
            printSection('Message Translation Preview');
            printKv('Input', c(WHITE, messageText));
            runnable.forEach((item, idx) => {
                printKv(`Cmd ${idx + 1}`, c(BR_CYAN, `dsphere ${item.commandName}${item.args.length > 0 ? ` ${item.args.join(' ')}` : ''}`));
            });
            console.log('');
            return;
        }

        printPlannedSteps({ commands: runnable, flags });

        let executions = [];
        let checkpointProgress = null;
        if (multiAgentIntent) {
            const checkpointRun = await runMultiAgentWithCheckpoint({
                messageText,
                commands: runnable,
                flags: taskFlags,
                resetCheckpoint
            });
            executions = checkpointRun.executions;
            relocationTaskId = pickArchiveTaskIdFromExecutions(executions, taskSpec.taskId);
            checkpointProgress = checkpointRun.checkpoint;
            const ok = Boolean(checkpointRun.ok);
            const payload = {
                ok,
                message: messageText,
                fallbackReason,
                routedBy: 'planner',
                multiAgentFlow: true,
                checkpoint: checkpointProgress,
                automationProfile,
                executedCount: executions.length,
                executions
            };
            if (!ok) process.exitCode = 1;
            if (flags?.json) {
                printJson(payload);
                return;
            }
            printSection('Message Command Execution');
            printKv('Input', c(WHITE, messageText));
            printKv('Executed', c(WHITE, String(executions.length)));
            printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'partial failure'));
            if (!ok) {
                const failed = executions.find((item) => item.code !== 0 && !item.skipped);
                if (failed) printKv('Failed', c(BR_RED, `dsphere ${failed.commandName}`));
            }
            console.log('');
            return;
        }
        if (flags?.json && isRelayProgress() && runnable.length > 0) {
            process.stdout.write(`\n[Execute] ${runnable.length} command(s)\n`);
            runnable.forEach((item, idx) => {
                const tail = item.args?.length > 0 ? ` ${item.args.join(' ')}` : '';
                process.stdout.write(`  ${idx + 1}. dsphere ${item.commandName}${tail}\n`);
            });
            process.stdout.write('\n');
        }
        let executionResult = await jobExecutor.executeCommandChain({
            taskSpec,
            commands: runnable,
            flags,
            ...commandChainCheckpointOpts
        });
        executions = executionResult.executions;
        relocationTaskId = pickArchiveTaskIdFromExecutions(executions, taskSpec.taskId);
        const ok = executionResult.ok;
        const payload = {
            ok,
            message: messageText,
            fallbackReason,
            routedBy: 'planner',
            automationProfile,
            executedCount: executions.length,
            executions
        };
        if (!ok) process.exitCode = 1;
        if (flags?.json) {
            printJson(payload);
            return;
        }
        printSection('Message Command Execution');
        printKv('Input', c(WHITE, messageText));
        printKv('Executed', c(WHITE, String(executions.length)));
        printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'partial failure'));
        if (!ok) {
            const failed = executions.find((item) => item.code !== 0);
            if (failed) printKv('Failed', c(BR_RED, `dsphere ${failed.commandName}`));
        }
        console.log('');
    } catch (error) {
        if (dryRun) {
            let plannedCommands = multiAgentIntent
                ? buildMultiAgentFallbackRunnableCommands(messageText)
                : [];
            if (plannedCommands.length <= 0) {
                const extensionBridgeFallback = buildExtensionBridgeFallbackRunnableCommands(messageText);
                const browserFallback = buildFallbackRunnableCommands(messageText);
                const computerFallback = buildComputerFallbackRunnableCommands(messageText);
                const filesystemFallback = buildFilesystemFallbackRunnableCommands(messageText);
                const terminalFallback = buildTerminalFallbackRunnableCommands(messageText);
                plannedCommands = extensionBridgeFallback.length > 0
                    ? extensionBridgeFallback
                    : (browserFallback.length > 0
                        ? browserFallback
                        : (computerFallback.length > 0
                            ? computerFallback
                            : (filesystemFallback.length > 0
                                ? filesystemFallback
                                : terminalFallback)));
            }
            const payload = {
                ok: plannedCommands.length > 0,
                dryRun: true,
                message: messageText,
                routedBy: 'fallback',
                multiAgentFlow: multiAgentIntent,
                plannerError: String(error?.message || error),
                plannedCommands
            };
            if (flags?.json) {
                printJson(payload);
            } else {
                printWarn(`Planner failed: ${payload.plannerError}`);
                printSection('Message Translation Preview');
                printKv('Input', c(WHITE, messageText));
                plannedCommands.forEach((item, idx) => {
                    printKv(`Cmd ${idx + 1}`, c(BR_CYAN, `dsphere ${item.commandName}${item.args.length > 0 ? ` ${item.args.join(' ')}` : ''}`));
                });
                console.log('');
            }
            if (!payload.ok) process.exitCode = 1;
            return;
        }
        if (multiAgentIntent) {
            const fallbackCommands = buildMultiAgentFallbackRunnableCommands(messageText);
            const checkpointRun = await runMultiAgentWithCheckpoint({
                messageText,
                commands: fallbackCommands,
                flags: taskFlags,
                resetCheckpoint
            });
            const executions = checkpointRun.executions;
            const ok = Boolean(checkpointRun.ok);
            if (flags?.json) {
                printJson({
                    ok,
                    message: messageText,
                    fallbackReason: 'planner_error_multi_agent_fallback',
                    routedBy: 'fallback',
                    multiAgentFlow: true,
                    plannerError: String(error?.message || error),
                    checkpoint: checkpointRun.checkpoint,
                    executedCount: executions.length,
                    executions
                });
                if (!ok) process.exitCode = 1;
                return;
            }
            printPlannerFailureForFallback({ error, ok });
            printFallbackUsageInfo({
                ok,
                flags,
                message: 'Using multi-agent fallback command chain.'
            });
            printSection('Message Command Execution');
            printKv('Input', c(WHITE, messageText));
            printKv('Executed', c(WHITE, String(executions.length)));
            printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'failure'));
            if (!ok) {
                const failed = executions.find((entry) => entry.code !== 0 && !entry.skipped);
                if (failed) printKv('Failed', c(BR_RED, `dsphere ${failed.commandName}`));
            }
            console.log('');
            if (!ok) process.exitCode = 1;
            return;
        }
        const computerFallback = buildComputerFallbackRunnableCommands(messageText);
        if (computerFallback.length > 0) {
            const currentFile = fileURLToPath(import.meta.url);
            const cliPath = path.resolve(path.dirname(currentFile), '../../../cli.js');
            const item = computerFallback[0];
            const taskSessionArgs = taskSpec.taskId ? ['--task-session-id', taskSpec.taskId] : [];
            const startedAt = Date.now();
            const execution = await new Promise((resolve) => {
                const child = spawn(process.execPath, [cliPath, item.commandName, ...item.args, ...taskSessionArgs], {
                    cwd: process.cwd(),
                    env: process.env,
                    windowsHide: true,
                    stdio: spawnStdioForCliChild(flags)
                });
                let stdout = '';
                let stderr = '';
                child.stdout?.on('data', (chunk) => {
                    stdout += String(chunk || '');
                    teeChildChunk(process.stdout, chunk, flags);
                });
                child.stderr?.on('data', (chunk) => {
                    stderr += String(chunk || '');
                    teeChildChunk(process.stderr, chunk, flags);
                });
                child.once('exit', (code, signal) => {
                    resolve({
                        source: item.source,
                        commandName: item.commandName,
                        args: item.args,
                        code: Number.isFinite(code) ? code : 1,
                        signal: signal || null,
                        elapsedMs: Date.now() - startedAt,
                        stdout: stdout.trim(),
                        stderr: stderr.trim()
                    });
                });
                child.once('error', (spawnError) => {
                    resolve({
                        source: item.source,
                        commandName: item.commandName,
                        args: item.args,
                        code: 1,
                        signal: null,
                        elapsedMs: Date.now() - startedAt,
                        stdout: '',
                        stderr: String(spawnError?.message || spawnError)
                    });
                });
            });
            const ok = execution.code === 0;
            if (flags?.json) {
                printJson({
                    ok,
                    message: messageText,
                    fallbackReason: 'planner_error_computer_intent',
                    routedBy: 'fallback',
                    plannerError: String(error?.message || error),
                    executedCount: 1,
                    executions: [execution]
                });
                if (!ok) process.exitCode = 1;
                return;
            }
            printPlannerFailureForFallback({ error, ok });
            printFallbackUsageInfo({
                ok,
                flags,
                message: 'Using computer intent fallback command.'
            });
            printSection('Message Command Execution');
            printKv('Input', c(WHITE, messageText));
            printKv('Executed', c(WHITE, '1'));
            printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'failure'));
            console.log('');
            return;
        }
        const filesystemFallback = buildFilesystemFallbackRunnableCommands(messageText);
        if (filesystemFallback.length > 0) {
            const item = filesystemFallback[0];
            const execution = await runDsphereCommand({
                commandName: item.commandName,
                args: item.args,
                source: item.source,
                flags: taskFlags
            });
            const ok = execution.code === 0;
            if (flags?.json) {
                printJson({
                    ok,
                    message: messageText,
                    fallbackReason: 'planner_error_file_intent',
                    routedBy: 'fallback',
                    plannerError: String(error?.message || error),
                    executedCount: 1,
                    executions: [execution]
                });
                if (!ok) process.exitCode = 1;
                return;
            }
            printPlannerFailureForFallback({ error, ok });
            printFallbackUsageInfo({
                ok,
                flags,
                message: 'Using file intent fallback command.'
            });
            printSection('Message Command Execution');
            printKv('Input', c(WHITE, messageText));
            printKv('Executed', c(WHITE, '1'));
            printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'failure'));
            console.log('');
            return;
        }
        const terminalFallback = buildTerminalFallbackRunnableCommands(messageText);
        if (terminalFallback.length > 0) {
            const currentFile = fileURLToPath(import.meta.url);
            const cliPath = path.resolve(path.dirname(currentFile), '../../../cli.js');
            const item = terminalFallback[0];
            const taskSessionArgs = taskSpec.taskId ? ['--task-session-id', taskSpec.taskId] : [];
            const startedAt = Date.now();
            const execution = await new Promise((resolve) => {
                const child = spawn(process.execPath, [cliPath, item.commandName, ...item.args, ...taskSessionArgs], {
                    cwd: process.cwd(),
                    env: process.env,
                    windowsHide: true,
                    stdio: spawnStdioForCliChild(flags)
                });
                let stdout = '';
                let stderr = '';
                child.stdout?.on('data', (chunk) => {
                    stdout += String(chunk || '');
                    teeChildChunk(process.stdout, chunk, flags);
                });
                child.stderr?.on('data', (chunk) => {
                    stderr += String(chunk || '');
                    teeChildChunk(process.stderr, chunk, flags);
                });
                child.once('exit', (code, signal) => {
                    resolve({
                        source: item.source,
                        commandName: item.commandName,
                        args: item.args,
                        code: Number.isFinite(code) ? code : 1,
                        signal: signal || null,
                        elapsedMs: Date.now() - startedAt,
                        stdout: stdout.trim(),
                        stderr: stderr.trim()
                    });
                });
                child.once('error', (spawnError) => {
                    resolve({
                        source: item.source,
                        commandName: item.commandName,
                        args: item.args,
                        code: 1,
                        signal: null,
                        elapsedMs: Date.now() - startedAt,
                        stdout: '',
                        stderr: String(spawnError?.message || spawnError)
                    });
                });
            });
            const ok = execution.code === 0;
            if (flags?.json) {
                printJson({
                    ok,
                    message: messageText,
                    fallbackReason: 'planner_error_terminal_intent',
                    routedBy: 'fallback',
                    plannerError: String(error?.message || error),
                    executedCount: 1,
                    executions: [execution]
                });
                if (!ok) process.exitCode = 1;
                return;
            }
            printPlannerFailureForFallback({ error, ok });
            printFallbackUsageInfo({
                ok,
                flags,
                message: 'Using terminal intent fallback command.'
            });
            printSection('Message Command Execution');
            printKv('Input', c(WHITE, messageText));
            printKv('Executed', c(WHITE, '1'));
            printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'failure'));
            console.log('');
            return;
        }
        const fallback = buildFallbackRunnableCommands(messageText);
        if (fallback.length > 0) {
            const currentFile = fileURLToPath(import.meta.url);
            const cliPath = path.resolve(path.dirname(currentFile), '../../../cli.js');
            const item = fallback[0];
            const taskSessionArgs = taskSpec.taskId ? ['--task-session-id', taskSpec.taskId] : [];
            const startedAt = Date.now();
            const execution = await new Promise((resolve) => {
                const child = spawn(process.execPath, [cliPath, item.commandName, ...item.args, ...taskSessionArgs], {
                    cwd: process.cwd(),
                    env: process.env,
                    windowsHide: true,
                    stdio: spawnStdioForCliChild(flags)
                });
                let stdout = '';
                let stderr = '';
                child.stdout?.on('data', (chunk) => {
                    stdout += String(chunk || '');
                    teeChildChunk(process.stdout, chunk, flags);
                });
                child.stderr?.on('data', (chunk) => {
                    stderr += String(chunk || '');
                    teeChildChunk(process.stderr, chunk, flags);
                });
                child.once('exit', (code, signal) => {
                    resolve({
                        source: item.source,
                        commandName: item.commandName,
                        args: item.args,
                        code: Number.isFinite(code) ? code : 1,
                        signal: signal || null,
                        elapsedMs: Date.now() - startedAt,
                        stdout: stdout.trim(),
                        stderr: stderr.trim()
                    });
                });
                child.once('error', (spawnError) => {
                    resolve({
                        source: item.source,
                        commandName: item.commandName,
                        args: item.args,
                        code: 1,
                        signal: null,
                        elapsedMs: Date.now() - startedAt,
                        stdout: '',
                        stderr: String(spawnError?.message || spawnError)
                    });
                });
            });
            const ok = execution.code === 0;
            const executionList = [execution];
            if (flags?.json) {
                printJson({
                    ok,
                    message: messageText,
                    fallbackReason: 'planner_error_browser_intent',
                    routedBy: 'fallback',
                    plannerError: String(error?.message || error),
                    executedCount: executionList.length,
                    executions: executionList
                });
                if (!ok) process.exitCode = 1;
                return;
            }
            printPlannerFailureForFallback({ error, ok });
            printFallbackUsageInfo({
                ok,
                flags,
                message: 'Using browser intent fallback command.'
            });
            printSection('Message Command Execution');
            printKv('Input', c(WHITE, messageText));
            printKv('Executed', c(WHITE, String(executionList.length)));
            printKv('Result', ok ? c(BR_GREEN, 'success') : c(BR_RED, 'failure'));
            console.log('');
            return;
        }
        if (flags?.json) {
            printJson({ ok: false, message: messageText, routedBy: 'planner', error: String(error?.message || error) });
            process.exitCode = 1;
            return;
        }
        process.exitCode = 1;
        printError(`Message translation failed: ${String(error?.message || error)}`);
    } finally {
        guard.dispose();
        if (relocationTaskId) {
            jobExecutor.relocateLogArchive({ taskId: relocationTaskId });
        }
        jobExecutor.closeLogArchive();
        try { ws.socket?.close(1000, 'message-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};
