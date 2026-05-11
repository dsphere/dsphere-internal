import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const requireCrewDutyTenantId = (tenantId, operation) =>
    requireTenantId(tenantId, `crewDuty.service.${operation}`);

export const getByDateRange = async (startDate, endDate, tenantId = null) => {
    const safeTenantId = requireCrewDutyTenantId(tenantId, 'getByDateRange');
    const where = {
        date: {
            gte: new Date(startDate),
            lte: new Date(endDate),
        },
        tenant_id: safeTenantId
    };
    const items = await prisma.crew_duty.findMany({
        where,
        include: {
            users: {
                select: { id: true, name: true, avatar_url: true },
            },
        },
        orderBy: [{ date: 'asc' }, { type: 'asc' }],
    });

    return items.map((item) => ({
        id: item.id,
        date: item.date.toISOString().split('T')[0],
        memberId: item.member_id,
        memberName: item.users?.name || '',
        memberAvatar: item.users?.avatar_url || null,
        type: item.type,
        createdAt: item.created_at,
        updatedAt: item.updated_at,
    }));
};

export const create = async ({ date, memberId, type }, tenantId = null) => {
    const safeTenantId = requireCrewDutyTenantId(tenantId, 'create');
    const data = {
        date: new Date(date),
        member_id: memberId,
        type,
        tenant_id: safeTenantId
    };
    const item = await prisma.crew_duty.create({ data });

    return {
        id: item.id,
        date: item.date.toISOString().split('T')[0],
        memberId: item.member_id,
        type: item.type,
        createdAt: item.created_at,
        updatedAt: item.updated_at,
    };
};

export const deleteById = async (id, tenantId = null) => {
    const safeTenantId = requireCrewDutyTenantId(tenantId, 'deleteById');
    const result = await prisma.crew_duty.deleteMany({
        where: {
            id,
            tenant_id: safeTenantId
        }
    });
    if (!result.count) {
        const err = new Error('Crew duty entry not found');
        err.code = 'P2025';
        throw err;
    }
    return result;
};

export const batchCreate = async (memberIds, startDate, endDate, type, tenantId = null) => {
    const safeTenantId = requireCrewDutyTenantId(tenantId, 'batchCreate');
    const start = new Date(startDate);
    const end = new Date(endDate);

    const weekendDays = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const day = d.getDay();
        if (day === 0 || day === 6) {
            weekendDays.push(new Date(d));
        }
    }

    if (weekendDays.length === 0) {
        return { created: [], skippedDates: [] };
    }

    const existing = await prisma.crew_duty.findMany({
        where: {
            date: { gte: start, lte: end },
            type,
            tenant_id: safeTenantId
        },
        select: { date: true },
    });

    const existingDateSet = new Set(
        existing.map((e) => e.date.toISOString().split('T')[0])
    );

    const availableDays = weekendDays.filter(
        (d) => !existingDateSet.has(d.toISOString().split('T')[0])
    );
    const skippedDates = weekendDays
        .filter((d) => existingDateSet.has(d.toISOString().split('T')[0]))
        .map((d) => d.toISOString().split('T')[0]);

    if (availableDays.length === 0) {
        return { created: [], skippedDates };
    }

    const assignments = availableDays.map((day, i) => ({
        date: day,
        member_id: memberIds[i % memberIds.length],
        type,
        tenant_id: safeTenantId
    }));

    const created = await prisma.$transaction(
        assignments.map((a) =>
            prisma.crew_duty.create({
                data: a,
                include: {
                    users: { select: { id: true, name: true, avatar_url: true } },
                },
            })
        )
    );

    return {
        created: created.map((item) => ({
            id: item.id,
            date: item.date.toISOString().split('T')[0],
            memberId: item.member_id,
            memberName: item.users?.name || '',
            memberAvatar: item.users?.avatar_url || null,
            type: item.type,
        })),
        skippedDates,
    };
};
