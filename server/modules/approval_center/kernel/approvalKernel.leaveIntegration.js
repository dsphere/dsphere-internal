/**
 * Leave 域在审批内核终态后的业务写入（同一 Prisma transaction 内）。
 */
import { createNotification } from '../../notifications/notification.service.js';

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function runLeaveAfterApprove(tx, { requestId, comment }) {
    const lr = await tx.leave_requests.update({
        where: { id: String(requestId) },
        data: { status: 'APPROVED', updated_at: new Date() }
    });

    // Convert frozen to used for approved leave request
    let deductionPlan = lr.deduction_details;
    if (deductionPlan == null) deductionPlan = [];
    else if (typeof deductionPlan === 'string') {
        try {
            deductionPlan = JSON.parse(deductionPlan);
        } catch {
            deductionPlan = [];
        }
    }
    if (!Array.isArray(deductionPlan)) deductionPlan = [];

    for (const row of deductionPlan) {
        const entId = row.entitlementId ?? row.entitlement_id;
        if (!entId) continue;
        const current = await tx.leave_entitlements.findUnique({
            where: { id: String(entId) }
        });
        if (!current) continue;
        const currentFrozen = Number(current.frozen_amount || 0);
        const currentUsed = Number(current.used_amount || 0);
        await tx.leave_entitlements.update({
            where: { id: String(entId) },
            data: {
                frozen_amount: Math.max(0, currentFrozen - Number(row.amount)),
                used_amount: currentUsed + Number(row.amount),
                version: Number(current.version || 0) + 1,
                updated_at: new Date()
            }
        });
    }

    try {
        await createNotification(
            lr.user_id,
            'success',
            '请假申请已批准',
            comment ? `审批意见: ${comment}` : '你的请假申请已通过审批',
            '/leave/my-requests',
            { requestId, status: 'APPROVED' }
        );
    } catch (err) {
        console.error('Failed to send leave approval notification:', err);
    }
}

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function runLeaveAfterReject(tx, { requestId, comment }) {
    const request = await tx.leave_requests.findUnique({
        where: { id: String(requestId) }
    });
    if (!request) {
        throw new Error('Leave request not found');
    }

    let unfreezePlan = request.deduction_details;
    if (unfreezePlan == null) unfreezePlan = [];
    else if (typeof unfreezePlan === 'string') {
        try {
            unfreezePlan = JSON.parse(unfreezePlan);
        } catch {
            unfreezePlan = [];
        }
    }
    if (!Array.isArray(unfreezePlan)) unfreezePlan = [];

    for (const row of unfreezePlan) {
        const entId = row.entitlementId ?? row.entitlement_id;
        if (!entId) continue;
        const current = await tx.leave_entitlements.findUnique({
            where: { id: String(entId) }
        });
        if (!current) continue;
        const currentFrozen = Number(current.frozen_amount || 0);
        await tx.leave_entitlements.update({
            where: { id: String(entId) },
            data: {
                frozen_amount: Math.max(0, currentFrozen - Number(row.amount)),
                version: Number(current.version || 0) + 1,
                updated_at: new Date()
            }
        });
    }

    await tx.leave_requests.update({
        where: { id: String(requestId) },
        data: { status: 'REJECTED', updated_at: new Date() }
    });

    try {
        await createNotification(
            request.user_id,
            'warning',
            '请假申请已被拒绝',
            comment ? `拒绝原因: ${comment}` : '你的请假申请已被拒绝',
            '/leave/my-requests',
            { requestId, status: 'REJECTED' }
        );
    } catch (err) {
        console.error('Failed to send leave reject notification:', err);
    }
}
