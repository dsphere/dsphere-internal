/**
 * P2 审批内核：实例创建、任务推进、统一动作入口（approval_instances / approval_tasks / approval_task_actions）。
 * 业务侧终态逻辑由 domain 钩子处理（如 leave）。
 */
import { randomUUID } from 'crypto';
import prisma from '../../../utils/prisma.js';
import { requireTenantId } from '../../../utils/tenantScope.js';
import { canAuthorizePendingStep, getUserRoleNames } from '../../leave/leave.approval.js';
import { runLeaveAfterApprove, runLeaveAfterReject } from './approvalKernel.leaveIntegration.js';
import { runSickLeaveAfterApprove, runSickLeaveAfterReject } from './approvalKernel.sickLeaveIntegration.js';
import {
    runExpenseAfterFinalApprove,
    runExpenseAfterReject,
    syncExpenseReportFromKernelInstance
} from './approvalKernel.expenseIntegration.js';
import {
    runLoanAdvanceAfterFinalApprove,
    runLoanAdvanceAfterReject,
    syncLoanAdvanceApprovalMirrorFromKernel
} from './approvalKernel.loanAdvanceIntegration.js';
import { FLOW_KEYS, domainTypeToWorkflowType } from '../approvalFlowRegistry.js';
import { sendApprovalNotification } from '../../push/push.service.js';

/**
 * @param {object} params
 * @param {string} params.domainType - e.g. leave
 * @param {string} params.domainId - business primary key
 * @param {string} [params.title]
 * @param {number} params.applicantUserId
 * @param {Array<{ stepNo: number, stepKey: string, assigneeUserId?: number|null, assigneeRole?: string|null }>} params.tasks
 * @param {string} [params.tenantId]
 */
export async function createApprovalInstance({ domainType, domainId, title, applicantUserId, tasks, tenantId }) {
    if (!Array.isArray(tasks) || tasks.length === 0) {
        const err = new Error('tasks array required');
        err.statusCode = 400;
        throw err;
    }
    const tid = requireTenantId(tenantId, 'createApprovalInstance');
    const instanceId = randomUUID();
    const firstStep = tasks.reduce((m, t) => Math.min(m, t.stepNo), tasks[0].stepNo);

    const result = await prisma.$transaction(async (tx) => {
        await tx.approval_instances.create({
            data: {
                id: instanceId,
                domain_type: String(domainType),
                domain_id: String(domainId),
                title: title != null ? String(title) : null,
                applicant_user_id: applicantUserId,
                status: 'RUNNING',
                current_step_no: firstStep,
                tenant_id: tid
            }
        });

        for (const t of tasks) {
            await tx.approval_tasks.create({
                data: {
                    id: randomUUID(),
                    instance_id: instanceId,
                    step_no: t.stepNo,
                    step_key: String(t.stepKey),
                    assignee_user_id: t.assigneeUserId ?? null,
                    assignee_role: t.assigneeRole ?? null,
                    status: 'PENDING',
                    tenant_id: tid
                }
            });
        }

        return tx.approval_instances.findUnique({
            where: { id: instanceId, tenant_id: tid },
            include: { tasks: { orderBy: { step_no: 'asc' } } }
        });
    });

    // Notify first approver(s) in background (fire-and-forget)
    setImmediate(() => notifyCurrentApprovers(instanceId, tid).catch(() => {}));

    return result;
}

/**
 * 将实例的 current_step_no 对齐到当前最小 pending 步骤（线性链）。
 */
export async function assignNextTasks(instanceId, tenantId) {
    const iid = String(instanceId || '').trim();
    if (!iid) {
        const err = new Error('instanceId required');
        err.statusCode = 400;
        throw err;
    }
    const tid = requireTenantId(tenantId, 'assignNextTasks');

    return prisma.$transaction(async (tx) => {
        const pending = await tx.approval_tasks.findMany({
            where: { instance_id: iid, status: 'PENDING', tenant_id: tid },
            orderBy: { step_no: 'asc' },
            take: 1
        });
        const nextStepNo = pending[0]?.step_no ?? null;
        await tx.approval_instances.update({
            where: { id: iid, tenant_id: tid },
            data: {
                current_step_no: nextStepNo != null ? nextStepNo : 0,
                updated_at: new Date()
            }
        });
        return tx.approval_instances.findUnique({
            where: { id: iid, tenant_id: tid },
            include: { tasks: { orderBy: { step_no: 'asc' } } }
        });
    });
}

function taskToStepShape(task) {
    return {
        approver_id: task.assignee_user_id,
        approver_role: task.assignee_role
    };
}

/**
 * @param {object} params
 * @param {string} params.taskId
 * @param {string} params.actionKey - APPROVE | REJECT | RETURN | COMMENT | WITHDRAW
 * @param {string|number} params.actorUserId
 * @param {string|null} [params.comment]
 * @param {object|null} [params.payload]
 * @param {string|null} [params.idempotencyKey]
 * @param {string|null} [params.clientEntry] — 审批入口（如 approval_center、hr_module、leave_module），写入 approval_task_actions.payload_json
 */
function mergeTaskActionPayload(payload, clientEntry) {
    const base = payload != null && typeof payload === 'object' && !Array.isArray(payload) ? { ...payload } : {};
    if (clientEntry != null && String(clientEntry).trim() !== '') {
        base.clientEntry = String(clientEntry).trim();
    }
    return Object.keys(base).length > 0 ? base : undefined;
}

export async function applyTaskAction({
    taskId,
    actionKey,
    actorUserId,
    comment,
    payload,
    idempotencyKey,
    clientEntry,
    authorizationContext,
    tenantId
}) {
    const uid = Number(actorUserId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }
    const tId = String(taskId || '').trim();
    const act = String(actionKey || '').trim().toUpperCase();
    const allowed = new Set(['APPROVE', 'REJECT', 'RETURN', 'WITHDRAW', 'COMMENT']);
    if (!allowed.has(act)) {
        const err = new Error('Unsupported action');
        err.statusCode = 400;
        throw err;
    }
    const tid = requireTenantId(tenantId, 'applyTaskAction');

    const task = await prisma.approval_tasks.findUnique({
        where: { id: tId, tenant_id: tid },
        include: { instance: true }
    });
    if (!task) {
        const err = new Error('Task not found');
        err.statusCode = 404;
        throw err;
    }
    const inst = task.instance;
    if (!inst || inst.status !== 'RUNNING') {
        const err = new Error('Instance is not active');
        err.statusCode = 400;
        throw err;
    }

    const pendingOrdered = await prisma.approval_tasks.findMany({
        where: { instance_id: task.instance_id, status: 'PENDING', tenant_id: tid },
        orderBy: { step_no: 'asc' }
    });
    const current = pendingOrdered[0];
    if (!current || current.id !== task.id) {
        const err = new Error('Not the current approval step');
        err.statusCode = 400;
        throw err;
    }

    const userRoleNames = await getUserRoleNames(uid);
    let authorized = canAuthorizePendingStep(taskToStepShape(task), uid, userRoleNames);
    if (
        !authorized &&
        inst.domain_type === FLOW_KEYS.EXPENSE &&
        authorizationContext?.expenseLegacy &&
        authorizationContext.expenseLegacy.expenseScopeOverride
    ) {
        authorized = true;
    }
    if (!authorized) {
        const err = new Error('Forbidden');
        err.statusCode = 403;
        throw err;
    }

    if (idempotencyKey) {
        const dup = await prisma.approval_task_actions.findFirst({
            where: { task_id: tId, idempotency_key: String(idempotencyKey), tenant_id: tid }
        });
        if (dup) {
            if (inst.domain_type === FLOW_KEYS.LOAN_ADVANCE) {
                try {
                    await syncLoanAdvanceApprovalMirrorFromKernel(inst.domain_id);
                } catch (e) {
                    console.error('syncLoanAdvanceApprovalMirrorFromKernel (idempotent) failed', e);
                }
            }
            const instFresh = await prisma.approval_instances.findUnique({ where: { id: inst.id, tenant_id: tid } });
            return { ok: true, idempotent: true, task: { status: task.status }, instance: { status: instFresh?.status } };
        }
    }

    const payloadForDb = mergeTaskActionPayload(payload, clientEntry);

    const result = await prisma.$transaction(async (tx) => {
        await tx.approval_task_actions.create({
            data: {
                id: randomUUID(),
                task_id: tId,
                action_key: act,
                actor_user_id: uid,
                comment: comment != null ? String(comment) : null,
                payload_json: payloadForDb ?? undefined,
                idempotency_key: idempotencyKey != null ? String(idempotencyKey) : null,
                tenant_id: tid
            }
        });

        if (act === 'COMMENT') {
            return { ok: true, task: { status: task.status }, instance: { status: inst.status } };
        }

        if (act === 'REJECT' || act === 'RETURN') {
            await tx.approval_tasks.update({
                where: { id: tId, tenant_id: tid },
                data: { status: 'REJECTED', updated_at: new Date() }
            });
            await tx.approval_tasks.updateMany({
                where: {
                    instance_id: inst.id,
                    tenant_id: tid,
                    status: 'PENDING',
                    NOT: { id: tId }
                },
                data: { status: 'WITHDRAWN', updated_at: new Date() }
            });
            await tx.approval_instances.update({
                where: { id: inst.id, tenant_id: tid },
                data: { status: 'REJECTED', updated_at: new Date() }
            });

            if (inst.domain_type === 'leave') {
                await runLeaveAfterReject(tx, {
                    requestId: inst.domain_id,
                    operatorId: uid,
                    comment: comment != null ? String(comment) : null
                });
            }

            if (inst.domain_type === 'sick_leave') {
                await runSickLeaveAfterReject(tx, {
                    sickLeaveId: inst.domain_id,
                    operatorId: uid,
                    comment: comment != null ? String(comment) : null
                });
            }

            if (inst.domain_type === FLOW_KEYS.EXPENSE) {
                await runExpenseAfterReject(tx, {
                    reportId: inst.domain_id,
                    reason: comment != null ? String(comment) : null
                });
            }

            if (inst.domain_type === FLOW_KEYS.LOAN_ADVANCE) {
                await runLoanAdvanceAfterReject(tx, {
                    advanceId: inst.domain_id,
                    reason: comment != null ? String(comment) : null
                });
            }

            const instFresh = await tx.approval_instances.findUnique({ where: { id: inst.id, tenant_id: tid } });
            return {
                ok: true,
                task: { status: 'REJECTED' },
                instance: { status: instFresh?.status ?? 'REJECTED' }
            };
        }

        if (act === 'APPROVE') {
            await tx.approval_tasks.update({
                where: { id: tId, tenant_id: tid },
                data: { status: 'APPROVED', updated_at: new Date() }
            });

            const remainingPending = await tx.approval_tasks.count({
                where: { instance_id: inst.id, status: 'PENDING', tenant_id: tid }
            });

            if (remainingPending === 0) {
                await tx.approval_instances.update({
                    where: { id: inst.id, tenant_id: tid },
                    data: { status: 'APPROVED', updated_at: new Date() }
                });

                if (inst.domain_type === 'leave') {
                    await runLeaveAfterApprove(tx, {
                        requestId: inst.domain_id,
                        comment: comment != null ? String(comment) : null
                    });
                }

                if (inst.domain_type === 'sick_leave') {
                    await runSickLeaveAfterApprove(tx, {
                        sickLeaveId: inst.domain_id,
                        operatorId: uid,
                        comment: comment != null ? String(comment) : null
                    });
                }

                if (inst.domain_type === FLOW_KEYS.EXPENSE) {
                    await runExpenseAfterFinalApprove(tx, {
                        reportId: inst.domain_id,
                        comment: comment != null ? String(comment) : null,
                        actorUserId: uid
                    });
                }

                if (inst.domain_type === FLOW_KEYS.LOAN_ADVANCE) {
                    await runLoanAdvanceAfterFinalApprove(tx, {
                        advanceId: inst.domain_id
                    });
                }
            } else {
                await assignNextTasksWithinTx(tx, inst.id, tid);
                if (inst.domain_type === FLOW_KEYS.EXPENSE) {
                    await syncExpenseReportFromKernelInstance(tx, inst.id);
                }
            }

            const instFresh = await tx.approval_instances.findUnique({ where: { id: inst.id, tenant_id: tid } });
            const taskFresh = await tx.approval_tasks.findUnique({ where: { id: tId, tenant_id: tid } });
            return {
                ok: true,
                task: { status: taskFresh?.status ?? 'APPROVED' },
                instance: { status: instFresh?.status ?? 'RUNNING' }
            };
        }

        if (act === 'WITHDRAW') {
            const err = new Error('Withdraw not supported');
            err.statusCode = 400;
            throw err;
        }

        const err = new Error('Unsupported action');
        err.statusCode = 400;
        throw err;
    });

    if (
        inst.domain_type === FLOW_KEYS.LOAN_ADVANCE &&
        (act === 'APPROVE' || act === 'REJECT' || act === 'RETURN')
    ) {
        try {
            await syncLoanAdvanceApprovalMirrorFromKernel(inst.domain_id);
        } catch (e) {
            console.error('syncLoanAdvanceApprovalMirrorFromKernel failed', e);
        }
    }

    // Notify next approver(s) when APPROVE moves to next step (instance still RUNNING)
    if (act === 'APPROVE' && result?.instance?.status === 'RUNNING') {
        setImmediate(() => notifyCurrentApprovers(inst.id, tid).catch(() => {}));
    }

    return result;
}

async function assignNextTasksWithinTx(tx, instanceId, tenantId) {
    const pending = await tx.approval_tasks.findMany({
        where: { instance_id: String(instanceId), status: 'PENDING', tenant_id: tenantId },
        orderBy: { step_no: 'asc' },
        take: 1
    });
    const nextStepNo = pending[0]?.step_no ?? 0;
    await tx.approval_instances.update({
        where: { id: String(instanceId), tenant_id: tenantId },
        data: {
            current_step_no: nextStepNo,
            updated_at: new Date()
        }
    });
}

/**
 * Cancel a RUNNING approval chain for a domain (e.g. leave request withdrawn by applicant).
 * @param {import('@prisma/client').Prisma.TransactionClient|import('@prisma/client').PrismaClient} txOrPrisma
 */
export async function cancelApprovalInstanceForDomain(txOrPrisma, { domainType, domainId, tenantId }) {
    const client = txOrPrisma || prisma;
    const dtype = String(domainType);
    const did = String(domainId);
    const tid = requireTenantId(tenantId, 'cancelApprovalInstanceForDomain');
    const inst = await client.approval_instances.findUnique({
        where: { domain_type_domain_id: { domain_type: dtype, domain_id: did }, tenant_id: tid }
    });
    if (!inst || inst.status !== 'RUNNING') return;
    await client.approval_tasks.updateMany({
        where: { instance_id: inst.id, status: 'PENDING', tenant_id: tid },
        data: { status: 'WITHDRAWN', updated_at: new Date() }
    });
    await client.approval_instances.update({
        where: { id: inst.id, tenant_id: tid },
        data: { status: 'CANCELLED', updated_at: new Date() }
    });
}

/**
 * Notify approver(s) for the current pending step of an approval instance.
 * Fires in background, does not block the caller.
 * @param {string} instanceId
 * @param {string} tenantId
 */
export async function notifyCurrentApprovers(instanceId, tenantId) {
    try {
        const inst = await prisma.approval_instances.findUnique({
            where: { id: instanceId, tenant_id: tenantId },
            include: {
                applicant: { select: { name: true } },
                tasks: {
                    where: { status: 'PENDING' },
                    orderBy: { step_no: 'asc' },
                    take: 1
                }
            }
        });
        if (!inst || inst.status !== 'RUNNING' || !inst.tasks?.length) return;

        const currentTask = inst.tasks[0];
        const approverUserIds = [];

        if (currentTask.assignee_user_id) {
            approverUserIds.push(currentTask.assignee_user_id);
        } else if (currentTask.assignee_role) {
            const usersWithRole = await prisma.users.findMany({
                where: {
                    tenant_id: tenantId,
                    role_ids: { not: null }
                },
                select: { id: true, role_ids: true }
            });
            for (const u of usersWithRole) {
                try {
                    const roles = typeof u.role_ids === 'string' ? JSON.parse(u.role_ids) : u.role_ids;
                    if (Array.isArray(roles) && roles.includes(currentTask.assignee_role)) {
                        approverUserIds.push(u.id);
                    }
                } catch {
                    // Skip malformed role_ids
                }
            }
        }

        if (approverUserIds.length === 0) return;

        const workflowType = domainTypeToWorkflowType(inst.domain_type) || inst.domain_type;
        const title = `New Approval Request: ${inst.title || workflowType}`;

        await sendApprovalNotification({
            tenantId,
            approverUserIds,
            title,
            applicantName: inst.applicant?.name,
            workflowType,
            workflowId: inst.domain_id,
            instanceId: inst.id,
        });
    } catch (error) {
        console.error('notifyCurrentApprovers failed:', error);
    }
}
