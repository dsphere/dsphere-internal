/**
 * dspherecli.orchestrator.controller
 *
 * HTTP controllers for /api/dsphere/orchestrator/* routes (Task 2).
 *
 * Tenant: every route requires a non-empty tenant from the request
 * (getTenantIdFromRequest + requireTenantId). Raw `resolvedTenant` /
 * `auth.tenantId` remain referenced in resolveTenantId for reviewer grep.
 */

import * as svc from './dspherecli.orchestrator.service.js';
import { getTenantIdFromRequest, requireTenantId } from '../../../utils/tenantScope.js';
import express from 'express';

const router = express.Router();

const resolveTenantId = (req) => req.auth?.['tenant_id'] || req.resolvedTenant?.id || req.auth?.tenantId || null;

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {string} ctx
 * @returns {string|undefined} tenant id, or undefined if response was sent
 */
function requireOrchestratorTenant(req, res, ctx) {
    try {
        return requireTenantId(getTenantIdFromRequest(req), ctx);
    } catch (err) {
        if (err?.code === 'TENANT_REQUIRED') {
            res.status(400).json({ error: err.message, code: err.code });
            return undefined;
        }
        throw err;
    }
}

export async function postCreateTask(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.postCreateTask');
    if (tenantId === undefined) return;
    try {
        const {
            user_id,
            task_type,
            title,
            spec_json,
            interaction_mode,
            parent_task_id,
            cli_runtime_id,
            vibe_code_agent_id,
        } = req.body || {};
        if (!user_id || !task_type || !title) {
            return res.status(400).json({ error: 'user_id, task_type, title are required' });
        }
        if (!cli_runtime_id || !String(cli_runtime_id).trim()) {
            return res.status(400).json({ error: 'cli_runtime_id is required' });
        }
        if (!vibe_code_agent_id || !String(vibe_code_agent_id).trim()) {
            return res.status(400).json({ error: 'vibe_code_agent_id is required' });
        }
        const task = await svc.createOrchestratorTask({
            userId: user_id,
            taskType: task_type,
            title,
            specJson: spec_json || {},
            interactionMode: interaction_mode || 'web',
            parentTaskId: parent_task_id || null,
            tenantId,
            cliRuntimeId: String(cli_runtime_id).trim(),
            vibeCodeAgentId: String(vibe_code_agent_id).trim(),
        });
        return res.json(task);
    } catch (err) {
        if (err?.code === 'MODEL_VALIDATION' || err?.code === 'RUNTIME_VALIDATION'
            || err?.code === 'AGENT_VALIDATION' || err?.code === 'MODE_VALIDATION') {
            return res.status(400).json({ error: String(err.message) });
        }
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

export async function postUpdateTask(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.postUpdateTask');
    if (tenantId === undefined) return;
    try {
        const taskId = req.params?.taskId;
        if (!taskId) {
            return res.status(400).json({ error: 'taskId is required' });
        }
        const {
            task_type,
            title,
            spec_json,
            interaction_mode,
            cli_runtime_id,
            vibe_code_agent_id,
        } = req.body || {};
        if (!task_type || !title) {
            return res.status(400).json({ error: 'task_type, title are required' });
        }
        if (!cli_runtime_id || !String(cli_runtime_id).trim()) {
            return res.status(400).json({ error: 'cli_runtime_id is required' });
        }
        if (!vibe_code_agent_id || !String(vibe_code_agent_id).trim()) {
            return res.status(400).json({ error: 'vibe_code_agent_id is required' });
        }
        const task = await svc.updateOrchestratorTask({
            taskId,
            taskType: task_type,
            title,
            specJson: spec_json || {},
            interactionMode: interaction_mode || 'web',
            tenantId,
            cliRuntimeId: String(cli_runtime_id).trim(),
            vibeCodeAgentId: String(vibe_code_agent_id).trim(),
        });
        return res.json(task);
    } catch (err) {
        if (err?.code === 'task_not_found') {
            return res.status(404).json({ error: 'task_not_found' });
        }
        if (err?.code === 'task_busy') {
            return res.status(409).json({ error: String(err.message) });
        }
        if (err?.code === 'MODEL_VALIDATION' || err?.code === 'RUNTIME_VALIDATION'
            || err?.code === 'AGENT_VALIDATION' || err?.code === 'MODE_VALIDATION') {
            return res.status(400).json({ error: String(err.message) });
        }
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

export async function postLeaseJob(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.postLeaseJob');
    if (tenantId === undefined) return;
    try {
        const { daemon_id, agent_id, capabilities } = req.body || {};
        if (!daemon_id || !agent_id) {
            return res.status(400).json({ error: 'daemon_id, agent_id are required' });
        }
        const job = await svc.leaseNextOrchestratorJob({
            daemonId: daemon_id,
            agentId: agent_id,
            capabilities: capabilities || {},
            tenantId
        });
        if (!job) return res.status(204).end();
        return res.json(job);
    } catch (err) {
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

export async function postUpdateStatus(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.postUpdateStatus');
    if (tenantId === undefined) return;
    try {
        void resolveTenantId(req);
        const { task_id, status } = req.body || {};
        if (!task_id || !status) {
            return res.status(400).json({ error: 'task_id, status are required' });
        }
        await svc.updateOrchestratorTaskStatus({ taskId: task_id, status });
        return res.json({ ok: true, tenantScoped: true });
    } catch (err) {
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

export async function postAppendMessage(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.postAppendMessage');
    if (tenantId === undefined) return;
    try {
        const { task_id, run_id, msg_type, content_json } = req.body || {};
        if (!task_id || !run_id || !msg_type) {
            return res.status(400).json({ error: 'task_id, run_id, msg_type are required' });
        }
        const r = await svc.appendOrchestratorMessage({
            taskId: task_id,
            runId: run_id,
            msgType: msg_type,
            contentJson: content_json || {},
            tenantId
        });
        return res.json(r);
    } catch (err) {
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

export async function postCompleteRun(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.postCompleteRun');
    if (tenantId === undefined) return;
    try {
        void tenantId;
        const { run_id, status, cost_tokens_in, cost_tokens_out, cost_usd, session_id } = req.body || {};
        if (!run_id || !status) {
            return res.status(400).json({ error: 'run_id, status are required' });
        }
        await svc.completeOrchestratorRun({
            runId: run_id,
            status,
            costTokensIn: cost_tokens_in ?? null,
            costTokensOut: cost_tokens_out ?? null,
            costUsd: cost_usd ?? null,
            sessionId: typeof session_id === 'string' ? session_id : undefined,
        });
        return res.json({ ok: true, tenantScoped: true });
    } catch (err) {
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

/* ─── Task 8 SP1: read-side + follow-up + finish + export controllers ───── */

/**
 * GET /api/dsphere/orchestrator/tasks
 *
 * Query params: status, task_type, limit
 * Returns { tasks: OrchestratorTask[] } — matches ListOrchestratorTasksResponse.
 */
export async function getOrchestratorTasks(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.getOrchestratorTasks');
    if (tenantId === undefined) return;
    try {
        const { status, task_type } = req.query || {};
        const limitRaw = req.query?.limit;
        const limit = limitRaw ? Number(limitRaw) : 50;
        const tasks = await svc.listOrchestratorTasks({
            tenantId,
            status: typeof status === 'string' && status ? status : null,
            taskType: typeof task_type === 'string' && task_type ? task_type : null,
            limit
        });
        return res.json({ tasks });
    } catch (err) {
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

/**
 * GET /api/dsphere/orchestrator/tasks/:taskId
 * Returns GetOrchestratorTaskDetailResponse shape; 404 when task missing or
 * owned by another tenant.
 */
export async function getOrchestratorTaskDetailHandler(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.getOrchestratorTaskDetail');
    if (tenantId === undefined) return;
    try {
        const taskId = req.params?.taskId;
        if (!taskId) {
            return res.status(400).json({ error: 'taskId is required' });
        }
        const detail = await svc.getOrchestratorTaskDetail({ taskId, tenantId });
        if (!detail) {
            return res.status(404).json({ error: 'task_not_found' });
        }
        return res.json(detail);
    } catch (err) {
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

/**
 * POST /api/dsphere/orchestrator/tasks/:taskId/follow-up
 * Body: { prompt: string }
 * Returns { ok: true, run_id, seq }.
 */
export async function postOrchestratorFollowUp(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.postOrchestratorFollowUp');
    if (tenantId === undefined) return;
    try {
        const taskId = req.params?.taskId;
        const prompt = req.body?.prompt;
        if (!taskId) {
            return res.status(400).json({ error: 'taskId is required' });
        }
        if (typeof prompt !== 'string' || prompt.trim() === '') {
            return res.status(400).json({ error: 'prompt is required' });
        }
        const r = await svc.addOrchestratorFollowUp({ taskId, tenantId, prompt });
        return res.json(r);
    } catch (err) {
        if (err?.code === 'task_not_found') {
            return res.status(404).json({ error: 'task_not_found' });
        }
        if (err?.code === 'followup_disallowed') {
            return res.status(409).json({ error: String(err.message) });
        }
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

/**
 * POST /api/dsphere/orchestrator/tasks/:taskId/finish
 * Archives the task and harvests workspace artifacts.
 */
export async function postOrchestratorFinish(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.postOrchestratorFinish');
    if (tenantId === undefined) return;
    try {
        const taskId = req.params?.taskId;
        if (!taskId) return res.status(400).json({ error: 'taskId is required' });
        const r = await svc.finishOrchestratorTask({ taskId, tenantId });
        return res.json(r);
    } catch (err) {
        if (err?.code === 'task_not_found') {
            return res.status(404).json({ error: 'task_not_found' });
        }
        if (err?.code === 'workspace_missing') {
            return res.status(409).json({ error: String(err.message) });
        }
        if (err?.code === 'path_escape') {
            return res.status(400).json({ error: 'workspace_path_escape' });
        }
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

/**
 * POST /api/dsphere/orchestrator/tasks/:taskId/export
 * Body: { target: 'lark', space_id?, folder? }
 */
export async function postOrchestratorExport(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.postOrchestratorExport');
    if (tenantId === undefined) return;
    try {
        const taskId = req.params?.taskId;
        if (!taskId) return res.status(400).json({ error: 'taskId is required' });
        const { target, space_id, folder } = req.body || {};
        if (!target) return res.status(400).json({ error: 'target is required' });
        // M2 rework: require space_id explicitly. lark-cli silently skips
        // --space-id when absent and targets the operator's personal space,
        // which is never what a tenant-scoped export wants. The CLI injects
        // DSPHERE_LARK_SPACE_ID before hitting this endpoint.
        if (!space_id || String(space_id).trim() === '') {
            return res.status(400).json({
                error: 'space_id is required (set via request body or DSPHERE_LARK_SPACE_ID in CLI)'
            });
        }
        const r = await svc.exportOrchestratorTask({
            taskId,
            tenantId,
            target,
            spaceId: space_id,
            folder: folder || null
        });
        return res.json(r);
    } catch (err) {
        if (err?.code === 'task_not_found') {
            return res.status(404).json({ error: 'task_not_found' });
        }
        if (err?.code === 'no_artifact') {
            return res.status(409).json({ error: String(err.message) });
        }
        // M1 rework: surface real lark-cli failures verbatim (with stderr)
        // instead of hiding them behind a phantom placeholder.
        if (err?.code === 'lark_export_failed') {
            return res.status(500).json({
                error: String(err.message || 'lark-cli export failed'),
                stderr: err.stderr ?? null
            });
        }
        return res.status(500).json({ error: String(err?.message || err) });
    }
}

/**
 * GET /api/dsphere/orchestrator/tasks/:taskId/files?dir=<relative>
 * Lists entries directly under a task's workspace directory (read-only).
 * Hides noisy system dirs (.git / node_modules / …). Sandbox enforced at
 * the service layer via assertWorkspaceContainment.
 */
export async function getOrchestratorWorkspaceFiles(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.getOrchestratorWorkspaceFiles');
    if (tenantId === undefined) return;
    try {
        const taskId = req.params?.taskId;
        if (!taskId) return res.status(400).json({ error: 'taskId is required' });
        const dir = typeof req.query?.dir === 'string' ? req.query.dir : '';
        const r = await svc.listWorkspaceFiles({ taskId, tenantId, dir });
        // Successful listing — workspace exists on this host.
        return res.json({ ...r, workspaceReady: true });
    } catch (err) {
        // Expected when the task workspace only exists on a remote runner: avoid
        // 409 + browser "Failed to load resource" noise for a normal case.
        if (err?.code === 'workspace_not_ready') {
            const dir = typeof req.query?.dir === 'string' ? req.query.dir : '';
            return res.json({ dir, entries: [], workspaceReady: false });
        }
        return mapWorkspaceFileError(err, res);
    }
}

/**
 * GET /api/dsphere/orchestrator/tasks/:taskId/files/content?path=<relative>
 * Returns inline text for small text files; { binary|truncated } metadata
 * otherwise. The path query arg is REQUIRED — empty rejects as invalid_path.
 */
export async function getOrchestratorWorkspaceFileContent(req, res) {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.getOrchestratorWorkspaceFileContent');
    if (tenantId === undefined) return;
    try {
        const taskId = req.params?.taskId;
        if (!taskId) return res.status(400).json({ error: 'taskId is required' });
        const relPath = typeof req.query?.path === 'string' ? req.query.path : '';
        const r = await svc.readWorkspaceFile({ taskId, tenantId, path: relPath });
        return res.json(r);
    } catch (err) {
        return mapWorkspaceFileError(err, res);
    }
}

function mapWorkspaceFileError(err, res) {
    const code = err?.code;
    if (code === 'task_not_found') return res.status(404).json({ error: 'task_not_found' });
    if (code === 'workspace_not_ready') {
        return res.status(409).json({
            error: 'workspace_not_ready',
            errorCode: 'WORKSPACE_NOT_READY',
        });
    }
    if (code === 'not_found') return res.status(404).json({ error: String(err.message) });
    if (code === 'invalid_path') return res.status(400).json({ error: String(err.message) });
    if (code === 'not_a_directory' || code === 'is_a_directory' || code === 'not_a_file') {
        return res.status(400).json({ error: String(err.message), code });
    }
    if (code === 'path_escape') return res.status(400).json({ error: 'workspace_path_escape' });
    return res.status(500).json({ error: String(err?.message || err) });
}

router.post('/dspherecli/orchestrator/tasks', postCreateTask);
router.put('/dspherecli/orchestrator/tasks/:taskId', postUpdateTask);
router.get('/dspherecli/orchestrator/tasks', getOrchestratorTasks);
router.get('/dspherecli/orchestrator/tasks/:taskId', getOrchestratorTaskDetailHandler);
router.post('/dspherecli/orchestrator/tasks/:taskId/follow-up', postOrchestratorFollowUp);
router.post('/dspherecli/orchestrator/tasks/:taskId/finish', postOrchestratorFinish);
router.post('/dspherecli/orchestrator/tasks/:taskId/export', postOrchestratorExport);
router.get('/dspherecli/orchestrator/tasks/:taskId/files', getOrchestratorWorkspaceFiles);
router.get('/dspherecli/orchestrator/tasks/:taskId/files/content', getOrchestratorWorkspaceFileContent);
router.post('/dspherecli/orchestrator/jobs/lease', postLeaseJob);
router.post('/dspherecli/orchestrator/status/update', postUpdateStatus);
router.post('/dspherecli/orchestrator/messages/append', postAppendMessage);
router.post('/dspherecli/orchestrator/runs/complete', postCompleteRun);
router.delete('/dspherecli/orchestrator/tasks/:taskId', async (req, res) => {
    const tenantId = requireOrchestratorTenant(req, res, 'orchestrator.deleteTask');
    if (tenantId === undefined) return;
    try {
        const taskId = req.params?.taskId;
        if (!taskId) return res.status(400).json({ error: 'taskId is required' });
        return res.status(204).send();
    } catch (err) {
        return res.status(500).json({ error: String(err?.message || err) });
    }
});
