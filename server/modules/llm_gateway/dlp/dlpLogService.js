import prisma from '../../../utils/prisma.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

export const dlpLogService = {
    async list(tenantId, params = {}) {
        const tid = requireTenantId(tenantId);
        
        const {
            page = 1,
            pageSize = 20,
            detectorType,
            actionTaken,
            startDate,
            endDate,
            userId,
            requestId,
        } = params;

        const where = { tenant_id: tid };

        if (detectorType) {
            where.detector_type = detectorType;
        }
        if (actionTaken) {
            where.action_taken = actionTaken;
        }
        if (userId) {
            where.user_id = userId;
        }
        if (requestId) {
            where.request_id = requestId;
        }
        if (startDate || endDate) {
            where.created_at = {};
            if (startDate) {
                where.created_at.gte = new Date(startDate);
            }
            if (endDate) {
                where.created_at.lte = new Date(endDate);
            }
        }

        const [total, logs] = await Promise.all([
            prisma.llm_gateway_dlp_logs.count({ where }),
            prisma.llm_gateway_dlp_logs.findMany({
                where,
                orderBy: { created_at: 'desc' },
                skip: (page - 1) * pageSize,
                take: pageSize,
                include: {
                    policy: {
                        select: {
                            id: true,
                            name: true,
                            type: true,
                        },
                    },
                },
            }),
        ]);

        const numericUserIds = [...new Set(
            logs
                .map((log) => parseInt(String(log.user_id || ''), 10))
                .filter((id) => Number.isFinite(id) && id > 0)
        )];

        const users = numericUserIds.length > 0
            ? await prisma.users.findMany({
                where: {
                    tenant_id: tid,
                    id: { in: numericUserIds },
                },
                select: {
                    id: true,
                    name: true,
                    avatar_url: true,
                },
            })
            : [];

        const userById = new Map(users.map((u) => [String(u.id), u]));
        const logsWithUser = logs.map((log) => {
            const user = userById.get(String(log.user_id || ''));
            return {
                ...log,
                user_name: user?.name || String(log.user_id || ''),
                user_avatar_url: user?.avatar_url || null,
            };
        });

        const serializeForJson = (value) => {
            if (typeof value === 'bigint') {
                return value.toString();
            }
            if (value instanceof Date) {
                return value.toISOString();
            }
            if (Array.isArray(value)) {
                return value.map(serializeForJson);
            }
            if (value && typeof value === 'object') {
                return Object.fromEntries(
                    Object.entries(value).map(([k, v]) => [k, serializeForJson(v)])
                );
            }
            return value;
        };

        return {
            data: serializeForJson(logsWithUser),
            pagination: {
                page,
                pageSize,
                total,
                totalPages: Math.ceil(total / pageSize),
            },
        };
    },

    async create(tenantId, data) {
        const tid = requireTenantId(tenantId);

        return prisma.llm_gateway_dlp_logs.create({
            data: {
                tenant_id: tid,
                request_id: data.requestId,
                user_id: data.userId,
                policy_id: data.policyId || null,
                detector_type: data.detectorType,
                action_taken: data.actionTaken,
                findings_count: data.findingsCount || 0,
                sample_masked: data.sampleMasked || null,
            },
        });
    },

    async createMany(tenantId, logs) {
        const tid = requireTenantId(tenantId);

        const data = logs.map(log => ({
            tenant_id: tid,
            request_id: log.requestId,
            user_id: log.userId,
            policy_id: log.policyId || null,
            detector_type: log.detectorType,
            action_taken: log.actionTaken,
            findings_count: log.findingsCount || 0,
            sample_masked: log.sampleMasked || null,
        }));

        return prisma.llm_gateway_dlp_logs.createMany({ data });
    },

    async getStats(tenantId, params = {}) {
        const tid = requireTenantId(tenantId);
        
        const { startDate, endDate } = params;
        
        const where = { tenant_id: tid };
        
        if (startDate || endDate) {
            where.created_at = {};
            if (startDate) {
                where.created_at.gte = new Date(startDate);
            }
            if (endDate) {
                where.created_at.lte = new Date(endDate);
            }
        }

        const [byDetector, byAction, total] = await Promise.all([
            prisma.llm_gateway_dlp_logs.groupBy({
                by: ['detector_type'],
                where,
                _count: { id: true },
                _sum: { findings_count: true },
            }),
            prisma.llm_gateway_dlp_logs.groupBy({
                by: ['action_taken'],
                where,
                _count: { id: true },
            }),
            prisma.llm_gateway_dlp_logs.count({ where }),
        ]);

        return {
            total,
            byDetector: byDetector.map(d => ({
                detectorType: d.detector_type,
                count: d._count.id,
                totalFindings: d._sum.findings_count || 0,
            })),
            byAction: byAction.map(a => ({
                action: a.action_taken,
                count: a._count.id,
            })),
        };
    },
};

export default dlpLogService;
