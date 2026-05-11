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

class SecurityEventService {
    async create(tenantId, data) {
        const tid = requireTenantId(tenantId);

        return prisma.llm_gateway_security_events.create({
            data: {
                tenant_id: tid,
                request_id: data.request_id || null,
                user_id: data.user_id ? String(data.user_id) : null,
                event_type: data.event_type,
                severity: data.severity,
                action_taken: data.action_taken,
                pattern_matched: data.pattern_matched || null,
                sample_text: data.sample_text ? String(data.sample_text).slice(0, 1000) : null,
                threat_score: data.threat_score ?? null,
                metadata: data.metadata || null,
            },
        });
    }

    async createMany(tenantId, events) {
        const tid = requireTenantId(tenantId);
        if (!Array.isArray(events) || events.length === 0) return [];

        const data = events.map(e => ({
            tenant_id: tid,
            request_id: e.request_id || null,
            user_id: e.user_id ? String(e.user_id) : null,
            event_type: e.event_type,
            severity: e.severity,
            action_taken: e.action_taken,
            pattern_matched: e.pattern_matched || null,
            sample_text: e.sample_text ? String(e.sample_text).slice(0, 1000) : null,
            threat_score: e.threat_score ?? null,
            metadata: e.metadata || null,
        }));

        return prisma.llm_gateway_security_events.createMany({ data });
    }

    async list(tenantId, params = {}) {
        const tid = requireTenantId(tenantId);
        const {
            page = 1,
            pageSize = 20,
            eventType,
            severity,
            startDate,
            endDate,
            userId,
        } = params;

        const where = { tenant_id: tid };

        if (eventType) {
            where.event_type = eventType;
        }
        if (severity) {
            where.severity = severity;
        }
        if (userId) {
            where.user_id = String(userId);
        }
        if (startDate || endDate) {
            where.created_at = {};
            if (startDate) where.created_at.gte = new Date(startDate);
            if (endDate) where.created_at.lte = new Date(endDate);
        }

        const [events, total] = await Promise.all([
            prisma.llm_gateway_security_events.findMany({
                where,
                orderBy: { created_at: 'desc' },
                skip: (page - 1) * pageSize,
                take: pageSize,
            }),
            prisma.llm_gateway_security_events.count({ where }),
        ]);

        const userIds = events.map(e => e.user_id).filter(Boolean);
        const users = userIds.length > 0
            ? await prisma.users.findMany({
                where: { id: { in: userIds.map(id => parseInt(id, 10)).filter(Number.isFinite) } },
                select: { id: true, name: true, avatar_url: true },
            }).catch(() => [])
            : [];

        const userMap = new Map(users.map(u => [String(u.id), { name: u.name, avatarUrl: u.avatar_url }]));

        const data = events.map(e => ({
            ...e,
            user_name: userMap.get(e.user_id)?.name || null,
            user_avatar_url: userMap.get(e.user_id)?.avatarUrl || null,
        }));

        return {
            data,
            pagination: {
                page,
                pageSize,
                total,
                totalPages: Math.ceil(total / pageSize),
            },
        };
    }

    async getById(tenantId, id) {
        const tid = requireTenantId(tenantId);
        return prisma.llm_gateway_security_events.findFirst({
            where: { id: Number(id), tenant_id: tid },
        });
    }

    async deleteOlderThan(tenantId, days = 90) {
        const tid = requireTenantId(tenantId);
        const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

        return prisma.llm_gateway_security_events.deleteMany({
            where: { tenant_id: tid, created_at: { lt: cutoff } },
        });
    }
}

export const securityEventService = new SecurityEventService();
export default securityEventService;
