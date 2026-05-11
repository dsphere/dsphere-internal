/**
 * Orchestrator Runtime — Task 4 SP3 full integration (dsphere V1).
 *
 * Entrypoint that `dsphere-cli/src/runner/jobPoller.js`
 * `processOneDsphereOrchestratorJob()` dynamically imports after leasing an
 * orchestrator task. SP3 wires the three stages end-to-end:
 *
 *   Stage 1 — prepareWorkspace()           (Task 3)
 *   Stage 2 — spawnClaudeStream / spawnClaudeInteractive  (Task 4 SP2 bodies)
 *   Stage 3 — stream messages back via api.appendOrchestratorMessage  (this file)
 *
 * Contract with the jobPoller (do not break — Task 2 already wires this):
 *   - Module exports `runOrchestratorTask({ job, api })`.
 *   - `job` is the lease response shape from
 *     `server/modules/dsphere_cli/orchestrator/dspherecli.orchestrator.service.js#leaseNextOrchestratorJob`:
 *       { taskId, runId, taskType, title, specJson, interactionMode,
 *         followUpPrompt?, priorSessionId? }
 *     followUpPrompt and priorSessionId are populated on continuation runs
 *     (previously queued by addOrchestratorFollowUp Path A) so the runtime
 *     can feed claude the user's follow-up text plus --resume <sid>. Both
 *     are null on the initial lease.
 *   - `api` is the apiClient instance, with at least:
 *       updateOrchestratorTaskStatus({ taskId, status })
 *       appendOrchestratorMessage({ taskId, runId, msgType, contentJson })
 *       completeOrchestratorRun({ runId, status, costTokensIn?, costTokensOut?, costUsd? })
 *
 * Preparer paths: from `job.orchestratorEnvironment` on the lease — the server
 * derives these from the task's `cli_runtime_id` (DSphereCLI runtime OS) plus
 * the user's Technical Center runner-workspace (`job_folder_path` per host OS),
 * with env fallbacks when unset. Same shape as before; only the source of truth
 * moved off a separate DB-backed "orchestrator environment" screen.
 * Executor (Claude) config still uses env + optional `job.runnerCredential`.
 *
 * On failure the jobPoller catches and marks the task `failed`, so this
 * module is free to throw — the channel wiring stays observable.
 */

import { config } from '../config.js';
import { prepare as prepareWorkspace } from './workspacePreparer.js';
import { spawnClaudeInteractive } from './claudeInteractiveLauncher.js';
import { resolveCodeAgentOpsByType } from '../agent/codeAgentOps/index.js';
import { toMsgTypeEnum } from './canonicalMessage.js';

const trimOrEmpty = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * First non-empty spec field (trimmed). Matches claudeStreamExecutor `buildWebModeArgs`
 * so `user_requirement: "  "` cannot mask `goal`.
 */
const firstMeaningfulSpecString = (spec, keys) => {
    if (!spec || typeof spec !== 'object') return '';
    for (const k of keys) {
        const v = spec[k];
        if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
};

/**
 * If the lease omitted `title` but `spec_json.goal` (etc.) exists — e.g. legacy rows —
 * derive a display title so workspacePreparer and logs are consistent with the web UI.
 */
const normalizeLeasedJob = (j) => {
    if (!j || typeof j !== 'object') return j;
    if (j.title != null && String(j.title).trim()) {
        return { ...j, title: String(j.title).trim() };
    }
    const spec = j.specJson && typeof j.specJson === 'object' ? j.specJson : {};
    const g = firstMeaningfulSpecString(spec, ['goal', 'user_requirement', 'initial_prompt']);
    if (g) {
        return { ...j, title: g.split('\n')[0].trim().slice(0, 256) };
    }
    return j;
};

/**
 * Build the workspacePreparer config from the lease (`orchestratorEnvironment`)
 * with {@link config} fallbacks. Paths are configured in the web app per
 * user/tenant — env overrides for these fields are no longer read here.
 */
const buildPreparerConfig = (job = {}) => {
    const o = job?.orchestratorEnvironment && typeof job.orchestratorEnvironment === 'object'
        ? job.orchestratorEnvironment
        : {};
    return {
        workspaceRootDir: trimOrEmpty(o.workspaceRootDir) || config.workspaceRootDir,
        knowledgeRootDir: trimOrEmpty(o.knowledgeRootDir) || config.knowledgeRootDir,
        skillCacheRootDir: trimOrEmpty(o.skillCacheRootDir) || config.skillCacheRootDir,
        skillMarketRepo: trimOrEmpty(o.skillMarketRepo) || config.skillMarketRepo,
    };
};

/**
 * Build the executor config slice from env. Task 8 will fold these into
 * `dsphere-cli/src/config.js` proper. Until then, env vars are the source of
 * truth so the runner / smoke harness can override without code changes.
 *
 * `claudeCustomEnv` accepts a JSON object string in DSPHERE_CLAUDE_CUSTOM_ENV
 * (e.g. '{"FOO":"bar"}'); malformed JSON is silently ignored.
 */
const readEnvExecutorConfig = () => {
    let claudeCustomEnv;
    const customRaw = process.env.DSPHERE_CLAUDE_CUSTOM_ENV;
    if (customRaw && customRaw.trim()) {
        try {
            const parsed = JSON.parse(customRaw);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                claudeCustomEnv = parsed;
            }
        } catch {
            // ignore — malformed custom env is non-fatal
        }
    }
    return {
        claudeApiKey: process.env.ANTHROPIC_API_KEY
            || process.env.ANTHROPIC_AUTH_TOKEN
            || process.env.DSPHERE_CLAUDE_API_KEY
            || '',
        claudeBaseUrl: process.env.ANTHROPIC_BASE_URL || process.env.DSPHERE_CLAUDE_BASE_URL || undefined,
        claudeModel: process.env.DSPHERE_CLAUDE_MODEL || undefined,
        claudeCustomEnv,
    };
};

/**
 * Resolve executor config for a specific lease. `lease.runnerCredential`
 * (populated by the server's per-task lookup) takes precedence over env
 * when present. Exported for unit testing.
 *
 * @param {{ runnerCredential?: null | { apiKey: string, baseUrl: string, model: string } }} job
 */
export const buildExecutorConfigForJob = (job = {}) => {
    const base = readEnvExecutorConfig();
    const cred = job?.runnerCredential;
    if (!cred || typeof cred !== 'object') return base;
    return {
        ...base,
        claudeApiKey: cred.apiKey || base.claudeApiKey,
        claudeBaseUrl: cred.baseUrl || base.claudeBaseUrl,
        claudeModel: cred.model || base.claudeModel,
    };
};

/**
 * Run a single orchestrator task end-to-end.
 *
 * @param {object} params
 * @param {object} params.job - lease response from Task 2
 * @param {object} params.api - apiClient instance (see header for required methods)
 * @returns {Promise<void>}
 */
export async function runOrchestratorTask({ job: rawJob, api } = {}) {
    const job = normalizeLeasedJob(rawJob);
    if (!job?.taskId) {
        throw new Error('runOrchestratorTask: job.taskId is required');
    }
    if (!api || typeof api.updateOrchestratorTaskStatus !== 'function') {
        throw new Error('runOrchestratorTask: api.updateOrchestratorTaskStatus is required');
    }

    const preparerConfig = buildPreparerConfig(job);
    const executorConfig = buildExecutorConfigForJob(job);

    // FU-T5-01 / FU-T6-PROGRESS-01 — Task 8 SP3. Wire workspacePreparer
    // milestones back to the server via the existing message channel so the
    // WS hub can fan out `task.preparing.progress` frames. The server side
    // (appendOrchestratorMessage) detects `msg_type='progress'` and calls
    // wsHub.broadcastPreparingProgress in addition to persisting the row.
    // Failure is non-fatal: telemetry must never sink the workspace prep.
    const onProgress = async (step) => {
        if (typeof api.appendOrchestratorMessage !== 'function') return;
        try {
            await api.appendOrchestratorMessage({
                taskId: job.taskId,
                runId: job.runId,
                msgType: 'progress',
                contentJson: { step },
            });
        } catch (err) {
            console.warn('[orchestratorRuntime] progress append failed (non-fatal):', err?.message || err);
        }
    };

    // Stage 1 — prepare the workspace.
    const workspaceInfo = await prepareWorkspace(job, { ...preparerConfig, onProgress });

    // Move the task into agent_running before spawning claude. Failure here is
    // non-fatal (jobPoller will mark failed via its outer catch if needed).
    try {
        await api.updateOrchestratorTaskStatus({ taskId: job.taskId, status: 'agent_running' });
    } catch (err) {
        console.warn('[orchestratorRuntime] updateOrchestratorTaskStatus(agent_running) failed:', err?.message || err);
    }

    // Stage 2 — branch on interaction mode.
    if (job.interactionMode === 'terminal') {
        const r = await spawnClaudeInteractive(job, workspaceInfo, executorConfig);
        if (typeof api.completeOrchestratorRun === 'function') {
            try {
                await api.completeOrchestratorRun({
                    runId: job.runId,
                    status: r.exitCode === 0 ? 'succeeded' : 'failed',
                });
            } catch (err) {
                console.warn('[orchestratorRuntime] completeOrchestratorRun(terminal) failed:', err?.message || err);
            }
        }
        try {
            await api.updateOrchestratorTaskStatus({ taskId: job.taskId, status: 'agent_exited' });
        } catch (err) {
            console.warn('[orchestratorRuntime] updateOrchestratorTaskStatus(agent_exited) failed:', err?.message || err);
        }
        return;
    }

    // Stage 2 (web) — dispatch to the agent's ops.runStream. The ops layer owns
    // the actual spawn + normalization; the runtime just forwards canonical
    // frames to the server via appendOrchestratorMessage.
    const agentType = job.agentType || 'claude_code';
    const ops = resolveCodeAgentOpsByType(agentType);
    if (!ops || typeof ops.runStream !== 'function') {
        throw new Error(`orchestratorRuntime: no runStream-capable ops for agent_type=${agentType}`);
    }

    const onCanonical = async (canonicalEvent) => {
        if (typeof api.appendOrchestratorMessage !== 'function') return;
        try {
            await api.appendOrchestratorMessage({
                taskId: job.taskId,
                runId: job.runId,
                msgType: toMsgTypeEnum(canonicalEvent.kind),
                contentJson: canonicalEvent,
            });
        } catch (err) {
            // Backpressure surface: log and continue. Drops a single
            // message rather than crashing the whole run.
            console.warn('[orchestratorRuntime] appendOrchestratorMessage failed:', err?.message || err);
        }
    };

    // Multi-turn: when the server lease returns a follow-up user text + a
    // prior session id, this run is a continuation of an earlier claude
    // session. We hand the follow-up text to the agent as the prompt and
    // forward the prior session id so the executor can spawn claude with
    // --resume <sid>. On the initial lease both fields are null and we
    // fall back to spec_json.goal / title — same shape as the V1 initial
    // run. Threading `priorSessionId` via specJson.resume_session_id keeps
    // the executor signature unchanged (it already honors that key).
    const isFollowUp = typeof job?.followUpPrompt === 'string' && job.followUpPrompt.trim().length > 0;
    const runPrompt = isFollowUp
        ? job.followUpPrompt
        : (
            firstMeaningfulSpecString(job?.specJson, ['initial_prompt', 'user_requirement', 'goal'])
            || (typeof job?.title === 'string' && job.title.trim() ? job.title : '')
        );
    const jobForOps = job?.priorSessionId
        ? { ...job, specJson: { ...(job.specJson || {}), resume_session_id: job.priorSessionId } }
        : job;

    const result = await ops.runStream({
        prompt: runPrompt,
        cwd: workspaceInfo.workspacePath,
        workspaceInfo,
        job: jobForOps,
        executorConfig,
        onCanonical,
    });

    // A clean exit (code 0) is NOT sufficient to call the run succeeded —
    // claude exits 0 even when it emitted an error-subtype `result` line
    // (invalid --resume, rate limit, API error). We downgrade to failed so
    // the UI surfaces the error to the user and a subsequent follow-up
    // won't try to --resume a non-existent session.
    const runSucceeded = result.exitCode === 0 && !result.resultIsError;
    if (!runSucceeded && result.resultIsError && typeof api.appendOrchestratorMessage === 'function') {
        // Persist the error body as an explicit canonical `error` frame so
        // the UI has something to render instead of a silent agent_exited.
        try {
            await api.appendOrchestratorMessage({
                taskId: job.taskId,
                runId: job.runId,
                msgType: 'result',
                contentJson: {
                    kind: 'final_answer',
                    subtype: 'error',
                    text: result.resultErrorText || 'agent reported an error',
                },
            });
        } catch (err) {
            console.warn('[orchestratorRuntime] error frame append failed:', err?.message || err);
        }
    }
    if (typeof api.completeOrchestratorRun === 'function') {
        try {
            await api.completeOrchestratorRun({
                runId: job.runId,
                status: runSucceeded ? 'succeeded' : 'failed',
                costTokensIn: result.usage?.input_tokens,
                costTokensOut: result.usage?.output_tokens,
                costUsd: result.cost,
                // Only persist sessionId on a clean succeeded run — a failed
                // run's session is not safe to --resume from.
                sessionId: runSucceeded ? result.sessionId : null,
            });
        } catch (err) {
            console.warn('[orchestratorRuntime] completeOrchestratorRun(web) failed:', err?.message || err);
        }
    }

    try {
        await api.updateOrchestratorTaskStatus({ taskId: job.taskId, status: 'agent_exited' });
    } catch (err) {
        console.warn('[orchestratorRuntime] updateOrchestratorTaskStatus(agent_exited) failed:', err?.message || err);
    }
}

export const __internal = {
    buildPreparerConfig,
    readEnvExecutorConfig,
};
