/**
 * leave.settlement.service.js
 * 离职清算
 *
 * 职责：
 * - 员工离职时自动结算剩余假期额度
 * - 折算年假为薪资
 * - 冻结所有假期额度
 *
 * 导出函数：
 * - processEmployeeLeaveSettlement(userId, dailySalary, discountRate)
 */

import { v4 as uuidv4 } from 'uuid';
import * as leaveRepository from './leave.repository.js';
import { requireTenantId } from '../../utils/tenantScope.js';

/**
 * 员工离职清算：
 * 1. 查找所有未过期的额度记录
 * 2. 年假（有 paid_type=FULL 且 issue_type=AUTO）按折现比例折算薪资
 * 3. 所有额度冻结（frozen_amount = total_amount）
 * 4. 记录审计日志
 */
export const processEmployeeLeaveSettlement = async (tenantId, userId, dailySalary, discountRate = 1.0) => {
    const { default: prisma } = await import('../../utils/prisma.js');
    const tid = requireTenantId(tenantId, 'processEmployeeLeaveSettlement');

    const entitlements = await prisma.leave_entitlements.findMany({
        where: {
            tenant_id: tid,
            user_id: userId,
            valid_to: { gte: new Date() }
        },
        include: { leave_type: true }
    });

    const result = { cashAmount: 0, items: [] };

    for (const entitlement of entitlements) {
        const available =
            Number(entitlement.total_amount) -
            Number(entitlement.used_amount || 0) -
            Number(entitlement.frozen_amount || 0);

        if (available <= 0) continue;

        // 可折现条件：带薪假期类型且来源为系统自动发放（issue_type = AUTO）
        const isCashingOut =
            entitlement.leave_type.name.includes('年假') ||
            (entitlement.leave_type.paid_type === 'FULL' && entitlement.issue_type === 'AUTO');

        if (isCashingOut) {
            const days = available / 8; // 统一按 8h = 1天 换算
            const cash = days * dailySalary * discountRate;
            result.cashAmount += cash;
            result.items.push({
                leaveTypeId: entitlement.leave_type_id,
                leaveTypeName: entitlement.leave_type.name,
                availableHours: available,
                availableDays: days,
                cashAmount: cash
            });
        }

        // 冻结所有额度（离职后不可再申请）
        await prisma.leave_entitlements.update({
            where: { id: entitlement.id },
            data: { frozen_amount: Number(entitlement.total_amount), updated_at: new Date() }
        });
    }

    // 审计日志
    await leaveRepository.createAuditLog({
        id: uuidv4(),
        action_type: 'ENTITLEMENT_ADJUST',
        target_id: null,
        operated_by: 0,
        before_state: null,
        after_state: { settlement: result },
        reason: `Employee departure settlement for user ${userId}`
    });

    return result;
};
