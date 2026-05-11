import { v4 as uuidv4 } from 'uuid';
import * as leaveRepository from './leave.repository.js';
import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';

import {
    parseRuleSafe,
} from './leave.duration.service.js';

import {
    processAnnualCarryover,
    generateMonthlyEntitlements,
    sendExpiryReminders,
} from './leave.carryover.service.js';

import {
    exportBalanceReport as doExportBalanceReport,
    exportUsageReport as doExportUsageReport,
} from './leave.report.service.js';

import {
    processEmployeeLeaveSettlement as doSettlement,
} from './leave.settlement.service.js';

import {
    bootstrapDefaultLeaveTypes,
} from './leave.bootstrap.js';

import {
    diffFullYears,
    resolveTierRuleDays,
    calculateValidTo,
    hasValidSeniorityAnchorDate,
    issuanceRequiresTieredSeniority,
    missingSeniorityFields,
    resolveYearlyIssueAmount,
    userMatchesLeaveTypeScope,
} from './leave.calculation.js';

import {
    getUserRoleNames,
    canAuthorizePendingStep,
    buildDefaultApprovalSteps,
} from './leave.approval.js';

import {
    calculateLeaveDuration,
    createLeaveRequest,
    cancelMyLeaveRequest,
    approveLeaveRequest,
    rejectLeaveRequest,
    getMyLeaveRequests,
    getLeaveRequestById,
    listLeaveRequestsForApproval,
} from './leave.request.service.js';

// ============================================================================
// Export everything
// ============================================================================

export {
    bootstrapDefaultLeaveTypes,
    // from request service
    calculateLeaveDuration,
    createLeaveRequest,
    cancelMyLeaveRequest,
    approveLeaveRequest,
    rejectLeaveRequest,
    getMyLeaveRequests,
    getLeaveRequestById,
    listLeaveRequestsForApproval,
    // from calculation
    diffFullYears,
    resolveTierRuleDays,
    calculateValidTo,
    hasValidSeniorityAnchorDate,
    issuanceRequiresTieredSeniority,
    missingSeniorityFields,
    resolveYearlyIssueAmount,
    userMatchesLeaveTypeScope,
    // from approval
    getUserRoleNames,
    canAuthorizePendingStep,
    buildDefaultApprovalSteps,
    // from carryover
    processAnnualCarryover,
    generateMonthlyEntitlements,
    sendExpiryReminders,
    // from reports
    exportBalanceReport,
    exportUsageReport,
    // from settlement
    processEmployeeLeaveSettlement,
};

// ============================================================================
// Base CRUD for Leave Types
// ============================================================================

export const getLeaveTypes = async (tenantId) => {
    return leaveRepository.getLeaveTypes(tenantId);
};

export const getLeaveTypeById = async (id, tenantId) => {
    return leaveRepository.getLeaveTypeById(id, tenantId);
};

export const createLeaveType = async (data, userId, tenantId) => {
    const newType = {
        id: uuidv4(),
        name: data.name,
        paid_type: data.paid_type || 'FULL',
        paid_ratio: data.paid_ratio || null,
        min_unit: data.min_unit || 'HALF_DAY',
        issuance_rules: data.issuance_rules && typeof data.issuance_rules !== 'string'
            ? JSON.stringify(data.issuance_rules)
            : data.issuance_rules,
        usage_rules: data.usage_rules && typeof data.usage_rules !== 'string'
            ? JSON.stringify(data.usage_rules)
            : data.usage_rules,
        status: data.status || 'ACTIVE',
        sort_order: data.sort_order || 0,
        created_by: userId,
        updated_by: userId,
    };
    return leaveRepository.createLeaveType(newType, tenantId);
};

export const updateLeaveType = async (id, data, userId, tenantId) => {
    const updateData = {
        ...data,
        updated_by: userId,
    };
    if (updateData.issuance_rules && typeof updateData.issuance_rules !== 'string') {
        updateData.issuance_rules = JSON.stringify(updateData.issuance_rules);
    }
    if (updateData.usage_rules && typeof updateData.usage_rules !== 'string') {
        updateData.usage_rules = JSON.stringify(updateData.usage_rules);
    }
    return leaveRepository.updateLeaveType(id, updateData, tenantId);
};

export const updateLeaveTypeStatus = async (id, status, userId, tenantId) => {
    return leaveRepository.updateLeaveType(id, { status, updated_by: userId }, tenantId);
};

export const deleteLeaveType = async (id, tenantId) => {
    return leaveRepository.deleteLeaveType(id, tenantId);
};

export const updateLeaveTypesSortOrder = async (items, tenantId) => {
    return leaveRepository.updateLeaveTypesSortOrder(items, tenantId);
};

// ============================================================================
// Balance & Entitlement Management
// ============================================================================

export const getLeaveBalances = async ({ userId, leaveTypeId, page, limit, tenantId }) => {
    return leaveRepository.getLeaveBalances({
        userId: userId != null ? Number(userId) : undefined,
        leaveTypeId,
        page: Number(page || 1),
        limit: Number(limit || 20),
        tenantId,
    });
};

export const getMyLeaveBalances = async (userId, tenantId) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }
    return leaveRepository.getMyLeaveBalances(uid, tenantId);
};

export const getLeaveRequestHistory = async ({ page, limit, tenantId }) => {
    return leaveRepository.getLeaveRequestHistory({
        page: Number(page || 1),
        limit: Number(limit || 20),
        tenantId,
    });
};

export const adjustLeaveBalance = async ({
    tenantId,
    userId,
    leaveTypeId,
    amount,
    validFrom,
    validTo,
    reason,
    operatorId,
}) => {
    const normalizedUserId = Number(userId);
    const normalizedAmount = Number(amount);
    const tid = requireTenantId(tenantId, 'adjustLeaveBalance');

    if (normalizedAmount === 0) {
        throw new Error('Adjustment amount cannot be zero');
    }

    const existing = await prisma.leave_entitlements.findFirst({
        where: {
            tenant_id: tid,
            user_id: normalizedUserId,
            leave_type_id: leaveTypeId,
            valid_from: new Date(validFrom),
            valid_to: validTo ? new Date(validTo) : null,
        },
    });

    if (existing) {
        const result = await prisma.leave_entitlements.update({
            where: { id: existing.id },
            data: {
                total_amount: Number(existing.total_amount) + normalizedAmount,
                version: Number(existing.version || 0) + 1,
                updated_at: new Date(),
            },
        });
        await leaveRepository.createAuditLog({
            id: uuidv4(),
            action_type: 'ENTITLEMENT_ADJUST',
            target_id: existing.id,
            operated_by: Number(operatorId || 0),
            before_state: {
                total_amount: existing.total_amount,
                used_amount: existing.used_amount,
                frozen_amount: existing.frozen_amount,
            },
            after_state: {
                total_amount: result.total_amount,
                used_amount: result.used_amount,
                frozen_amount: result.frozen_amount,
            },
            reason: reason || null,
        }, tid);
        return result;
    }

    if (normalizedAmount < 0) {
        throw new Error('Cannot create entitlement with negative amount');
    }

    const created = await leaveRepository.createEntitlement({
        id: uuidv4(),
        user_id: normalizedUserId,
        leave_type_id: leaveTypeId,
        total_amount: normalizedAmount,
        manual_adjustment_amount: normalizedAmount,
        used_amount: 0,
        frozen_amount: 0,
         valid_from: new Date(validFrom),
         valid_to: validTo ? new Date(validTo) : null,
         issue_type: 'MANUAL',
        version: 0,
        created_by: Number(operatorId || 0),
    }, tid);

    await leaveRepository.createAuditLog({
        id: uuidv4(),
        action_type: 'ENTITLEMENT_ADJUST',
        target_id: created.id,
        operated_by: Number(operatorId || 0),
        before_state: null,
        after_state: {
            total_amount: created.total_amount,
            used_amount: created.used_amount,
            frozen_amount: created.frozen_amount,
        },
        reason: reason || null,
    }, tid);

    return created;
};

export const importLeaveBalances = async ({ tenantId, rows, operatorId }) => {
    const tid = requireTenantId(tenantId, 'importLeaveBalances');
    const results = [];
    for (const row of rows || []) {
        const adjusted = await adjustLeaveBalance({
            tenantId: tid,
            userId: row.userId,
            leaveTypeId: row.leaveTypeId,
            amount: row.amount,
            validFrom: row.validFrom,
            validTo: row.validTo,
            reason: row.reason || 'bulk import',
            operatorId,
        });
        results.push(adjusted);
    }
    await leaveRepository.createAuditLog({
        id: uuidv4(),
        action_type: 'ENTITLEMENT_IMPORT',
        target_id: null,
        operated_by: Number(operatorId || 0),
        before_state: null,
        after_state: { importedCount: results.length },
        reason: 'bulk import',
    }, tid);
    return { importedCount: results.length };
};

// ============================================================================
// Auto Generate Leave Balances for Period
// ============================================================================

export const generateLeaveBalances = async ({ year, operatorId, tenantId }) => {
    const tid = requireTenantId(tenantId, 'generateLeaveBalances');
    const targetYear = Number(year || new Date().getFullYear());
    await leaveRepository.deleteAutoEntitlementsForManualIssueCycleInYear({ targetYear, tenantId: tid });

    const validFrom = new Date(`${targetYear}-01-01`);
    const leaveTypes = await leaveRepository.getActiveLeaveTypes(tid);
    const users = await leaveRepository.getActiveUsers(tid);

    let createdCount = 0;
    let updatedCount = 0;
    const skipped = [];

    for (const leaveType of leaveTypes) {
        const issuanceRules = parseRuleSafe(leaveType.issuance_rules);
        if (!issuanceRules || issuanceRules.issue_cycle !== 'YEARLY') {
            continue;
        }

        const validTo = calculateValidTo({
            issuanceRules,
            validFrom,
            issueCycle: 'YEARLY',
            targetYear,
        });

        const eligibleUsers = users.filter(u => userMatchesLeaveTypeScope(u, leaveType));
        const eligibleUserIds = eligibleUsers.map(u => u.id);

        await leaveRepository.deleteUnusedEntitlementsOutsideEligibleUsersForYearWindow({
            leaveTypeId: leaveType.id,
            targetYear,
            eligibleUserIds,
            tenantId: tid,
        });

        const rowsForYear = await leaveRepository.findEntitlementsForLeaveTypeYear(leaveType.id, targetYear, tid);
        const rowsByUser = new Map();
        for (const row of rowsForYear) {
            const uid = row.user_id;
            if (!rowsByUser.has(uid)) rowsByUser.set(uid, []);
            rowsByUser.get(uid).push(row);
        }
        for (const dupRows of rowsByUser.values()) {
            if (dupRows.length <= 1) continue;
            await leaveRepository.mergeDuplicateEntitlementRowsIntoPrimary({
                rows: dupRows,
                canonicalValidFrom: validFrom,
                canonicalValidTo: validTo,
                tenantId: tid,
            });
        }

        for (const user of eligibleUsers) {
            if (issuanceRequiresTieredSeniority(issuanceRules)) {
                const missing = missingSeniorityFields(user);
                if (missing.length > 0) {
                    skipped.push({
                        userId: Number(user.id),
                        name: String(user.name || '').trim(),
                        email: String(user.email || '').trim(),
                        leaveTypeId: String(leaveType.id),
                        leaveTypeName: String(leaveType.name || ''),
                        missingFields: missing,
                    });
                    continue;
                }
            }

            const amount = resolveYearlyIssueAmount({
                issuanceRules,
                user,
                validFrom,
            });

            if (amount <= 0) continue;

            const exists = await leaveRepository.findEntitlementForAdjust({
                userId: user.id,
                leaveTypeId: leaveType.id,
                validFrom,
                validTo,
                tenantId: tid,
            });

            const used = exists ? Number(exists.used_amount || 0) : 0;
            const frozen = exists ? Number(exists.frozen_amount || 0) : 0;
            const reserved = used + frozen;
            let baseFromRules = amount;
            if (Number.isNaN(baseFromRules) || baseFromRules < 0) baseFromRules = 0;
            const manualAdj = exists ? Number(exists.manual_adjustment_amount ?? 0) : 0;
            let totalAmount = baseFromRules + manualAdj;
            if (totalAmount < reserved) {
                totalAmount = reserved;
            }

            if (!exists) {
                if (baseFromRules <= 0) continue;
                await leaveRepository.createEntitlement({
                    id: uuidv4(),
                    user_id: user.id,
                    leave_type_id: leaveType.id,
                    total_amount: baseFromRules,
                    manual_adjustment_amount: 0,
                    used_amount: 0,
                    frozen_amount: 0,
                    valid_from: validFrom,
                    valid_to: validTo,
                    issue_type: 'AUTO',
                    version: 0,
                    created_by: Number(operatorId || 0),
                }, tid);
                createdCount++;
                continue;
            }

            const prevTotal = Number(exists.total_amount || 0);
            if (Math.abs(prevTotal - totalAmount) < 0.005) {
                continue;
            }

            await leaveRepository.updateEntitlement(exists.id, {
                total_amount: totalAmount,
                version: Number(exists.version || 0) + 1,
            }, tid);
            updatedCount++;
        }
    }

    return {
        generated: createdCount + updatedCount,
        created: createdCount,
        updated: updatedCount,
        skipped,
        totalUsers: users.length,
    };
};

const exportBalanceReport = doExportBalanceReport;
const exportUsageReport = doExportUsageReport;
const processEmployeeLeaveSettlement = doSettlement;
