/**
 * Expense reports (`expense_reports`) — sync with approval kernel tasks and terminal hooks.
 */
import { FLOW_KEYS } from '../approvalFlowRegistry.js';

async function getDefaultRoleUserId(db, roleName) {
    const normalizedRoleName = String(roleName || '').trim();
    if (!normalizedRoleName) return null;
    const roleRecord = await db.roles.findFirst({ where: { name: normalizedRoleName } });
    if (!roleRecord) return null;
    const allUsers = await db.users.findMany({
        select: { id: true, role_ids: true }
    });
    const rid = Number(roleRecord.id);
    const match = allUsers.find((u) => {
        let ids = u.role_ids;
        try {
            ids = typeof ids === 'string' ? JSON.parse(ids) : ids;
        } catch {
            ids = [];
        }
        if (!Array.isArray(ids)) return false;
        return ids.map(Number).includes(rid);
    });
    return match ? Number(match.id) : null;
}

function resolveExpenseStageFromPendingTask(task) {
    if (!task) return 'Submitted';
    const roleKey = task.assignee_role != null ? String(task.assignee_role).trim() : '';
    if (roleKey) return roleKey;
    if (task.assignee_user_id != null && Number.isFinite(Number(task.assignee_user_id))) return 'Supervisor';
    return 'Submitted';
}

/**
 * Align `expense_reports.current_approver_id` / `approval_stage` with the next PENDING task.
 * @param {import('@prisma/client').Prisma.TransactionClient | import('@prisma/client').PrismaClient} db
 * @param {string} instanceId
 */
export async function syncExpenseReportFromKernelInstance(db, instanceId) {
    const iid = String(instanceId || '').trim();
    if (!iid) return;

    const inst = await db.approval_instances.findUnique({
        where: { id: iid },
        include: {
            tasks: {
                where: { status: 'PENDING' },
                orderBy: { step_no: 'asc' }
            }
        }
    });
    if (!inst || inst.domain_type !== FLOW_KEYS.EXPENSE) return;

    const reportId = Number.parseInt(String(inst.domain_id || ''), 10);
    if (!Number.isFinite(reportId) || reportId <= 0) return;

    const next = inst.tasks?.[0];
    if (!next) return;

    let approverId = next.assignee_user_id != null ? Number(next.assignee_user_id) : null;
    if ((approverId == null || !Number.isFinite(approverId)) && next.assignee_role) {
        const roleAssigneeId = await getDefaultRoleUserId(db, next.assignee_role);
        approverId = roleAssigneeId != null && Number.isFinite(roleAssigneeId) ? roleAssigneeId : null;
    }
    const stage = resolveExpenseStageFromPendingTask(next);

    await db.expense_reports.update({
        where: { id: reportId },
        data: {
            current_approver_id: approverId,
            approval_stage: stage
        }
    });
}

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function runExpenseAfterFinalApprove(tx, { reportId, comment: _comment, actorUserId: _actorUserId }) {
    const rid = Number.parseInt(String(reportId || ''), 10);
    if (!Number.isFinite(rid) || rid <= 0) throw new Error('Invalid expense report id');

    await tx.expense_reports.update({
        where: { id: rid },
        data: {
            status: 'Approved',
            approval_stage: 'Approved',
            current_approver_id: null
        }
    });
    return {
        reportId: rid,
        actorUserId: _actorUserId != null ? Number(_actorUserId) : null,
        comment: _comment != null ? String(_comment) : null
    };
}

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function runExpenseAfterReject(tx, { reportId, reason }) {
    const rid = Number.parseInt(String(reportId || ''), 10);
    if (!Number.isFinite(rid) || rid <= 0) throw new Error('Invalid expense report id');

    await tx.expense_claims.updateMany({
        where: { report_id: rid },
        data: { status: 'Pending', report_id: null }
    });

    await tx.expense_reports.update({
        where: { id: rid },
        data: {
            status: 'Rejected',
            approval_stage: 'Rejected',
            current_approver_id: null,
            rejection_reason: reason != null ? String(reason) : null
        }
    });
}
