import prisma from '../../utils/prisma.js';

class CodeBranchService {
    async getAll({ tenant_id, repoType, search, status, page = 1, limit = 20 } = {}) {
        const skip = (page - 1) * limit;

        const [data, total] = await Promise.all([
            prisma.code_branches.findMany({
                where: { tenant_id, repo_type: repoType || undefined, status: status || undefined, ...(search ? { OR: [{ branch_name: { contains: search } }, { repo_name: { contains: search } }] } : {}) },
                orderBy: { created_at: 'desc' },
                skip,
                take: limit,
                include: {
                    users_code_branches_created_byTousers: {
                        select: { id: true, name: true, avatar_url: true }
                    }
                }
            }),
            prisma.code_branches.count({ where: { tenant_id, repo_type: repoType || undefined, status: status || undefined } })
        ]);

        return {
            data: data.map(row => this.format(row)),
            total,
            page,
            limit
        };
    }

    /**
     * Returns all Active branches for a given repo_type.
     * Designed for external form dropdowns (no pagination).
     */
    async getActiveByRepoType(tenant_id, repoType) {
        const data = await prisma.code_branches.findMany({
            where: { tenant_id, status: 'Active', repo_type: repoType || undefined },
            orderBy: [{ repo_name: 'asc' }, { branch_name: 'asc' }],
            select: {
                id: true,
                repo_type: true,
                repo_name: true,
                branch_name: true,
                gitlab_url: true,
            }
        });
        return data;
    }

    async getById(id, tenant_id) {
        const row = await prisma.code_branches.findUnique({
            where: { id: parseInt(id), tenant_id: tenant_id },
            include: {
                users_code_branches_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        if (!row) return null;
        return this.format(row);
    }

    async create(data) {
        const row = await prisma.code_branches.create({
            data: {
                tenant_id: data.tenant_id,
                repo_type: data.repo_type,
                repo_name: data.repo_name,
                branch_name: data.branch_name,
                status: data.status || 'Active',
                gitlab_url: data.gitlab_url || null,
                description: data.description || null,
                created_by: data.created_by ? parseInt(data.created_by) : null,
            },
            include: {
                users_code_branches_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        return this.format(row);
    }

    async update(id, data) {
        const updateData = { updated_at: new Date() };
        if (data.repo_type !== undefined) updateData.repo_type = data.repo_type;
        if (data.repo_name !== undefined) updateData.repo_name = data.repo_name;
        if (data.branch_name !== undefined) updateData.branch_name = data.branch_name;
        if (data.status !== undefined) updateData.status = data.status;
        if (data.gitlab_url !== undefined) updateData.gitlab_url = data.gitlab_url || null;
        if (data.description !== undefined) updateData.description = data.description || null;

        const row = await prisma.code_branches.update({
            where: { id: parseInt(id), tenant_id: data.tenant_id },
            data: updateData,
            include: {
                users_code_branches_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        return this.format(row);
    }

    async delete(id, tenant_id) {
        await prisma.code_branches.delete({
            where: { id: parseInt(id), tenant_id: tenant_id }
        });
    }

    format(row) {
        const creator = row.users_code_branches_created_byTousers;
        return {
            id: row.id,
            repo_type: row.repo_type,
            repo_name: row.repo_name,
            branch_name: row.branch_name,
            status: row.status,
            gitlab_url: row.gitlab_url,
            description: row.description,
            created_by: row.created_by,
            created_by_name: creator?.name || null,
            created_by_avatar: creator?.avatar_url || null,
            created_at: row.created_at,
            updated_at: row.updated_at,
        };
    }
}

export default new CodeBranchService();
