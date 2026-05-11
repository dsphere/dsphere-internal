/**
 * Agentic Workspace service — manages workspaces, task definitions, and executions.
 * Executions are relayed to a DSphere CLI runtime via runner_web_cli_relay_jobs.
 */
import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import pLimit from 'p-limit';
import prisma from '../../utils/prisma.js';
import pool from '../../db.js';
import * as webCliRelayService from '../dsphere_cli/webcli/webCliRelay.service.js';
import * as desktopRunnerService from '../dsphere_cli/http/dspherecli.service.js';
import * as taskTypePlannersService from '../dsphere_cli/planners/task-types/taskTypePlanners.service.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const SYNC_CONCURRENCY_LIMIT = 10;

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);
 
const ANSI_ESCAPE_RE = /\x1B\[[0-?]*[ -/]*[@-~]/g;
const LEADING_RELAY_PREFIX_RE = /^\[(\d{2}:\d{2}:\d{2})\]\s*\[[^\]]+\]\s*/;
const AGENTIC_WORKFLOW_STEP_RE = /^\[AgenticWorkflow\]\[Step\s+(\d+)\s*\/\s*(\d+)\]\s*(.+)$/i;

const normalizeExecutionLogLine = (line) => {
    const raw = String(line || '');
    if (!raw.trim()) return '';
    let cleaned = raw.replace(ANSI_ESCAPE_RE, '');
     
    cleaned = cleaned.replace(/\u001b/g, '');
    cleaned = cleaned.replace(LEADING_RELAY_PREFIX_RE, '');
    cleaned = cleaned.replace(/\s+/g, ' ').trim();
    return cleaned;
};

const parseExecutionProgressRows = (runningLog) => {
    const text = String(runningLog || '');
    if (!text) return [];
    const rows = [];
    const lines = text.split('\n');
    lines.forEach((line, index) => {
        const cleaned = normalizeExecutionLogLine(line);
        if (!cleaned) return;
        const matched = cleaned.match(AGENTIC_WORKFLOW_STEP_RE);
        if (!matched) return;
        const step = Number.parseInt(String(matched[1] || ''), 10);
        const total = Number.parseInt(String(matched[2] || ''), 10);
        const message = String(matched[3] || '').trim();
        if (!Number.isFinite(step) || !Number.isFinite(total) || !message) return;
        rows.push({
            type: 'agentic_workflow_step',
            step,
            total,
            message,
            raw: cleaned,
            index
        });
    });
    return rows;
};

const stripRichTextToPlain = (value) => String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const resolveRunnerQueueDir = (jobFolderPathValue) => {
    const normalizedBaseDir = String(jobFolderPathValue || '').trim();
    if (!normalizedBaseDir) return '';
    const isQueueFolderBase = path.basename(normalizedBaseDir).toLowerCase() === 'queue';
    return isQueueFolderBase ? normalizedBaseDir : path.join(normalizedBaseDir, 'queue');
};

const resolveRdtaskJobsDirs = (jobFolderPathValue) => {
    const queueDir = resolveRunnerQueueDir(jobFolderPathValue);
    if (!queueDir) return null;
    const root = path.dirname(queueDir);
    return {
        queueDir,
        claimedDir: path.join(root, 'claimed'),
        invalidDir: path.join(root, 'invalid'),
        completedDir: path.join(root, 'completed'),
        failedDir: path.join(root, 'failed')
    };
};

const parseJsonSafe = (text) => {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
};

const parseRdtaskFileNameFromLog = (runningLog) => {
    const text = String(runningLog || '');
    const fromNamed = text.match(/\bfile=([^\s]+)/i);
    if (fromNamed?.[1]) return String(fromNamed[1]).trim();
    const fromLegacy = text.match(/\(([^)]+\.json)\)/i);
    if (fromLegacy?.[1]) return String(fromLegacy[1]).trim();
    return '';
};

const readRdtaskJobFromDir = async (dirPath, { jobId = '', fileName = '' } = {}) => {
    const normalizedDir = String(dirPath || '').trim();
    if (!normalizedDir) return null;
    const normalizedJobId = String(jobId || '').trim();
    const normalizedFileName = String(fileName || '').trim();

    if (normalizedFileName) {
        const fullPath = path.join(normalizedDir, normalizedFileName);
        try {
            const raw = await fs.readFile(fullPath, 'utf8');
            const parsed = parseJsonSafe(raw);
            if (parsed && (!normalizedJobId || String(parsed.id || '').trim() === normalizedJobId)) {
                return { fileName: normalizedFileName, payload: parsed };
            }
        } catch {
            // fall through to id-based scan
        }
    }

    if (!normalizedJobId) return null;

    let entries = [];
    try {
        entries = await fs.readdir(normalizedDir, { withFileTypes: true });
    } catch {
        return null;
    }

    for (const entry of entries) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
        try {
            const raw = await fs.readFile(path.join(normalizedDir, entry.name), 'utf8');
            const parsed = parseJsonSafe(raw);
            if (parsed && String(parsed.id || '').trim() === normalizedJobId) {
                return { fileName: entry.name, payload: parsed };
            }
        } catch {
            // ignore single-file parsing failures
        }
    }
    return null;
};

const resolveRdtaskTracking = (execRow) => {
    const trackedJobId = String(execRow?.client_request_id || '').trim();
    const trackedFileName = parseRdtaskFileNameFromLog(execRow?.running_log);
    return {
        trackedJobId,
        trackedFileName
    };
};

const syncExecutionStatusFromRdtaskBuckets = async (executionId, execRow, userId) => {
    if (!execRow || TERMINAL_STATUSES.has(String(execRow.status || '').trim())) return execRow;
    if (String(execRow.task_type || '').trim() !== 'rdtask') return execRow;
    if (String(execRow.relay_job_id || '').trim()) return execRow;

    const { trackedJobId, trackedFileName } = resolveRdtaskTracking(execRow);
    if (!trackedJobId && !trackedFileName) return execRow;

    let runnerConfig = null;
    try {
        runnerConfig = await desktopRunnerService.getRunnerConfig(userId, { hostOs: 'windows' });
        if (!runnerConfig?.jobFolderPath) {
            runnerConfig = await desktopRunnerService.getRunnerConfig(userId, { hostOs: 'macos' });
        }
        if (!runnerConfig?.jobFolderPath) {
            runnerConfig = await desktopRunnerService.getRunnerConfig(userId, { hostOs: 'linux' });
        }
    } catch {
        runnerConfig = null;
    }
    if (!runnerConfig?.jobFolderPath) return execRow;

    const dirs = resolveRdtaskJobsDirs(runnerConfig.jobFolderPath);
    if (!dirs) return execRow;

    const buckets = [
        { key: 'queue', dir: dirs.queueDir, status: 'queued', terminal: false },
        { key: 'claimed', dir: dirs.claimedDir, status: 'running', terminal: false },
        { key: 'completed', dir: dirs.completedDir, status: 'completed', terminal: true },
        { key: 'failed', dir: dirs.failedDir, status: 'failed', terminal: true },
        { key: 'invalid', dir: dirs.invalidDir, status: 'failed', terminal: true }
    ];

    let matched = null;
    for (const bucket of buckets) {
        const row = await readRdtaskJobFromDir(bucket.dir, { jobId: trackedJobId, fileName: trackedFileName });
        if (row) {
            matched = { ...bucket, ...row };
            break;
        }
    }
    if (!matched) return execRow;

    const payload = matched.payload && typeof matched.payload === 'object' ? matched.payload : {};
    const nextStatus = matched.status;
    const isTerminal = Boolean(matched.terminal);
    const latestMessage = String(payload?.message || payload?.error || '').trim();
    const trackToken = [
        trackedJobId ? `id=${trackedJobId}` : '',
        matched.fileName ? `file=${matched.fileName}` : ''
    ].filter(Boolean).join(' ');
    const nextLog = [
        `RDTASK bucket=${matched.key}`,
        trackToken
    ].filter(Boolean).join(' | ');
    const nextErrorMessage = nextStatus === 'failed'
        ? (latestMessage || String(execRow.error_message || '').trim() || null)
        : null;

    await pool.query(
        `UPDATE agentic_workspace_executions
         SET status = ?,
             running_log = ?,
             error_message = ?,
             client_request_id = ?,
             completed_at = IF(? = 1 AND completed_at IS NULL, NOW(), completed_at),
             updated_at = NOW()
         WHERE id = ?`,
        [
            nextStatus,
            nextLog,
            nextErrorMessage,
            trackedJobId || null,
            isTerminal ? 1 : 0,
            executionId
        ]
    );

    return {
        ...execRow,
        status: nextStatus,
        running_log: nextLog,
        error_message: nextErrorMessage,
        client_request_id: trackedJobId || null
    };
};

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

const mapWorkspace = (row) => {
    if (!row) return null;
    return {
        id: String(row.id),
        userId: Number(row.user_id),
        name: String(row.name || ''),
        workspaceType: String(row.workspace_type || 'generic'),
        productLineId: row.product_line_id ? String(row.product_line_id) : null,
        productLineName: row.product_line_name ? String(row.product_line_name) : null,
        productLineLogoUrl: row.product_line_logo_url ? String(row.product_line_logo_url) : null,
        runnerAgentId: row.runner_agent_id ? String(row.runner_agent_id) : null,
        runnerAgentName: row.runner_agent_name ? String(row.runner_agent_name) : null,
        runnerLastSeen: row.runner_last_seen || null,
        runnerStatus: row.runner_status ? String(row.runner_status) : null,
        runnerOsType: row.runner_os_type ? String(row.runner_os_type) : null,
        runnerOsVersion: row.runner_os_version ? String(row.runner_os_version) : null,
        runnerVersion: row.runner_version ? String(row.runner_version) : null,
        runnerCapabilities: row.runner_capabilities || null,
        codeAgentId: row.code_agent_id ? String(row.code_agent_id) : null,
        codeAgentName: row.code_agent_name ? String(row.code_agent_name) : null,
        codeAgentType: row.code_agent_type ? String(row.code_agent_type) : null,
        description: row.description ? String(row.description) : null,
        status: String(row.status || 'active'),
        taskCount: row.task_count != null ? Number(row.task_count) : 0,
        activeExecutionCount: row.active_execution_count != null ? Number(row.active_execution_count) : 0,
        createdAt: row.created_at || null,
        updatedAt: row.updated_at || null,
    };
};

const mapTask = (row) => {
    if (!row) return null;
    return {
        id: String(row.id),
        workspaceId: String(row.workspace_id),
        userId: Number(row.user_id),
        taskType: String(row.task_type || 'general'),
        rdTaskId: row.rd_task_id ? String(row.rd_task_id) : null,
        rdTaskTitle: row.rd_task_title ? String(row.rd_task_title) : null,
        rdTaskStatus: row.rd_task_status ? String(row.rd_task_status) : null,
        title: String(row.title || ''),
        instruction: row.instruction ? String(row.instruction) : null,
        status: String(row.status || 'active'),
        lastExecutionStatus: row.last_execution_status ? String(row.last_execution_status) : null,
        lastExecutionAt: row.last_execution_at || null,
        executionCount: row.execution_count != null ? Number(row.execution_count) : 0,
        createdAt: row.created_at || null,
        updatedAt: row.updated_at || null,
    };
};

const mapExecution = (row) => {
    if (!row) return null;
    const runningLog = row.running_log ? String(row.running_log) : null;
    return {
        id: String(row.id),
        workspaceId: String(row.workspace_id),
        workspaceName: row.workspace_name ? String(row.workspace_name) : null,
        taskId: row.task_id ? String(row.task_id) : null,
        taskTitle: row.task_title ? String(row.task_title) : null,
        taskType: row.task_type ? String(row.task_type) : null,
        rdTaskId: row.rd_task_id ? String(row.rd_task_id) : null,
        userId: Number(row.user_id),
        userName: row.user_name ? String(row.user_name) : null,
        relayJobId: row.relay_job_id ? String(row.relay_job_id) : null,
        clientRequestId: row.client_request_id ? String(row.client_request_id) : null,
        status: String(row.status || 'pending'),
        runningLog,
        progressRows: parseExecutionProgressRows(runningLog),
        errorMessage: row.error_message ? String(row.error_message) : null,
        notes: row.notes ? String(row.notes) : null,
        startedAt: row.started_at || null,
        completedAt: row.completed_at || null,
        createdAt: row.created_at || null,
        updatedAt: row.updated_at || null,
    };
};

const normalizeRunnerHostOs = (value) => {
    const raw = String(value || '').trim().toLowerCase();
    if (!raw) return 'windows';
    if (raw.includes('mac') || raw.includes('darwin')) return 'macos';
    if (raw.includes('linux')) return 'linux';
    return 'windows';
};

const resolveWorkspaceCliBasicInfo = async ({ workspace, userId }) => {
    if (!workspace) return null;

    // Resolve tenant ID from user for tenant-scoped runner config lookup
    let tenantId = null;
    try {
        const userRow = await prisma.users.findUnique({
            where: { id: userId },
            select: { tenant_id: true },
        });
        tenantId = userRow?.tenant_id || null;
    } catch {
        // continue without tenant - will fail below if required
    }

    const preferredHostOs = normalizeRunnerHostOs(workspace.runnerOsType);
    const hostOrder = [preferredHostOs, ...['windows', 'macos', 'linux'].filter((item) => item !== preferredHostOs)];
    for (const hostOs of hostOrder) {
        try {
            const cfg = await desktopRunnerService.getRunnerConfig(userId, { hostOs }, tenantId);
            if (!cfg) continue;
            const settings = cfg.settings && typeof cfg.settings === 'object' ? cfg.settings : {};
            return {
                hostOs: cfg.hostOs || hostOs,
                userRole: cfg.userRole || null,
                jobFolderPath: cfg.jobFolderPath || null,
                runnerVersion: settings.runnerVersion || null,
                pollIntervalMs: Number.isFinite(Number(settings.pollIntervalMs)) ? Number(settings.pollIntervalMs) : null,
                heartbeatIntervalMs: Number.isFinite(Number(settings.heartbeatIntervalMs)) ? Number(settings.heartbeatIntervalMs) : null,
                requestTimeoutMs: Number.isFinite(Number(settings.requestTimeoutMs)) ? Number(settings.requestTimeoutMs) : null,
                execTimeoutMs: Number.isFinite(Number(settings.execTimeoutMs)) ? Number(settings.execTimeoutMs) : null,
            };
        } catch {
            // keep trying fallback OS profiles
        }
    }
    return null;
};

const resolveRequiredTenantIdForUser = async (userId, context) => {
    const userRow = await prisma.users.findUnique({
        where: { id: userId },
        select: { tenant_id: true },
    });
    return requireTenantId(userRow?.tenant_id || null, context);
};

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------

export const listWorkspacesForUser = async (userId, { limit = 50, offset = 0 } = {}) => {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
    const safeOffset = Math.max(0, Number(offset) || 0);

    const workspaces = await prisma.agentic_workspaces.findMany({
        where: {
            user_id: userId,
            status: 'active',
        },
        orderBy: { updated_at: 'desc' },
        take: safeLimit,
        skip: safeOffset,
    });

    if (!workspaces.length) return [];

    const workspaceIds = workspaces.map((w) => w.id);

    const [taskCounts, execCounts, productLines, runners, codeAgents] = await Promise.all([
        prisma.agentic_workspace_tasks.groupBy({
            by: ['workspace_id'],
            where: { workspace_id: { in: workspaceIds }, status: 'active' },
            _count: true,
        }),
        prisma.agentic_workspace_executions.groupBy({
            by: ['workspace_id'],
            where: { workspace_id: { in: workspaceIds }, status: { in: ['queued', 'running'] } },
            _count: true,
        }),
        (async () => {
            const plIds = [...new Set(workspaces.map((w) => w.product_line_id).filter(Boolean))];
            if (!plIds.length) return [];
            return prisma.product_lines.findMany({
                where: { id: { in: plIds } },
                select: { id: true, name: true, logo_url: true },
            });
        })(),
        (async () => {
            const runnerIds = [...new Set(workspaces.map((w) => w.runner_agent_id).filter(Boolean))];
            if (!runnerIds.length) return [];
            return prisma.dsphere_cli_runtime.findMany({
                where: { id: { in: runnerIds } },
                select: {
                    id: true,
                    machine_name: true,
                    last_heartbeat_at: true,
                    status: true,
                    os_type: true,
                    os_version: true,
                    runner_version: true,
                    capabilities: true,
                },
            });
        })(),
        (async () => {
            const agentIds = [...new Set(workspaces.map((w) => w.code_agent_id).filter(Boolean))];
            if (!agentIds.length) return [];
            return prisma.vibe_code_agents.findMany({
                where: { id: { in: agentIds } },
                select: { id: true, agent_name: true, agent_type: true },
            });
        })(),
    ]);

    const taskCountMap = Object.fromEntries(taskCounts.map((tc) => [tc.workspace_id, tc._count]));
    const execCountMap = Object.fromEntries(execCounts.map((ec) => [ec.workspace_id, ec._count]));
    const productLineMap = Object.fromEntries(productLines.map((pl) => [pl.id, pl]));
    const runnerMap = Object.fromEntries(runners.map((r) => [r.id, r]));
    const codeAgentMap = Object.fromEntries(codeAgents.map((ca) => [ca.id, ca]));

    return workspaces.map((ws) => {
        const pl = ws.product_line_id ? productLineMap[ws.product_line_id] : null;
        const runner = ws.runner_agent_id ? runnerMap[ws.runner_agent_id] : null;
        const agent = ws.code_agent_id ? codeAgentMap[ws.code_agent_id] : null;
        return mapWorkspace({
            ...ws,
            product_line_name: pl?.name || null,
            product_line_logo_url: pl?.logo_url || null,
            runner_agent_name: runner?.machine_name || null,
            runner_last_seen: runner?.last_heartbeat_at || null,
            runner_status: runner?.status || null,
            runner_os_type: runner?.os_type || null,
            runner_os_version: runner?.os_version || null,
            runner_version: runner?.runner_version || null,
            runner_capabilities: runner?.capabilities || null,
            code_agent_name: agent?.agent_name || null,
            code_agent_type: agent?.agent_type || null,
            task_count: taskCountMap[ws.id] || 0,
            active_execution_count: execCountMap[ws.id] || 0,
        });
    });
};

export const getWorkspaceById = async (id, userId) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id, user_id: userId },
    });
    if (!ws) return null;

    const [productLine, runner, codeAgent] = await Promise.all([
        ws.product_line_id
            ? prisma.product_lines.findUnique({
                  where: { id: ws.product_line_id },
                  select: { id: true, name: true, logo_url: true },
              })
            : null,
        ws.runner_agent_id
            ? prisma.dsphere_cli_runtime.findUnique({
                  where: { id: ws.runner_agent_id },
                  select: {
                      id: true,
                      machine_name: true,
                      last_heartbeat_at: true,
                      status: true,
                      os_type: true,
                      os_version: true,
                      runner_version: true,
                      capabilities: true,
                  },
              })
            : null,
        ws.code_agent_id
            ? prisma.vibe_code_agents.findUnique({
                  where: { id: ws.code_agent_id },
                  select: { id: true, agent_name: true, agent_type: true },
              })
            : null,
    ]);

    return mapWorkspace({
        ...ws,
        product_line_name: productLine?.name || null,
        product_line_logo_url: productLine?.logo_url || null,
        runner_agent_name: runner?.machine_name || null,
        runner_last_seen: runner?.last_heartbeat_at || null,
        runner_status: runner?.status || null,
        runner_os_type: runner?.os_type || null,
        runner_os_version: runner?.os_version || null,
        runner_version: runner?.runner_version || null,
        runner_capabilities: runner?.capabilities || null,
        code_agent_name: codeAgent?.agent_name || null,
        code_agent_type: codeAgent?.agent_type || null,
    });
};

export const getWorkspaceWithGitRepos = async (id, userId) => {
    const workspace = await getWorkspaceById(id, userId);
    const cliBasicInfo = await resolveWorkspaceCliBasicInfo({ workspace, userId });
    if (!workspace || !workspace.productLineId) return { workspace, gitRepos: [], cliBasicInfo };

    const repoRows = await prisma.product_line_git_repos.findMany({
        where: { product_line_id: workspace.productLineId },
        orderBy: { sort_order: 'asc' },
        select: { git_repo: true, description: true, sort_order: true },
    });
    return { workspace, gitRepos: repoRows, cliBasicInfo };
};

export const createWorkspace = async (data, userId) => {
    const id = randomUUID();
    const name = String(data.name || '').trim();
    if (!name) throw Object.assign(new Error('name is required'), { statusCode: 400 });
    const tenantId = await resolveRequiredTenantIdForUser(userId, 'agenticWorkspace.createWorkspace');

    const workspaceType = ['rdtask', 'generic'].includes(data.workspaceType) ? data.workspaceType : 'generic';

    await prisma.agentic_workspaces.create({
        data: {
            tenant_id: tenantId,
            id,
            user_id: userId,
            name,
            workspace_type: workspaceType,
            product_line_id: data.productLineId || null,
            runner_agent_id: data.runnerAgentId || null,
            code_agent_id: data.codeAgentId || null,
            description: data.description ? String(data.description).trim() || null : null,
            status: 'active',
        },
    });
    return getWorkspaceById(id, userId);
};

export const updateWorkspace = async (id, data, userId) => {
    const existing = await prisma.agentic_workspaces.findFirst({
        where: { id, user_id: userId },
        select: { id: true },
    });
    if (!existing) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const updateData = {};
    if (data.name !== undefined) updateData.name = String(data.name).trim();
    if (data.description !== undefined) updateData.description = data.description ? String(data.description).trim() || null : null;
    if (data.productLineId !== undefined) updateData.product_line_id = data.productLineId || null;
    if (data.runnerAgentId !== undefined) updateData.runner_agent_id = data.runnerAgentId || null;
    if (data.codeAgentId !== undefined) updateData.code_agent_id = data.codeAgentId || null;
    if (data.status !== undefined) updateData.status = String(data.status);

    if (Object.keys(updateData).length) {
        await prisma.agentic_workspaces.update({
            where: { id },
            data: updateData,
        });
    }
    return getWorkspaceById(id, userId);
};

export const archiveWorkspace = async (id, userId) => {
    const result = await prisma.agentic_workspaces.updateMany({
        where: { id, user_id: userId },
        data: { status: 'archived' },
    });
    if (!result.count) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });
    return { ok: true };
};

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export const listTasks = async (workspaceId, userId, { limit = 100, offset = 0 } = {}) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    const safeOffset = Math.max(0, Number(offset) || 0);

    const tasks = await prisma.agentic_workspace_tasks.findMany({
        where: { workspace_id: workspaceId, status: 'active' },
        orderBy: { created_at: 'asc' },
        take: safeLimit,
        skip: safeOffset,
    });

    if (!tasks.length) return [];

    const taskIds = tasks.map((t) => t.id);
    const rdTaskIds = tasks.map((t) => t.rd_task_id).filter(Boolean);

    const [rdTasks, execAggs] = await Promise.all([
        rdTaskIds.length
            ? prisma.rd_tasks.findMany({
                  where: { id: { in: rdTaskIds } },
                  select: { id: true, title: true, status: true },
              })
            : [],
        prisma.agentic_workspace_executions.groupBy({
            by: ['task_id'],
            where: { task_id: { in: taskIds } },
            _count: true,
            _max: { created_at: true },
        }),
    ]);

    const rdTaskMap = Object.fromEntries(rdTasks.map((r) => [r.id, r]));
    const execAggMap = Object.fromEntries(execAggs.map((e) => [e.task_id, e]));

    const tasksWithLastStatus = await Promise.all(
        tasks.map(async (task) => {
            const agg = execAggMap[task.id];
            let lastExecStatus = null;
            if (agg && agg._count > 0) {
                const lastExec = await prisma.agentic_workspace_executions.findFirst({
                    where: { task_id: task.id },
                    orderBy: { created_at: 'desc' },
                    select: { status: true },
                });
                lastExecStatus = lastExec?.status || null;
            }
            const rd = task.rd_task_id ? rdTaskMap[task.rd_task_id] : null;
            return mapTask({
                ...task,
                rd_task_title: rd?.title || null,
                rd_task_status: rd?.status || null,
                last_execution_status: lastExecStatus,
                last_execution_at: agg?._max?.created_at || null,
                execution_count: agg?._count || 0,
            });
        })
    );

    return tasksWithLastStatus;
};

export const createTask = async (workspaceId, data, userId) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const title = String(data.title || '').trim();
    if (!title) throw Object.assign(new Error('title is required'), { statusCode: 400 });
    const tenantId = await resolveRequiredTenantIdForUser(userId, 'agenticWorkspace.createTask');

    const id = randomUUID();
    const task = await prisma.agentic_workspace_tasks.create({
        data: {
            tenant_id: tenantId,
            id,
            workspace_id: workspaceId,
            user_id: userId,
            task_type: 'general',
            rd_task_id: null,
            title,
            instruction: data.instruction ? String(data.instruction).trim() || null : null,
            status: 'active',
        },
    });

    return mapTask(task);
};

export const linkRdTasks = async (workspaceId, rdTaskIds, userId) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true, workspace_type: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    if (ws.workspace_type !== 'rdtask') {
        throw Object.assign(new Error('Linking RD tasks is only allowed in RD Task workspaces'), { statusCode: 400 });
    }

    if (!Array.isArray(rdTaskIds) || !rdTaskIds.length) {
        throw Object.assign(new Error('rdTaskIds must be a non-empty array'), { statusCode: 400 });
    }

    const [rdRows, existingLinks] = await Promise.all([
        prisma.rd_tasks.findMany({
            where: { id: { in: rdTaskIds } },
            select: { id: true, title: true },
        }),
        prisma.agentic_workspace_tasks.findMany({
            where: {
                workspace_id: workspaceId,
                task_type: 'rdtask',
                rd_task_id: { in: rdTaskIds },
            },
            select: { rd_task_id: true },
        }),
    ]);

    const rdMap = Object.fromEntries(rdRows.map((r) => [String(r.id), String(r.title || r.id)]));
    const alreadyLinked = new Set(existingLinks.map((r) => String(r.rd_task_id)));

    const toInsert = rdTaskIds.filter((rid) => !alreadyLinked.has(String(rid)));
    if (toInsert.length > 0) {
        const tenantId = await resolveRequiredTenantIdForUser(userId, 'agenticWorkspace.linkRdTasks');
        const createData = toInsert.map((rdId) => ({
            tenant_id: tenantId,
            id: randomUUID(),
            workspace_id: workspaceId,
            user_id: userId,
            task_type: 'rdtask',
            rd_task_id: rdId,
            title: rdMap[String(rdId)] || String(rdId),
            instruction: null,
            status: 'active',
        }));
        await prisma.agentic_workspace_tasks.createMany({ data: createData });
    }
    return { linked: toInsert.length, skipped: rdTaskIds.length - toInsert.length };
};

export const deleteTask = async (taskId, workspaceId, userId) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const result = await prisma.agentic_workspace_tasks.updateMany({
        where: { id: taskId, workspace_id: workspaceId },
        data: { status: 'archived' },
    });
    if (!result.count) throw Object.assign(new Error('Task not found'), { statusCode: 404 });
    return { ok: true };
};

export const updateTask = async (taskId, workspaceId, data, userId) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const existing = await prisma.agentic_workspace_tasks.findFirst({
        where: { id: taskId, workspace_id: workspaceId, status: 'active' },
        select: { id: true, task_type: true },
    });
    if (!existing) throw Object.assign(new Error('Task not found'), { statusCode: 404 });

    if (existing.task_type === 'rdtask') {
        throw Object.assign(new Error('Cannot edit RD-linked tasks'), { statusCode: 400 });
    }

    const updateData = {};
    if (data.title !== undefined) {
        const title = String(data.title || '').trim();
        if (!title) throw Object.assign(new Error('title cannot be empty'), { statusCode: 400 });
        updateData.title = title;
    }
    if (data.instruction !== undefined) {
        updateData.instruction = data.instruction ? String(data.instruction).trim() || null : null;
    }

    if (!Object.keys(updateData).length) {
        throw Object.assign(new Error('No fields to update'), { statusCode: 400 });
    }

    const updated = await prisma.agentic_workspace_tasks.update({
        where: { id: taskId },
        data: updateData,
    });

    return mapTask(updated);
};

// ---------------------------------------------------------------------------
// Executions
// ---------------------------------------------------------------------------

export const startExecution = async (taskId, workspaceId, userId, options = {}) => {
    const { selectedSkillIds = [] } = options;
    const tenantId = await resolveRequiredTenantIdForUser(userId, 'agenticWorkspace.startExecution');

    const taskRow = await prisma.agentic_workspace_tasks.findFirst({
        where: { id: taskId, workspace_id: workspaceId, status: 'active' },
    });
    if (!taskRow) throw Object.assign(new Error('Task not found'), { statusCode: 404 });

    const rdTask = taskRow.rd_task_id
        ? await prisma.rd_tasks.findUnique({
              where: { id: taskRow.rd_task_id },
              select: { title: true, description: true, status: true },
          })
        : null;

    const task = {
        ...taskRow,
        rd_task_title: rdTask?.title || null,
        rd_task_description: rdTask?.description || null,
        rd_task_status: rdTask?.status || null,
    };

    const { workspace, gitRepos, cliBasicInfo } = await getWorkspaceWithGitRepos(workspaceId, userId);
    if (!workspace) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });
    if (!workspace.runnerAgentId) {
        throw Object.assign(new Error('Workspace has no CLI runtime configured'), { statusCode: 400 });
    }
    if (task.task_type === 'rdtask' && workspace.productLineId && (!Array.isArray(gitRepos) || gitRepos.length === 0)) {
        throw Object.assign(
            new Error('Cannot start RD task: linked product line has no Git Repo configured'),
            { statusCode: 400 }
        );
    }

    const execId = randomUUID();
    if (task.task_type === 'rdtask') {
        const plainTaskDesc = stripRichTextToPlain(task.rd_task_description || '');
        const plainInstruction = stripRichTextToPlain(task.instruction || '');
        const effectiveInstruction = plainInstruction || plainTaskDesc || String(task.title || '').trim();
        const paramsLines = [
            '# Agentic Workspace Dispatch',
            '',
            `workspace_id: ${workspace.id}`,
            `workspace_name: ${workspace.name || '-'}`,
            `workspace_task_id: ${task.id}`,
            `workspace_execution_id: ${execId}`,
            `runner_agent_id: ${workspace.runnerAgentId || '-'}`,
            `code_agent: ${workspace.codeAgentName || workspace.codeAgentId || '-'}`,
            '',
            '## Git Repos',
            ...(gitRepos.length
                ? gitRepos.map((repo, idx) => `- ${idx + 1}. ${String(repo.git_repo || '').trim()}${repo.description ? ` (${String(repo.description).trim()})` : ''}`)
                : ['- (none)']),
            '',
            '## Requirement',
            plainTaskDesc || task.title || '-',
        ];
        if (plainInstruction) {
            paramsLines.push('', '## Workspace Instruction', plainInstruction);
        }

        const dispatchResult = await desktopRunnerService.createRunnerRdtaskJob({
            id: `aw_${execId.replace(/-/g, '').slice(0, 20)}`,
            title: String(task.rd_task_title || task.title || '').trim() || `Agentic Workspace ${execId}`,
            description: plainTaskDesc || String(task.title || '').trim() || undefined,
            expectation: effectiveInstruction || undefined,
            taskCategory: 'AgenticWorkspace',
            rdtaskStatus: String(task.rd_task_status || '').trim() || undefined,
            priority: 'Medium',
            createdAt: new Date().toISOString(),
            productLine: {
                id: workspace.productLineId || undefined,
                name: workspace.productLineName || undefined
            },
            requirements: [
                plainTaskDesc || String(task.title || '').trim()
            ].filter(Boolean),
            acceptanceCriteria: effectiveInstruction ? [effectiveInstruction] : [],
            constraints: [],
            paramsMd: paramsLines.join('\n'),
            aiCodingInstruction: effectiveInstruction || undefined,
            vibeAgentType: workspace.codeAgentType || undefined,
            vibeAgentName: workspace.codeAgentName || undefined,
            gitRepos: gitRepos.map((repo) => ({
                gitRepo: String(repo.git_repo || '').trim(),
                description: repo.description ? String(repo.description).trim() : ''
            }))
        }, userId);

        await prisma.agentic_workspace_executions.create({
            data: {
                tenant_id: tenantId,
                id: execId,
                workspace_id: workspaceId,
                task_id: taskId,
                user_id: userId,
                relay_job_id: null,
                client_request_id: String(dispatchResult?.task?.id || '').trim() || null,
                status: 'queued',
                running_log: `RDTASK job queued | id=${String(dispatchResult?.task?.id || '').trim() || '-'} | file=${String(dispatchResult?.fileName || '').trim() || 'unknown'}`,
                started_at: new Date(),
            },
        });
    } else {
        // Generic tasks run in the CLI's runner workspace directory
        // Always derive workspace path from jobFolderPath
        const jobFolder = String(cliBasicInfo?.jobFolderPath || '').trim();
        if (!jobFolder) {
            throw Object.assign(
                new Error('Cannot start Agentic Workspace task: CLI runner-workspace path is not configured'),
                { statusCode: 400 }
            );
        }
        // CLI derives workspaceDir as {jobFolderPath}/.runner-workspace
        const runnerWorkspaceDir = jobFolder.endsWith('.runner-workspace')
            ? jobFolder
            : `${jobFolder}/.runner-workspace`;

        // Skill matching for generic tasks - use user-selected skills if provided, otherwise auto-match
        let matchedSkills = [];
        const userSelectedSkillIds = Array.isArray(selectedSkillIds) ? selectedSkillIds.filter(Boolean) : [];
        try {
            const userRow = await prisma.users.findUnique({
                where: { id: userId },
                select: { tenant_id: true },
            });
            const tenantId = userRow?.tenant_id || null;
            if (tenantId) {
                const skillGoal = String(task.instruction || task.title || '').trim();
                const skillMatchResult = await taskTypePlannersService.matchCliSkillsForGoalByTaskType(
                    { goal: skillGoal, limit: 5 },
                    userId,
                    tenantId
                );
                if (Array.isArray(skillMatchResult?.matches)) {
                    if (userSelectedSkillIds.length > 0) {
                        matchedSkills = skillMatchResult.matches
                            .filter((s) => userSelectedSkillIds.includes(s.skillRecordId))
                            .slice(0, 5);
                    } else {
                        matchedSkills = skillMatchResult.matches.slice(0, 3);
                    }
                }
            }
        } catch (skillErr) {
            console.warn('[AgenticWorkspace] Skill matching failed (non-blocking):', skillErr?.message || skillErr);
        }

        // Build relay message
        const lines = [
            '[AGENTIC WORKSPACE TASK]',
            'Task Type: generic',
            `Title: ${task.title}`,
        ];
        if (task.instruction) {
            lines.push(`Instruction: ${task.instruction}`);
        }
        // For generic tasks, use runner workspace as working directory (not local project path)
        lines.push(`Working Directory: ${runnerWorkspaceDir}`);
        if (workspace.codeAgentId && workspace.codeAgentName) {
            lines.push(`Code Agent: ${workspace.codeAgentName}`);
        }
        if (gitRepos.length) {
            lines.push('Git Repos:');
            for (const repo of gitRepos) {
                lines.push(`- ${repo.git_repo}${repo.description ? '  (' + repo.description + ')' : ''}`);
            }
        }
        if (matchedSkills.length > 0) {
            lines.push('Suggested Skills:');
            for (const skill of matchedSkills) {
                lines.push(`- ${skill.name}${skill.reason ? ' (' + skill.reason + ')' : ''}`);
            }
        }
        const message = lines.join('\n');
        const clientRequestId = randomUUID().replace(/-/g, '').slice(0, 32);

        // Enqueue relay job with matched skills metadata
        const relayJob = await webCliRelayService.enqueueRunnerWebCliRelayJob({
            userId,
            message,
            clientRequestId,
            metadata: matchedSkills.length > 0 ? {
                suggestedSkills: matchedSkills,
                skillsUserSelected: userSelectedSkillIds.length > 0,
            } : undefined,
        });

        await prisma.agentic_workspace_executions.create({
            data: {
                tenant_id: tenantId,
                id: execId,
                workspace_id: workspaceId,
                task_id: taskId,
                user_id: userId,
                relay_job_id: relayJob.id,
                client_request_id: clientRequestId,
                status: 'queued',
                started_at: new Date(),
            },
        });
    }

    const execution = await prisma.agentic_workspace_executions.findUnique({ where: { id: execId } });
    return mapExecution(execution);
};

export const listExecutions = async (workspaceId, userId) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true, name: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const executions = await prisma.agentic_workspace_executions.findMany({
        where: { workspace_id: workspaceId },
        orderBy: { created_at: 'desc' },
        take: 200,
    });

    if (!executions.length) return [];

    const taskIds = [...new Set(executions.map((e) => e.task_id).filter(Boolean))];
    const userIds = [...new Set(executions.map((e) => e.user_id))];

    const [tasks, users] = await Promise.all([
        taskIds.length
            ? prisma.agentic_workspace_tasks.findMany({
                  where: { id: { in: taskIds } },
                  select: { id: true, title: true, task_type: true, rd_task_id: true },
              })
            : [],
        prisma.users.findMany({
            where: { id: { in: userIds } },
            select: { id: true, name: true },
        }),
    ]);

    const taskMap = Object.fromEntries(tasks.map((t) => [t.id, t]));
    const userMap = Object.fromEntries(users.map((u) => [u.id, u]));

    const rows = executions.map((exec) => {
        const task = exec.task_id ? taskMap[exec.task_id] : null;
        const user = userMap[exec.user_id];
        return {
            ...exec,
            task_title: task?.title || null,
            task_type: task?.task_type || null,
            rd_task_id: task?.rd_task_id || null,
            workspace_name: ws.name,
            user_name: user?.name || null,
        };
    });

    const concurrencyLimit = pLimit(SYNC_CONCURRENCY_LIMIT);
    const syncedRows = await Promise.all(
        rows.map((row) =>
            concurrencyLimit(async () => {
                try {
                    return await syncExecutionStatusFromRdtaskBuckets(String(row.id), row, userId);
                } catch (error) {
                    console.error('[AgenticWorkspace] Failed to sync RDTASK execution list row:', error?.message || error);
                    return row;
                }
            })
        )
    );
    return syncedRows.map(mapExecution);
};

export const getExecutionStatus = async (executionId, workspaceId, userId) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true, name: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const execution = await prisma.agentic_workspace_executions.findFirst({
        where: { id: executionId, workspace_id: workspaceId },
    });
    if (!execution) throw Object.assign(new Error('Execution not found'), { statusCode: 404 });

    const [task, user] = await Promise.all([
        execution.task_id
            ? prisma.agentic_workspace_tasks.findUnique({
                  where: { id: execution.task_id },
                  select: { title: true, task_type: true, rd_task_id: true, instruction: true },
              })
            : null,
        prisma.users.findUnique({
            where: { id: execution.user_id },
            select: { name: true },
        }),
    ]);

    let exec = {
        ...execution,
        task_title: task?.title || null,
        task_type: task?.task_type || null,
        rd_task_id: task?.rd_task_id || null,
        instruction: task?.instruction || null,
        workspace_name: ws.name,
        user_name: user?.name || null,
    };

    try {
        const synced = await syncExecutionStatusFromRdtaskBuckets(executionId, exec, userId);
        exec = { ...exec, ...synced };
    } catch (e) {
        console.error('[AgenticWorkspace] Failed to sync RDTASK bucket status:', e?.message || e);
    }

    // Sync status from relay job if not yet terminal
    if (!TERMINAL_STATUSES.has(exec.status) && exec.relay_job_id) {
        try {
            const job = await webCliRelayService.getRunnerWebCliRelayJobByIdForUser({
                userId,
                jobId: exec.relay_job_id,
            });
            if (job) {
                let newStatus = exec.status;
                if (job.status === 'completed') newStatus = 'completed';
                else if (job.status === 'failed') newStatus = 'failed';
                else if (job.status === 'cancelled') newStatus = 'cancelled';
                else if (job.status === 'running') newStatus = 'running';
                else if (job.status === 'queued') newStatus = 'queued';

                const isTerminal = TERMINAL_STATUSES.has(newStatus);
                const updateData = {
                    status: newStatus,
                    running_log: job.runningLog || exec.running_log || null,
                    error_message: job.errorMessage || null,
                };
                if (isTerminal && !exec.completed_at) {
                    updateData.completed_at = new Date();
                }
                await prisma.agentic_workspace_executions.update({
                    where: { id: executionId },
                    data: updateData,
                });
                exec.status = newStatus;
                exec.running_log = job.runningLog || exec.running_log;
                exec.error_message = job.errorMessage;
            }
        } catch (e) {
            console.error('[AgenticWorkspace] Failed to sync relay job status:', e.message);
        }
    }

    return mapExecution(exec);
};

export const listExecutionsByTask = async (taskId, workspaceId, userId, { limit: queryLimit = 50, offset = 0 } = {}) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const safeLimit = Math.max(1, Math.min(200, Number(queryLimit) || 50));
    const safeOffset = Math.max(0, Number(offset) || 0);

    const executions = await prisma.agentic_workspace_executions.findMany({
        where: { task_id: taskId, workspace_id: workspaceId },
        orderBy: { created_at: 'desc' },
        take: safeLimit,
        skip: safeOffset,
    });

    if (!executions.length) return [];

    const [task, users] = await Promise.all([
        prisma.agentic_workspace_tasks.findUnique({
            where: { id: taskId },
            select: { task_type: true },
        }),
        prisma.users.findMany({
            where: { id: { in: executions.map((e) => e.user_id) } },
            select: { id: true, name: true },
        }),
    ]);

    const userMap = Object.fromEntries(users.map((u) => [u.id, u]));
    const rows = executions.map((exec) => ({
        ...exec,
        task_type: task?.task_type || null,
        user_name: userMap[exec.user_id]?.name || null,
    }));

    const concurrencyLimit = pLimit(SYNC_CONCURRENCY_LIMIT);
    const syncedRows = await Promise.all(
        rows.map((row) =>
            concurrencyLimit(async () => {
                try {
                    return await syncExecutionStatusFromRdtaskBuckets(String(row.id), row, userId);
                } catch (error) {
                    console.error('[AgenticWorkspace] Failed to sync RDTASK execution task row:', error?.message || error);
                    return row;
                }
            })
        )
    );
    return syncedRows.map(mapExecution);
};

export const cancelExecution = async (executionId, workspaceId, userId) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const exec = await prisma.agentic_workspace_executions.findFirst({
        where: { id: executionId, workspace_id: workspaceId },
        select: { relay_job_id: true, client_request_id: true, status: true },
    });
    if (!exec) throw Object.assign(new Error('Execution not found'), { statusCode: 404 });

    if (TERMINAL_STATUSES.has(exec.status)) {
        return { ok: true, alreadyDone: true };
    }

    if (exec.client_request_id) {
        try {
            await webCliRelayService.cancelRunnerWebCliRelayJobForUser({
                userId,
                clientRequestId: exec.client_request_id,
                reason: 'Cancelled by user from Agentic Workspace',
            });
        } catch (e) {
            console.warn('[AgenticWorkspace] Could not cancel relay job:', e.message);
        }
    }

    await prisma.agentic_workspace_executions.updateMany({
        where: { id: executionId, workspace_id: workspaceId },
        data: { status: 'cancelled', completed_at: new Date() },
    });
    return { ok: true };
};

export const saveExecutionNotes = async (executionId, workspaceId, userId, notes) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const result = await prisma.agentic_workspace_executions.updateMany({
        where: { id: executionId, workspace_id: workspaceId },
        data: { notes: notes ? String(notes).trim() || null : null },
    });
    if (!result.count) throw Object.assign(new Error('Execution not found'), { statusCode: 404 });
    return { ok: true };
};

export const submitConfirmationResponse = async (executionId, workspaceId, userId, { response, approved }) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const exec = await prisma.agentic_workspace_executions.findFirst({
        where: { id: executionId, workspace_id: workspaceId },
        select: { relay_job_id: true },
    });
    if (!exec) throw Object.assign(new Error('Execution not found'), { statusCode: 404 });

    const relayJobId = exec.relay_job_id;
    if (!relayJobId) throw Object.assign(new Error('Execution has no relay job'), { statusCode: 400 });

    const confirmationStatus = approved ? 'approved' : 'rejected';
    // runner_web_cli_relay_jobs doesn't have a Prisma model, using raw SQL
    const [updateRes] = await pool.query(
        `UPDATE runner_web_cli_relay_jobs
         SET confirmation_status = ?, confirmation_response = ?, confirmation_responded_at = NOW(), updated_at = NOW()
         WHERE id = ? AND confirmation_status = 'pending'`,
        [confirmationStatus, response || null, relayJobId]
    );

    if (!updateRes.affectedRows) {
        throw Object.assign(new Error('No pending confirmation for this execution'), { statusCode: 400 });
    }

    return { ok: true, confirmationStatus };
};

export const previewSkillsForTask = async (taskId, workspaceId, userId) => {
    const ws = await prisma.agentic_workspaces.findFirst({
        where: { id: workspaceId, user_id: userId },
        select: { id: true },
    });
    if (!ws) throw Object.assign(new Error('Workspace not found'), { statusCode: 404 });

    const task = await prisma.agentic_workspace_tasks.findFirst({
        where: { id: taskId, workspace_id: workspaceId },
        select: { id: true, task_type: true, title: true, instruction: true },
    });
    if (!task) throw Object.assign(new Error('Task not found'), { statusCode: 404 });

    if (task.task_type === 'rdtask') {
        return { skills: [], message: 'Skill matching is only available for generic tasks' };
    }

    const userRow = await prisma.users.findUnique({
        where: { id: userId },
        select: { tenant_id: true },
    });
    const tenantId = userRow?.tenant_id || null;
    if (!tenantId) {
        return { skills: [], message: 'Tenant not found for user' };
    }

    const skillGoal = String(task.instruction || task.title || '').trim();
    if (!skillGoal) {
        return { skills: [], message: 'Task has no instruction or title' };
    }

    try {
        const skillMatchResult = await taskTypePlannersService.matchCliSkillsForGoalByTaskType(
            { goal: skillGoal, limit: 5 },
            userId,
            tenantId
        );
        return {
            skills: Array.isArray(skillMatchResult?.matches) ? skillMatchResult.matches : [],
            consideredCount: skillMatchResult?.consideredCount || 0,
            aiWorker: skillMatchResult?.aiWorker || null,
        };
    } catch (err) {
        console.error('[AgenticWorkspace] previewSkillsForTask error:', err?.message || err);
        return { skills: [], message: 'Failed to match skills', error: err?.message };
    }
};
