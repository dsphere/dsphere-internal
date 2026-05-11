import prisma from '../../utils/prisma.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

class AnnouncementService {
    async getAll(tenantId = null) {
        const tid = requireTenantId(tenantId);
        const announcements = await prisma.announcements.findMany({
            where: { tenant_id: tid },
            orderBy: {
                createdAt: 'desc'
            }
        });

        return announcements.map(a => ({
            id: a.id,
            title: a.title,
            content: a.content,
            type: a.type,
            isActive: a.isActive,
            startDate: a.startDate,
            endDate: a.endDate,
            createdBy: a.createdBy,
            createdAt: a.createdAt,
            updatedAt: a.updatedAt
        }));
    }

    async getActive(tenantId = null) {
        const tid = requireTenantId(tenantId);
        const now = new Date();
        const announcements = await prisma.announcements.findMany({
            where: {
                tenant_id: tid,
                isActive: true,
                OR: [
                    { startDate: null },
                    { startDate: { lte: now } }
                ],
                AND: [
                    {
                        OR: [
                            { endDate: null },
                            { endDate: { gte: now } }
                        ]
                    }
                ]
            },
            orderBy: {
                createdAt: 'desc'
            }
        });

        return announcements.map(a => ({
            id: a.id,
            title: a.title,
            content: a.content,
            type: a.type,
            isActive: a.isActive,
            startDate: a.startDate,
            endDate: a.endDate,
            createdBy: a.createdBy,
            createdAt: a.createdAt,
            updatedAt: a.updatedAt
        }));
    }

    async getById(id, tenantId = null) {
        const tid = requireTenantId(tenantId);
        const announcement = await prisma.announcements.findFirst({
            where: {
                id: parseInt(id, 10),
                tenant_id: tid
            }
        });

        if (!announcement) return null;

        return {
            id: announcement.id,
            title: announcement.title,
            content: announcement.content,
            type: announcement.type,
            isActive: announcement.isActive,
            startDate: announcement.startDate,
            endDate: announcement.endDate,
            createdBy: announcement.createdBy,
            createdAt: announcement.createdAt,
            updatedAt: announcement.updatedAt
        };
    }

    async create(data, tenantId = null) {
        const tid = requireTenantId(tenantId);
        const creator = String(data.createdBy || '').trim();
        let creatorIdNum = null;
        if (creator) {
            creatorIdNum = parseInt(creator, 10);
            if (!Number.isFinite(creatorIdNum) || creatorIdNum <= 0) {
                const err = new Error('Invalid creator user id');
                err.code = 'TENANT_FORBIDDEN';
                throw err;
            }
            const member = await prisma.users.findFirst({
                where: { id: creatorIdNum, tenant_id: tid },
                select: { id: true }
            });
            if (!member) {
                const err = new Error('User is not accessible in this tenant');
                err.code = 'TENANT_FORBIDDEN';
                throw err;
            }
        }
        const announcement = await prisma.announcements.create({
            data: {
                tenant_id: tid,
                title: data.title,
                content: data.content,
                type: data.type || 'info',
                isActive: data.isActive !== undefined ? data.isActive : true,
                startDate: data.startDate ? new Date(data.startDate) : null,
                endDate: data.endDate ? new Date(data.endDate) : null,
                createdBy: creatorIdNum != null ? String(creatorIdNum) : null
            }
        });

        return {
            id: announcement.id,
            title: announcement.title,
            content: announcement.content,
            type: announcement.type,
            isActive: announcement.isActive,
            startDate: announcement.startDate,
            endDate: announcement.endDate,
            createdBy: announcement.createdBy,
            createdAt: announcement.createdAt,
            updatedAt: announcement.updatedAt
        };
    }

    async update(id, data, tenantId = null) {
        requireTenantId(tenantId);
        const existing = await this.getById(id, tenantId);
        if (!existing) {
            const err = new Error('Announcement not found');
            err.statusCode = 404;
            throw err;
        }
        const announcement = await prisma.announcements.update({
            where: { id: parseInt(id, 10) },
            data: {
                title: data.title,
                content: data.content,
                type: data.type,
                isActive: data.isActive,
                startDate: data.startDate ? new Date(data.startDate) : null,
                endDate: data.endDate ? new Date(data.endDate) : null
            }
        });

        return {
            id: announcement.id,
            title: announcement.title,
            content: announcement.content,
            type: announcement.type,
            isActive: announcement.isActive,
            startDate: announcement.startDate,
            endDate: announcement.endDate,
            createdBy: announcement.createdBy,
            createdAt: announcement.createdAt,
            updatedAt: announcement.updatedAt
        };
    }

    async delete(id, tenantId = null) {
        requireTenantId(tenantId);
        const existing = await this.getById(id, tenantId);
        if (!existing) {
            const err = new Error('Announcement not found');
            err.statusCode = 404;
            throw err;
        }
        await prisma.announcements.delete({
            where: { id: parseInt(id, 10) }
        });
    }
}

export default new AnnouncementService();
