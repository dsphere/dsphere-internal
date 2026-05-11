/**
 * leave.carryover.service.js
 * 结转/过期/提醒相关定时任务逻辑
 *
 * 职责：
 * - 年度结转处理（processAnnualCarryover）
 * - 月度额度自动生成（generateMonthlyEntitlements）
 * - 临期额度提醒（sendExpiryReminders）
 *
 * 导出函数：
 * - processAnnualCarryover(year)
 * - generateMonthlyEntitlements(year, month)
 * - sendExpiryReminders(daysAhead)
 */

import { v4 as uuidv4 } from 'uuid';
import * as leaveRepository from './leave.repository.js';
import { parseRuleSafe } from './leave.duration.service.js';
import { userMatchesLeaveTypeScope } from './leave.calculation.js';

// ============================================================
// 辅助：结转配置解析
// ============================================================

/**
 * Reads carryover config from issuance_rules JSON.
 * Carryover is enabled when validity_extend_type === 'EXTEND_MONTHS' and validity_extend_months > 0.
 * The carryover cap is derived from the leave type's issuance amount
 * (cap_days for TIERED, fixed_amount for FIXED).
 */
const getCarryoverConfig = (issuanceRules) => {
    const extendType = issuanceRules?.validity_extend_type;
    const extendMonths = Number(issuanceRules?.validity_extend_months || 0);
    if (extendType !== 'EXTEND_MONTHS' || extendMonths <= 0) {
        return { enabled: false, cap: 0, extendMonths: 0 };
    }
    const amountType = String(issuanceRules?.issue_amount_type || '').toUpperCase();
    let cap = 0;
    if (amountType === 'TIERED') {
        cap = Number(issuanceRules?.cap_days ?? 0);
    } else if (amountType === 'FIXED') {
        cap = Number(issuanceRules?.fixed_amount ?? 0);
    }
    return { enabled: true, cap: Math.max(0, cap), extendMonths };
};

// ============================================================
// 年度结转处理
// ============================================================

/**
 * processAnnualCarryover — 每年1月1日执行
 * - 读取上一年末过期的额度记录
 * - 仅处理 validity_extend_type === 'EXTEND_MONTHS' 的假期类型
 * - 计算结转上限，结转超额部分计入 expired
 * - 创建新的 CARRYOVER 类型 entitlement
 */
export const processAnnualCarryover = async (year) => {
    const previousYear = year - 1;
    const carryoverResults = { processed: 0, expired: 0, carriedOver: 0 };

    const activeLeaveTypes = await leaveRepository.getActiveLeaveTypes();

    for (const leaveType of activeLeaveTypes) {
        const issuanceRules = parseRuleSafe(leaveType.issuance_rules);
        const { enabled, cap, extendMonths } = getCarryoverConfig(issuanceRules);
        if (!enabled) continue;

        const entitlements = await leaveRepository.findEntitlementsForLeaveTypeYear(leaveType.id, previousYear);

        for (const entitlement of entitlements) {
            const remaining =
                Number(entitlement.total_amount) -
                Number(entitlement.used_amount || 0) -
                Number(entitlement.frozen_amount || 0);

            if (remaining <= 0) continue;

            const carryoverAmount = Math.min(remaining, cap);
            const expiredAmount = remaining - carryoverAmount;
            carryoverResults.expired += expiredAmount;

            if (carryoverAmount > 0) {
                const newYearStart = new Date(year, 0, 1); // Jan 1
                const carryoverValidTo = new Date(newYearStart);
                carryoverValidTo.setMonth(carryoverValidTo.getMonth() + extendMonths);
                carryoverValidTo.setHours(23, 59, 59, 999);

                await leaveRepository.createEntitlement({
                    id: uuidv4(),
                    user_id: entitlement.user_id,
                    leave_type_id: leaveType.id,
                    total_amount: carryoverAmount,
                    used_amount: 0,
                    frozen_amount: 0,
                    manual_adjustment_amount: carryoverAmount,
                    valid_from: newYearStart,
                    valid_to: carryoverValidTo,
                    issue_type: 'CARRYOVER',
                    version: 0
                });
                carryoverResults.carriedOver += carryoverAmount;
            }

            carryoverResults.processed++;
        }
    }

    return carryoverResults;
};

// ============================================================
// 月度自动发放
// ============================================================

export const generateMonthlyEntitlements = async (year, month) => {
    const periodStart = new Date(year, month - 1, 1);

    const activeUsers = await leaveRepository.getActiveUsers();
    const activeLeaveTypes = await leaveRepository.getActiveLeaveTypes();
    let generated = 0;

    for (const leaveType of activeLeaveTypes) {
        const issuanceRules = parseRuleSafe(leaveType.issuance_rules);
        if (String(issuanceRules?.issue_cycle || '').toUpperCase() !== 'MONTHLY') continue;

        // 计算有效期（月末最后一天）
        const lastDay = new Date(year, month, 0);
        const validTo = new Date(lastDay);
        validTo.setHours(23, 59, 59, 999);

        const eligibleUsers = activeUsers.filter((u) => userMatchesLeaveTypeScope(u, leaveType));

        for (const user of eligibleUsers) {
            const amountRaw = Number(issuanceRules?.fixed_amount || 0);
            if (Number.isNaN(amountRaw) || amountRaw <= 0) continue;

            await leaveRepository.createEntitlement({
                id: uuidv4(),
                user_id: user.id,
                leave_type_id: leaveType.id,
                total_amount: amountRaw,
                used_amount: 0,
                frozen_amount: 0,
                manual_adjustment_amount: 0,
                valid_from: periodStart,
                valid_to: validTo,
                issue_type: 'AUTO',
                version: 0
            });
            generated++;
        }
    }

    return { generated, totalUsers: activeUsers.length };
};

// ============================================================
// 临期额度提醒
// ============================================================

export const sendExpiryReminders = async (daysAhead = 30) => {
    const expiring = await leaveRepository.findExpiringEntitlements(daysAhead);
    const remindersByUser = new Map();

    for (const entitlement of expiring) {
        const available =
            Number(entitlement.total_amount) -
            Number(entitlement.used_amount || 0) -
            Number(entitlement.frozen_amount || 0);

        if (available <= 0) continue;

        if (!remindersByUser.has(entitlement.user_id)) {
            remindersByUser.set(entitlement.user_id, {
                user: entitlement.user,
                items: []
            });
        }

        remindersByUser.get(entitlement.user_id).items.push({
            leaveTypeName: entitlement.leave_type.name,
            availableAmount: available,
            expiresOn: entitlement.valid_to
        });
    }

    for (const [userId, data] of remindersByUser) {
        if (data.user.email) {
            try {
                const { createNotification } = await import('../../modules/notifications/notification.service.js');
                const totalExpiring = data.items.length;
                const title = `${totalExpiring} 项假期额度即将过期`;
                const message = data.items
                    .map(
                        (item) =>
                            `${item.leaveTypeName}: 剩余 ${item.availableAmount} 天将在 ${new Date(item.expiresOn).toLocaleDateString()} 过期`
                    )
                    .join('、');
                await createNotification(
                    Number(userId),
                    'warning',
                    title,
                    message,
                    '/leave/my-balances',
                    { items: data.items }
                );
            } catch (error) {
                console.error('Failed to send leave expiry reminder:', error);
            }
        }
    }

    return { remindersSent: remindersByUser.size };
};
