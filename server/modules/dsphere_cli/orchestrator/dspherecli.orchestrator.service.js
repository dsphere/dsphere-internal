/**
 * dspherecli.orchestrator.service
 *
 * V3 Agent Orchestrator server-side service. Backs the new
 * `dsphereOrchestrator` jobPoller channel (Task 2 of the dsphere V1 plan).
 *
 * Responsibilities:
 *   - createOrchestratorTask: insert ao_tasks row with tenant scoping
 *   - leaseNextOrchestratorJob: pick oldest pending task scoped by tenant,
 *     transactionally create ao_runs row, flip task status to preparing
 *   - updateOrchestratorTaskStatus: drive task lifecycle (terminal cascades runs)
 *   - appendOrchestratorMessage: append to ao_task_messages with monotonic per-task seq
 *     (race-safe via SELECT FOR UPDATE on parent ao_tasks row, see FOLLOWUP-03)
 *   - completeOrchestratorRun: finalize run row with status + cost
 *
 * ARCH-22 / TC-TENANT-04:
 *   Every path requires a non-empty tenant id. Controller resolves tenant via
 *   getTenantIdFromRequest + requireTenantId before calling these functions.
 */

import { randomUUID } from 'crypto';
import { spawn } from 'child_process';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import pool from '../../../db.js';
import { requireTenantId } from '../../../utils/tenantScope.js';
import { wsHub } from './dspherecli.orchestrator.ws.js';
import { pickEndpoint, AGENT_DIALECT } from '../../../utils/aiModelHelper.js';
import { selectClaudeRunnerCredentialForTask } from '../runner/dspherecli.runner.credential.service.js';
import {
    resolveOrchestratorEnvironmentForTask,
    resolveWorkspaceRootDirForTask,
} from './orchestratorEnvironmentFromRuntime.service.js';

const TERMINAL_STATUSES = new Set(['archived', 'cancelled', 'failed']);

/** Strict `column = ?` fragment; `t` must already be validated via requireTenantId. */
const tenantEq = (column, t) => ({ sql: `${column} = ?`, params: [t] });

/**
 * Runtime / vibe agent lookup: tenant-scoped row OR legacy shared row (`tenant_id` NULL).
 * Does not write NULL tenant ids — only broadens SELECT for runner fixtures.
 */
const runtimeOrSharedTenantSql = (column, tenantId, ctx) => {
    const t = requireTenantId(tenantId, ctx);
    return { sql: `(${column} = ? OR ${column} IS NULL)`, params: [t] };
};

const SUPPORTED_VIBE_ORCH_AGENT = new Set(['claude_code', 'cursor']);

/**
 * Create a new orchestrator task in pending state.
 * @param {object} input
 * @param {number|string} input.userId - required, user that owns the task
 * @param {string} input.taskType
 * @param {string} input.title
 * @param {object} [input.specJson]
 * @param {'web'|'terminal'} [input.interactionMode='web']
 * @param {string|null} [input.parentTaskId=null]
 * @param {string|null|undefined} input.tenantId - persisted to ao_tasks.tenant_id (required non-empty)
 * @param {string} input.cliRuntimeId - dsphere_cli_runtime id (runner OS profile for path resolution)
 * @param {string} input.vibeCodeAgentId - vibe_code_agents.id (determines agent_type)
 * @returns {Promise<{ id: string, status: 'pending' }>}
 */
export async function createOrchestratorTask({
    userId,
    taskType,
    title,
    specJson = {},
    interactionMode = 'web',
    parentTaskId = null,
    tenantId,
    cliRuntimeId,
    vibeCodeAgentId,
}) {
    if (!userId) throw new Error('userId is required');
    if (!taskType) throw new Error('taskType is required');
    if (!title) throw new Error('title is required');
    if (!cliRuntimeId || !String(cliRuntimeId).trim()) {
        const e = new Error('cli_runtime_id is required');
        e.code = 'RUNTIME_VALIDATION';
        throw e;
    }
    if (!vibeCodeAgentId || !String(vibeCodeAgentId).trim()) {
        const e = new Error('vibe_code_agent_id is required');
        e.code = 'AGENT_VALIDATION';
        throw e;
    }

    const scopedTenantId = requireTenantId(tenantId, 'createOrchestratorTask');
    const rtf = runtimeOrSharedTenantSql('r.tenant_id', scopedTenantId, 'createOrchestratorTask.runtime');
    const [rtRows] = await pool.execute(
        `SELECT r.id
           FROM dsphere_cli_runtime r
          WHERE r.id = ?
            AND ${rtf.sql}
          LIMIT 1`,
        [String(cliRuntimeId).trim(), ...rtf.params],
    );
    if (!rtRows || rtRows.length === 0) {
        const e = new Error('cli_runtime not found for tenant');
        e.code = 'RUNTIME_VALIDATION';
        throw e;
    }

    const vtfA = runtimeOrSharedTenantSql('vca.tenant_id', scopedTenantId, 'createOrchestratorTask.vibe');
    const [agentRows] = await pool.execute(
        `SELECT vca.id, vca.agent_type
           FROM vibe_code_agents vca
          WHERE vca.id = ?
            AND vca.user_id = ?
            AND ${vtfA.sql}
          LIMIT 1`,
        [String(vibeCodeAgentId).trim(), Number(userId), ...vtfA.params],
    );
    if (!agentRows || agentRows.length === 0) {
        const e = new Error('vibe code agent not found for user/tenant');
        e.code = 'AGENT_VALIDATION';
        throw e;
    }
    const agentType = String(agentRows[0].agent_type || '').trim() || 'claude_code';
    if (!SUPPORTED_VIBE_ORCH_AGENT.has(agentType)) {
        const e = new Error(`vibe code agent type not supported for orchestrator: ${agentType}`);
        e.code = 'AGENT_VALIDATION';
        throw e;
    }

    const effectiveMode = interactionMode || 'web';
    if (agentType === 'cursor' && effectiveMode === 'terminal') {
        const e = new Error('cursor agent does not support terminal interaction mode in V1');
        e.code = 'MODE_VALIDATION';
        throw e;
    }

    const mergedSpec = { ...specJson, vibe_code_agent_id: String(vibeCodeAgentId).trim() };

    // Cursor uses its own model configuration (no third-party base_url/api_key)
    // and its own CLI login, so spec_json.model_id is NOT required there.
    if (agentType === 'claude_code') {
        const modelId = String(specJson?.model_id || '').trim();
        if (!modelId) {
            const e = new Error('model_id is required');
            e.code = 'MODEL_VALIDATION';
            throw e;
        }
        const requiredDialect = AGENT_DIALECT[agentType] || 'anthropic';
        const [modelRows] = await pool.query(
            `SELECT id, is_active, endpoints
               FROM ai_model_configs
              WHERE id = ?
              LIMIT 1`,
            [modelId]
        );
        if (!modelRows || modelRows.length === 0 || !modelRows[0].is_active) {
            const e = new Error('selected model is not available');
            e.code = 'MODEL_VALIDATION';
            throw e;
        }
        if (!pickEndpoint(modelRows[0], requiredDialect)) {
            const e = new Error(`selected model is not compatible with ${agentType}`);
            e.code = 'MODEL_VALIDATION';
            throw e;
        }
    }

    const id = randomUUID();
    const spec = JSON.stringify(mergedSpec || {});
    await pool.execute(
        `INSERT INTO ao_tasks
            (id, tenant_id, user_id, task_type, title, spec_json, status,
             interaction_mode, parent_task_id, runner_location, runner_ref,
             agent_type, cli_runtime_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, 'local', 'local', ?, ?, NOW(), NOW())`,
        [id, scopedTenantId, userId, taskType, title, spec, effectiveMode, parentTaskId, agentType, String(cliRuntimeId).trim()]
    );
    return { id, status: 'pending' };
}

/**
 * Update task metadata using the same validation gates as create.
 * Disallows edits while task is actively preparing/running.
 *
 * @param {object} input
 * @param {string} input.taskId
 * @param {string} input.taskType
 * @param {string} input.title
 * @param {object} [input.specJson]
 * @param {'web'|'terminal'} [input.interactionMode='web']
 * @param {string|null|undefined} input.tenantId
 * @param {string} input.cliRuntimeId
 * @param {string} input.vibeCodeAgentId
 * @returns {Promise<{ ok: true, id: string }>}
 */
export async function updateOrchestratorTask({
    taskId,
    taskType,
    title,
    specJson = {},
    interactionMode = 'web',
    tenantId,
    cliRuntimeId,
    vibeCodeAgentId,
}) {
    if (!taskId) throw new Error('taskId is required');
    if (!taskType) throw new Error('taskType is required');
    if (!title) throw new Error('title is required');
    if (!cliRuntimeId || !String(cliRuntimeId).trim()) {
        const e = new Error('cli_runtime_id is required');
        e.code = 'RUNTIME_VALIDATION';
        throw e;
    }
    if (!vibeCodeAgentId || !String(vibeCodeAgentId).trim()) {
        const e = new Error('vibe_code_agent_id is required');
        e.code = 'AGENT_VALIDATION';
        throw e;
    }

    const scopedTenantId = requireTenantId(tenantId, 'updateOrchestratorTask');
    const tf = tenantEq('tenant_id', scopedTenantId);
    const [taskRows] = await pool.execute(
        `SELECT id, user_id, status
           FROM ao_tasks
          WHERE id = ? AND ${tf.sql}
          LIMIT 1`,
        [taskId, ...tf.params]
    );
    if (!taskRows || taskRows.length === 0) {
        const e = new Error('task not found');
        e.code = 'task_not_found';
        throw e;
    }
    const task = taskRows[0];
    if (task.status === 'preparing' || task.status === 'agent_running') {
        const e = new Error('task is running and cannot be edited');
        e.code = 'task_busy';
        throw e;
    }

    const rtf = runtimeOrSharedTenantSql('r.tenant_id', scopedTenantId, 'updateOrchestratorTask.runtime');
    const [rtRows] = await pool.execute(
        `SELECT r.id
           FROM dsphere_cli_runtime r
          WHERE r.id = ?
            AND ${rtf.sql}
          LIMIT 1`,
        [String(cliRuntimeId).trim(), ...rtf.params],
    );
    if (!rtRows || rtRows.length === 0) {
        const e = new Error('cli_runtime not found for tenant');
        e.code = 'RUNTIME_VALIDATION';
        throw e;
    }

    const vtfA = runtimeOrSharedTenantSql('vca.tenant_id', scopedTenantId, 'updateOrchestratorTask.vibe');
    const [agentRows] = await pool.execute(
        `SELECT vca.id, vca.agent_type
           FROM vibe_code_agents vca
          WHERE vca.id = ?
            AND vca.user_id = ?
            AND ${vtfA.sql}
          LIMIT 1`,
        [String(vibeCodeAgentId).trim(), Number(task.user_id), ...vtfA.params],
    );
    if (!agentRows || agentRows.length === 0) {
        const e = new Error('vibe code agent not found for user/tenant');
        e.code = 'AGENT_VALIDATION';
        throw e;
    }
    const agentType = String(agentRows[0].agent_type || '').trim() || 'claude_code';
    if (!SUPPORTED_VIBE_ORCH_AGENT.has(agentType)) {
        const e = new Error(`vibe code agent type not supported for orchestrator: ${agentType}`);
        e.code = 'AGENT_VALIDATION';
        throw e;
    }

    const effectiveMode = interactionMode || 'web';
    if (agentType === 'cursor' && effectiveMode === 'terminal') {
        const e = new Error('cursor agent does not support terminal interaction mode in V1');
        e.code = 'MODE_VALIDATION';
        throw e;
    }

    const mergedSpec = { ...specJson, vibe_code_agent_id: String(vibeCodeAgentId).trim() };
    if (agentType === 'claude_code') {
        const modelId = String(specJson?.model_id || '').trim();
        if (!modelId) {
            const e = new Error('model_id is required');
            e.code = 'MODEL_VALIDATION';
            throw e;
        }
        const requiredDialect = AGENT_DIALECT[agentType] || 'anthropic';
        const [modelRows] = await pool.query(
            `SELECT id, is_active, endpoints
               FROM ai_model_configs
              WHERE id = ?
              LIMIT 1`,
            [modelId]
        );
        if (!modelRows || modelRows.length === 0 || !modelRows[0].is_active) {
            const e = new Error('selected model is not available');
            e.code = 'MODEL_VALIDATION';
            throw e;
        }
        if (!pickEndpoint(modelRows[0], requiredDialect)) {
            const e = new Error(`selected model is not compatible with ${agentType}`);
            e.code = 'MODEL_VALIDATION';
            throw e;
        }
    }

    await pool.execute(
        `UPDATE ao_tasks
            SET task_type = ?,
                title = ?,
                spec_json = ?,
                interaction_mode = ?,
                agent_type = ?,
                cli_runtime_id = ?,
                updated_at = NOW()
          WHERE id = ? AND ${tf.sql}`,
        [
            taskType,
            title,
            JSON.stringify(mergedSpec || {}),
            effectiveMode,
            agentType,
            String(cliRuntimeId).trim(),
            taskId,
            ...tf.params,
        ]
    );
    return { ok: true, id: taskId };
}

/**
 * List active knowledge sources visible to this tenant.
 *
 * Data hygiene guard: only rows with non-null tenant_id are considered valid.
 * NULL-tenant rows are treated as dirty data and ignored.
 * shaped for the CLI lease response. For `git` sources we unpack `gitUrl` +
 * `branch` from `config_json` so the CLI can clone on its own machine. Other
 * source types carry only metadata — they're queried via API at agent runtime
 * (Task 8 SP1 search/fetch endpoints).
 *
 * Intentional design note (updated after V1 review): the clone step lives in
 * the CLI, not the server. Running `git clone` on the server's filesystem
 * doesn't help — the workspace symlink target is on the *CLI machine's* home
 * directory. Earlier iterations ran a server-side clone here; that was wrong
 * and has been removed. The CLI's workspacePreparer now owns ensure-repo.
 */
export async function listKnowledgeSourcesForTenant(tenantId) {
    const effectiveTenantId = requireTenantId(tenantId, 'listKnowledgeSourcesForTenant');
    const [rows] = await pool.execute(
        `SELECT name, source_type, scope, config_json
           FROM ao_knowledge_sources
          WHERE is_active = 1
            AND tenant_id IS NOT NULL
            AND tenant_id = ?
          ORDER BY name ASC`,
        [effectiveTenantId]
    );
    return rows.map((r) => {
        let cfg = r.config_json;
        if (typeof cfg === 'string') {
            try { cfg = JSON.parse(cfg); } catch { cfg = {}; }
        }
        cfg = cfg || {};
        const base = {
            name: r.name,
            sourceType: r.source_type,
            scope: r.scope,
        };
        if (r.source_type === 'git') {
            return {
                ...base,
                gitUrl: cfg.git_url || cfg.url || null,
                branch: cfg.branch || 'main',
            };
        }
        return base;
    });
}

/**
 * Lease the oldest pending task scoped by tenant. Atomically:
 *   1. SELECT ... FOR UPDATE the oldest pending row matching tenant
 *   2. INSERT ao_runs row in 'queued' state with same tenant_id
 *   3. UPDATE ao_tasks.status = 'preparing', current_run_id = new run id
 * Returns null when no pending task is available for this tenant.
 *
 * @param {object} input
 * @param {string} input.daemonId
 * @param {string} input.agentId
 * @param {object} [input.capabilities]
 * @param {string|null|undefined} input.tenantId
 * @returns {Promise<null|{ taskId, runId, taskType, title, specJson, interactionMode }>}
 */
export async function leaseNextOrchestratorJob({
    daemonId,
    agentId,
    capabilities: _capabilities = {},
    tenantId
}) {
    if (!daemonId) throw new Error('daemonId is required');
    if (!agentId) throw new Error('agentId is required');

    const leaseTenantId = requireTenantId(tenantId, 'leaseNextOrchestratorJob');

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const tf = tenantEq('tenant_id', leaseTenantId);
        const [rows] = await conn.execute(
            `SELECT id, user_id, task_type, title, spec_json, interaction_mode, tenant_id, agent_type, current_run_id, cli_runtime_id
             FROM ao_tasks
             WHERE status = 'pending' AND ${tf.sql}
             ORDER BY created_at ASC
             LIMIT 1
             FOR UPDATE`,
            tf.params
        );
        if (rows.length === 0) {
            await conn.commit();
            return null;
        }
        const task = rows[0];
        const leasedRowTenantId = requireTenantId(task.tenant_id, 'leaseNextOrchestratorJob.taskRow');

        // Reuse an existing queued ao_runs row when a follow-up (Path A in
        // addOrchestratorFollowUp) already created one. Otherwise the lease
        // would INSERT a fresh run and orphan the follow-up's user message,
        // which is exactly the context-loss bug that made each follow-up
        // start a brand-new claude session with the original goal.
        let runId = null;
        let reusedExistingRun = false;
        if (task.current_run_id) {
            const [runRows] = await conn.execute(
                `SELECT id, status FROM ao_runs WHERE id = ? FOR UPDATE`,
                [task.current_run_id]
            );
            if (runRows.length > 0 && runRows[0].status === 'queued') {
                runId = runRows[0].id;
                reusedExistingRun = true;
                // Adopt the caller's agent_id/daemon_id in case the runner
                // that picks up the follow-up is different from whoever
                // created the queued row. ao_runs.agent_id is NOT NULL so
                // we can only update, not clear.
                await conn.execute(
                    `UPDATE ao_runs
                        SET agent_id = ?, daemon_id = ?
                      WHERE id = ?`,
                    [agentId, daemonId, runId]
                );
            }
        }
        if (!reusedExistingRun) {
            runId = randomUUID();
            await conn.execute(
                `INSERT INTO ao_runs
                    (id, tenant_id, user_id, task_id, agent_id, daemon_id, status, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, 'queued', NOW())`,
                [runId, leasedRowTenantId, task.user_id, task.id, agentId, daemonId]
            );
        }

        // Drain any follow-up prompts that were buffered on the task while
        // no agent was bound (see `addOrchestratorFollowUp` path B). Persist
        // each as a user message on the freshly-created run and strip them
        // off spec_json in the same transaction.
        let parsedSpec = task.spec_json;
        if (typeof parsedSpec === 'string') {
            try { parsedSpec = JSON.parse(parsedSpec); } catch { parsedSpec = {}; }
        }
        const pendingFollowUps = Array.isArray(parsedSpec?.pending_follow_ups)
            ? parsedSpec.pending_follow_ups
            : [];
        if (pendingFollowUps.length > 0) {
            let maxSeq = 0;
            const [seqRows] = await conn.execute(
                'SELECT COALESCE(MAX(seq), 0) AS maxSeq FROM ao_task_messages WHERE task_id = ?',
                [task.id]
            );
            maxSeq = Number(seqRows[0]?.maxSeq || 0);
            for (const item of pendingFollowUps) {
                const prompt = typeof item?.prompt === 'string' ? item.prompt : '';
                if (!prompt) continue;
                maxSeq += 1;
                await conn.execute(
                    `INSERT INTO ao_task_messages
                        (tenant_id, user_id, task_id, run_id, seq, msg_type, content_json, created_at)
                     VALUES (?, ?, ?, ?, ?, 'user', ?, NOW())`,
                    [
                        leasedRowTenantId,
                        task.user_id,
                        task.id,
                        runId,
                        maxSeq,
                        JSON.stringify({ type: 'user', text: prompt, source: 'follow_up' })
                    ]
                );
            }
            const { pending_follow_ups: _drained, ...restSpec } = parsedSpec;
            parsedSpec = restSpec;
            void _drained;
        }

        await conn.execute(
            `UPDATE ao_tasks
                SET status = 'preparing',
                    current_run_id = ?,
                    spec_json = ?,
                    updated_at = NOW()
              WHERE id = ?`,
            [runId, JSON.stringify(parsedSpec || {}), task.id]
        );
        await conn.commit();

        // Knowledge manifest — metadata only. The CLI's workspacePreparer
        // owns the clone/pull step on the user's machine. tenant_id column is
        // the authoritative tenant for the task; use it directly instead of
        // the caller-supplied `tenantId` arg so the attached sources always
        // match the row we actually leased.
        const knowledgeSources = await listKnowledgeSourcesForTenant(leasedRowTenantId);

        // Follow-up context: pick the latest user message attached to THIS
        // run. addOrchestratorFollowUp Path A writes the user's follow-up
        // text to ao_task_messages under the same runId we are now leasing
        // (after the reuse branch above). On an initial lease this query
        // returns no rows — prompt falls back to spec_json.goal in the
        // runtime.
        let followUpPrompt = null;
        const [userMsgRows] = await conn.execute(
            `SELECT content_json
               FROM ao_task_messages
              WHERE task_id = ? AND run_id = ? AND msg_type = 'user'
              ORDER BY seq DESC
              LIMIT 1`,
            [task.id, runId]
        );
        if (userMsgRows.length > 0) {
            let c = userMsgRows[0].content_json;
            if (typeof c === 'string') {
                try { c = JSON.parse(c); } catch { c = null; }
            }
            if (c && typeof c.text === 'string' && c.text.trim()) {
                followUpPrompt = c.text;
            }
        }

        // Prior session anchor for --resume: most recent succeeded run on
        // the same task that actually produced a claude session_id. A
        // missing value is expected on the initial lease (no prior run).
        let priorSessionId = null;
        const [prevRunRows] = await conn.execute(
            `SELECT session_id
               FROM ao_runs
              WHERE task_id = ?
                AND id <> ?
                AND status = 'succeeded'
                AND session_id IS NOT NULL
              ORDER BY created_at DESC
              LIMIT 1`,
            [task.id, runId]
        );
        if (prevRunRows.length > 0 && typeof prevRunRows[0].session_id === 'string') {
            priorSessionId = prevRunRows[0].session_id;
        }

        const effectiveAgentType = task.agent_type || 'claude_code';
        let runnerCredential = null;
        if (effectiveAgentType === 'claude_code') {
            try {
                runnerCredential = await selectClaudeRunnerCredentialForTask(
                    leasedRowTenantId,
                    task.id
                );
            } catch (err) {
                console.warn(
                    `[orchestrator-lease] credential resolution threw unexpectedly: ${err.message}`
                );
                runnerCredential = null;
            }
        }

        const orchestratorEnvironment = await resolveOrchestratorEnvironmentForTask({
            userId: Number(task.user_id),
            tenantId: leasedRowTenantId,
            cliRuntimeId: task.cli_runtime_id != null && String(task.cli_runtime_id).trim() !== ''
                ? String(task.cli_runtime_id)
                : null,
        });

        return {
            taskId: task.id,
            runId,
            taskType: task.task_type,
            title: task.title,
            specJson: parsedSpec,
            interactionMode: task.interaction_mode,
            agentType: effectiveAgentType,
            tenantId: leasedRowTenantId,
            knowledgeSources,
            followUpPrompt,
            priorSessionId,
            runnerCredential,
            orchestratorEnvironment,
        };
    } catch (err) {
        try { await conn.rollback(); } catch { /* ignore */ }
        throw err;
    } finally {
        conn.release();
    }
}

/**
 * Update a task's status. Cascades terminal task statuses to any 'running' runs
 * for that task (succeeded for archived, failed for failed, cancelled for cancelled).
 *
 * @param {object} input
 * @param {string} input.taskId
 * @param {string} input.status
 */
export async function updateOrchestratorTaskStatus({ taskId, status }) {
    if (!taskId) throw new Error('taskId is required');
    if (!status) throw new Error('status is required');

    if (TERMINAL_STATUSES.has(status)) {
        const cascadedRunStatus = status === 'archived'
            ? 'succeeded'
            : status === 'failed' ? 'failed' : 'cancelled';
        await pool.execute(
            `UPDATE ao_runs
                SET status = ?, finished_at = NOW()
              WHERE task_id = ? AND status = 'running'`,
            [cascadedRunStatus, taskId]
        );
    }
    await pool.execute(
        `UPDATE ao_tasks SET status = ?, updated_at = NOW() WHERE id = ?`,
        [status, taskId]
    );

    // Best-effort tenant-scoped broadcast for subscribed Web UI clients.
    // We need tenant_id so subscribe_all listeners can be filtered to their
    // own tenant (see dspherecli.orchestrator.ws.js tenant isolation notes).
    // Status updates are low frequency, so the extra SELECT is acceptable;
    // a read failure must not roll back the status update that already
    // committed above.
    let broadcastTenantId = null;
    try {
        const [rows] = await pool.execute(
            'SELECT tenant_id FROM ao_tasks WHERE id = ?',
            [taskId]
        );
        const raw = rows[0]?.tenant_id;
        if (raw != null && String(raw).trim() !== '') {
            broadcastTenantId = String(raw).trim();
        }
    } catch {
        // Broadcast is best-effort; swallow.
    }
    if (broadcastTenantId) {
        wsHub.broadcastStatusChange(taskId, status, broadcastTenantId);
    }
}

/**
 * Append a message to ao_task_messages with monotonic per-task seq.
 *
 * Race-safety (FOLLOWUP-03):
 *   We open a transaction and SELECT ... FOR UPDATE the parent ao_tasks row
 *   before computing MAX(seq)+1. InnoDB row lock on the parent serializes
 *   concurrent appendMessage calls for the same task. tenant_id is propagated
 *   from the task row so callers don't have to thread it through every call.
 *
 * @param {object} input
 * @param {string} input.taskId
 * @param {string} input.runId
 * @param {string} input.msgType
 * @param {object} [input.contentJson]
 * @param {string|null|undefined} [input.tenantId] - optional override; defaults to task.tenant_id (must be non-empty)
 * @returns {Promise<{ seq: number }>}
 */
export async function appendOrchestratorMessage({
    taskId,
    runId,
    msgType,
    contentJson = {},
    tenantId
}) {
    if (!taskId) throw new Error('taskId is required');
    if (!runId) throw new Error('runId is required');
    if (!msgType) throw new Error('msgType is required');

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        // Lock the parent task row. This serializes seq computation for the
        // same task across concurrent calls without a UNIQUE index on (task_id, seq).
        const [taskRows] = await conn.execute(
            'SELECT tenant_id, user_id FROM ao_tasks WHERE id = ? FOR UPDATE',
            [taskId]
        );
        if (taskRows.length === 0) {
            await conn.rollback();
            throw new Error(`task not found: ${taskId}`);
        }
        const effectiveTenantId = requireTenantId(
            tenantId === undefined ? taskRows[0].tenant_id : tenantId,
            'appendOrchestratorMessage'
        );
        const effectiveUserId = taskRows[0].user_id;
        const [seqRows] = await conn.execute(
            'SELECT COALESCE(MAX(seq), 0) AS maxSeq FROM ao_task_messages WHERE task_id = ?',
            [taskId]
        );
        const seq = Number(seqRows[0].maxSeq || 0) + 1;
        await conn.execute(
            `INSERT INTO ao_task_messages
                (tenant_id, user_id, task_id, run_id, seq, msg_type, content_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
            [effectiveTenantId, effectiveUserId, taskId, runId, seq, msgType, JSON.stringify(contentJson || {})]
        );
        await conn.commit();
        // Broadcast AFTER commit (never inside the transaction). If the
        // transaction had rolled back we would not have reached here, so
        // consumers cannot observe a phantom message. effectiveTenantId
        // was already resolved from the locked task row above.
        wsHub.broadcastAgentMessage(
            taskId,
            { seq, msgType, contentJson },
            effectiveTenantId
        );
        // FU-T5-01 / FU-T6-PROGRESS-01: when the daemon emits a workspace
        // preparer milestone via msg_type='progress', also fan out the
        // dedicated task.preparing.progress WS event so TaskDetailPanel can
        // surface a "clone skills / copy templates / link knowledge" step
        // label under the status badge. The message is still persisted to
        // ao_task_messages (above) so reconnecting clients can see it too.
        // `step` is read from content_json.step; silently skipped when
        // producers send progress without a step string (defensive).
        if (msgType === 'progress') {
            const stepRaw = (contentJson && typeof contentJson === 'object')
                ? contentJson.step
                : null;
            const step = typeof stepRaw === 'string' && stepRaw.length > 0
                ? stepRaw
                : null;
            if (step) {
                wsHub.broadcastPreparingProgress(taskId, step, effectiveTenantId);
            }
        }
        return { seq };
    } catch (err) {
        try { await conn.rollback(); } catch { /* ignore */ }
        throw err;
    } finally {
        conn.release();
    }
}

/**
 * Finalize a run row with terminal status, cost figures, and the agent's
 * session id (used as the --resume anchor for the next follow-up lease).
 *
 * @param {object} input
 * @param {string} input.runId
 * @param {string} input.status - one of queued/running/succeeded/failed/cancelled
 * @param {number|null} [input.costTokensIn]
 * @param {number|null} [input.costTokensOut]
 * @param {number|null} [input.costUsd]
 * @param {string|null} [input.sessionId] - claude/cursor/etc. session id
 *   latched from the agent stream; required for multi-turn --resume.
 *   Undefined or null leaves the column untouched.
 */
export async function completeOrchestratorRun({
    runId,
    status,
    costTokensIn = null,
    costTokensOut = null,
    costUsd = null,
    sessionId
}) {
    if (!runId) throw new Error('runId is required');
    if (!status) throw new Error('status is required');
    if (typeof sessionId === 'string' && sessionId.trim()) {
        await pool.execute(
            `UPDATE ao_runs
                SET status = ?, finished_at = NOW(),
                    cost_tokens_in = ?, cost_tokens_out = ?, cost_usd = ?,
                    session_id = ?
              WHERE id = ?`,
            [status, costTokensIn, costTokensOut, costUsd, sessionId.trim(), runId]
        );
    } else {
        await pool.execute(
            `UPDATE ao_runs
                SET status = ?, finished_at = NOW(),
                    cost_tokens_in = ?, cost_tokens_out = ?, cost_usd = ?
              WHERE id = ?`,
            [status, costTokensIn, costTokensOut, costUsd, runId]
        );
    }
}

/* ─────────────────────────────────────────────────────────────────────────
 * Task 8 SP1 additions:
 *   - listOrchestratorTasks           (FU-T6-LIST-01    read-side list)
 *   - getOrchestratorTaskDetail       (FU-T6-DETAIL-01  read-side detail)
 *   - addOrchestratorFollowUp         (FU-T6-FOLLOWUP-01 user follow-up)
 *   - finishOrchestratorTask          (plan Task 8 Step 3)
 *   - exportOrchestratorTask          (plan Task 8 Step 4)
 *
 * All paths require a non-empty tenant id (requireTenantId).
 * ──────────────────────────────────────────────────────────────────────── */

// H2 rework: allowlist instead of blocklist. Only `agent_exited` (agent loop
// finished but task not yet archived) and `pending` (queued but not yet
// leased) can receive a follow-up.
//
// Explicitly disallowed — and the reason:
//   preparing / agent_running : would race with an in-flight run; the runner
//                              would observe a status flap back to `pending`
//                              mid-run.
//   archived                  : terminal. By design, iterating on an archived
//                              result requires creating a NEW task with
//                              parent_task_id set — that preserves the
//                              artifact history. Reopening an archived task
//                              would re-harvest and produce duplicate
//                              ao_artifacts rows.
//   cancelled / failed        : terminal. Unchanged from the original
//                              blocklist behaviour.
const FOLLOWUP_ALLOWED = new Set(['agent_exited', 'pending']);
const MAX_DETAIL_MESSAGES = 500;
const MAX_INLINE_ARTIFACT_BYTES = 100 * 1024;

const TASK_TYPE_ARTIFACT_MAP = Object.freeze({
    'prd.refine': [
        { filename: 'prd.md', kind: 'prd_md' },
        { filename: 'summary.md', kind: 'summary' }
    ],
    'prd.draft': [
        { filename: 'prd.md', kind: 'prd_md' },
        { filename: 'summary.md', kind: 'summary' }
    ],
    'arch.design': [
        { filename: 'arch.md', kind: 'arch_md' },
        { filename: 'summary.md', kind: 'summary' }
    ],
    'arch.review': [
        { filename: 'arch.md', kind: 'arch_md' },
        { filename: 'summary.md', kind: 'summary' }
    ]
});

/**
 * List orchestrator tasks for a tenant. Supports optional status / task_type
 * filters and a hard upper-bound limit (default 50, max 200).
 *
 * @param {object} input
 * @param {string|null|undefined} input.tenantId
 * @param {string|null} [input.status]
 * @param {string|null} [input.taskType]
 * @param {number}      [input.limit=50]
 * @returns {Promise<Array>} rows from ao_tasks
 */
export async function listOrchestratorTasks({
    tenantId,
    status = null,
    taskType = null,
    limit = 50
} = {}) {
    // L5 rework: belt-and-suspenders — reject non-integer / non-positive
    // inputs up-front so `LIMIT` inlines a known-safe integer. Math.min
    // clamp is retained as the upper-bound guard.
    const parsedLimit = Number.parseInt(limit, 10);
    const effectiveLimit = Number.isInteger(parsedLimit) && parsedLimit > 0
        ? Math.min(200, parsedLimit)
        : 50;
    const listTid = requireTenantId(tenantId, 'listOrchestratorTasks');
    const tf = tenantEq('tenant_id', listTid);
    const clauses = [tf.sql];
    const params = [...tf.params];
    if (status) {
        clauses.push('status = ?');
        params.push(status);
    }
    if (taskType) {
        clauses.push('task_type = ?');
        params.push(taskType);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    // LIMIT must be inlined — mysql2 prepared statements refuse `?` for LIMIT.
    const [rows] = await pool.execute(
        `SELECT id, tenant_id, workflow_instance_id, parent_task_id, user_id,
                task_type, title, spec_json, status, current_run_id,
                workspace_path, interaction_mode, runner_location, runner_ref,
                workspace_spec_json, environment_ref, agent_type, cli_runtime_id,
                created_at, updated_at
           FROM ao_tasks
           ${where}
           ORDER BY updated_at DESC
           LIMIT ${effectiveLimit}`,
        params
    );
    return rows.map(normalizeTaskRow);
}

/**
 * Return a single task's detail view: task row, all runs, recent messages,
 * and all artifacts. 404 semantics are handled by the caller (controller
 * returns { task: null, ... } → 404) — service returns null when the task
 * does not exist OR exists under a different tenant.
 *
 * @param {object} input
 * @param {string}       input.taskId
 * @param {string|null|undefined} input.tenantId
 * @returns {Promise<null|{task, runs, messages, artifacts}>}
 */
export async function getOrchestratorTaskDetail({ taskId, tenantId }) {
    if (!taskId) throw new Error('taskId is required');
    const detailTid = requireTenantId(tenantId, 'getOrchestratorTaskDetail');
    const tf = tenantEq('tenant_id', detailTid);
    const [taskRows] = await pool.execute(
        `SELECT id, tenant_id, workflow_instance_id, parent_task_id, user_id,
                task_type, title, spec_json, status, current_run_id,
                workspace_path, interaction_mode, runner_location, runner_ref,
                workspace_spec_json, environment_ref, agent_type, cli_runtime_id,
                created_at, updated_at
           FROM ao_tasks
          WHERE id = ? AND ${tf.sql}`,
        [taskId, ...tf.params]
    );
    if (taskRows.length === 0) return null;

    // ARCH-22: every child read also filters by tenant_id. Defense-in-depth
    // in case a task_id collides across tenants (UUIDs make this astronomical
    // but explicit filtering is cheap and ungameable).
    const [runs] = await pool.execute(
        `SELECT id, tenant_id, task_id, agent_id, daemon_id, session_id, pid,
                status, started_at, finished_at, skills_snapshot_json,
                plugin_snapshot_json, rules_snapshot_json, cost_tokens_in,
                cost_tokens_out, cost_usd, created_at
           FROM ao_runs
          WHERE task_id = ? AND ${tf.sql}
          ORDER BY created_at ASC`,
        [taskId, ...tf.params]
    );
    const [messages] = await pool.execute(
        `SELECT id, tenant_id, task_id, run_id, seq, msg_type, content_json, created_at
           FROM ao_task_messages
          WHERE task_id = ? AND ${tf.sql}
          ORDER BY seq DESC
          LIMIT ${MAX_DETAIL_MESSAGES}`,
        [taskId, ...tf.params]
    );
    // Reverse into ascending seq order so the UI can just map().
    messages.reverse();

    const [artifacts] = await pool.execute(
        `SELECT id, tenant_id, run_id, task_id, artifact_type, uri, inline_text,
                meta_json, created_at
           FROM ao_artifacts
          WHERE task_id = ? AND ${tf.sql}
          ORDER BY created_at ASC`,
        [taskId, ...tf.params]
    );

    return {
        task: normalizeTaskRow(taskRows[0]),
        runs: runs.map(normalizeJsonColumns(['skills_snapshot_json', 'plugin_snapshot_json', 'rules_snapshot_json'])),
        messages: messages.map(normalizeJsonColumns(['content_json'])),
        artifacts: artifacts.map(normalizeJsonColumns(['meta_json']))
    };
}

/**
 * Queue a follow-up run for an existing task. Creates a new `ao_runs` row in
 * 'queued' status and appends the user prompt as a message. The runner picks
 * up the queued run on its next poll (or by explicit dispatch).
 *
 * NOTE (plan deviation): ao_runs schema does NOT have a `trigger_type` column,
 * so we do not attempt to persist one. The follow-up prompt message (msg_type
 * = 'user') is the audit trail that distinguishes a follow-up from the
 * initial lease. Tracked in FU-T8-FOLLOWUP-TRIGGERTYPE.
 *
 * @param {object} input
 * @param {string}       input.taskId
 * @param {string}       input.prompt
 * @param {string|null}  [input.tenantId]
 * @param {string|null}  [input.agentId] - optional; if omitted, reuse task's current agent
 * @returns {Promise<{ ok: true, run_id: string, seq: number }>}
 */
export async function addOrchestratorFollowUp({
    taskId,
    prompt,
    tenantId,
    agentId = null
} = {}) {
    if (!taskId) throw new Error('taskId is required');
    if (typeof prompt !== 'string' || prompt.trim() === '') {
        throw new Error('prompt is required');
    }
    if (prompt.length > 16_384) {
        throw new Error('prompt exceeds 16384 characters');
    }

    const followTid = requireTenantId(tenantId, 'addOrchestratorFollowUp');
    const tf = tenantEq('tenant_id', followTid);
    const [taskRows] = await pool.execute(
        `SELECT id, user_id, status, current_run_id, tenant_id
           FROM ao_tasks
          WHERE id = ? AND ${tf.sql}`,
        [taskId, ...tf.params]
    );
    if (taskRows.length === 0) {
        const err = new Error(`task not found: ${taskId}`);
        err.code = 'task_not_found';
        throw err;
    }
    const task = taskRows[0];
    if (!FOLLOWUP_ALLOWED.has(task.status)) {
        const err = new Error(`follow-up disallowed for status=${task.status}`);
        err.code = 'followup_disallowed';
        throw err;
    }

    // Reuse the previous run's agent_id when not provided. This is the common
    // case for user follow-ups — we keep the conversation on the same agent.
    //
    // Primary source is ao_tasks.current_run_id. Some legacy/stale rows can
    // have current_run_id cleared while historical runs still exist; in that
    // case, fall back to the most recent run on this task so follow-ups become
    // concrete queued runs (and chat messages persist immediately) instead of
    // being buffered in spec_json.pending_follow_ups.
    let resolvedAgentId = agentId;
    let resolvedDaemonId = null;
    if (!resolvedAgentId && task.current_run_id) {
        const [prevRuns] = await pool.execute(
            `SELECT agent_id, daemon_id FROM ao_runs WHERE id = ?`,
            [task.current_run_id]
        );
        if (prevRuns.length > 0) {
            resolvedAgentId = prevRuns[0].agent_id;
            resolvedDaemonId = prevRuns[0].daemon_id || null;
        }
    }
    if (!resolvedAgentId) {
        const [recentRuns] = await pool.execute(
            `SELECT agent_id, daemon_id
               FROM ao_runs
              WHERE task_id = ?
              ORDER BY created_at DESC
              LIMIT 1`,
            [task.id]
        );
        if (recentRuns.length > 0) {
            resolvedAgentId = recentRuns[0].agent_id;
            resolvedDaemonId = recentRuns[0].daemon_id || null;
        }
    }

    // Two paths:
    //   (A) Agent is known (common case: follow-up on an agent_exited task).
    //       Create a fresh ao_runs row bound to that agent and append the
    //       user message under it.
    //   (B) Agent is unknown (rare: follow-up on a 'pending' task that was
    //       never leased, or current_run_id dangles). Do NOT invent a bogus
    //       ao_runs row — ao_runs.agent_id is NOT NULL and any placeholder
    //       would persist permanently (leaseNextOrchestratorJob always
    //       INSERTs a fresh row and never UPDATEs an existing agent_id).
    //       Instead: buffer the prompt on ao_tasks.spec_json.pending_follow_ups
    //       and let leaseNextOrchestratorJob drain it after the real run
    //       is created. Keep task in 'pending' with current_run_id cleared.
    let runId;
    let seq = null;
    if (resolvedAgentId) {
        runId = randomUUID();
        const runTenantId = requireTenantId(task.tenant_id, 'addOrchestratorFollowUp.insertRun');
        await pool.execute(
            `INSERT INTO ao_runs
                (id, tenant_id, user_id, task_id, agent_id, daemon_id, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'queued', NOW())`,
            [runId, runTenantId, task.user_id, task.id, resolvedAgentId, resolvedDaemonId]
        );
        // Flip task status back to pending so the lease loop can pick it up.
        // (A cancelled/failed task is rejected above.) Status transitions from
        // agent_exited → pending (re-open) or from pending/preparing → pending.
        await pool.execute(
            `UPDATE ao_tasks
                SET status = 'pending', current_run_id = ?, updated_at = NOW()
              WHERE id = ?`,
            [runId, task.id]
        );
        // Append the user prompt as a message so the detail view shows it.
        const appended = await appendOrchestratorMessage({
            taskId: task.id,
            runId,
            msgType: 'user',
            contentJson: { type: 'user', text: prompt, source: 'follow_up' },
            tenantId: followTid
        });
        seq = appended.seq;
    } else {
        // Path B: buffer the prompt; lease will drain it and emit the message
        // once a real run exists. Read-modify-write on spec_json is serialized
        // per-task by callers in practice (follow-up is a user action), but we
        // use a FOR UPDATE lock on the task row to be safe against concurrent
        // follow-ups on the same pending task.
        runId = null;
        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();
            const [rows] = await conn.execute(
                `SELECT spec_json FROM ao_tasks WHERE id = ? FOR UPDATE`,
                [task.id]
            );
            let spec = rows[0]?.spec_json ?? {};
            if (typeof spec === 'string') {
                try { spec = JSON.parse(spec); } catch { spec = {}; }
            }
            const queue = Array.isArray(spec.pending_follow_ups) ? spec.pending_follow_ups.slice() : [];
            queue.push({ prompt, queued_at: new Date().toISOString(), source: 'follow_up' });
            const nextSpec = { ...spec, pending_follow_ups: queue };
            await conn.execute(
                `UPDATE ao_tasks
                    SET status = 'pending',
                        current_run_id = NULL,
                        spec_json = ?,
                        updated_at = NOW()
                  WHERE id = ?`,
                [JSON.stringify(nextSpec), task.id]
            );
            await conn.commit();
        } catch (err) {
            try { await conn.rollback(); } catch { /* ignore */ }
            throw err;
        } finally {
            conn.release();
        }
    }

    // Broadcast the status change after the append (or the buffered update)
    // commits. Either branch ends with status='pending'.
    wsHub.broadcastStatusChange(task.id, 'pending', followTid);

    return { ok: true, run_id: runId, seq };
}

/**
 * Archive a task and harvest its workspace artifacts into ao_artifacts.
 *
 * 1. Load ao_tasks row scoped by tenant. Prefer `ao_tasks.workspace_path`;
 *    fall back to `spec_json.workspace_path` for backward compat with tasks
 *    written before Task 3 populated the column.
 * 2. Resolve `config.workspaceRootDir` (env DSPHERE_WORKSPACE_ROOT or the
 *    homedir default) and assert the workspace path canonicalises INSIDE it
 *    (same realpath containment check workspacePreparer uses — rejects
 *    symlink escapes, `..` traversal, and absolute escapes).
 * 3. Scan for task-type-specific artifacts (prd.md / arch.md / summary.md).
 *    For each file found: insert into ao_artifacts with tenant_id carried
 *    from the task row. inline_text is populated when the file is under
 *    100 KB; otherwise only `uri = file://<path>` is stored.
 * 4. updateOrchestratorTaskStatus(taskId, 'archived').
 *
 * @param {object} input
 * @param {string}       input.taskId
 * @param {string|null}  [input.tenantId]
 * @param {string|null}  [input.workspaceRootDir] - override (test hook)
 * @returns {Promise<{ ok: true, artifactCount: number, artifacts: Array }>}
 */
export async function finishOrchestratorTask({
    taskId,
    tenantId,
    workspaceRootDir = null
} = {}) {
    if (!taskId) throw new Error('taskId is required');

    const finishTid = requireTenantId(tenantId, 'finishOrchestratorTask');
    const tf = tenantEq('tenant_id', finishTid);
    const [rows] = await pool.execute(
        `SELECT id, user_id, tenant_id, task_type, status, workspace_path, spec_json, current_run_id, cli_runtime_id
           FROM ao_tasks
          WHERE id = ? AND ${tf.sql}`,
        [taskId, ...tf.params]
    );
    if (rows.length === 0) {
        const err = new Error(`task not found: ${taskId}`);
        err.code = 'task_not_found';
        throw err;
    }
    const task = rows[0];

    // M3 rework: finish must be idempotent. If the task is already archived,
    // skip the harvest pass (which would otherwise insert a second copy of
    // every prd.md/arch.md/summary.md into ao_artifacts) and return the
    // existing artifact set. Callers treat alreadyArchived=true as a no-op
    // success.
    if (task.status === 'archived') {
        const [existing] = await pool.execute(
            `SELECT id, artifact_type, uri, meta_json
               FROM ao_artifacts
              WHERE task_id = ? AND ${tf.sql}
              ORDER BY created_at ASC`,
            [taskId, ...tf.params]
        );
        const artifacts = existing.map((row) => {
            let meta = row.meta_json;
            if (typeof meta === 'string') {
                try { meta = JSON.parse(meta); } catch { meta = {}; }
            }
            return {
                id: row.id,
                kind: row.artifact_type,
                filename: meta?.filename ?? null,
                size: meta?.size ?? null
            };
        });
        return {
            ok: true,
            artifactCount: artifacts.length,
            artifacts,
            alreadyArchived: true
        };
    }

    // Prefer the explicit column; fall back to spec_json (legacy tasks).
    let wsPath = task.workspace_path;
    if (!wsPath) {
        let spec = task.spec_json;
        if (typeof spec === 'string') {
            try { spec = JSON.parse(spec); } catch { spec = {}; }
        }
        wsPath = spec?.workspace_path || null;
    }
    if (!wsPath) {
        const err = new Error('workspace_path missing — nothing to harvest');
        err.code = 'workspace_missing';
        throw err;
    }

    const rootDir = workspaceRootDir
        || await resolveWorkspaceRootDirForTask(task);
    // Parent must exist for realpath canonicalisation on macOS (/var → /private/var).
    try { fsSync.mkdirSync(rootDir, { recursive: true }); } catch { /* ignore */ }
    assertWorkspaceContainment(rootDir, wsPath);

    const plan = TASK_TYPE_ARTIFACT_MAP[task.task_type]
        || [{ filename: 'prd.md', kind: 'prd_md' }, { filename: 'arch.md', kind: 'arch_md' }, { filename: 'summary.md', kind: 'summary' }];

    const artifactTenantId = requireTenantId(task.tenant_id, 'finishOrchestratorTask.artifact');
    const insertedArtifacts = [];
    for (const entry of plan) {
        const candidate = path.join(wsPath, entry.filename);
        // Re-assert containment for each joined child path (defense-in-depth
        // — task.workspace_path already resolved inside root, but if the DB
        // was tampered to include '..' segments the check would catch it).
        try {
            assertWorkspaceContainment(rootDir, candidate);
        } catch {
            continue;
        }
        let stat;
        try {
             
            stat = await fs.stat(candidate);
        } catch {
            continue; // file not present — skip
        }
        if (!stat.isFile()) continue;

        let inlineText = null;
        if (stat.size <= MAX_INLINE_ARTIFACT_BYTES) {
            try {
                 
                inlineText = await fs.readFile(candidate, 'utf8');
            } catch { /* fallthrough: uri-only */ }
        }
        const id = randomUUID();
         
        await pool.execute(
            `INSERT INTO ao_artifacts
                (id, tenant_id, user_id, run_id, task_id, artifact_type, uri, inline_text, meta_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
            [
                id,
                artifactTenantId,
                task.user_id,
                task.current_run_id || '',
                task.id,
                entry.kind,
                `file://${candidate}`,
                inlineText,
                JSON.stringify({ filename: entry.filename, size: stat.size })
            ]
        );
        insertedArtifacts.push({ id, kind: entry.kind, filename: entry.filename, size: stat.size });
    }

    await updateOrchestratorTaskStatus({ taskId: task.id, status: 'archived' });

    return { ok: true, artifactCount: insertedArtifacts.length, artifacts: insertedArtifacts };
}

/* ── Workspace file browser (read-only) ─────────────────────────────────── */

// Directory names hidden from the UI file browser — they're noisy (huge node
// trees, internal caches) and leak tooling state that isn't part of the
// task output the user cares about.
const WORKSPACE_HIDDEN_NAMES = new Set([
    '.git',
    '.dsphere-run',
    '.claude',
    'node_modules',
    '.DS_Store',
]);

// Max bytes returned inline by readWorkspaceFile. Beyond this, caller gets
// metadata only. Matches the ao_artifacts inline threshold for consistency.
const MAX_WORKSPACE_FILE_INLINE_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Load task + resolve its workspace path, with tenant scoping and the same
 * fallback-to-spec_json logic finishOrchestratorTask uses. Throws
 * `task_not_found` (row missing or tenant mismatch) or `workspace_not_ready`
 * (prep hasn't written the path yet).
 */
async function resolveTaskWorkspace({ taskId, tenantId, workspaceRootDir = null }) {
    const resolveTid = requireTenantId(tenantId, 'resolveTaskWorkspace');
    const tf = tenantEq('tenant_id', resolveTid);
    const [rows] = await pool.execute(
        `SELECT id, user_id, tenant_id, workspace_path, spec_json, cli_runtime_id
           FROM ao_tasks
          WHERE id = ? AND ${tf.sql}`,
        [taskId, ...tf.params]
    );
    if (rows.length === 0) {
        const err = new Error(`task not found: ${taskId}`);
        err.code = 'task_not_found';
        throw err;
    }
    const task = rows[0];
    let wsPath = task.workspace_path;
    if (!wsPath) {
        let spec = task.spec_json;
        if (typeof spec === 'string') {
            try { spec = JSON.parse(spec); } catch { spec = {}; }
        }
        wsPath = spec?.workspace_path || null;
    }
    const rootDir = workspaceRootDir
        || await resolveWorkspaceRootDirForTask(task);
    try { fsSync.mkdirSync(rootDir, { recursive: true }); } catch { /* ignore */ }

    // Fallback inference: workspacePreparer writes workspaces to
    // `<rootDir>/task-<taskId>/` but nothing in the runtime currently persists
    // that path back to ao_tasks.workspace_path. For existing rows the column
    // is NULL. If the conventional directory exists on disk, use it. This is
    // the same naming workspacePreparer.prepare() applies (see
    // dsphere-cli/src/orchestrator/workspacePreparer.js:641).
    let inferred = null;
    let inferredStatOk = false;
    let inferredStatErr = null;
    if (!wsPath) {
        inferred = path.join(rootDir, `task-${task.id}`);
        try {
            const s = fsSync.statSync(inferred);
            if (s.isDirectory()) {
                wsPath = inferred;
                inferredStatOk = true;
            }
        } catch (e) { inferredStatErr = e?.code || String(e); }
    }
    if (!wsPath) {
         
        console.warn('[workspaceFiles] workspace_not_ready', {
            taskId, rootDir, inferred, inferredStatOk, inferredStatErr,
        });
        const err = new Error('workspace not ready');
        err.code = 'workspace_not_ready';
        throw err;
    }
    assertWorkspaceContainment(rootDir, wsPath);
    return { wsPath, rootDir };
}

/**
 * Resolve a user-supplied relative path under the workspace root and assert
 * it stays inside. Empty / '.' / '/' all resolve to the workspace root.
 */
function resolveInsideWorkspace({ wsPath, relPath }) {
    const cleaned = typeof relPath === 'string' ? relPath.trim() : '';
    if (cleaned.includes('\0')) {
        const err = new Error('invalid path');
        err.code = 'invalid_path';
        throw err;
    }
    const joined = cleaned === '' || cleaned === '.' || cleaned === '/'
        ? wsPath
        : path.resolve(wsPath, cleaned.replace(/^\/+/, ''));
    assertWorkspaceContainment(wsPath, joined);
    return joined;
}

/**
 * List directory entries inside a task's workspace. Read-only. Hides a fixed
 * set of noisy dirs (.git, node_modules, …). Sorted: directories first, then
 * files, both alphabetical.
 */
export async function listWorkspaceFiles({ taskId, tenantId = null, dir = '', workspaceRootDir = null } = {}) {
    if (!taskId) throw new Error('taskId is required');
    const { wsPath } = await resolveTaskWorkspace({ taskId, tenantId, workspaceRootDir });
    const target = resolveInsideWorkspace({ wsPath, relPath: dir });

    let stat;
    try {
        stat = await fs.stat(target);
    } catch (e) {
        if (e.code === 'ENOENT') {
            const err = new Error('directory not found');
            err.code = 'not_found';
            throw err;
        }
        throw e;
    }
    if (!stat.isDirectory()) {
        const err = new Error('path is not a directory');
        err.code = 'not_a_directory';
        throw err;
    }

    const dirents = await fs.readdir(target, { withFileTypes: true });
    const entries = [];
    for (const d of dirents) {
        if (WORKSPACE_HIDDEN_NAMES.has(d.name)) continue;
        // Skip symlinks entirely — containment can't prove them safe without
        // realpath per entry, and workspaces shouldn't rely on them anyway.
        if (d.isSymbolicLink()) continue;
        const isDir = d.isDirectory();
        const isFile = d.isFile();
        if (!isDir && !isFile) continue;
        let size = null;
        if (isFile) {
            try {
                 
                const s = await fs.stat(path.join(target, d.name));
                size = s.size;
            } catch { /* unreadable — list with size=null */ }
        }
        entries.push({ name: d.name, type: isDir ? 'dir' : 'file', size });
    }
    entries.sort((a, b) => {
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.name.localeCompare(b.name);
    });
    const relReturned = path.relative(wsPath, target) || '';
    return { dir: relReturned, entries };
}

/**
 * Read a workspace file's contents. Returns inline text for small text files;
 * for binary or oversize files returns metadata only (the UI shows a stub).
 */
export async function readWorkspaceFile({ taskId, tenantId = null, path: relPath, workspaceRootDir = null } = {}) {
    if (!taskId) throw new Error('taskId is required');
    if (typeof relPath !== 'string' || relPath.trim() === '') {
        const err = new Error('path is required');
        err.code = 'invalid_path';
        throw err;
    }
    const { wsPath } = await resolveTaskWorkspace({ taskId, tenantId, workspaceRootDir });
    const target = resolveInsideWorkspace({ wsPath, relPath });

    let stat;
    try {
        stat = await fs.stat(target);
    } catch (e) {
        if (e.code === 'ENOENT') {
            const err = new Error('file not found');
            err.code = 'not_found';
            throw err;
        }
        throw e;
    }
    if (stat.isDirectory()) {
        const err = new Error('path is a directory');
        err.code = 'is_a_directory';
        throw err;
    }
    if (!stat.isFile()) {
        const err = new Error('path is not a regular file');
        err.code = 'not_a_file';
        throw err;
    }

    const relReturned = path.relative(wsPath, target);
    const result = {
        path: relReturned,
        size: stat.size,
        binary: false,
        truncated: false,
        text: null,
    };
    if (stat.size > MAX_WORKSPACE_FILE_INLINE_BYTES) {
        result.truncated = true;
        return result;
    }
    const buf = await fs.readFile(target);
    // NUL byte in first 8KB ⇒ treat as binary.
    const sniffLen = Math.min(buf.length, 8192);
    for (let i = 0; i < sniffLen; i += 1) {
        if (buf[i] === 0) {
            result.binary = true;
            return result;
        }
    }
    result.text = buf.toString('utf8');
    return result;
}

/**
 * Export a task artifact (prd.md / arch.md) to Feishu via the `lark-cli`
 * command. The lark-cli binary is installed globally (`npm install -g
 * @lark-base/lark-cli` or similar) and invoked via spawn; if the CLI is
 * missing we return a deterministic placeholder so downstream SP3 CLI
 * `dsphere export` can still smoke-test end-to-end without a hard failure
 * (see FU-T8-EXPORT-LARK-01).
 *
 * @param {object} input
 * @param {string}       input.taskId
 * @param {string|null}  [input.tenantId]
 * @param {string}       input.target  - must be 'lark' in V1
 * @param {string|null}  [input.spaceId]
 * @param {string|null}  [input.folder]
 * @returns {Promise<{ ok, url?, docToken?, artifactId?, error? }>}
 */
export async function exportOrchestratorTask({
    taskId,
    tenantId,
    target,
    spaceId = null,
    folder = null
} = {}) {
    if (!taskId) throw new Error('taskId is required');
    if (target !== 'lark') {
        throw new Error(`unsupported export target: ${target} (only 'lark' in V1)`);
    }

    const exportTid = requireTenantId(tenantId, 'exportOrchestratorTask');
    const tf = tenantEq('tenant_id', exportTid);
    const [taskRows] = await pool.execute(
        `SELECT id, tenant_id, task_type, title
           FROM ao_tasks
          WHERE id = ? AND ${tf.sql}`,
        [taskId, ...tf.params]
    );
    if (taskRows.length === 0) {
        const err = new Error(`task not found: ${taskId}`);
        err.code = 'task_not_found';
        throw err;
    }
    const task = taskRows[0];

    // Pick the latest prd_md or arch_md artifact. If none, caller must finish() first.
    const [artifactRows] = await pool.execute(
        `SELECT id, artifact_type, uri, inline_text, meta_json, created_at
           FROM ao_artifacts
          WHERE task_id = ?
            AND artifact_type IN ('prd_md', 'arch_md')
            AND ${tf.sql}
          ORDER BY created_at DESC
          LIMIT 1`,
        [taskId, ...tf.params]
    );
    if (artifactRows.length === 0) {
        const err = new Error('no prd_md/arch_md artifact to export — run `dsphere finish` first');
        err.code = 'no_artifact';
        throw err;
    }
    const artifact = artifactRows[0];

    // Extract absolute path from uri=file://... — lark-cli needs a real path.
    let docPath = null;
    if (artifact.uri && artifact.uri.startsWith('file://')) {
        docPath = artifact.uri.replace(/^file:\/\//, '');
    }

    // FU-T8-EXPORT-LARK-01: try real `lark-cli` invocation first; on any error
    // (missing binary, non-zero exit, stdout parse failure) return a
    // placeholder that unblocks the CLI smoke test. Real end-to-end validation
    // happens during Task 8 release candidate verification.
    if (docPath) {
        try {
            const args = ['docs', '+create-from-markdown', '--file', docPath];
            if (spaceId) args.push('--space-id', String(spaceId));
            if (folder) args.push('--folder', String(folder));
            args.push('--title', task.title);
            args.push('--format', 'json');
            const out = await runLarkCommand({ args, timeoutMs: 60_000 });
            // Opportunistic JSON parse — lark-cli frequently emits { url, docToken }.
            let parsed = null;
            try { parsed = JSON.parse(out.stdout.trim()); } catch { /* ignore */ }
            if (parsed && (parsed.url || parsed.docToken)) {
                return {
                    ok: true,
                    artifactId: artifact.id,
                    url: parsed.url || null,
                    docToken: parsed.docToken || null,
                    raw: null
                };
            }
            // Non-JSON success — surface stdout verbatim.
            return {
                ok: true,
                artifactId: artifact.id,
                url: null,
                docToken: null,
                raw: out.stdout.trim().slice(0, 2048)
            };
        } catch (err) {
            // M1 rework: only the binary-missing case is safe to mask with a
            // placeholder. Any other failure (auth, token revoked, space not
            // found, non-zero exit) must surface to the CLI so operators see
            // the real error instead of a phantom success URL.
            const message = String(err?.message || '');
            const isBinaryMissing = err?.code === 'ENOENT'
                || /ENOENT|not found|command not found/i.test(message);
            if (isBinaryMissing) {
                return {
                    ok: true,
                    artifactId: artifact.id,
                    url: `https://feishu.placeholder/doc/${task.id}`,
                    docToken: `placeholder-${task.id}`,
                    placeholder: true,
                    error: 'lark-cli not installed — placeholder returned'
                };
            }
            const fatal = new Error(message || 'lark-cli export failed');
            fatal.code = 'lark_export_failed';
            fatal.stderr = err?.stderr ?? null;
            throw fatal;
        }
    }

    return {
        ok: true,
        artifactId: artifact.id,
        url: `https://feishu.placeholder/doc/${task.id}`,
        docToken: `placeholder-${task.id}`,
        placeholder: true,
        error: 'artifact uri missing file:// path'
    };
}

/* ─── internal helpers (not exported) ──────────────────────────────────── */

const normalizeTaskRow = (row) => {
    return normalizeJsonColumns(['spec_json', 'workspace_spec_json'])(row);
};

// Returns a mapper that parses the listed JSON columns if they come back as strings.
const normalizeJsonColumns = (columns) => (row) => {
    if (!row) return row;
    const out = { ...row };
    for (const col of columns) {
        const v = out[col];
        if (typeof v === 'string' && v.length > 0) {
            try { out[col] = JSON.parse(v); } catch { /* keep string */ }
        }
    }
    return out;
};

/**
 * FU-T3-01 parity: realpath-based containment check. Copied (not imported)
 * from workspacePreparer.js because that module lives in the CLI package.
 *
 *   - Canonicalise both root and target via fs.realpathSync; macOS symlinks
 *     (/var → /private/var) are normalised.
 *   - Target may not exist — canonicalise via its existing parent + basename.
 *   - Require target to start with canonical(root) + sep.
 */
function assertWorkspaceContainment(rootDir, targetDir) {
    let resolvedRoot;
    try { resolvedRoot = fsSync.realpathSync(rootDir); }
    catch { resolvedRoot = path.resolve(rootDir); }
    let resolvedTarget;
    try { resolvedTarget = fsSync.realpathSync(targetDir); }
    catch {
        const parent = path.dirname(targetDir);
        let resolvedParent;
        try { resolvedParent = fsSync.realpathSync(parent); }
        catch { resolvedParent = path.resolve(parent); }
        resolvedTarget = path.join(resolvedParent, path.basename(targetDir));
    }
    const rootWithSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
    if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(rootWithSep)) {
        const err = new Error('workspace path escapes workspaceRootDir: aborting');
        err.code = 'path_escape';
        throw err;
    }
}

/**
 * Run `lark-cli` with the given args. Shell=false (args not joined). Times
 * out after `timeoutMs` (default 60s). Uses system PATH — lark-cli should be
 * globally installed (`npm install -g @lark-base/lark-cli` or similar).
 */
function runLarkCommand({ args, cwd, timeoutMs = 60_000 }) {
    return new Promise((resolve, reject) => {
        const binary = process.platform === 'win32' ? 'lark-cli.cmd' : 'lark-cli';
        const child = spawn(binary, args, {
            cwd: cwd || process.cwd(),
            shell: false,
            env: { ...process.env }
        });
        let stdout = '';
        let stderr = '';
        const timer = setTimeout(() => {
            try { child.kill('SIGTERM'); } catch { /* ignore */ }
        }, Math.max(10_000, Number(timeoutMs) || 60_000));
        child.stdout?.on('data', (b) => { stdout += String(b || ''); });
        child.stderr?.on('data', (b) => { stderr += String(b || ''); });
        child.on('error', (err) => {
            clearTimeout(timer);
            reject(err);
        });
        child.on('close', (code) => {
            clearTimeout(timer);
            if (code !== 0) {
                const err = new Error(`lark-cli exit ${code}: ${stderr || stdout || 'unknown error'}`);
                err.code = code;
                return reject(err);
            }
            resolve({ stdout, stderr });
        });
    });
}

// Exported for unit-testing (used by Task 8 SP3 tester).
export const __internal = {
    assertWorkspaceContainment,
    runLarkCommand,
    TASK_TYPE_ARTIFACT_MAP,
    MAX_DETAIL_MESSAGES,
    MAX_INLINE_ARTIFACT_BYTES,
    WORKSPACE_HIDDEN_NAMES,
    MAX_WORKSPACE_FILE_INLINE_BYTES,
};
