import { resolveAutomationSessionIdForRecording } from '../../../memory/automationSessionId.js';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import { ApiClient } from '../../../apiClient.js';
import { enrichAutomationProgressEventForMemory } from '../../../memory/automationScreenshotSync.js';
import { buildAutomationProfile, resolveWorkflowProfile } from '../../../automation/taskClassifier.js';
import {
    runComputerAutomationGoal,
    refreshInstalledApplicationsCatalog,
    getInstalledApplicationsCatalogStatus,
    captureComputerSnapshot
} from '../../../agent/computer/computerRuntime.js';
import { recordSubInteraction } from '../../../memory/interactionRecorder.js';
import { resolveAutomationGoal } from '../../../agent/index.js';
import {
    withLoading,
    hostFromBrowserProgressEvent,
    summarizeBrowserProgressEvent,
    printJson,
    printError,
    printHint,
    printWarn,
    printInfo,
    printSuccess,
    printSection,
    printKv,
    c,
    S,
    WHITE,
    BR_CYAN,
    BR_GREEN,
    GRAY,
    BR_MAGENTA
} from '../../commandHandlers.js';

export const cmdComputer = async ({ flags, positional, argv }) => {
    const subCommand = String(positional?.[0] || '').trim().toLowerCase();
    const isComputerBrowserSubcommand = subCommand === 'browser';
    if (subCommand === 'snapshot') {
        const appName = String(flags?.app || flags?.['app-name'] || positional?.slice(1).join(' ') || '').trim();
        const outputPath = String(flags?.output || flags?.out || '').trim();
        const result = await withLoading(
            'Capturing Application Snapshot',
            () => captureComputerSnapshot({ appName, outputPath }),
            { enabled: !(flags?.json || flags?.['progress-json']) }
        );
        if (flags?.json || flags?.['progress-json']) {
            printJson(result);
        } else if (result?.ok) {
            printSuccess('Application snapshot captured.');
            printKv('Path', c(GRAY, String(result.path || '-')));
            printKv('Size', c(WHITE, `${String(result.width || 0)} x ${String(result.height || 0)}`));
            if (result.focusedWindowTitle) printKv('Window', c(WHITE, result.focusedWindowTitle));
        } else {
            printError(`Snapshot failed: ${String(result?.error || 'unknown_error')}`);
            process.exitCode = 1;
        }
        return;
    }

    const showCatalogStatus = Boolean(flags?.['app-catalog-status'] || flags?.['status-app-catalog']);
    const refreshCatalogSync = Boolean(flags?.['app-catalog-refresh'] || flags?.['refresh-app-catalog']);
    const refreshCatalogAsync = Boolean(flags?.['app-catalog-refresh-async'] || flags?.['refresh-app-catalog-async']);
    if (showCatalogStatus && !refreshCatalogSync && !refreshCatalogAsync) {
        const status = await getInstalledApplicationsCatalogStatus();
        if (flags?.json || flags?.['progress-json']) {
            printJson({
                ok: true,
                mode: 'status',
                ...status
            });
        } else {
            printSection('Installed App Catalog Status');
            printKv('Platform', c(WHITE, String(status.platform || '-')));
            printKv('Supported', c(WHITE, status.supported ? 'yes' : 'no'));
            printKv('Cache Exists', c(WHITE, status.exists ? 'yes' : 'no'));
            printKv('App Count', c(WHITE, String(Number(status.appCount || 0))));
            printKv('Scanned At', c(GRAY, String(status.scannedAt || '-')));
            printKv('Age (ms)', c(WHITE, status.ageMs == null ? '-' : String(status.ageMs)));
            printKv('Freshness', status.stale ? c(BR_MAGENTA, 'stale') : c(BR_GREEN, 'fresh'));
            printKv('Cache Path', c(GRAY, String(status.cachePath || '-')));
        }
        return;
    }
    if (refreshCatalogSync || refreshCatalogAsync) {
        if (refreshCatalogAsync) {
            try {
                const cliEntryPath = fileURLToPath(new URL('../../../cli.js', import.meta.url));
                const runnerRoot = path.resolve(path.dirname(cliEntryPath), '..');
                const child = spawn(
                    process.execPath,
                    [cliEntryPath, 'computer', '--app-catalog-refresh', '--quiet-progress', '--progress-json'],
                    {
                        cwd: runnerRoot,
                        env: process.env,
                        detached: true,
                        stdio: 'ignore',
                        windowsHide: true
                    }
                );
                child.unref();
                if (flags?.json || flags?.['progress-json']) {
                    printJson({
                        ok: true,
                        mode: 'async',
                        message: 'Installed app catalog refresh started in background.',
                        pid: Number(child.pid || 0)
                    });
                } else {
                    printSuccess(`Installed app catalog refresh started in background (pid=${Number(child.pid || 0)}).`);
                }
                return;
            } catch (error) {
                const reason = String(error?.message || error).trim() || 'failed_to_start_async_refresh';
                if (flags?.json || flags?.['progress-json']) {
                    printJson({ ok: false, mode: 'async', error: reason });
                } else {
                    printError(`Failed to start async app catalog refresh: ${reason}`);
                }
                process.exitCode = 1;
                return;
            }
        }
        const refreshed = await withLoading(
            'Refreshing Installed Application Catalog',
            () => refreshInstalledApplicationsCatalog({
                force: true,
                onProgress: (event) => {
                    if (!event || !event.type) return;
                    if (flags?.json || flags?.['progress-json']) {
                        printJson({ type: 'progress', ...event });
                        return;
                    }
                    if (String(event.type) === 'warning') printWarn(String(event.message || 'catalog refresh warning'));
                    if (String(event.type) === 'phase') printInfo(String(event.message || 'catalog refresh in progress'));
                }
            }),
            { enabled: !(flags?.json || flags?.['progress-json']) }
        );
        const payload = {
            ok: Boolean(refreshed?.ok),
            mode: 'sync',
            source: String(refreshed?.source || ''),
            appCount: Array.isArray(refreshed?.apps) ? refreshed.apps.length : 0,
            scannedAt: String(refreshed?.scannedAt || ''),
            cachePath: String(refreshed?.cachePath || '')
        };
        if (flags?.json || flags?.['progress-json']) {
            printJson(payload);
        } else if (payload.ok) {
            printSuccess(`Installed app catalog ready (${payload.appCount} entries).`);
            if (payload.cachePath) printHint(`Cache file: ${payload.cachePath}`);
        } else {
            printWarn(`Installed app catalog refresh failed: ${String(refreshed?.error || 'unknown_error')}`);
            process.exitCode = 1;
        }
        return;
    }

    const goal = resolveAutomationGoal({
        flags,
        positional: isComputerBrowserSubcommand ? positional?.slice(1) : positional,
        argv
    });
    const quietProgress = Boolean(flags?.['quiet-progress']);
    const progressJson = Boolean(flags?.['progress-json']);
    const computerMaxSteps = Math.max(
        1,
        Math.min(30, Number(flags?.['computer-max-steps'] || flags?.computerMaxSteps || flags?.['computer-use-max-steps'] || 12) || 12)
    );
    if (!goal) {
        if (flags?.json) {
            printJson({
                ok: false,
                error: 'missing_goal',
                message: 'Missing computer automation goal. Use --goal "<task>", --goal-file "<path>", or positional text.'
            });
            return;
        }
        printError('Missing computer automation goal.');
        printHint('Use: dsphere computer --goal "open notepad and type hello world"');
        return;
    }
    const baseAutomationProfile = buildAutomationProfile({ goal, commandName: 'computer' });
    const automationProfile = isComputerBrowserSubcommand
        ? (() => {
            const forcedClassification = {
                ...baseAutomationProfile.classification,
                primaryRoute: 'computer',
                runtimeScope: 'browser',
                routingHint: {
                    ...(baseAutomationProfile.classification?.routingHint || {}),
                    shouldReroute: false,
                    sourceCommand: 'computer',
                    targetCommand: 'computer',
                    reason: 'computer_browser_subcommand_forced_computer_route'
                }
            };
            const workflow = resolveWorkflowProfile(forcedClassification);
            return {
                classification: forcedClassification,
                workflow: {
                    ...workflow,
                    profileId: `computer_browser_subcommand_${workflow.interactionMode}_${workflow.appScope}`
                }
            };
        })()
        : baseAutomationProfile;
    const progressEnabled = !flags?.json;
    const showHumanProgress = progressEnabled && !quietProgress && !progressJson;
    const verboseAiPayload = Boolean(
        flags?.['verbose-ai-payload']
        || flags?.['verbose-ai']
        || process.env.DSPHERE_COMPUTER_VERBOSE_AI_PAYLOAD === '1'
        || process.env.DSPHERE_COMPUTER_VERBOSE_AI_PAYLOAD === 'true'
    );
    const defaultAiTextLimit = Math.max(
        200,
        Math.min(8000, Number(process.env.DSPHERE_COMPUTER_AI_PAYLOAD_MAX_CHARS || 1200) || 1200)
    );
    const clipText = (value, limit = defaultAiTextLimit) => {
        const raw = String(value || '');
        if (verboseAiPayload || raw.length <= limit) return raw;
        const omitted = raw.length - limit;
        return `${raw.slice(0, limit)}\n...[truncated ${omitted} chars; set DSPHERE_COMPUTER_VERBOSE_AI_PAYLOAD=1 for full text]`;
    };
    const compactProgressEventForMemory = (event) => {
        if (!event || typeof event !== 'object') return {};
        const compact = { ...event };
        if (Object.prototype.hasOwnProperty.call(compact, 'clientPrompt')) {
            compact.clientPrompt = clipText(compact.clientPrompt);
        }
        if (Object.prototype.hasOwnProperty.call(compact, 'aiResponse')) {
            compact.aiResponse = clipText(compact.aiResponse);
        }
        return compact;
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
    const toReadableLabel = (value) => String(value || '')
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .filter(Boolean)
        .map((word) => {
            const lower = word.toLowerCase();
            return lower.charAt(0).toUpperCase() + lower.slice(1);
        })
        .join(' ') || 'Unknown';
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
    let lastStartedStep = null;
    const printStepLoadingTransition = ({ fromStep, toStep }) => {
        if (!Number.isFinite(Number(fromStep)) || !Number.isFinite(Number(toStep))) return;
        if (Number(toStep) <= Number(fromStep)) return;
        printStepBlock({
            title: `Step ${String(fromStep).padStart(2, '0')} -> Step ${String(toStep).padStart(2, '0')} Loading`,
            lines: [
                'Preparing next step context...',
                'Refreshing screenshot and planner state...'
            ],
            tone: 'info'
        });
    };
    if (progressEnabled) {
        if (progressJson) {
            printJson({
                type: 'progress',
                stage: 'init',
                message: isComputerBrowserSubcommand
                    ? 'Preparing computer browser automation task (computer-use mode)...'
                    : 'Preparing computer automation task...',
                goal,
                automationProfile,
                options: {
                    quietProgress,
                    progressJson,
                    computerMaxSteps,
                    computerBrowserMode: isComputerBrowserSubcommand
                }
            });
        } else if (!quietProgress) {
            printSection('Computer Automation Progress');
            printInfo(
                isComputerBrowserSubcommand
                    ? `Preparing computer browser automation task (computer-use mode, maxSteps=${computerMaxSteps})...`
                    : `Preparing computer automation task (maxSteps=${computerMaxSteps})...`
            );
        }
    }

    const automationRunId = resolveAutomationSessionIdForRecording();
    const screenshotApiClient = progressEnabled ? new ApiClient() : null;
    const flushComputerProgressToMemory = (event) => {
        void (async () => {
            const compacted = compactProgressEventForMemory(event);
            let eventForMemory = compacted;
            if (screenshotApiClient) {
                try {
                    eventForMemory = await enrichAutomationProgressEventForMemory(compacted, {
                        apiClient: screenshotApiClient
                    });
                } catch {
                    /* ignore */
                }
            }
            void recordSubInteraction({
                sessionId: automationRunId,
                commandName: 'computer',
                category: 'automation_execution',
                status: String(event?.type || '').trim() === 'warning' ? 'partial' : 'running',
                goalKey: goal,
                automationProfile,
                host: hostFromBrowserProgressEvent(event, goal),
                summary: summarizeBrowserProgressEvent(event),
                payload: {
                    summary: summarizeBrowserProgressEvent(event),
                    event: eventForMemory,
                    automationProfile
                }
            }).catch(() => null);
        })();
    };

    const result = await withLoading(
        'Planning + Running Computer Automation',
        () => runComputerAutomationGoal({
            goal,
            automationProfile,
            computerMaxSteps,
            extensionHandoffCliFlags: {
                json: Boolean(flags?.json),
                'progress-json': Boolean(flags?.['progress-json']),
                'quiet-progress': Boolean(flags?.['quiet-progress'])
            },
            onProgress: progressEnabled
                ? (event) => {
                    flushComputerProgressToMemory(event);
                    if (progressJson) {
                        printJson({ type: 'progress', ...event });
                        return;
                    }
                    if (!showHumanProgress) return;
                    const type = String(event?.type || '').trim();
                    if (!type) return;
                    if (type === 'phase') {
                        printInfo(String(event?.message || 'running...'));
                        return;
                    }
                    if (type === 'ai_interaction') {
                        const stage = String(event?.stage || 'unknown');
                        const route = String(event?.route || '-');
                        const status = String(event?.status || 'ok').toLowerCase();
                        const readableStage = toReadableLabel(stage);
                        const readableStatus = toReadableLabel(status);
                        const model = String(event?.model || '').trim();
                        const provider = String(event?.provider || '').trim();
                        const modelLabel = model ? (provider ? `${provider}/${model}` : model) : '';
                        const message = String(event?.message || '').trim();
                        const stepLabel = String(event?.step || '-').padStart(2, '0');
                        const lines = [
                            `Route: ${route}`,
                            `Model: ${modelLabel || '-'}`,
                            event?.screenshotPath ? `Screenshot: ${String(event.screenshotPath)}` : '',
                            message ? `Message: ${message}` : ''
                        ].filter(Boolean);
                        const promptText = String(event?.clientPrompt || '').trim();
                        const responseText = String(event?.aiResponse || '').trim();
                        if (promptText) {
                            lines.push('Client Prompt:');
                            lines.push(...wrapTextLines(clipText(promptText), STEP_BLOCK_WIDTH));
                        }
                        if (responseText) {
                            lines.push('AI Response:');
                            lines.push(...wrapTextLines(clipText(responseText), STEP_BLOCK_WIDTH));
                        }
                        printStepBlock({
                            title: `Step ${stepLabel} AI ${readableStage} (${readableStatus})`,
                            lines,
                            tone: status === 'error' ? 'warn' : 'info'
                        });
                        return;
                    }
                    if (type === 'step_start') {
                        const stepNum = Number(event?.step);
                        if (Number.isFinite(stepNum) && stepNum > 1 && Number.isFinite(lastStartedStep)) {
                            printStepLoadingTransition({ fromStep: lastStartedStep, toStep: stepNum });
                        }
                        if (Number.isFinite(stepNum)) lastStartedStep = stepNum;
                        const step = String(event?.step || '-').padStart(2, '0');
                        const actionType = String(event?.actionType || '-');
                        const stepMessage = String(event?.message || '').trim();
                        printStepBlock({
                            title: `Step ${step} START`,
                            lines: [
                                `Action: ${actionType}`,
                                stepMessage ? `Message: ${stepMessage}` : '',
                                event?.screenshotPath ? `Screenshot: ${String(event.screenshotPath)}` : '',
                                event?.stepInstruction ? `Instruction: ${String(event.stepInstruction)}` : ''
                            ].filter(Boolean),
                            tone: 'info'
                        });
                        return;
                    }
                    if (type === 'step_done') {
                        const step = String(event?.step || '-').padStart(2, '0');
                        printStepBlock({
                            title: `Step ${step} DONE`,
                            lines: [`Outcome: ${String(event?.outcome || 'ok')}`],
                            tone: 'success'
                        });
                        return;
                    }
                    if (type === 'step_error' || type === 'step_blocked' || type === 'warning') {
                        const step = String(event?.step || '-').padStart(2, '0');
                        const readableType = toReadableLabel(type || 'warning');
                        printStepBlock({
                            title: `Step ${step} ${readableType}`,
                            lines: [String(event?.message || type)],
                            tone: 'warn'
                        });
                        return;
                    }
                    if (type === 'finish') printSuccess(String(event?.summary || 'Computer automation finished.'));
                }
                : undefined
        }),
        { enabled: false }
    );

    if (flags?.json) {
        if (!result?.ok) process.exitCode = 1;
        printJson(result);
        return;
    }
    if (progressJson) {
        if (!result?.ok) process.exitCode = 1;
        printJson({ type: 'final', result });
        return;
    }

    printSection('Computer Automation Result');
    printKv('Goal', c(WHITE, result.goal || '-'));
    printKv('Provider', c(WHITE, 'computer'));
    printKv('Max Steps', c(BR_CYAN, String(computerMaxSteps)));
    printKv('Step Confirmation', c(BR_GREEN, 'disabled (auto-run)'));
    printKv('Run Directory', c(GRAY, result.runDir || '-'));
    printKv('Result File', c(GRAY, result.resultPath || '-'));
    printKv('Execution Log', c(GRAY, result.logPath || '-'));
    if (result.ok) {
        printSuccess('Computer automation completed.');
    } else {
        process.exitCode = 1;
        printWarn('Computer automation did not complete successfully.');
    }
    const finalResult = result?.result?.finalResult || null;
    if (finalResult) {
        printSection('Final AI Result');
        printKv('Summary', c(WHITE, String(finalResult.summary || '-')));
    }
    const perf = result?.result?.perfMetrics || null;
    if (perf) {
        printSection('Performance Metrics');
        printKv('Elapsed (ms)', c(WHITE, String(Number(perf.elapsedMs || 0))));
        printKv('Executed Steps', c(WHITE, String(Number(perf.totalStepsExecuted || 0))));
        printKv('AI Planner Calls', c(WHITE, String(Number(perf.aiPlannerCalls || 0))));
        printKv('AI Goal Checks', c(WHITE, String(Number(perf.aiGoalCheckCalls || 0))));
        printKv('Memory Replay Hits', c(WHITE, String(Number(perf.memoryReplayHits || 0))));
        printKv('Deterministic Hits', c(WHITE, String(Number(perf.deterministicHits || 0))));
        printKv('Hard Fallback Hits', c(WHITE, String(Number(perf.hardLocalFallbackHits || 0))));
        printKv('Fallback Wait Actions', c(WHITE, String(Number(perf.fallbackWaitActions || 0))));
    }
    console.log('');
};
