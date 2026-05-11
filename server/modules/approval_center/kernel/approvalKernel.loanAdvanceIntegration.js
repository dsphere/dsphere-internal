/**
 * Employee loan advances — mirror `employee_loan_advance_approvals` from kernel tasks and terminal hooks.
 */
import prisma from '../../../utils/prisma.js';
import knex from '../../../utils/db.js';
import { FLOW_KEYS } from '../approvalFlowRegistry.js';

const ADVANCE_STATUS = {
    approvedPendingPayment: 'approved_pending_payment',
    rejected: 'rejected'
};

function mapTaskStatusToMirror(status) {
    const u = String(status || '').toUpperCase();
    if (u === 'APPROVED') return 'Approved';
    if (u === 'PENDING') return 'Pending';
    if (u === 'REJECTED') return 'Rejected';
    if (u === 'WITHDRAWN') return 'Skipped';
    return 'Pending';
}

/**
 * Replace `employee_loan_advance_approvals` rows from kernel `approval_tasks` (same shape as legacy list APIs).
 * @param {number|string} advanceId
 */
export async function syncLoanAdvanceApprovalMirrorFromKernel(advanceId) {
    const aid = Number.parseInt(String(advanceId || ''), 10);
    if (!Number.isFinite(aid) || aid <= 0) return;

    const inst = await prisma.approval_instances.findUnique({
        where: { domain_type_domain_id: { domain_type: FLOW_KEYS.LOAN_ADVANCE, domain_id: String(aid) } },
        include: {
            tasks: { orderBy: { step_no: 'asc' } }
        }
    });
    if (!inst) return;

    if (!inst.tasks?.length) {
        await knex.transaction(async (trx) => {
            await trx('employee_loan_advance_approvals').where('advance_id', aid).del();
        });
        return;
    }

    await knex.transaction(async (trx) => {
        await trx('employee_loan_advance_approvals').where('advance_id', aid).del();
        let stepOrder = 1;
        for (const t of inst.tasks) {
            const st = mapTaskStatusToMirror(t.status);
            await trx('employee_loan_advance_approvals').insert({
                tenant_id: inst.tenant_id || null,
                advance_id: aid,
                approver_id: t.assignee_user_id != null ? Number(t.assignee_user_id) : null,
                approver_role: t.assignee_role != null ? String(t.assignee_role) : null,
                step_order: stepOrder++,
                status: st,
                updated_at: new Date()
            });
        }
    });
}

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function runLoanAdvanceAfterFinalApprove(tx, { advanceId }) {
    const aid = Number.parseInt(String(advanceId || ''), 10);
    if (!Number.isFinite(aid) || aid <= 0) throw new Error('Invalid advance id');
    await tx.employee_loan_advances.update({
        where: { id: aid },
        data: { status: ADVANCE_STATUS.approvedPendingPayment }
    });
}

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function runLoanAdvanceAfterReject(tx, { advanceId, reason }) {
    const aid = Number.parseInt(String(advanceId || ''), 10);
    if (!Number.isFinite(aid) || aid <= 0) throw new Error('Invalid advance id');
    await tx.employee_loan_advances.update({
        where: { id: aid },
        data: {
            status: ADVANCE_STATUS.rejected,
            rejection_reason: reason != null ? String(reason) : null
        }
    });
}
