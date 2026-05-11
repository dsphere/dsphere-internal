import { randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';
import knex from '../../utils/db.js';
import { requireTenantId } from '../../utils/tenantScope.js';
const prisma = new PrismaClient();

export const getLeaveTypes = async (tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.getLeaveTypes');
    return prisma.leave_types.findMany({
        where: { tenant_id: tid },
        orderBy: { sort_order: 'asc' }
    });
};

export const getLeaveTypeById = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.getLeaveTypeById');
    return prisma.leave_types.findUnique({
        where: { id, tenant_id: tid }
    });
};

export const createLeaveType = async (data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.createLeaveType');
    return prisma.leave_types.create({
        data: { ...data, tenant_id: tid }
    });
};

export const updateLeaveType = async (id, data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.updateLeaveType');
    return prisma.leave_types.update({
        where: { id, tenant_id: tid },
        data: {
            ...data,
            updated_at: new Date()
        }
    });
};

export const deleteLeaveType = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.deleteLeaveType');
    return prisma.leave_types.delete({
        where: { id, tenant_id: tid }
    });
};

export const updateLeaveTypesSortOrder = async (items, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.updateLeaveTypesSortOrder');
    const transactions = items.map(item =>
        prisma.leave_types.update({
            where: { id: item.id, tenant_id: tid },
            data: { sort_order: item.sort_order }
        })
    );
    return prisma.$transaction(transactions);
};

export const getLeaveBalances = async ({ userId, leaveTypeId, page = 1, limit = 20, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.getLeaveBalances');
    const where = { tenant_id: tid };
    if (userId != null) where.user_id = userId;
    if (leaveTypeId) where.leave_type_id = leaveTypeId;

    const skip = (Math.max(page, 1) - 1) * Math.max(limit, 1);
    const take = Math.max(limit, 1);

    const [items, total] = await prisma.$transaction([
        prisma.leave_entitlements.findMany({
            where,
            include: {
                leave_type: true,
                user: {
                    select: { id: true, name: true, email: true }
                }
            },
            orderBy: { created_at: 'desc' },
            skip,
            take
        }),
        prisma.leave_entitlements.count({ where })
    ]);

    return { items, total, page, limit };
};

const yearBounds = (targetYear) => {
    const y = Number(targetYear);
    return {
        yearStart: new Date(y, 0, 1),
        yearEnd: new Date(y, 11, 31, 23, 59, 59, 999)
    };
};

export const findEntitlementForAdjust = async ({ userId, leaveTypeId, validFrom, validTo, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.findEntitlementForAdjust');
    return prisma.leave_entitlements.findFirst({
        where: {
            tenant_id: tid,
            user_id: userId,
            leave_type_id: leaveTypeId,
            valid_from: validFrom,
            valid_to: validTo ?? null
        }
    });
};

/** All rows for a leave type with valid_from in the calendar year (admin / merge) */
export const findEntitlementsForLeaveTypeYear = async (leaveTypeId, targetYear, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.findEntitlementsForLeaveTypeYear');
    const { yearStart, yearEnd } = yearBounds(targetYear);
    return prisma.leave_entitlements.findMany({
        where: {
            tenant_id: tid,
            leave_type_id: leaveTypeId,
            valid_from: { gte: yearStart, lte: yearEnd }
        },
        orderBy: { updated_at: 'desc' }
    });
};

/**
 * Merge multiple DB rows for the same user/year window into one (fixes legacy duplicate windows).
 * Sums used/frozen/manual; keeps newest row id; aligns valid_from/valid_to to the canonical cycle.
 */
export const mergeDuplicateEntitlementRowsIntoPrimary = async ({
    rows,
    canonicalValidFrom,
    canonicalValidTo,
    tenantId = null
}) => {
    const tid = requireTenantId(tenantId, 'leave.mergeDuplicateEntitlementRowsIntoPrimary');
    if (!Array.isArray(rows) || rows.length === 0) return null;
    if (rows.length === 1) {
        const only = rows[0];
        await prisma.leave_entitlements.update({
            where: { id: only.id, tenant_id: tid },
            data: {
                valid_from: canonicalValidFrom,
                valid_to: canonicalValidTo ?? null,
                updated_at: new Date()
            }
        });
        return prisma.leave_entitlements.findUnique({ where: { id: only.id, tenant_id: tid } });
    }
    const sorted = [...rows].sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
    const primary = sorted[0];
    let mergedUsed = 0;
    let mergedFrozen = 0;
    let mergedManual = 0;
    for (const r of sorted) {
        mergedUsed += Number(r.used_amount || 0);
        mergedFrozen += Number(r.frozen_amount || 0);
        mergedManual += Number(r.manual_adjustment_amount ?? 0);
    }
    const idsToRemove = sorted.slice(1).map((r) => r.id);
    await prisma.leave_entitlements.update({
        where: { id: primary.id, tenant_id: tid },
        data: {
            used_amount: mergedUsed,
            frozen_amount: mergedFrozen,
            manual_adjustment_amount: mergedManual,
            valid_from: canonicalValidFrom,
            valid_to: canonicalValidTo ?? null,
            updated_at: new Date()
        }
    });
    if (idsToRemove.length) {
        await prisma.leave_entitlements.deleteMany({ where: { id: { in: idsToRemove }, tenant_id: tid } });
    }
    return prisma.leave_entitlements.findUnique({ where: { id: primary.id, tenant_id: tid } });
};

/**
 * Remove entitlement rows for this leave type + calendar year (valid_from) when users are no longer in scope.
 * Uses year range on valid_from so rows with legacy/null valid_to or mismatched cycle end still match.
 * Only deletes rows with zero used and zero frozen so approved/consumed leave stays safe.
 */
export const deleteUnusedEntitlementsOutsideEligibleUsersForYearWindow = async ({
    leaveTypeId,
    targetYear,
    eligibleUserIds,
    tenantId = null
}) => {
    const tid = requireTenantId(tenantId, 'leave.deleteUnusedEntitlementsOutsideEligibleUsersForYearWindow');
    const eligible = Array.isArray(eligibleUserIds)
        ? eligibleUserIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
        : [];
    const { yearStart, yearEnd } = yearBounds(targetYear);
    const base = {
        tenant_id: tid,
        leave_type_id: leaveTypeId,
        valid_from: { gte: yearStart, lte: yearEnd },
        used_amount: 0,
        frozen_amount: 0
    };
    if (eligible.length === 0) {
        return prisma.leave_entitlements.deleteMany({ where: base });
    }
    return prisma.leave_entitlements.deleteMany({
        where: {
            ...base,
            user_id: { notIn: eligible }
        }
    });
};

/** All entitlement rows for a user + leave type where valid_from falls in the calendar year */
export const findEntitlementsForUserLeaveTypeYear = async ({ userId, leaveTypeId, targetYear, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.findEntitlementsForUserLeaveTypeYear');
    const { yearStart, yearEnd } = yearBounds(targetYear);
    return prisma.leave_entitlements.findMany({
        where: {
            tenant_id: tid,
            user_id: userId,
            leave_type_id: leaveTypeId,
            valid_from: { gte: yearStart, lte: yearEnd }
        },
        orderBy: { updated_at: 'desc' }
    });
};

const parseIssuanceRulesSafe = (value) => {
    if (!value) return {};
    if (typeof value === 'string') {
        try {
            return JSON.parse(value);
        } catch {
            return {};
        }
    }
    return typeof value === 'object' ? value : {};
};

/**
 * Yearly generation must not leave AUTO rows on types whose issuance is MANUAL-only (e.g. 事假).
 * COMPENSATORY is excluded — overtime accrual may use AUTO.
 */
export const deleteAutoEntitlementsForManualIssueCycleInYear = async ({ targetYear, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.deleteAutoEntitlementsForManualIssueCycleInYear');
    const types = await prisma.leave_types.findMany({
        where: { tenant_id: tid, status: 'ACTIVE' },
        select: { id: true, issuance_rules: true }
    });
    const { yearStart, yearEnd } = yearBounds(targetYear);
    let deleted = 0;
    for (const lt of types) {
        const issuanceRules = parseIssuanceRulesSafe(lt.issuance_rules);
        if (issuanceRules?.issue_cycle !== 'MANUAL') continue;
        const r = await prisma.leave_entitlements.deleteMany({
            where: {
                tenant_id: tid,
                leave_type_id: lt.id,
                valid_from: { gte: yearStart, lte: yearEnd },
                issue_type: 'AUTO',
                used_amount: 0,
                frozen_amount: 0
            }
        });
        deleted += r.count;
    }
    return deleted;
};

export const createEntitlement = async (data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.createEntitlement');
    return prisma.leave_entitlements.create({ data: { ...data, tenant_id: tid } });
};

export const updateEntitlement = async (id, data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.updateEntitlement');
    return prisma.leave_entitlements.update({
        where: { id, tenant_id: tid },
        data: {
            ...data,
            updated_at: new Date()
        }
    });
};

export const createAuditLog = async (data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.createAuditLog');
    return prisma.leave_audit_logs.create({ data: { ...data, tenant_id: tid } });
};

export const getActiveLeaveTypes = async (tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.getActiveLeaveTypes');
    return prisma.leave_types.findMany({
        where: { tenant_id: tid, status: 'ACTIVE' },
        orderBy: { sort_order: 'asc' }
    });
};

export const getActiveUsers = async (tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.getActiveUsers');
    return prisma.users.findMany({
        where: { tenant_id: tid, employment_status: 'ACTIVE' },
        select: {
            id: true,
            name: true,
            email: true,
            first_working_date: true,
            join_date: true,
            team_id: true
        }
    });
};

export const getUserLeaveRequests = async ({ userId, page = 1, limit = 20, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.getUserLeaveRequests');
    const where = { tenant_id: tid, user_id: userId };
    const skip = (Math.max(page, 1) - 1) * Math.max(limit, 1);
    const take = Math.max(limit, 1);

    const [items, total] = await prisma.$transaction([
        prisma.leave_requests.findMany({
            where,
            include: {
                leave_type: true
            },
            orderBy: { created_at: 'desc' },
            skip,
            take
        }),
        prisma.leave_requests.count({ where })
    ]);

    return { items, total, page, limit };
};

export const getLeaveRequestById = async (id, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.getLeaveRequestById');
    const where = { id, tenant_id: tid };
    return prisma.leave_requests.findFirst({ where });
};

export const getUserForLeaveScope = async (userId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.getUserForLeaveScope');
    return prisma.users.findUnique({
        where: { id: Number(userId), tenant_id: tid },
        select: { id: true, team_id: true }
    });
};

export const getEntitlementsForFreeze = async ({ userId, leaveTypeId, onDate, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.getEntitlementsForFreeze');
    return prisma.leave_entitlements.findMany({
        where: {
            tenant_id: tid,
            user_id: userId,
            leave_type_id: leaveTypeId,
            valid_from: { lte: onDate },
            OR: [{ valid_to: null }, { valid_to: { gte: onDate } }]
        },
        orderBy: [{ valid_to: 'asc' }, { created_at: 'asc' }]
    });
};

export const createLeaveRequestAndFreeze = async ({
    requestData,
    freezePlan,
    operatorId,
    tenantId = null,
    trx
}) => {
    const tid = requireTenantId(tenantId, 'leave.createLeaveRequestAndFreeze');
    const tx = trx || prisma;
    return tx.$transaction(async (tx) => {
        for (const row of freezePlan) {
            const current = await tx.leave_entitlements.findUnique({
                where: { id: row.entitlementId, tenant_id: tid }
            });
            if (!current) {
                throw new Error('Entitlement not found');
            }
            if (Number(current.version || 0) !== Number(row.version || 0)) {
                throw new Error('Entitlement version conflict');
            }
            const currentAvailable =
                Number(current.total_amount) -
                Number(current.used_amount || 0) -
                Number(current.frozen_amount || 0);
            if (currentAvailable < Number(row.amount)) {
                throw new Error('Insufficient leave balance');
            }
            await tx.leave_entitlements.update({
                where: { id: row.entitlementId, tenant_id: tid },
                data: {
                    frozen_amount: Number(current.frozen_amount || 0) + Number(row.amount),
                    version: Number(current.version || 0) + 1,
                    updated_at: new Date()
                }
            });
        }

        const createdRequest = await tx.leave_requests.create({
            data: {
                id: requestData.id,
                tenant_id: tid,
                start_time: requestData.start_time,
                end_time: requestData.end_time,
                duration_hours: requestData.duration_hours,
                status: requestData.status,
                reason: requestData.reason,
                attachments: requestData.attachments,
                deduction_details: requestData.deduction_details,
                created_by: requestData.created_by,
                user: { connect: { id: Number(requestData.user_id) } },
                leave_type: { connect: { id: String(requestData.leave_type_id) } }
            }
        });

        await tx.leave_audit_logs.create({
            data: {
                id: requestData.audit_id || randomUUID(),
                action_type: 'REQUEST_CREATE',
                target_id: createdRequest.id,
                operated_by: Number(operatorId || 0),
                before_state: null,
                after_state: {
                    status: createdRequest.status,
                    deduction_details: createdRequest.deduction_details
                },
                reason: 'request created',
                tenant_id: tid
            }
        });

        return createdRequest;
    });
};

export const cancelLeaveRequestAndUnfreeze = async ({
    request,
    unfreezePlan,
    operatorId,
    trx,
    tenantId = null
}) => {
    const tid = requireTenantId(tenantId, 'leave.cancelLeaveRequestAndUnfreeze');
    const run = async (tx) => {
        const isApprovedCancellation = request.status === 'APPROVED';
        for (const row of unfreezePlan) {
            const current = await tx.leave_entitlements.findUnique({
                where: { id: row.entitlementId, tenant_id: tid }
            });
            if (!current) {
                continue;
            }
            if (isApprovedCancellation) {
                // For APPROVED requests, restore used_amount
                const currentUsed = Number(current.used_amount || 0);
                await tx.leave_entitlements.update({
                    where: { id: row.entitlementId, tenant_id: tid },
                    data: {
                        used_amount: Math.max(0, currentUsed - Number(row.amount)),
                        version: Number(current.version || 0) + 1,
                        updated_at: new Date()
                    }
                });
            } else {
                // For PENDING requests, unfreeze
                const currentFrozen = Number(current.frozen_amount || 0);
                await tx.leave_entitlements.update({
                    where: { id: row.entitlementId, tenant_id: tid },
                    data: {
                        frozen_amount: Math.max(0, currentFrozen - Number(row.amount)),
                        version: Number(current.version || 0) + 1,
                        updated_at: new Date()
                    }
                });
            }
        }

        const updatedRequest = await tx.leave_requests.update({
            where: { id: request.id, tenant_id: tid },
            data: {
                status: 'CANCELLED',
                updated_at: new Date()
            }
        });

        await tx.leave_audit_logs.create({
            data: {
                id: request.cancel_audit_id || request.audit_id || randomUUID(),
                action_type: 'REQUEST_CANCEL',
                target_id: request.id,
                operated_by: Number(operatorId || 0),
                before_state: { status: request.status },
                after_state: { status: 'CANCELLED' },
                reason: request.cancel_reason || null,
                tenant_id: tid
            }
        });

        return updatedRequest;
    };

    if (trx && typeof trx.leave_requests?.update === 'function') {
        return run(trx);
    }
    return prisma.$transaction(run);
};

export const getMyLeaveBalances = async (userId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.getMyLeaveBalances');
    const rows = await prisma.leave_entitlements.findMany({
        where: { user_id: userId, tenant_id: tid },
        include: { leave_type: true },
        orderBy: [{ leave_type_id: 'asc' }, { valid_to: 'asc' }]
    });

    const grouped = new Map();
    for (const row of rows) {
        const key = row.leave_type_id;
        const current = grouped.get(key) || {
            typeId: row.leave_type_id,
            typeName: row.leave_type?.name || row.leave_type_id,
            available: 0,
            used: 0,
            frozen: 0,
            willExpireOn: null
        };
        const available =
            Number(row.total_amount) - Number(row.used_amount || 0) - Number(row.frozen_amount || 0);
        current.available += Math.max(0, available);
        current.used += Number(row.used_amount || 0);
        current.frozen += Number(row.frozen_amount || 0);
        if (row.valid_to) {
            const expiry = new Date(row.valid_to);
            if (!current.willExpireOn || expiry < new Date(current.willExpireOn)) {
                current.willExpireOn = row.valid_to;
            }
        }
        grouped.set(key, current);
    }
    return Array.from(grouped.values());
};

export const getLeaveRequestHistory = async ({ page = 1, limit = 20, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.getLeaveRequestHistory');
    const skip = (Math.max(page, 1) - 1) * Math.max(limit, 1);
    const take = Math.max(limit, 1);

    const where = { tenant_id: tid };
    const [items, total] = await prisma.$transaction([
        prisma.leave_requests.findMany({
            where,
            include: {
                user: {
                    select: { id: true, name: true, email: true, avatar_url: true }
                },
                leave_type: {
                    select: { id: true, name: true }
                }
            },
            orderBy: { created_at: 'desc' },
            skip,
            take
        }),
        prisma.leave_requests.count({ where })
    ]);

    return { items, total, page, limit };
};

export const getCumulativeUsedHours = async ({ userId, leaveTypeId, periodStart, periodEnd, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.getCumulativeUsedHours');
    const result = await prisma.leave_requests.aggregate({
        where: {
            tenant_id: tid,
            user_id: userId,
            leave_type_id: leaveTypeId,
            status: { in: ['APPROVED', 'PENDING'] },
            start_time: { lte: periodEnd },
            end_time: { gte: periodStart }
        },
        _sum: {
            duration_hours: true
        }
    });
    return result._sum.duration_hours || 0;
};

export const getLeaveRequestsPendingApproval = async ({ userId, approverRoles, page = 1, limit = 20, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.getLeaveRequestsPendingApproval');
    const skip = (Math.max(page, 1) - 1) * Math.max(limit, 1);
    const take = Math.max(limit, 1);

    let query = knex('leave_requests as lr')
        .leftJoin('users as u', 'lr.user_id', 'u.id')
        .leftJoin('leave_types as lt', 'lr.leave_type_id', 'lt.id')
        .innerJoin('approval_instances as ai', function() {
            this.on('lr.id', 'ai.domain_id')
                .andOn(knex.raw("ai.domain_type = 'leave'"))
                .andOn(knex.raw("ai.status = 'RUNNING'"));
        })
        .innerJoin('approval_tasks as at', function() {
            this.on('at.instance_id', 'ai.id').andOn(knex.raw("at.status = 'PENDING'"));
        })
        .andWhere('u.tenant_id', tid)
        .where('lr.status', '=', 'PENDING')
        .andWhere(function() {
            if (userId) {
                this.where('at.assignee_user_id', '=', userId);
            }
            if (approverRoles && approverRoles.length > 0) {
                this.orWhereIn('at.assignee_role', approverRoles);
            }
        })
        .select(
            'lr.*',
            'u.name as user_name',
            'u.avatar_url as user_avatar',
            'lt.name as leave_type_name'
        )
        .orderBy('lr.created_at', 'desc');

    const countQuery = knex('leave_requests as lr')
        .leftJoin('users as u', 'lr.user_id', 'u.id')
        .innerJoin('approval_instances as ai', function() {
            this.on('lr.id', 'ai.domain_id')
                .andOn(knex.raw("ai.domain_type = 'leave'"))
                .andOn(knex.raw("ai.status = 'RUNNING'"));
        })
        .innerJoin('approval_tasks as at', function() {
            this.on('at.instance_id', 'ai.id').andOn(knex.raw("at.status = 'PENDING'"));
        })
        .andWhere('u.tenant_id', tid)
        .where('lr.status', '=', 'PENDING')
        .andWhere(function() {
            if (userId) {
                this.where('at.assignee_user_id', '=', userId);
            }
            if (approverRoles && approverRoles.length > 0) {
                this.orWhereIn('at.assignee_role', approverRoles);
            }
        })
        .countDistinct('lr.id as total');

    const [items, countResult] = await Promise.all([
        query.clone().limit(take).offset(skip),
        countQuery.first()
    ]);

    const total = Number(countResult?.total || 0);

    return { items, total, page, limit };
};

// ========== Calendar Workdays ==========

export const getWorkdaysInRange = async (region, fromDate, toDate, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.getWorkdaysInRange');
    return prisma.calendar_workdays.findMany({
        where: {
            tenant_id: tid,
            region,
            date: {
                gte: fromDate,
                lte: toDate
            }
        },
        orderBy: { date: 'asc' }
    });
};

export const bulkUpsertWorkdays = async (items, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.bulkUpsertWorkdays');
    const transactions = items.map(item =>
        prisma.calendar_workdays.upsert({
            where: {
                region_date: {
                    tenant_id: tid,
                    region: item.region,
                    date: item.date
                }
            },
            update: {
                type: item.type,
                name: item.name,
                updated_at: new Date()
            },
            create: {
                id: randomUUID(),
                tenant_id: tid,
                region: item.region,
                date: item.date,
                type: item.type,
                name: item.name
            }
        })
    );
    return prisma.$transaction(transactions);
};

export const deleteWorkday = async (region, date, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.deleteWorkday');
    return prisma.calendar_workdays.deleteMany({
        where: { tenant_id: tid, region, date }
    });
};

export const findExpiringEntitlements = async (daysAhead = 30, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.findExpiringEntitlements');
    const today = new Date();
    const futureDate = new Date();
    futureDate.setDate(today.getDate() + daysAhead);

    return prisma.leave_entitlements.findMany({
        where: {
            tenant_id: tid,
            valid_to: {
                gte: today,
                lte: futureDate
            },
            total_amount: {
                gt: prisma.leave_entitlements.fields.used_amount
            }
        },
        include: {
            user: true,
            leave_type: true
        }
    });
};

export const getActiveEntitlementsWithExpiry = async (tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.getActiveEntitlementsWithExpiry');
    const today = new Date();
    return prisma.leave_entitlements.findMany({
        where: {
            tenant_id: tid,
            valid_to: {
                lt: today
            },
            total_amount: {
                gt: prisma.leave_entitlements.fields.used_amount
            }
        },
        include: {
            user: true
        }
    });
};

