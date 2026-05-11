import prisma from '../../utils/prisma.js';

class ClientPackageService {
    async getAll({ tenant_id, assetType, search, status, page = 1, limit = 20 } = {}) {
        const skip = (page - 1) * limit;

        const [data, total] = await Promise.all([
            prisma.client_packages.findMany({
                where: { tenant_id, asset_type: assetType || undefined, status: status || undefined, ...(search ? { OR: [{ version: { contains: search } }, { asset_name: { contains: search } }] } : {}) },
                orderBy: { created_at: 'desc' },
                skip,
                take: limit,
                include: {
                    users_client_packages_created_byTousers: {
                        select: { id: true, name: true, avatar_url: true }
                    }
                }
            }),
            prisma.client_packages.count({ where: { tenant_id, asset_type: assetType || undefined, status: status || undefined } })
        ]);

        return {
            data: data.map(row => this.format(row)),
            total,
            page,
            limit
        };
    }

    async getById(id, tenant_id) {
        const row = await prisma.client_packages.findUnique({
            where: { id: parseInt(id), tenant_id: tenant_id },
            include: {
                users_client_packages_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        if (!row) return null;
        return this.format(row);
    }

    async create(data) {
        const row = await prisma.client_packages.create({
            data: {
                tenant_id: data.tenant_id,
                asset_type: data.asset_type,
                asset_name: data.asset_name,
                category: data.category || null,
                version: data.version,
                gitlab_branch: data.gitlab_branch || null,
                file_url: data.file_url,
                file_name: data.file_name || null,
                file_size: data.file_size ? BigInt(data.file_size) : null,
                changelog: data.changelog || null,
                status: data.status || 'Active',
                created_by: data.created_by ? parseInt(data.created_by) : null,
            },
            include: {
                users_client_packages_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        return this.format(row);
    }

    async update(id, data) {
        const updateData = { updated_at: new Date() };
        if (data.asset_type !== undefined) updateData.asset_type = data.asset_type;
        if (data.asset_name !== undefined) updateData.asset_name = data.asset_name;
        if (data.category !== undefined) updateData.category = data.category || null;
        if (data.version !== undefined) updateData.version = data.version;
        if (data.gitlab_branch !== undefined) updateData.gitlab_branch = data.gitlab_branch || null;
        if (data.file_url !== undefined) updateData.file_url = data.file_url;
        if (data.file_name !== undefined) updateData.file_name = data.file_name || null;
        if (data.file_size !== undefined) updateData.file_size = data.file_size ? BigInt(data.file_size) : null;
        if (data.changelog !== undefined) updateData.changelog = data.changelog || null;
        if (data.status !== undefined) updateData.status = data.status;

        const row = await prisma.client_packages.update({
            where: { id: parseInt(id), tenant_id: data.tenant_id },
            data: updateData,
            include: {
                users_client_packages_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        return this.format(row);
    }

    async delete(id, tenant_id) {
        await prisma.client_packages.delete({
            where: { id: parseInt(id), tenant_id }
        });
    }

    format(row) {
        const creator = row.users_client_packages_created_byTousers;
        return {
            id: row.id,
            asset_type: row.asset_type,
            asset_name: row.asset_name,
            category: row.category,
            version: row.version,
            gitlab_branch: row.gitlab_branch,
            file_url: row.file_url,
            file_name: row.file_name,
            file_size: row.file_size != null ? Number(row.file_size) : null,
            changelog: row.changelog,
            status: row.status,
            created_by: row.created_by,
            created_by_name: creator?.name || null,
            created_by_avatar: creator?.avatar_url || null,
            created_at: row.created_at,
            updated_at: row.updated_at,
        };
    }
}

export default new ClientPackageService();
