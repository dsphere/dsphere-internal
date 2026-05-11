/**
 * 病假（hr_sick_leave_requests）在审批内核终态后的业务写入（与 leave 域 parallel，使用 Prisma tx + raw SQL）。
 */
import { createNotification } from '../../notifications/notification.service.js';

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function runSickLeaveAfterApprove(tx, { sickLeaveId, operatorId, comment }) {
    const sid = String(sickLeaveId || '').trim();
    const oid = Number(operatorId);
    if (!sid) throw new Error('sickLeaveId required');

    await tx.$executeRawUnsafe(
        `UPDATE hr_sick_leave_requests
         SET status = 'Approved', review_comment = ?, reviewed_by = ?, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = ?`,
        comment != null ? String(comment) : null,
        Number.isFinite(oid) && oid > 0 ? oid : null,
        sid
    );

    const rows = await tx.$queryRawUnsafe(
        'SELECT employee_id FROM hr_sick_leave_requests WHERE id = ? LIMIT 1',
        sid
    );
    const employeeId = Array.isArray(rows) && rows[0] ? rows[0].employee_id : null;
    if (employeeId != null) {
        try {
            await createNotification(
                Number(employeeId),
                'success',
                '病假申请已批准',
                comment ? `审批意见: ${comment}` : '你的病假申请已通过审批',
                '/hr?tab=leave&section=sick',
                { sickLeaveId: sid, status: 'Approved' }
            );
        } catch (err) {
            console.error('Failed to send sick leave approval notification:', err);
        }
    }
}

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
export async function runSickLeaveAfterReject(tx, { sickLeaveId, operatorId, comment }) {
    const sid = String(sickLeaveId || '').trim();
    const oid = Number(operatorId);
    if (!sid) throw new Error('sickLeaveId required');

    await tx.$executeRawUnsafe(
        `UPDATE hr_sick_leave_requests
         SET status = 'Rejected', review_comment = ?, reviewed_by = ?, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = ?`,
        comment != null ? String(comment) : null,
        Number.isFinite(oid) && oid > 0 ? oid : null,
        sid
    );

    const rows = await tx.$queryRawUnsafe(
        'SELECT employee_id FROM hr_sick_leave_requests WHERE id = ? LIMIT 1',
        sid
    );
    const employeeId = Array.isArray(rows) && rows[0] ? rows[0].employee_id : null;
    if (employeeId != null) {
        try {
            await createNotification(
                Number(employeeId),
                'warning',
                '病假申请已被拒绝',
                comment ? `拒绝原因: ${comment}` : '你的病假申请已被拒绝',
                '/hr?tab=leave&section=sick',
                { sickLeaveId: sid, status: 'Rejected' }
            );
        } catch (err) {
            console.error('Failed to send sick leave reject notification:', err);
        }
    }
}
