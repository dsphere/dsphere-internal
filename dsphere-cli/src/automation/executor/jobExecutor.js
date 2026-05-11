import { TASK_KIND } from './contracts.js';
import { config } from '../../config.js';
import { shouldLogCliCodePlannerInteraction } from '../../commands/modules/agents/codePlannerRelay.js';
import { createAgentRuntime } from '../../runtime/agentRuntime.js';
import { writeSkillMemoryHint } from '../../memory/skillMemoryBridge.js';
import {
    applyDeferredModelExtractorToBridgeTaskWithRelay,
    captureReplayDomFromPendingBridgeTask
} from '../../agent/extractor/deferredBridgeExtractor.js';
import { resolveRuntimePolicy } from './runtimePolicy.js';
import {
    clearCommandChainCheckpoint,
    commandsMatchCheckpoint,
    readCommandChainCheckpoint,
    writeCommandChainCheckpoint
} from './commandChainCheckpoint.js';
import {
    writeTaskProgress,
    clearTaskProgress
} from './taskProgressStore.js';
import { withSpan } from '../../telemetry/cliTracer.js';
import { createExecutorEventEmitter } from '../../telemetry/executorEvents.js';
import { createAutomationLogWriter } from './automationLogWriter.js';
import { isDotenvNoiseLine, splitLogLines } from '../../core/cliLogger.js';

export class JobExecutor {
    constructor({ runCommand, logger = null, workspaceDir = '' } = {}) {
        this.runCommand = runCommand;
        this.logger = typeof logger === 'function' ? logger : null;
        /** Runner workspace (`.runner-workspace`): deferred `extractor_script` writes cleaned DOM here before Node run. */
        this.workspaceDir = String(workspaceDir || '').trim();
        /** @type {import('./automationLogWriter.js').AutomationLogWriter | null} */
        this._logWriter = null;
        this._events = createExecutorEventEmitter({ logger: (msg) => this.log(msg) });
        this.runtime = createAgentRuntime({
            observer: {
                emit: (event) => {
                    if (!this.logger) return;
                    this.logger(`[AgentRuntime] ${String(event?.type || 'event')} session=${String(event?.sessionId || '')}`);
                }
            }
        });
    }

    /**
     * Activate file-based log archiving for a specific task.
     * Call once before `executeCommandChain` / `executeBridgeTask` / `executeQueuedTask`.
     * @param {{ taskId: string }} opts
     */
    enableLogArchive({ taskId } = {}) {
        if (this._logWriter) return;
        this._logWriter = createAutomationLogWriter({
            workspaceDir: this.workspaceDir,
            taskId
        });
    }

    /** Absolute path of the current task log file, or `null`. */
    get logFilePath() {
        return this._logWriter?.logPath ?? null;
    }

    /**
     * Move the log file into a different task directory once the canonical
     * taskSessionId is known (e.g. after the server assigns one).
     * @param {{ taskId: string }} opts
     */
    relocateLogArchive({ taskId } = {}) {
        if (this._logWriter) this._logWriter.relocate(taskId);
    }

    /** Close the active log writer (idempotent). */
    closeLogArchive() {
        if (this._logWriter) {
            this._logWriter.close();
            this._logWriter = null;
        }
    }

    log(message) {
        const text = String(message || '');
        if (this.logger) this.logger(text);
        if (this._logWriter) this._logWriter.write(text);
    }

    /**
     * Append multiline text into automation log as timestamped lines.
     * Empty lines are preserved to keep relay output readable.
     */
    logMultiline(prefix, rawText) {
        const text = String(rawText || '');
        if (!text) return;
        const lines = splitLogLines(text, { skipEmpty: true });
        const relayPrefix = String(prefix || '').startsWith('relay_');
        for (let i = 0; i < lines.length; i++) {
            const line = String(lines[i] || '');
            if (relayPrefix && isDotenvNoiseLine(line)) {
                continue;
            }
            this.log(`${prefix}${line}`);
        }
    }

    formatCommandPath(commands = []) {
        const safe = Array.isArray(commands) ? commands : [];
        if (safe.length <= 0) return '(empty)';
        return safe.map((item) => String(item?.commandName || 'unknown')).join(' -> ');
    }

    async executeCommandChain({
        taskSpec,
        commands = [],
        flags = {},
        automationSessionId = '',
        resumeFromCheckpoint = false,
        enableCommandChainCheckpoint = false
    } = {}) {
        if (config.agentRuntimeEnabled) {
            await this.runtime.runSession({
                sessionId: String(automationSessionId || taskSpec?.taskId || `runtime-${Date.now()}`),
                metadata: { kind: String(taskSpec?.kind || '') },
                input: { mode: 'execute_command_chain' }
            });
        }
        return withSpan('cli.command_chain', {
            'task.id': String(taskSpec?.taskId || ''),
            'task.kind': String(taskSpec?.kind || ''),
            'command_chain.steps': Array.isArray(commands) ? commands.length : 0,
            'command_chain.resume': Boolean(resumeFromCheckpoint),
            'command_chain.checkpoint_enabled': Boolean(enableCommandChainCheckpoint)
        }, async () => {
        const safe = Array.isArray(commands) ? commands : [];
        const workspaceDir = String(this.workspaceDir || config.workspaceDir || '').trim();
        const chainTaskId = String(taskSpec?.taskId || '').trim();
        const chainFlags = chainTaskId
            ? { ...flags, 'task-session-id': chainTaskId }
            : flags;
        const allowCk = Boolean(enableCommandChainCheckpoint && workspaceDir && chainTaskId);
        this._events.setCorrelation({
            taskSessionId: chainTaskId,
            automationSessionId: String(automationSessionId || '')
        });

        let executions = [];
        let startIndex = 0;
        if (resumeFromCheckpoint && allowCk) {
            const ck = readCommandChainCheckpoint({ workspaceDir, taskId: chainTaskId });
            if (ck && commandsMatchCheckpoint(safe, ck)) {
                executions = Array.isArray(ck.executions) ? [...ck.executions] : [];
                startIndex = Number(ck.stepIndex) + 1;
                if (!Number.isFinite(startIndex) || startIndex < 0) startIndex = 0;
                this.log(
                    `checkpoint_resume taskId=${chainTaskId} fromStep=${startIndex} `
                    + `restoredExecutions=${executions.length}`
                );
            } else if (ck && !commandsMatchCheckpoint(safe, ck)) {
                this.log('checkpoint_mismatch clearing stale chain checkpoint');
                clearCommandChainCheckpoint({ workspaceDir, taskId: chainTaskId });
            }
        }

        if (startIndex >= safe.length) {
            if (allowCk) clearCommandChainCheckpoint({ workspaceDir, taskId: chainTaskId });
            this.log(
                `task_end kind=${String(taskSpec?.kind || '')} taskId=${String(taskSpec?.taskId || '')} `
                + `ok=true executed=${executions.length} path=${this.formatCommandPath(safe)}`
            );
            return {
                ok: true,
                taskId: String(taskSpec?.taskId || ''),
                kind: String(taskSpec?.kind || TASK_KIND.MESSAGE),
                executedCount: executions.length,
                executions
            };
        }

        let failed = false;
        this.log(
            `task_start kind=${String(taskSpec?.kind || '')} taskId=${String(taskSpec?.taskId || '')} `
            + `steps=${safe.length} path=${this.formatCommandPath(safe)}`
        );
        try {
            for (let i = startIndex; i < safe.length; i++) {
                const item = safe[i];
                await withSpan('cli.command_step', {
                    'command.step.index': i,
                    'command.name': String(item?.commandName || '')
                }, async () => {
                this.log(
                    `step_start command=${String(item?.commandName || '')} `
                    + `args=${Array.isArray(item?.args) ? item.args.length : 0}`
                );
                writeTaskProgress({
                    workspaceDir,
                    taskId: chainTaskId,
                    kind: String(taskSpec?.kind || ''),
                    stage: 'command_chain',
                    stepIndex: i,
                    totalSteps: safe.length,
                    retryCount: 0,
                    resumeContext: { commandName: item?.commandName, automationSessionId }
                });
                const policy = resolveRuntimePolicy(item.commandName);
                let retryEntry = item;
                let execution = await this.runCommand({
                    commandName: retryEntry.commandName,
                    args: Array.isArray(retryEntry.args) ? retryEntry.args : [],
                    source: retryEntry.source,
                    flags: chainFlags,
                    automationSessionId
                });
                executions.push(execution);
                const sid = String(execution?.taskSessionId || '').trim();
                if (sid) this.relocateLogArchive({ taskId: sid });
                this.log(
                    `step_end command=${String(item?.commandName || '')} code=${Number(execution?.code ?? 1)} `
                    + `elapsedMs=${Number(execution?.elapsedMs || 0)}`
                );
                let retriesUsed = 0;
                while (
                    execution.code !== 0
                    && retriesUsed < policy.maxRetries
                    && policy.shouldRetry(item, execution)
                ) {
                    const failureClass = typeof policy.classifyFailure === 'function'
                        ? policy.classifyFailure(execution)
                        : 'unknown';
                    const delay = typeof policy.backoffMs === 'function'
                        ? policy.backoffMs(retriesUsed + 1)
                        : 0;
                    this.log(
                        `step_retry failureClass=${failureClass} attempt=${retriesUsed + 1} `
                        + `backoffMs=${delay} target=${String(policy.target || 'default')}`
                    );
                    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
                    retryEntry = policy.prepareRetry(item);
                    execution = await this.runCommand({
                        commandName: retryEntry.commandName,
                        args: Array.isArray(retryEntry.args) ? retryEntry.args : [],
                        source: retryEntry.source,
                        flags: chainFlags,
                        automationSessionId
                    });
                    executions.push(execution);
                    {
                        const sid = String(execution?.taskSessionId || '').trim();
                        if (sid) this.relocateLogArchive({ taskId: sid });
                    }
                    retriesUsed += 1;
                    this.log(
                        `step_retry_end command=${String(item?.commandName || '')} code=${Number(execution?.code ?? 1)} `
                        + `elapsedMs=${Number(execution?.elapsedMs || 0)} failureClass=${failureClass}`
                    );
                }
                if (execution.code !== 0) {
                    const failClass = typeof policy.classifyFailure === 'function'
                        ? policy.classifyFailure(execution)
                        : 'unknown';
                    writeTaskProgress({
                        workspaceDir,
                        taskId: chainTaskId,
                        kind: String(taskSpec?.kind || ''),
                        stage: 'command_chain',
                        stepIndex: i,
                        totalSteps: safe.length,
                        retryCount: retriesUsed,
                        failureSnapshot: {
                            failureClass: failClass,
                            code: execution.code,
                            stderrTail: String(execution?.stderr || '').slice(-500)
                        }
                    });
                    failed = true;
                    return;
                }
                if (allowCk) {
                    writeCommandChainCheckpoint({
                        workspaceDir,
                        taskId: chainTaskId,
                        automationSessionId,
                        stepIndex: i,
                        executions,
                        commands: safe,
                        flags
                    });
                }
                });
                if (failed) break;
            }
        } finally {
            if (allowCk) {
                clearCommandChainCheckpoint({ workspaceDir, taskId: chainTaskId });
            }
            if (!failed) clearTaskProgress({ workspaceDir, taskId: chainTaskId });
        }

        this.log(
            `task_end kind=${String(taskSpec?.kind || '')} taskId=${String(taskSpec?.taskId || '')} `
            + `ok=${String(!failed)} executed=${executions.length}`
        );
        return {
            ok: !failed,
            taskId: String(taskSpec?.taskId || ''),
            kind: String(taskSpec?.kind || TASK_KIND.MESSAGE),
            executedCount: executions.length,
            executions
        };
        });
    }

    async executeBridgeTask({ taskSpec, execute, browserFallbackCapture = null }) {
        if (config.agentRuntimeEnabled) {
            await this.runtime.runSession({
                sessionId: String(taskSpec?.taskId || `bridge-runtime-${Date.now()}`),
                metadata: { kind: String(taskSpec?.kind || ''), bridge: true },
                input: { mode: 'execute_bridge_task' }
            });
        }
        return withSpan('cli.bridge_task', {
            'task.id': String(taskSpec?.taskId || ''),
            'task.kind': String(taskSpec?.kind || '')
        }, async () => {
        this.log(
            `task_start kind=${String(taskSpec?.kind || '')} taskId=${String(taskSpec?.taskId || '')} `
            + `path=bridge_task_create_wait`
        );
        writeTaskProgress({
            workspaceDir: this.workspaceDir,
            taskId: String(taskSpec?.taskId || ''),
            kind: String(taskSpec?.kind || ''),
            stage: 'bridge_wait',
            resumeContext: {}
        });
        this._events.bridgePollStart({ taskId: String(taskSpec?.taskId || '') });
        const result = await withSpan('cli.bridge_execute', {}, async () => execute());
        this._events.bridgePollEnd({
            taskId: String(taskSpec?.taskId || ''),
            status: String(result?.status || 'unknown'),
            durationMs: 0
        });
        this._events.setCorrelation({
            taskSessionId: result?.taskSessionId,
            automationSessionId: ''
        });
        const replayDomContext = captureReplayDomFromPendingBridgeTask(result);
        const bridgeActionExecutor = Boolean(result?.result?.output?.metadata?.bridgeActionExecutor);
        const bridgeGenericWebTask = String(result?.taskType || '').trim() === 'bridge.generic.web_task';
        let cliExtractorResult = { ok: true, skipped: true };
        if (!bridgeActionExecutor && !bridgeGenericWebTask) {
            writeTaskProgress({
                workspaceDir: this.workspaceDir,
                taskId: String(taskSpec?.taskId || ''),
                kind: String(taskSpec?.kind || ''),
                stage: 'deferred_extractor',
                resumeContext: { taskSessionId: result?.taskSessionId || '' }
            });
            cliExtractorResult = await withSpan('cli.bridge_deferred_extractor', {}, async () =>
                applyDeferredModelExtractorToBridgeTaskWithRelay(result, {
                    workspaceDir: this.workspaceDir,
                    onLog: (line) => this.log(line)
                })
            );
        }
        const relayMeta = result?.result?.output?.metadata?.cliExtractorRelay;
        if (relayMeta && typeof relayMeta === 'object') {
            this._events.plannerRequestEnd({
                agentType: relayMeta.agentType,
                ok: Boolean(relayMeta.ok),
                answerChars: Number(relayMeta.agentPromptChars) || 0,
                error: relayMeta.localRunError || relayMeta.error || ''
            });
            this.log(
                `cli_extractor_relay mode=${String(relayMeta.plannerMode || 'unknown')} `
                + `ok=${String(Boolean(relayMeta.ok))} `
                + `deterministic=${String(Boolean(relayMeta.deterministicPipeline))} `
                + `agentType=${String(relayMeta.agentType || 'unknown')} `
                + `operationModule=${String(relayMeta.operationModule || 'unknown')} `
                + `promptChars=${Number.isFinite(Number(relayMeta.promptChars)) ? String(Number(relayMeta.promptChars)) : 'null'} `
                + `agentPromptChars=${Number.isFinite(Number(relayMeta.agentPromptChars)) ? String(Number(relayMeta.agentPromptChars)) : 'null'} `
                + `promptFilePath=${String(relayMeta.promptFilePath || '') || 'null'} `
                + `attemptedCommand=${String(relayMeta.attemptedCommand || '') || 'null'} `
                + `error=${String(relayMeta.localRunError || relayMeta.error || '') || 'null'}`
            );
            if (!shouldLogCliCodePlannerInteraction()) {
                if (String(relayMeta.promptPreview || '').trim()) {
                    this.log(`cli_extractor_relay_interaction prompt=${String(relayMeta.promptPreview).slice(0, 800)}`);
                }
                if (String(relayMeta.answerPreview || '').trim()) {
                    this.log(`cli_extractor_relay_result answer=${String(relayMeta.answerPreview).slice(0, 1200)}`);
                }
            }
            if (Array.isArray(relayMeta.localRunLogs) && relayMeta.localRunLogs.length > 0) {
                for (const line of relayMeta.localRunLogs.slice(0, 8)) {
                    this.log(`cli_extractor_relay_log ${String(line || '').slice(0, 300)}`);
                }
            }
            if (Array.isArray(relayMeta.stageAttempts) && relayMeta.stageAttempts.length > 0) {
                this.log(`cli_extractor_relay_stage_attempts count=${relayMeta.stageAttempts.length}`);
            }
        }
        const domCleanerMeta = result?.result?.output?.metadata?.cliDomCleaner;
        if (domCleanerMeta && typeof domCleanerMeta === 'object') {
            await withSpan('cli.bridge_dom_cleaner', {
                'domcleaner.ok': Boolean(domCleanerMeta.ok),
                'domcleaner.final_attempt': Number(domCleanerMeta.finalAttempt || 0)
            }, async () => {
            const modelStr = `${String(domCleanerMeta.model?.provider || '')}/${String(domCleanerMeta.model?.modelName || '')}`;
            this._events.domCleanerStart({ model: modelStr, attempt: domCleanerMeta.finalAttempt || 0 });
            this.log(
                `cli_domcleaner ok=${String(Boolean(domCleanerMeta.ok))} `
                + `finalAttempt=${Number(domCleanerMeta.finalAttempt || 0)} `
                + `model=${modelStr}`
            );
            const convo = Array.isArray(domCleanerMeta.conversation) ? domCleanerMeta.conversation : [];
            for (const item of convo.slice(0, 8)) {
                const kind = String(item?.kind || '').toLowerCase();
                const text = String(item?.text || '').slice(0, 2000);
                if (kind === 'request') this.log(`cli_domcleaner_interaction prompt=${text}`);
                else if (kind === 'response') this.log(`cli_domcleaner_result answer=${text}`);
            }
            this._events.domCleanerEnd({ ok: Boolean(domCleanerMeta.ok), attempt: domCleanerMeta.finalAttempt || 0 });
            });
        }
        if (!bridgeActionExecutor && !bridgeGenericWebTask && !cliExtractorResult.skipped) {
            this._events.deferredExtractorEnd({
                ok: Boolean(cliExtractorResult.ok),
                applied: Boolean(cliExtractorResult.applied),
                rowCount: cliExtractorResult.rowCount,
                columnCount: cliExtractorResult.columnCount,
                error: cliExtractorResult.error
            });
        }
        if (!bridgeActionExecutor && !bridgeGenericWebTask && !cliExtractorResult.ok && !cliExtractorResult.skipped) {
            this.log(
                `cli_extractor_failed error=${String(cliExtractorResult.error || 'cli_extractor_failed').slice(0, 240)}`
            );
            if (String(result?.status || '').toLowerCase() === 'completed') {
                result.status = 'failed';
                result.error = {
                    ...(result.error && typeof result.error === 'object' ? result.error : {}),
                    message: String(cliExtractorResult.error || 'cli_extractor_failed'),
                    code: 'cli_extractor_failed'
                };
            }
        } else if (!bridgeActionExecutor && !bridgeGenericWebTask && cliExtractorResult.applied) {
            this.log(
                `cli_extractor_applied columns=${cliExtractorResult.columnCount} rows=${cliExtractorResult.rowCount}`
            );
            try {
                writeSkillMemoryHint({
                    workspaceDir: this.workspaceDir || config.workspaceDir,
                    taskKind: String(taskSpec?.kind || ''),
                    goal: String(result?.taskPayload?.goal || result?.taskPayload?.taskGoal || ''),
                    patternKey: `extractor_${String(result?.taskType || 'bridge').replace(/[^a-z0-9]/gi, '_').toLowerCase()}`,
                    hint: `columns=${cliExtractorResult.columnCount};rows=${cliExtractorResult.rowCount};mode=deferred_cli`
                });
            } catch {
                // Non-fatal memory write.
            }
        }
        const completed = String(result?.status || '').toLowerCase() === 'completed';
        if (completed) {
            clearTaskProgress({ workspaceDir: this.workspaceDir, taskId: String(taskSpec?.taskId || '') });
        } else {
            writeTaskProgress({
                workspaceDir: this.workspaceDir,
                taskId: String(taskSpec?.taskId || ''),
                kind: String(taskSpec?.kind || ''),
                stage: 'bridge_wait',
                failureSnapshot: {
                    status: result?.status || 'unknown',
                    error: String(result?.error?.message || '').slice(0, 500)
                }
            });
        }
        this.log(
            `task_end kind=${String(taskSpec?.kind || '')} taskId=${String(taskSpec?.taskId || '')} `
            + `ok=${String(completed)} `
            + `bridgeTaskSessionId=${String(result?.taskSessionId || '')}`
        );
        return {
            ok: completed,
            taskId: String(taskSpec?.taskId || ''),
            kind: String(taskSpec?.kind || TASK_KIND.BROWSER_EXTENSION),
            executedCount: 1,
            executions: [],
            meta: { taskSessionId: result?.taskSessionId || null, status: result?.status || null },
            bridgeTask: result,
            cliExtractor: cliExtractorResult,
            replayDomContext
        };
        });
    }

    async executeQueuedTask({ taskSpec, execute }) {
        if (config.agentRuntimeEnabled) {
            await this.runtime.runSession({
                sessionId: String(taskSpec?.taskId || `queued-runtime-${Date.now()}`),
                metadata: { kind: String(taskSpec?.kind || ''), queued: true },
                input: { mode: 'execute_queued_task' }
            });
        }
        this.log(
            `task_start kind=${String(taskSpec?.kind || '')} taskId=${String(taskSpec?.taskId || '')} `
            + `path=queued_execute`
        );
        const result = await execute();
        this.logMultiline('relay_stdout ', result?.stdout || '');
        this.logMultiline('relay_stderr ', result?.stderr || '');
        this.log(
            `task_end kind=${String(taskSpec?.kind || '')} taskId=${String(taskSpec?.taskId || '')} `
            + `ok=${String(Number(result?.code ?? 1) === 0)}`
        );
        return {
            ok: Number(result?.code ?? 1) === 0,
            taskId: String(taskSpec?.taskId || ''),
            kind: String(taskSpec?.kind || TASK_KIND.WEB_CLI_RELAY),
            executedCount: 1,
            executions: [{
                code: Number(result?.code ?? 1),
                stdout: String(result?.stdout || ''),
                stderr: String(result?.stderr || '')
            }],
            relayResult: result
        };
    }
}

