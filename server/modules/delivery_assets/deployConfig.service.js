import prisma from '../../utils/prisma.js';

class DeployConfigService {
    async getAll({ tenant_id, configType, environment, search, status, page = 1, limit = 20 } = {}) {
        const skip = (page - 1) * limit;

        const [data, total] = await Promise.all([
            prisma.deployment_configs.findMany({
                where: { tenant_id, config_type: configType || undefined, environment: environment || undefined, status: status || undefined, ...(search ? { OR: [{ config_name: { contains: search } }, { version: { contains: search } }] } : {}) },
                orderBy: { updated_at: 'desc' },
                skip,
                take: limit,
                select: {
                    id: true,
                    config_type: true,
                    environment: true,
                    config_name: true,
                    syntax_format: true,
                    version: true,
                    status: true,
                    remarks: true,
                    created_by: true,
                    created_at: true,
                    updated_at: true,
                    users_deployment_configs_created_byTousers: {
                        select: { id: true, name: true, avatar_url: true }
                    }
                }
            }),
            prisma.deployment_configs.count({ where: { tenant_id, config_type: configType || undefined, environment: environment || undefined, status: status || undefined } })
        ]);

        return {
            data: data.map(row => this.formatListItem(row)),
            total,
            page,
            limit
        };
    }

    /**
     * Returns Active configs filtered by config_type and/or environment.
     * Lightweight — no content field, for dropdown use.
     */
    async getActiveConfigs({ tenant_id, configType, environment } = {}) {
        const data = await prisma.deployment_configs.findMany({
            where: { tenant_id, status: 'Active', config_type: configType || undefined, environment: environment || undefined },
            orderBy: [{ environment: 'asc' }, { config_name: 'asc' }],
            select: {
                id: true,
                config_type: true,
                environment: true,
                config_name: true,
                syntax_format: true,
                version: true,
            }
        });
        return data;
    }

    async getById(id, tenant_id) {
        const row = await prisma.deployment_configs.findUnique({
            where: { id: parseInt(id), tenant_id: tenant_id },
            include: {
                users_deployment_configs_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        if (!row) return null;
        return this.format(row);
    }

    async create(data) {
        const row = await prisma.deployment_configs.create({
            data: {
                tenant_id: data.tenant_id,
                config_type: data.config_type,
                environment: data.environment,
                config_name: data.config_name,
                syntax_format: data.syntax_format || 'yaml',
                content: data.content,
                version: data.version || null,
                status: data.status || 'Active',
                remarks: data.remarks || null,
                created_by: data.created_by ? parseInt(data.created_by) : null,
            },
            include: {
                users_deployment_configs_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        return this.format(row);
    }

    async update(id, data) {
        const updateData = {};
        if (data.config_type !== undefined) updateData.config_type = data.config_type;
        if (data.environment !== undefined) updateData.environment = data.environment;
        if (data.config_name !== undefined) updateData.config_name = data.config_name;
        if (data.syntax_format !== undefined) updateData.syntax_format = data.syntax_format;
        if (data.content !== undefined) updateData.content = data.content;
        if (data.version !== undefined) updateData.version = data.version || null;
        if (data.status !== undefined) updateData.status = data.status;
        if (data.remarks !== undefined) updateData.remarks = data.remarks || null;
        updateData.updated_at = new Date();

        const row = await prisma.deployment_configs.update({
            where: { id: parseInt(id), tenant_id: data.tenant_id },
            data: updateData,
            include: {
                users_deployment_configs_created_byTousers: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        });
        return this.format(row);
    }

    async delete(id, tenant_id) {
        await prisma.deployment_configs.delete({
            where: { id: parseInt(id), tenant_id: tenant_id }
        });
    }

    formatListItem(row) {
        const creator = row.users_deployment_configs_created_byTousers;
        return {
            id: row.id,
            config_type: row.config_type,
            environment: row.environment,
            config_name: row.config_name,
            syntax_format: row.syntax_format,
            version: row.version,
            status: row.status,
            remarks: row.remarks,
            created_by: row.created_by,
            created_by_name: creator?.name || null,
            created_at: row.created_at,
            updated_at: row.updated_at,
        };
    }

    format(row) {
        const creator = row.users_deployment_configs_created_byTousers;
        return {
            id: row.id,
            config_type: row.config_type,
            environment: row.environment,
            config_name: row.config_name,
            syntax_format: row.syntax_format,
            content: row.content,
            version: row.version,
            status: row.status,
            remarks: row.remarks,
            created_by: row.created_by,
            created_by_name: creator?.name || null,
            created_by_avatar: creator?.avatar_url || null,
            created_at: row.created_at,
            updated_at: row.updated_at,
        };
    }
}

export default new DeployConfigService();
