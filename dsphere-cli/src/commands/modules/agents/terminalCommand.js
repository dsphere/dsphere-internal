import { runTerminalTask } from '../../../agent/terminal/index.js';
import { recordSubInteraction } from '../../../memory/interactionRecorder.js';
import { resolveAutomationSessionIdForRecording } from '../../../memory/automationSessionId.js';
import { buildAutomationProfile } from '../../../automation/taskClassifier.js';
import {
    withLoading,
    printJson,
    printError,
    printHint,
    printSection,
    printKv,
    printInfo,
    printSuccess,
    printWarn,
    c,
    S,
    WHITE,
    GRAY,
    BR_CYAN,
    BR_GREEN,
    BR_MAGENTA
} from '../../commandHandlers.js';

const sanitize = (value) => String(value || '').trim();
const formatModelLabel = (provider, model) => {
    const safeProvider = sanitize(provider);
    const safeModel = sanitize(model);
    if (safeProvider && safeModel) return `${safeProvider}/${safeModel}`;
    if (safeModel) return safeModel;
    if (safeProvider) return safeProvider;
    return '(unknown)';
};
const STEP_BLOCK_WIDTH = 84;
const wrapTextLines = (text, width = STEP_BLOCK_WIDTH) => {
    const raw = String(text || '').replace(/\r/g, '');
    const lines = raw.split('\n');
    const wrapped = [];
    for (const line of lines) {
        if (!line) {
            wrapped.push('');
            continue;
        }
        let rest = line;
        while (rest.length > width) {
            wrapped.push(rest.slice(0, width));
            rest = rest.slice(width);
        }
        wrapped.push(rest);
    }
    return wrapped;
};
const printStepBlock = ({ title, lines = [], tone = 'info' }) => {
    const borderColor = tone === 'success' ? BR_GREEN : (tone === 'warn' ? BR_MAGENTA : BR_CYAN);
    const width = STEP_BLOCK_WIDTH;
    const top = `${S.boxTL}${S.boxH.repeat(width + 2)}${S.boxTR}`;
    const mid = `${S.boxV} ${String(title || '').slice(0, width).padEnd(width, ' ')} ${S.boxV}`;
    const sep = `${S.boxV}${S.boxH.repeat(width + 2)}${S.boxV}`;
    const bottom = `${S.boxBL}${S.boxH.repeat(width + 2)}${S.boxBR}`;
    console.log(`  ${c(borderColor, top)}`);
    console.log(`  ${c(borderColor, mid)}`);
    if (Array.isArray(lines) && lines.length > 0) {
        console.log(`  ${c(borderColor, sep)}`);
        for (const rawLine of lines) {
            for (const segment of wrapTextLines(rawLine, width)) {
                const body = `${S.boxV} ${segment.slice(0, width).padEnd(width, ' ')} ${S.boxV}`;
                console.log(`  ${c(borderColor, body)}`);
            }
        }
    }
    console.log(`  ${c(borderColor, bottom)}`);
};

export const cmdTerminal = async ({ flags, positional }) => {
    const goal = sanitize(flags?.goal || (Array.isArray(positional) ? positional.join(' ') : ''));
    const cmd = sanitize(flags?.cmd || '');
    const command = sanitize(flags?.command || '');
    const argsText = sanitize(flags?.args || '');
    const scriptFile = sanitize(flags?.['script-file'] || flags?.scriptFile || '');
    const maxSteps = Math.max(1, Math.min(20, Number(flags?.['terminal-max-steps'] || flags?.terminalMaxSteps || 6) || 6));
    const progressJson = Boolean(flags?.['progress-json']);
    const quietProgress = Boolean(flags?.['quiet-progress']);
    const progressEnabled = !flags?.json;
    if (!goal && !cmd && !command && !scriptFile) {
        if (flags?.json) {
            printJson({
                ok: false,
                error: 'missing_terminal_input',
                message: 'Use --goal "<task>" or --cmd "<command>" or --command <bin> [--args "..."] or --script-file <path>.'
            });
            return;
        }
        printError('Missing terminal input.');
        printHint('Use: dsphere terminal --goal "show git status and current branch"');
        return;
    }
    const automationGoal = goal || cmd || command || scriptFile;
    const automationProfile = buildAutomationProfile({
        goal: automationGoal,
        commandName: 'terminal'
    });
    const automationRunId = resolveAutomationSessionIdForRecording();
    if (progressEnabled && progressJson) {
        printJson({
            type: 'progress',
            stage: 'init',
            message: 'Preparing terminal planner loop...',
            input: { goal, cmd, command, argsText, scriptFile },
            options: { maxSteps },
            automationProfile
        });
    } else if (progressEnabled && !quietProgress) {
        printSection('Terminal Planner');
        printInfo(`Preparing terminal planner loop (maxSteps=${maxSteps})...`);
        printInfo(`Automation profile: ${String(automationProfile?.workflow?.profileId || 'terminal_default')}`);
    }
    let lastAiModelLabel = '';
    let result;
    try {
        result = await withLoading(
            'Planning + Running Terminal Tasks',
            () => runTerminalTask({
                goal,
                cmd,
                command,
                argsText,
                scriptFile,
                maxSteps,
                onProgress: progressEnabled
                    ? (event) => {
                        const eventType = sanitize(event?.type);
                        const eventProvider = sanitize(
                            event?.provider
                            || event?.providerName
                            || event?.aiWorker?.provider
                            || event?.aiModel?.provider
                        );
                        const eventModel = sanitize(
                            event?.model
                            || event?.modelName
                            || event?.usedModelName
                            || event?.aiWorker?.modelName
                            || event?.aiModel?.modelName
                        );
                        const eventModelLabel = formatModelLabel(eventProvider, eventModel);
                        if (eventModelLabel !== '(unknown)') lastAiModelLabel = eventModelLabel;
                        void recordSubInteraction({
                            sessionId: automationRunId,
                            commandName: 'terminal',
                            category: 'automation_execution',
                            status: String(event?.ok) === 'false' ? 'partial' : 'running',
                            goalKey: automationGoal,
                            automationProfile,
                            summary: sanitize(event?.summary || event?.message || event?.type),
                            payload: {
                                summary: sanitize(event?.summary || event?.message || eventType),
                                event
                            }
                        }).catch(() => null);
                        if (progressJson) {
                            printJson({ type: 'progress', ...event });
                            return;
                        }
                        if (quietProgress) return;
                        if (eventType === 'terminal_ai_interaction') {
                            const status = sanitize(event?.status || 'ok').toLowerCase();
                            const modelLabel = eventModelLabel;
                            const tone = status === 'error' ? 'warn' : 'info';
                            const title = status === 'running' ? 'AI Planner Request' : 'AI Planner Response';
                            const promptText = sanitize(event?.promptText || '');
                            const responseText = sanitize(event?.responseText || '');
                            const suggested = Array.isArray(event?.suggestedCommands) ? event.suggestedCommands : [];
                            printStepBlock({
                                title,
                                lines: [
                                    `Route: ${sanitize(event?.route || 'runner.cli.terminal.plan')}`,
                                    `Model: ${modelLabel}`,
                                    Number.isFinite(Number(event?.elapsedMs)) ? `Elapsed: ${String(event.elapsedMs)} ms` : '',
                                    `Status: ${status || 'ok'}`,
                                    promptText ? 'Prompt:' : '',
                                    ...(promptText ? wrapTextLines(promptText, STEP_BLOCK_WIDTH) : []),
                                    responseText ? 'Response:' : '',
                                    ...(responseText ? wrapTextLines(responseText, STEP_BLOCK_WIDTH) : []),
                                    sanitize(event?.error) ? `Error: ${sanitize(event.error)}` : '',
                                    suggested.length > 0 ? `Suggested: ${suggested.join(' | ')}` : ''
                                ].filter(Boolean),
                                tone
                            });
                            return;
                        }
                        if (eventType === 'terminal_step_start') {
                            const step = String(event.step || '-').padStart(2, '0');
                            printStepBlock({
                                title: `Step ${step} START`,
                                lines: [
                                    `Command: ${sanitize(event.commandText || [event.command, ...(Array.isArray(event.args) ? event.args : [])].join(' '))}`,
                                    `Cwd: ${sanitize(event.cwd || '-')}`,
                                    `Reason: ${sanitize(event.reason || '-')}`
                                ],
                                tone: 'info'
                            });
                        } else if (eventType === 'terminal_step_done') {
                            const step = String(event.step || '-').padStart(2, '0');
                            const stdout = sanitize(event.stdout);
                            const stderr = sanitize(event.stderr);
                            const statusTone = event.ok ? 'success' : 'warn';
                            printStepBlock({
                                title: `Step ${step} ${event.ok ? 'DONE' : 'FAILED'}`,
                                lines: [
                                    `Command: ${sanitize(event.commandText || [event.command, ...(Array.isArray(event.args) ? event.args : [])].join(' '))}`,
                                    `Exit Code: ${String(event.exitCode ?? '-')}`,
                                    `Timed Out: ${String(Boolean(event.timedOut))}`,
                                    `Output (stdout):`,
                                    ...(stdout ? wrapTextLines(stdout, STEP_BLOCK_WIDTH) : ['(empty)']),
                                    `Output (stderr):`,
                                    ...(stderr ? wrapTextLines(stderr, STEP_BLOCK_WIDTH) : ['(empty)'])
                                ],
                                tone: statusTone
                            });
                        }
                    }
                    : undefined
            }),
            { enabled: false }
        );
    } catch (error) {
        const code = sanitize(error?.message || 'terminal_runtime_failed');
        if (flags?.json || progressJson) {
            printJson({ ok: false, error: code });
        } else {
            printError(`Terminal task failed: ${code}`);
        }
        void recordSubInteraction({
            sessionId: automationRunId,
            commandName: 'terminal',
            category: 'automation_execution',
            status: 'failed',
            goalKey: automationGoal,
            automationProfile,
            summary: `Terminal task failed: ${code}`,
            payload: { error: code }
        }).catch(() => null);
        process.exitCode = 1;
        return;
    }
    if (flags?.json) {
        printJson(result);
        if (!result?.ok) process.exitCode = 1;
        return;
    }
    if (progressJson) {
        printJson({ type: 'final', result });
        if (!result?.ok) process.exitCode = 1;
        return;
    }
    printSection('Terminal Result');
    printKv('Summary', c(WHITE, sanitize(result?.summary || '-')));
    printKv('AI Model', c(BR_CYAN, sanitize(lastAiModelLabel || '(unknown)')));
    printKv('Run Directory', c(GRAY, sanitize(result?.runDir || '-')));
    printKv('Execution Log', c(GRAY, sanitize(result?.logPath || '-')));
    printKv('Steps', c(BR_CYAN, String(Array.isArray(result?.steps) ? result.steps.length : 0)));
    void recordSubInteraction({
        sessionId: automationRunId,
        commandName: 'terminal',
        category: 'automation_execution',
        status: result?.ok ? 'succeeded' : 'failed',
        goalKey: automationGoal,
        automationProfile,
        summary: sanitize(result?.summary || (result?.ok ? 'terminal task completed' : 'terminal task failed')),
        payload: {
            ok: Boolean(result?.ok),
            runDir: sanitize(result?.runDir),
            logPath: sanitize(result?.logPath),
            stepCount: Array.isArray(result?.steps) ? result.steps.length : 0
        }
    }).catch(() => null);
    if (result?.ok) printSuccess('Terminal task completed.');
    else {
        printWarn('Terminal task ended with failures.');
        process.exitCode = 1;
    }
};
