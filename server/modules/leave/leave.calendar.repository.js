/**
 * Calendar repository - working with calendar_workdays table
 */

import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

export const getWorkdaysInRange = async (region, fromDate, toDate) => {
    return prisma.calendar_workdays.findMany({
        where: {
            region,
            date: {
                gte: fromDate,
                lte: toDate,
            },
        },
        orderBy: { date: 'asc' },
    });
};

export const bulkUpsertWorkdays = async (items) => {
    const results = { created: 0, updated: 0 };
    for (const item of items) {
        const existing = await prisma.calendar_workdays.findUnique({
            where: {
                region_date: {
                    region: item.region,
                    date: item.date,
                },
            },
        });
        if (existing) {
            await prisma.calendar_workdays.update({
                where: {
                    region_date: {
                        region: item.region,
                        date: item.date,
                    },
                },
                data: {
                    type: item.type,
                    name: item.name,
                    updated_at: new Date(),
                },
            });
            results.updated++;
        } else {
            await prisma.calendar_workdays.create({
                data: item,
            });
            results.created++;
        }
    }
    return results;
};

export const deleteWorkday = async (region, date) => {
    return prisma.calendar_workdays.delete({
        where: {
            region_date: {
                region,
                date,
            },
        },
    });
};

export const findExpiringEntitlements = async (daysAhead = 30) => {
    const today = new Date();
    const futureDate = new Date();
    futureDate.setDate(today.getDate() + daysAhead);

    return prisma.leave_entitlements.findMany({
        where: {
            valid_to: {
                gte: today,
                lte: futureDate,
            },
            total_amount: {
                gt: prisma.leave_entitlements.fields.used_amount,
            },
        },
        include: {
            leave_type: true,
            user: { select: { id: true, name: true, email: true } },
        },
    });
};

export const findExpiredActiveEntitlements = async () => {
    const today = new Date();
    return prisma.leave_entitlements.findMany({
        where: {
            valid_to: {
                lt: today,
            },
            total_amount: {
                gt: prisma.leave_entitlements.fields.used_amount,
            },
        },
        include: {
            user: true,
        },
    });
};

export const getExportBalances = async ({ userId, leaveTypeId }) => {
    const where = {};
    if (userId != null) where.user_id = userId;
    if (leaveTypeId) where.leave_type_id = leaveTypeId;

    return prisma.leave_entitlements.findMany({
        where,
        include: {
            leave_type: true,
            user: {
                select: { id: true, name: true, email: true },
            },
        },
        orderBy: { user_id: 'asc' },
    });
};

export const getExportRequests = async ({ year, month, userId, leaveTypeId }) => {
    const where = {};
    if (year) {
        const start = new Date(year, 0, 1);
        const end = new Date(year, 11, 31, 23, 59, 59);
        where.start_time = { gte: start, lte: end };
    }
    if (month && year) {
        const start = new Date(year, month - 1, 1);
        const end = new Date(year, month, 0, 23, 59, 59);
        where.start_time = { gte: start, lte: end };
    }
    if (userId) where.user_id = userId;
    if (leaveTypeId) where.leave_type_id = leaveTypeId;

    return prisma.leave_requests.findMany({
        where,
        include: {
            user: { select: { id: true, name: true, email: true } },
            leave_type: true,
        },
        orderBy: { created_at: 'desc' },
    });
};

export const getUserEntitlementsForSettlement = async (userId) => {
    return prisma.leave_entitlements.findMany({
        where: {
            user_id: userId,
            OR: [
                { valid_to: null },
                { valid_to: { gte: new Date() } }
            ]
        },
        include: {
            leave_type: true,
        },
    });
};
