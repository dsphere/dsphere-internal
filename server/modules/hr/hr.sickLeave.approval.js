/**
 * 病假与审批内核关联：按 domain_type=sick_leave + domain_id 查找当前待办任务。
 */
import prisma from '../../utils/prisma.js';
import { canAuthorizePendingStep, getUserRoleNames } from '../leave/leave.approval.js';

function taskToStepShape(task) {
    return {
        approver_id: task.assignee_user_id,
        approver_role: task.assignee_role
    };
}

/**
 * @param {string} sickLeaveId
 * @returns {Promise<import('@prisma/client').approval_tasks | null>}
 */
export async function findCurrentPendingTaskForSickLeave(sickLeaveId) {
    const sid = String(sickLeaveId || '').trim();
    if (!sid) return null;

    const inst = await prisma.approval_instances.findUnique({
        where: {
            domain_type_domain_id: { domain_type: 'sick_leave', domain_id: sid }
        }
    });
    if (!inst || inst.status !== 'RUNNING') {
        return null;
    }
    return prisma.approval_tasks.findFirst({
        where: { instance_id: inst.id, status: 'PENDING' },
        orderBy: { step_no: 'asc' }
    });
}

/**
 * 为列表行打上 `_approvalPipelineReady`、`_approvalActionAllowed`（与 `applyTaskAction` / `canAuthorizePendingStep` 一致）。
 * @param {Array<Record<string, unknown>>} rows - `listSickLeave` 的 `rows`
 * @param {{ id?: number|null }} ctx - 当前用户上下文
 */
export async function enrichSickLeaveRowsWithApprovalPipeline(rows, ctx) {
    if (!Array.isArray(rows) || rows.length === 0) return rows;
    const userId = Number(ctx?.id);
    if (!Number.isFinite(userId) || userId <= 0) {
        return rows.map((r) => ({
            ...r,
            _approvalPipelineReady: false,
            _approvalActionAllowed: false
        }));
    }

    const userRoleNames = await getUserRoleNames(userId);
    const ids = [...new Set(rows.map((r) => String(r?.id || '').trim()).filter(Boolean))];
    if (ids.length === 0) {
        return rows.map((r) => ({
            ...r,
            _approvalPipelineReady: false,
            _approvalActionAllowed: false
        }));
    }

    const instances = await prisma.approval_instances.findMany({
        where: {
            domain_type: 'sick_leave',
            domain_id: { in: ids },
            status: 'RUNNING'
        },
        select: { id: true, domain_id: true }
    });
    if (instances.length === 0) {
        return rows.map((r) => ({
            ...r,
            _approvalPipelineReady: false,
            _approvalActionAllowed: false
        }));
    }

    const instanceIds = instances.map((i) => i.id);
    const allPending = await prisma.approval_tasks.findMany({
        where: {
            instance_id: { in: instanceIds },
            status: 'PENDING'
        },
        select: {
            instance_id: true,
            step_no: true,
            assignee_user_id: true,
            assignee_role: true
        },
        orderBy: [{ instance_id: 'asc' }, { step_no: 'asc' }]
    });

    const firstPendingByInstance = new Map();
    for (const t of allPending) {
        if (!firstPendingByInstance.has(t.instance_id)) {
            firstPendingByInstance.set(t.instance_id, t);
        }
    }

    const metaByDomain = new Map();
    for (const inst of instances) {
        const domainId = String(inst.domain_id);
        const task = firstPendingByInstance.get(inst.id);
        if (!task) {
            metaByDomain.set(domainId, { ready: false, allowed: false });
            continue;
        }
        const step = taskToStepShape(task);
        const allowed = canAuthorizePendingStep(step, userId, userRoleNames);
        metaByDomain.set(domainId, { ready: true, allowed });
    }

    return rows.map((r) => {
        const domainId = String(r?.id || '').trim();
        const m = metaByDomain.get(domainId);
        if (!m) {
            return {
                ...r,
                _approvalPipelineReady: false,
                _approvalActionAllowed: false
            };
        }
        return {
            ...r,
            _approvalPipelineReady: m.ready,
            _approvalActionAllowed: m.ready && m.allowed
        };
    });
}
