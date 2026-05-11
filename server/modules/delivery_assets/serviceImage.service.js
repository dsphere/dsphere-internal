import prisma from '../../utils/prisma.js';

class ServiceImageService {
    async getAll({ tenant_id, serviceName, search, page = 1, limit = 20 } = {}) {
        const skip = (page - 1) * limit;

        const [data, total] = await Promise.all([
            prisma.service_images.findMany({
                where: { tenant_id, service_name: serviceName || undefined, ...(search ? { image_tag: { contains: search } } : {}) },
                orderBy: { created_at: 'desc' },
                skip,
                take: limit,
                include: {
                    users_service_images_created_byTousers: {
                        select: { id: true, name: true, avatar_url: true }
                    }
                }
            }),
            prisma.service_images.count({ where: { tenant_id, service_name: serviceName || undefined } })
        ]);

        return {
            data: data.map(row => this.format(row)),
            total,
            page,
            limit
        };
    }

    async getById(id, tenant_id) {
        const row = await prisma.service_images.findUnique({
            where: { id: parseInt(id), tenant_id: tenant_id },
            include: {
                users_service_images_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        if (!row) return null;
        return this.format(row);
    }

    async create(data) {
        const row = await prisma.service_images.create({
            data: {
                tenant_id: data.tenant_id,
                service_name: data.service_name,
                image_tag: data.image_tag,
                source_branch: data.source_branch || null,
                environments: data.environments || null,
                registry_url: data.registry_url || null,
                description: data.description || null,
                created_by: data.created_by ? parseInt(data.created_by) : null,
            },
            include: {
                users_service_images_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        return this.format(row);
    }

    async update(id, data) {
        const updateData = { updated_at: new Date() };
        if (data.service_name !== undefined) updateData.service_name = data.service_name;
        if (data.image_tag !== undefined) updateData.image_tag = data.image_tag;
        if (data.source_branch !== undefined) updateData.source_branch = data.source_branch || null;
        if (data.environments !== undefined) updateData.environments = data.environments;
        if (data.registry_url !== undefined) updateData.registry_url = data.registry_url || null;
        if (data.description !== undefined) updateData.description = data.description || null;

        const row = await prisma.service_images.update({
            where: { id: parseInt(id), tenant_id: data.tenant_id },
            data: updateData,
            include: {
                users_service_images_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        return this.format(row);
    }

    async delete(id, tenant_id) {
        await prisma.service_images.delete({
            where: { id: parseInt(id), tenant_id: tenant_id }
        });
    }

    format(row) {
        const creator = row.users_service_images_created_byTousers;
        return {
            id: row.id,
            service_name: row.service_name,
            image_tag: row.image_tag,
            source_branch: row.source_branch,
            environments: row.environments,
            registry_url: row.registry_url,
            description: row.description,
            created_by: row.created_by,
            created_by_name: creator?.name || null,
            created_by_avatar: creator?.avatar_url || null,
            created_at: row.created_at,
            updated_at: row.updated_at,
        };
    }
}

export default new ServiceImageService();
