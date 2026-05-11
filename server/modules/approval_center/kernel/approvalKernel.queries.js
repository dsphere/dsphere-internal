/**
 * Read models for approval kernel (replaces legacy workflow_instances / workflow_tasks / workflow_events SQL).
 */
import prisma from '../../../utils/prisma.js';
import { canAuthorizePendingStep, getUserRoleNames } from '../../leave/leave.approval.js';
import { domainTypeToWorkflowType } from '../approvalFlowRegistry.js';

let approvalInstancesHasTenantIdCache = null;

const approvalInstancesHasTenantId = async () => {
    if (typeof approvalInstancesHasTenantIdCache === 'boolean') {
        return approvalInstancesHasTenantIdCache;
    }
    try {
        const rows = await prisma.$queryRawUnsafe(
            `SELECT 1
               FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE()
                AND TABLE_NAME = 'approval_instances'
                AND COLUMN_NAME = 'tenant_id'
              LIMIT 1`
        );
        approvalInstancesHasTenantIdCache = Array.isArray(rows) && rows.length > 0;
    } catch {
        approvalInstancesHasTenantIdCache = false;
    }
    return approvalInstancesHasTenantIdCache;
};

const toIso = (v) => {
    if (!v) return null;
    const d = v instanceof Date ? v : new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const parsePositiveInt = (value) => {
    const parsed = Number.parseInt(String(value ?? '').trim(), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const formatAmountAnnotation = (currency, amount) => {
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount)) return null;
    const ccy = String(currency || 'CNY').trim() || 'CNY';
    return `${ccy} ${numericAmount.toLocaleString()}`;
};

const buildHistoryDetailKey = (workflowType, workflowId) =>
    `${String(workflowType || '').trim()}:${String(workflowId || '').trim()}`;

const loadHistoryDescriptionDetails = async (rows, tenantId, canScopeTenant) => {
    const expenseIds = [];
    const leaveIds = [];
    const paymentIds = [];
    for (const row of rows) {
        const rawDomain = String(row?.domain_type || 'workflow').trim() || 'workflow';
        const workflowType = domainTypeToWorkflowType(rawDomain);
        const workflowId = String(row?.domain_id ?? '').trim();
        if (!workflowId) continue;
        if (workflowType === 'expense') {
            const id = parsePositiveInt(workflowId);
            if (id) expenseIds.push(id);
        } else if (workflowType === 'leave' || workflowType === 'sick') {
            leaveIds.push(workflowId);
        } else if (workflowType === 'payment') {
            const id = parsePositiveInt(workflowId);
            if (id) paymentIds.push(id);
        }
    }

    const detailMap = new Map();

    if (expenseIds.length > 0) {
        const expenseRows = await prisma.expense_reports.findMany({
            where: {
                id: { in: Array.from(new Set(expenseIds)) },
                ...(canScopeTenant ? { tenant_id: tenantId } : {})
            },
            select: { id: true, title: true, description: true, total_amount: true, currency: true }
        });
        for (const row of expenseRows) {
            const workflowId = String(row.id);
            const description = String(row.description || '').trim() || String(row.title || '').trim();
            detailMap.set(buildHistoryDetailKey('expense', workflowId), {
                description,
                amountAnnotation: formatAmountAnnotation(row.currency, row.total_amount)
            });
        }
    }

    if (leaveIds.length > 0) {
        const leaveRows = await prisma.leave_requests.findMany({
            where: {
                id: { in: Array.from(new Set(leaveIds)) },
                ...(canScopeTenant ? { tenant_id: tenantId } : {})
            },
            select: { id: true, reason: true }
        });
        for (const row of leaveRows) {
            detailMap.set(buildHistoryDetailKey('leave', row.id), {
                description: String(row.reason || '').trim(),
                amountAnnotation: null
            });
            detailMap.set(buildHistoryDetailKey('sick', row.id), {
                description: String(row.reason || '').trim(),
                amountAnnotation: null
            });
        }
    }

    if (paymentIds.length > 0) {
        const paymentRows = await prisma.employee_loan_advances.findMany({
            where: {
                id: { in: Array.from(new Set(paymentIds)) },
                ...(canScopeTenant ? { tenant_id: tenantId } : {})
            },
            select: { id: true, purpose: true, repayment_note: true }
        });
        for (const row of paymentRows) {
            const description =
                String(row.repayment_note || '').trim() || String(row.purpose || '').trim();
            detailMap.set(buildHistoryDetailKey('payment', row.id), {
                description,
                amountAnnotation: null
            });
        }
    }

    return detailMap;
};

const buildFacets = (data) => {
    const status = {};
    const category = {};
    const flowId = {};
    for (const row of data) {
        const s = String(row.status || '');
        status[s] = (status[s] || 0) + 1;
        const c = String(row.category || '');
        category[c] = (category[c] || 0) + 1;
        const f = String(row.flowId || '');
        flowId[f] = (flowId[f] || 0) + 1;
    }
    return { status, category, flowId };
};

const defaultActions = [
    { actionKey: 'APPROVE', label: 'Approve' },
    { actionKey: 'REJECT', label: 'Reject' }
];

const isUnknownTenantIdArgumentError = (error) => {
    const msg = String(error?.message || '');
    return msg.includes('Unknown argument `tenant_id`');
};

/**
 * Throws a critical migration error when tenant isolation cannot be enforced.
 * This prevents data leakage when tenant_id column exists in DB but Prisma schema is stale.
 */
const throwTenantIsolationError = (operation) => {
    const err = new Error(
        `CRITICAL: tenant_id column exists in approval_instances but Prisma schema is stale. ` +
        `Cannot enforce tenant isolation for "${operation}". Run "prisma generate" to update the Prisma client.`
    );
    err.code = 'TENANT_ISOLATION_REQUIRED';
    err.statusCode = 500;
    throw err;
};

/**
 * Linear chain: only the lowest step_no among PENDING tasks is actionable (see applyTaskAction).
 * New instances create every step as PENDING until earlier steps are approved; without this filter
 * the inbox would list future steps and Approve would fail with "Not the current approval step".
 * @param {Array<{ instance_id: string, step_no: number }>} tasks
 */
function filterToCurrentPendingStepTasks(tasks) {
    const minStepByInstance = new Map();
    for (const t of tasks) {
        const iid = String(t.instance_id);
        const sn = Number(t.step_no);
        if (!Number.isFinite(sn)) continue;
        const prev = minStepByInstance.get(iid);
        if (prev === undefined || sn < prev) minStepByInstance.set(iid, sn);
    }
    return tasks.filter((t) => {
        const iid = String(t.instance_id);
        const sn = Number(t.step_no);
        return Number.isFinite(sn) && minStepByInstance.get(iid) === sn;
    });
}

const mapTaskRow = (task) => {
    const inst = task.instance;
    const applicant = inst?.applicant;
    const rawDomain = String(inst?.domain_type || 'workflow').trim() || 'workflow';
    const workflowType = domainTypeToWorkflowType(rawDomain);
    const workflowId = String(inst?.domain_id ?? '').trim();
    return {
        id: task.id,
        taskId: task.id,
        instanceId: task.instance_id,
        category: workflowType,
        workflowType,
        workflowId,
        flowId: '',
        title: inst?.title || '',
        status: task.status || 'PENDING',
        createdAt: toIso(inst?.created_at || task.created_at),
        dueAt: toIso(task.due_at),
        applicant: {
            name: applicant?.name || '',
            avatarUrl: applicant?.avatar_url || null
        },
        actions: defaultActions
    };
};

/**
 * Inbox: pending tasks on RUNNING instances, filtered by assignee / role (same rules as leave approval).
 */
export const listApprovalKernelTasksForActor = async ({ userId, roles: _roles, query: _query, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }
    const userRoleNames = await getUserRoleNames(uid);

    const canScopeTenant = tenantId && await approvalInstancesHasTenantId();
    const buildInstanceWhere = (withTenant) =>
        withTenant ? { status: 'RUNNING', tenant_id: tenantId } : { status: 'RUNNING' };
    let rows;
    try {
        rows = await prisma.approval_tasks.findMany({
            where: {
                status: 'PENDING',
                instance: { is: buildInstanceWhere(Boolean(canScopeTenant)) }
            },
            include: {
                instance: {
                    include: {
                        applicant: { select: { name: true, avatar_url: true } }
                    }
                },
                assignee: { select: { name: true } }
            },
            orderBy: [{ instance_id: 'asc' }, { step_no: 'asc' }]
        });
    } catch (e) {
        if (canScopeTenant && isUnknownTenantIdArgumentError(e)) {
            // TenantId was provided but tenant_id column check passed (column exists).
            // If this error occurs, it means Prisma schema is stale - must not fall back
            // to non-tenant-scoped queries as that would expose all tenants' data.
            throwTenantIsolationError('listApprovalKernelTasksForActor');
        }
        throw e;
    }

    const currentStepRows = filterToCurrentPendingStepTasks(rows);
    const data = [];
    for (const task of currentStepRows) {
        const step = {
            approver_id: task.assignee_user_id,
            approver_role: task.assignee_role
        };
        if (canAuthorizePendingStep(step, uid, userRoleNames)) {
            data.push(mapTaskRow(task));
        }
    }
    return { data, facets: buildFacets(data) };
};

/**
 * 与 listApprovalKernelTasksForActor 相同授权规则，仅返回条数（供 Header 轮询，避免拉全量任务 DTO）。
 */
export const countApprovalKernelTasksForActor = async ({ userId, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }
    const userRoleNames = await getUserRoleNames(uid);
    const canScopeTenant = tenantId && await approvalInstancesHasTenantId();
    const buildInstanceWhere = (withTenant) =>
        withTenant ? { status: 'RUNNING', tenant_id: tenantId } : { status: 'RUNNING' };
    let rows;
    try {
        rows = await prisma.approval_tasks.findMany({
            where: {
                status: 'PENDING',
                instance: { is: buildInstanceWhere(Boolean(canScopeTenant)) }
            },
            select: {
                instance_id: true,
                step_no: true,
                assignee_user_id: true,
                assignee_role: true
            }
        });
    } catch (e) {
        /** 常见：迁移未跑全，`approval_tasks` 等表不存在（Prisma P2021） */
        const code = e?.code;
        const msg = String(e?.message || '');
        if (canScopeTenant && isUnknownTenantIdArgumentError(e)) {
            // TenantId was provided but Prisma schema is stale - must enforce tenant isolation
            throwTenantIsolationError('countApprovalKernelTasksForActor');
        }
        if (code === 'P2021' || msg.includes("doesn't exist") || msg.includes("Unknown table")) {
            console.warn('[approval-center] countApprovalKernelTasksForActor: schema not ready, returning count 0.', code || '', msg);
            return { count: 0 };
        }
        throw e;
    }
    const currentStepRows = filterToCurrentPendingStepTasks(rows);
    let count = 0;
    for (const task of currentStepRows) {
        const step = {
            approver_id: task.assignee_user_id,
            approver_role: task.assignee_role
        };
        if (canAuthorizePendingStep(step, uid, userRoleNames)) {
            count += 1;
        }
    }
    return { count };
};

/**
 * 当前用户作为申请人、且实例仍在审批中（RUNNING）的记录 — 供「我的申请」列表。
 */
export const listMyPendingApplicationsForApplicant = async ({ userId, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }
    const canScopeTenant = tenantId && await approvalInstancesHasTenantId();
    const buildInstanceWhere = (withTenant) =>
        withTenant
            ? { applicant_user_id: uid, status: 'RUNNING', tenant_id: tenantId }
            : { applicant_user_id: uid, status: 'RUNNING' };
    let rows;
    try {
        rows = await prisma.approval_instances.findMany({
            where: buildInstanceWhere(Boolean(canScopeTenant)),
            orderBy: { created_at: 'desc' },
            take: 200,
            include: {
                applicant: { select: { name: true, avatar_url: true } }
            }
        });
    } catch (e) {
        const code = e?.code;
        const msg = String(e?.message || '');
        if (canScopeTenant && isUnknownTenantIdArgumentError(e)) {
            // TenantId was provided but Prisma schema is stale - must enforce tenant isolation
            throwTenantIsolationError('listMyPendingApplicationsForApplicant');
        }
        if (code === 'P2021' || msg.includes("doesn't exist") || msg.includes('Unknown table')) {
            console.warn(
                '[approval-center] listMyPendingApplicationsForApplicant: schema not ready, returning 0.',
                code || '',
                msg
            );
            return { data: [], facets: buildFacets([]) };
        }
        throw e;
    }
    const data = rows.map((inst) => {
        const rawDomain = String(inst.domain_type || 'workflow').trim() || 'workflow';
        const workflowType = domainTypeToWorkflowType(rawDomain);
        const workflowId = String(inst.domain_id ?? '').trim();
        const applicant = inst.applicant;
        return {
            id: inst.id,
            taskId: null,
            instanceId: inst.id,
            category: workflowType,
            workflowType,
            workflowId,
            flowId: '',
            title: inst.title || '',
            status: 'PENDING',
            createdAt: toIso(inst.created_at),
            updatedAt: toIso(inst.updated_at),
            dueAt: null,
            applicant: {
                name: applicant?.name || '',
                avatarUrl: applicant?.avatar_url || null
            },
            actions: []
        };
    });
    return { data, facets: buildFacets(data) };
};

/**
 * 当前用户「经手」过的审批实例：任一步骤被指为审批人，或任一步骤上产生过操作（含 COMMENT）。
 * 不限制实例状态（含 RUNNING）。
 */
export const listApprovalKernelParticipatedForUser = async ({ userId, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }
    const canScopeTenant = tenantId && await approvalInstancesHasTenantId();
    const baseWhere = {
        OR: [
            { tasks: { some: { assignee_user_id: uid } } },
            { tasks: { some: { actions: { some: { actor_user_id: uid } } } } }
        ]
    };
    const withTenantWhere = canScopeTenant ? { AND: [baseWhere, { tenant_id: tenantId }] } : baseWhere;
    let rows;
    try {
        rows = await prisma.approval_instances.findMany({
            where: withTenantWhere,
            orderBy: { updated_at: 'desc' },
            take: 200,
            include: {
                applicant: { select: { name: true, avatar_url: true } }
            }
        });
    } catch (e) {
        if (canScopeTenant && isUnknownTenantIdArgumentError(e)) {
            // TenantId was provided but Prisma schema is stale - must enforce tenant isolation
            throwTenantIsolationError('listApprovalKernelParticipatedForUser');
        }
        const code = e?.code;
        const msg = String(e?.message || '');
        if (code === 'P2021' || msg.includes("doesn't exist") || msg.includes('Unknown table')) {
            console.warn(
                '[approval-center] listApprovalKernelParticipatedForUser: schema not ready, returning 0.',
                code || '',
                msg
            );
            return { data: [], facets: buildFacets([]) };
        }
        throw e;
    }
    const data = rows.map((row) => {
        const rawDomain = String(row.domain_type || 'workflow').trim() || 'workflow';
        const workflowType = domainTypeToWorkflowType(rawDomain);
        const workflowId = String(row.domain_id ?? '').trim();
        return {
            id: row.id,
            taskId: row.id,
            instanceId: row.id,
            flowId: '',
            title: row.title || '',
            status: row.status || '',
            createdAt: toIso(row.created_at),
            dueAt: toIso(row.updated_at),
            updatedAt: toIso(row.updated_at),
            category: workflowType,
            workflowType,
            workflowId,
            applicant: {
                name: row.applicant?.name || '',
                avatarUrl: row.applicant?.avatar_url || null
            },
            actions: []
        };
    });
    const facets = { instanceStatus: {} };
    for (const r of data) {
        const s = String(r.status || '');
        facets.instanceStatus[s] = (facets.instanceStatus[s] || 0) + 1;
    }
    return { data, facets };
};

export const listApprovalKernelHistoryFromDb = async ({ userId, query: _query, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }
    const canScopeTenant = tenantId && await approvalInstancesHasTenantId();
    const buildWhere = (withTenant) => ({
        status: { in: ['APPROVED', 'REJECTED', 'CANCELLED'] },
        OR: [
            { applicant_user_id: uid },
            { tasks: { some: { assignee_user_id: uid } } },
            { tasks: { some: { actions: { some: { actor_user_id: uid } } } } }
        ],
        ...(withTenant ? { tenant_id: tenantId } : {})
    });
    let rows = [];
    try {
        rows = await prisma.approval_instances.findMany({
            where: buildWhere(Boolean(canScopeTenant)),
            orderBy: { updated_at: 'desc' },
            take: 200,
            include: {
                applicant: { select: { name: true, avatar_url: true } }
            }
        });
    } catch (e) {
        if (canScopeTenant && isUnknownTenantIdArgumentError(e)) {
            // TenantId was provided but Prisma schema is stale - must enforce tenant isolation
            throwTenantIsolationError('listApprovalKernelHistoryFromDb');
        }
        throw e;
    }
    const historyDetailMap = await loadHistoryDescriptionDetails(rows, tenantId, Boolean(canScopeTenant));
    const data = rows.map((row) => {
        const rawDomain = String(row.domain_type || 'workflow').trim() || 'workflow';
        const workflowType = domainTypeToWorkflowType(rawDomain);
        const workflowId = String(row.domain_id ?? '').trim();
        const detail = historyDetailMap.get(buildHistoryDetailKey(workflowType, workflowId));
        const description = String(detail?.description || '').trim() || String(row.title || '').trim();
        return {
            id: row.id,
            taskId: row.id,
            instanceId: row.id,
            flowId: '',
            title: row.title || '',
            description,
            amountAnnotation: detail?.amountAnnotation || null,
            status: row.status || '',
            createdAt: toIso(row.created_at),
            dueAt: toIso(row.updated_at),
            updatedAt: toIso(row.updated_at),
            category: workflowType,
            workflowType,
            workflowId,
            applicant: {
                name: row.applicant?.name || '',
                avatarUrl: row.applicant?.avatar_url || null
            },
            actions: []
        };
    });
    const facets = { instanceStatus: {} };
    for (const r of data) {
        const s = String(r.status || '');
        facets.instanceStatus[s] = (facets.instanceStatus[s] || 0) + 1;
    }
    return { data, facets };
};

/**
 * Timeline: instance metadata + approval_task_actions in time order.
 */
export const getApprovalKernelInstanceTimeline = async (instanceId, userId, tenantId = null) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }
    const id = String(instanceId || '').trim();
    if (!id) {
        const err = new Error('Invalid instance id');
        err.statusCode = 400;
        throw err;
    }
    const canScopeTenant = tenantId && await approvalInstancesHasTenantId();
    let inst = null;
    try {
        inst = await prisma.approval_instances.findFirst({
            where: {
                id,
                ...(canScopeTenant ? { tenant_id: tenantId } : {})
            },
            include: {
                applicant: { select: { name: true, avatar_url: true } }
            }
        });
    } catch (e) {
        if (canScopeTenant && isUnknownTenantIdArgumentError(e)) {
            // TenantId was provided but Prisma schema is stale - must enforce tenant isolation
            throwTenantIsolationError('getApprovalKernelInstanceTimeline');
        }
        throw e;
    }
    if (!inst) {
        const err = new Error('Instance not found');
        err.statusCode = 404;
        throw err;
    }
    const isApplicant = Number(inst.applicant_user_id) === uid;
    const isParticipant = await prisma.approval_tasks.findFirst({
        where: {
            instance_id: id,
            OR: [
                { assignee_user_id: uid },
                { actions: { some: { actor_user_id: uid } } }
            ]
        },
        select: { id: true }
    });
    if (!isApplicant && !isParticipant) {
        const err = new Error('Forbidden');
        err.statusCode = 403;
        throw err;
    }

    const actionRows = await prisma.approval_task_actions.findMany({
        where: { task: { instance_id: id } },
        orderBy: { created_at: 'asc' },
        include: {
            task: { select: { step_no: true, step_key: true } },
            actor: { select: { id: true, name: true } }
        }
    });

    const applicant = inst.applicant;
    const events = actionRows.map((row) => ({
        eventId: row.id,
        at: toIso(row.created_at),
        eventType: row.action_key || null,
        actor: {
            userId: row.actor_user_id,
            name: row.actor?.name || null,
            displayName: row.actor?.name || null
        },
        comment: row.comment != null ? String(row.comment) : null,
        from: null,
        to: null,
        metadata: row.payload_json && typeof row.payload_json === 'object' ? row.payload_json : null
    }));

    return {
        instance: {
            instanceId: inst.id,
            flowId: null,
            flowVersion: null,
            title: inst.title || '',
            status: inst.status || '',
            createdAt: toIso(inst.created_at),
            updatedAt: toIso(inst.updated_at),
            domainType: inst.domain_type,
            domainId: inst.domain_id,
            applicant: {
                name: applicant?.name || '',
                avatarUrl: applicant?.avatar_url || null
            },
            entity: {
                domainType: inst.domain_type,
                domainId: inst.domain_id,
                workflowType: inst.domain_type,
                workflowId: inst.domain_id
            }
        },
        events
    };
};
