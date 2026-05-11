import { runFilesystemTask } from '../../../agent/filesystem/index.js';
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

export const cmdFile = async ({ flags, positional }) => {
    const goal = sanitize(flags?.goal || (Array.isArray(positional) ? positional.join(' ') : ''));
    const tool = sanitize(flags?.tool || '');
    const pathText = sanitize(flags?.path || '');
    const content = typeof flags?.content === 'string' ? flags.content : '';
    const query = sanitize(flags?.query || '');
    const dryRun = Boolean(flags?.['dry-run']);
    const maxDeleteCount = Math.max(1, Math.min(5000, Number(flags?.['max-delete-count'] || 200) || 200));
    const maxSteps = Math.max(1, Math.min(20, Number(flags?.['filesystem-max-steps'] || flags?.filesystemMaxSteps || 6) || 6));
    const progressJson = Boolean(flags?.['progress-json']);
    const quietProgress = Boolean(flags?.['quiet-progress']);
    const progressEnabled = !flags?.json;

    if (!goal && !tool) {
        if (flags?.json) {
            printJson({
                ok: false,
                error: 'missing_filesystem_input',
                message: 'Use --goal "<task>" or --tool <tool> [--path <path>] [--content <text>] [--query <text>].'
            });
            return;
        }
        printError('Missing file automation input.');
        printHint('Use: dsphere file --goal "list files in src folder"');
        return;
    }

    const automationGoal = goal || `${tool} ${pathText} ${query}`.trim();
    const automationProfile = buildAutomationProfile({
        goal: automationGoal,
        commandName: 'file'
    });
    const automationRunId = resolveAutomationSessionIdForRecording();

    if (progressEnabled && progressJson) {
        printJson({
            type: 'progress',
            stage: 'init',
            message: 'Preparing file planner loop...',
            input: { goal, tool, path: pathText, query },
            options: { maxSteps, dryRun, maxDeleteCount },
            automationProfile
        });
    } else if (progressEnabled && !quietProgress) {
        printSection('File Planner');
        printInfo(`Preparing file planner loop (maxSteps=${maxSteps})...`);
        if (dryRun) printInfo('Dry-run mode enabled for destructive operations.');
        printInfo(`Automation profile: ${String(automationProfile?.workflow?.profileId || 'filesystem_default')}`);
    }

    let result;
    try {
        result = await withLoading(
            'Planning + Running File Tasks',
            () => runFilesystemTask({
                goal,
                tool,
                pathText,
                content,
                query,
                maxSteps,
                dryRun,
                maxDeleteCount,
                onProgress: progressEnabled
                    ? (event) => {
                        const eventType = sanitize(event?.type);
                        void recordSubInteraction({
                            sessionId: automationRunId,
                            commandName: 'file',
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
                        if (eventType === 'filesystem_ai_interaction') {
                            const status = sanitize(event?.status || 'ok').toLowerCase();
                            printStepBlock({
                                title: status === 'running' ? 'AI Planner Request' : 'AI Planner Response',
                                lines: [
                                    `Route: ${sanitize(event?.route || 'runner.cli.filesystem.plan')}`,
                                    sanitize(event?.provider) || sanitize(event?.model)
                                        ? `Model: ${sanitize(event?.provider)}/${sanitize(event?.model)}`
                                        : '',
                                    Number.isFinite(Number(event?.elapsedMs)) ? `Elapsed: ${String(event.elapsedMs)} ms` : '',
                                    `Status: ${status || 'ok'}`,
                                    sanitize(event?.promptText) ? 'Prompt:' : '',
                                    ...wrapTextLines(sanitize(event?.promptText), STEP_BLOCK_WIDTH),
                                    sanitize(event?.responseText) ? 'Response:' : '',
                                    ...wrapTextLines(sanitize(event?.responseText), STEP_BLOCK_WIDTH),
                                    sanitize(event?.error) ? `Error: ${sanitize(event.error)}` : ''
                                ].filter(Boolean),
                                tone: status === 'error' ? 'warn' : 'info'
                            });
                            return;
                        }
                        if (eventType === 'filesystem_step_start') {
                            const step = String(event.step || '-').padStart(2, '0');
                            printStepBlock({
                                title: `Step ${step} START`,
                                lines: [
                                    `Tool: ${sanitize(event.tool || '-')}`,
                                    `Path: ${sanitize(event.path || '-')}`,
                                    sanitize(event.query) ? `Query: ${sanitize(event.query)}` : '',
                                    `Reason: ${sanitize(event.reason || '-')}`
                                ].filter(Boolean),
                                tone: 'info'
                            });
                        } else if (eventType === 'filesystem_step_done') {
                            const step = String(event.step || '-').padStart(2, '0');
                            printStepBlock({
                                title: `Step ${step} ${event.ok ? 'DONE' : 'FAILED'}`,
                                lines: [
                                    `Tool: ${sanitize(event.tool || '-')}`,
                                    `Path: ${sanitize(event.path || '-')}`,
                                    sanitize(event.query) ? `Query: ${sanitize(event.query)}` : '',
                                    `Summary: ${sanitize(event.summary || '-')}`,
                                    sanitize(event.error) ? `Error: ${sanitize(event.error)}` : '',
                                    sanitize(event.details) ? 'Details:' : '',
                                    ...wrapTextLines(sanitize(event.details), STEP_BLOCK_WIDTH)
                                ].filter(Boolean),
                                tone: event.ok ? 'success' : 'warn'
                            });
                        }
                    }
                    : undefined
            }),
            { enabled: false }
        );
    } catch (error) {
        const code = sanitize(error?.message || 'filesystem_runtime_failed');
        if (flags?.json || progressJson) {
            printJson({ ok: false, error: code });
        } else {
            printError(`File task failed: ${code}`);
        }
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

    printSection('File Result');
    printKv('Summary', c(WHITE, sanitize(result?.summary || '-')));
    printKv('Run Directory', c(GRAY, sanitize(result?.runDir || '-')));
    printKv('Execution Log', c(GRAY, sanitize(result?.logPath || '-')));
    printKv('Steps', c(BR_CYAN, String(Array.isArray(result?.steps) ? result.steps.length : 0)));
    if (result?.metrics) {
        printKv('Planner Calls', c(BR_CYAN, String(Number(result.metrics.plannerCalls || 0))));
        printKv('Deterministic Hits', c(BR_CYAN, String(Number(result.metrics.deterministicHits || 0))));
        printKv('Retries', c(BR_CYAN, String(Number(result.metrics.retriesUsed || 0))));
        printKv('Blocked Count', c(BR_CYAN, String(Number(result.metrics.blockedCount || 0))));
        printKv('Elapsed', c(BR_CYAN, `${String(Number(result.metrics.elapsedMs || 0))} ms`));
    }
    void recordSubInteraction({
        sessionId: automationRunId,
        commandName: 'file',
        category: 'automation_execution',
        status: result?.ok ? 'succeeded' : 'failed',
        goalKey: automationGoal,
        automationProfile,
        summary: sanitize(result?.summary || (result?.ok ? 'file task completed' : 'file task failed')),
        payload: {
            ok: Boolean(result?.ok),
            runDir: sanitize(result?.runDir),
            logPath: sanitize(result?.logPath),
            stepCount: Array.isArray(result?.steps) ? result.steps.length : 0,
            metrics: result?.metrics || null
        }
    }).catch(() => null);
    if (result?.ok) printSuccess('File task completed.');
    else {
        printWarn('File task ended with failures.');
        process.exitCode = 1;
    }
};

export const cmdFilesystem = cmdFile;
