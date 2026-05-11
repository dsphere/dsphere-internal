import prisma from '../../../utils/prisma.js';
import logger from '../../../utils/logger.js';

const requireTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

const hasSecurityEventsTable = () => {
    return typeof prisma.llm_gateway_security_events?.count === 'function';
};

const safeSecurityEventsQuery = async (queryFn, fallback = 0) => {
    if (!hasSecurityEventsTable()) {
        return fallback;
    }
    try {
        return await queryFn();
    } catch (err) {
        logger.debug('security_events_query_fallback', { error: err?.message });
        return fallback;
    }
};

class SecurityDashboardService {
    getPeriodStart(period) {
        const now = new Date();
        const days = period === '30d' ? 30 : period === '90d' ? 90 : 7;
        return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    }

    getPreviousPeriodStart(period) {
        const now = new Date();
        const days = period === '30d' ? 30 : period === '90d' ? 90 : 7;
        return new Date(now.getTime() - 2 * days * 24 * 60 * 60 * 1000);
    }

    async getStats(tenantId, params = {}) {
        const tid = requireTenantId(tenantId);
        const { period = '7d' } = params;
        const since = this.getPeriodStart(period);
        const previousSince = this.getPreviousPeriodStart(period);
        const previousEnd = since;

        const [
            currentOverview,
            previousOverview,
            byType,
            bySeverity,
            bySource,
            trend,
            topPolicies,
            topUsers,
            recentHighRisk,
            activePolicies,
        ] = await Promise.all([
            this.getOverviewStats(tid, since),
            this.getOverviewStats(tid, previousSince, previousEnd),
            this.getStatsByType(tid, since),
            this.getStatsBySeverity(tid, since),
            this.getStatsBySource(tid, since),
            this.getTrend(tid, since, period),
            this.getTopPolicies(tid, since, 5),
            this.getTopUsers(tid, since, 5),
            this.getRecentHighRisk(tid, 5),
            this.getActivePoliciesCount(tid),
        ]);

        return {
            overview: {
                totalEvents: currentOverview.totalEvents,
                totalEventsChange: this.calculateChange(currentOverview.totalEvents, previousOverview.totalEvents),
                blockedCount: currentOverview.blockedCount,
                blockedCountChange: this.calculateChange(currentOverview.blockedCount, previousOverview.blockedCount),
                highRiskCount: currentOverview.highRiskCount,
                highRiskCountChange: this.calculateChange(currentOverview.highRiskCount, previousOverview.highRiskCount),
                activePolicies,
            },
            byType,
            bySeverity,
            bySource,
            trend,
            topPolicies,
            topUsers,
            recentHighRisk,
        };
    }

    calculateChange(current, previous) {
        if (previous === 0) return current > 0 ? 100 : 0;
        return ((current - previous) / previous) * 100;
    }

    async getOverviewStats(tenantId, since, until = new Date()) {
        const dateFilter = { gte: since, lte: until };

        const [dlpCount, dlpBlocked, securityCount, securityBlocked, highRiskCount] = await Promise.all([
            prisma.llm_gateway_dlp_logs.count({
                where: { tenant_id: tenantId, created_at: dateFilter },
            }),
            prisma.llm_gateway_dlp_logs.count({
                where: { tenant_id: tenantId, created_at: dateFilter, action_taken: 'blocked' },
            }),
            safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.count({
                where: { tenant_id: tenantId, created_at: dateFilter },
            })),
            safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.count({
                where: { tenant_id: tenantId, created_at: dateFilter, action_taken: 'blocked' },
            })),
            safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.count({
                where: { tenant_id: tenantId, created_at: dateFilter, severity: 'HIGH' },
            })),
        ]);

        return {
            totalEvents: dlpCount + securityCount,
            blockedCount: dlpBlocked + securityBlocked,
            highRiskCount,
        };
    }

    async getStatsByType(tenantId, since) {
        const [dlpStats, securityStats] = await Promise.all([
            prisma.llm_gateway_dlp_logs.groupBy({
                by: ['detector_type'],
                where: { tenant_id: tenantId, created_at: { gte: since } },
                _count: { id: true },
            }),
            safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.groupBy({
                by: ['event_type'],
                where: { tenant_id: tenantId, created_at: { gte: since } },
                _count: { id: true },
            }), []),
        ]);

        const combined = [
            ...dlpStats.map(s => ({ type: s.detector_type, count: s._count.id })),
            ...(securityStats || []).map(s => ({ type: s.event_type, count: s._count.id })),
        ];

        const total = combined.reduce((acc, cur) => acc + cur.count, 0) || 1;
        return combined.map(item => ({
            type: item.type,
            count: item.count,
            percentage: parseFloat(((item.count / total) * 100).toFixed(1)),
        })).sort((a, b) => b.count - a.count);
    }

    async getStatsBySeverity(tenantId, since) {
        const stats = await safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.groupBy({
            by: ['severity'],
            where: { tenant_id: tenantId, created_at: { gte: since } },
            _count: { id: true },
        }), []);

        const severityOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
        return (stats || [])
            .map(s => ({ severity: s.severity, count: s._count.id }))
            .sort((a, b) => (severityOrder[a.severity] ?? 99) - (severityOrder[b.severity] ?? 99));
    }

    async getStatsBySource(tenantId, since) {
        const [dlpCount] = await Promise.all([
            prisma.llm_gateway_dlp_logs.count({
                where: { tenant_id: tenantId, created_at: { gte: since } },
            }),
            safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.count({
                where: { tenant_id: tenantId, created_at: { gte: since } },
            })),
        ]);

        const sources = [];
        if (dlpCount > 0) sources.push({ source: 'dlp', count: dlpCount });

        const realtimeCount = await safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.count({
            where: {
                tenant_id: tenantId,
                created_at: { gte: since },
                NOT: { metadata: { path: ['source'], equals: 'ueba_analysis' } },
            },
        }));

        const uebaCount = await safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.count({
            where: {
                tenant_id: tenantId,
                created_at: { gte: since },
                metadata: { path: ['source'], equals: 'ueba_analysis' },
            },
        }));

        if (realtimeCount > 0) sources.push({ source: 'realtime', count: realtimeCount });
        if (uebaCount > 0) sources.push({ source: 'ueba', count: uebaCount });

        return sources.sort((a, b) => b.count - a.count);
    }

    async getTrend(tenantId, since, period) {
        const days = period === '30d' ? 30 : period === '90d' ? 90 : 7;
        const trend = [];

        for (let i = days - 1; i >= 0; i--) {
            const dayStart = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
            dayStart.setHours(0, 0, 0, 0);
            const dayEnd = new Date(dayStart);
            dayEnd.setHours(23, 59, 59, 999);

            const [dlpCount, dlpBlocked, securityCount, securityBlocked] = await Promise.all([
                prisma.llm_gateway_dlp_logs.count({
                    where: { tenant_id: tenantId, created_at: { gte: dayStart, lte: dayEnd } },
                }),
                prisma.llm_gateway_dlp_logs.count({
                    where: { tenant_id: tenantId, created_at: { gte: dayStart, lte: dayEnd }, action_taken: 'blocked' },
                }),
                safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.count({
                    where: { tenant_id: tenantId, created_at: { gte: dayStart, lte: dayEnd } },
                })),
                safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.count({
                    where: { tenant_id: tenantId, created_at: { gte: dayStart, lte: dayEnd }, action_taken: 'blocked' },
                })),
            ]);

            trend.push({
                date: dayStart.toISOString().split('T')[0],
                count: dlpCount + securityCount,
                blocked: dlpBlocked + securityBlocked,
            });
        }

        return trend;
    }

    async getTopPolicies(tenantId, since, limit = 5) {
        const stats = await prisma.llm_gateway_dlp_logs.groupBy({
            by: ['policy_id'],
            where: { tenant_id: tenantId, created_at: { gte: since } },
            _count: { id: true },
            orderBy: { _count: { id: 'desc' } },
            take: limit + 5,
        });

        const filteredStats = stats.filter(s => s.policy_id).slice(0, limit);
        if (filteredStats.length === 0) return [];

        const policyIds = filteredStats.map(s => s.policy_id).filter(Boolean);
        const policies = await prisma.llm_gateway_policies.findMany({
            where: { id: { in: policyIds } },
            select: { id: true, name: true },
        });

        const policyMap = new Map(policies.map(p => [p.id, p.name]));

        return filteredStats.map(s => ({
            id: s.policy_id,
            name: policyMap.get(s.policy_id) || `Policy ${s.policy_id}`,
            count: s._count.id,
        }));
    }

    async getTopUsers(tenantId, since, limit = 5) {
        const [dlpStats, securityStats] = await Promise.all([
            prisma.llm_gateway_dlp_logs.groupBy({
                by: ['user_id'],
                where: { tenant_id: tenantId, created_at: { gte: since } },
                _count: { id: true },
            }),
            safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.groupBy({
                by: ['user_id'],
                where: { tenant_id: tenantId, created_at: { gte: since } },
                _count: { id: true },
            }), []),
        ]);

        const userCounts = new Map();
        for (const s of dlpStats) {
            if (s.user_id) {
                userCounts.set(s.user_id, (userCounts.get(s.user_id) || 0) + s._count.id);
            }
        }
        for (const s of (securityStats || [])) {
            if (s.user_id) {
                userCounts.set(s.user_id, (userCounts.get(s.user_id) || 0) + s._count.id);
            }
        }

        const sorted = [...userCounts.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, limit);

        if (sorted.length === 0) return [];

        const userIds = sorted.map(([id]) => id).filter(Boolean);
        const users = await prisma.users.findMany({
            where: { id: { in: userIds.map(id => parseInt(id, 10)).filter(Number.isFinite) } },
            select: { id: true, name: true, avatar_url: true },
        }).catch(() => []);

        const userMap = new Map(users.map(u => [String(u.id), { name: u.name, avatarUrl: u.avatar_url }]));

        return sorted.map(([userId, count]) => ({
            userId,
            userName: userMap.get(userId)?.name || `User ${userId}`,
            avatarUrl: userMap.get(userId)?.avatarUrl || null,
            count,
        }));
    }

    async getRecentHighRisk(tenantId, limit = 5) {
        const events = await safeSecurityEventsQuery(() => prisma.llm_gateway_security_events.findMany({
            where: { tenant_id: tenantId, severity: 'HIGH' },
            orderBy: { created_at: 'desc' },
            take: limit,
            select: {
                id: true,
                event_type: true,
                severity: true,
                action_taken: true,
                sample_text: true,
                user_id: true,
                created_at: true,
            },
        }), []);

        if (!events || events.length === 0) return [];

        const userIds = events.map(e => e.user_id).filter(Boolean);
        const users = await prisma.users.findMany({
            where: { id: { in: userIds.map(id => parseInt(id, 10)).filter(Number.isFinite) } },
            select: { id: true, name: true },
        }).catch(() => []);

        const userMap = new Map(users.map(u => [String(u.id), u.name]));

        return events.map(e => ({
            ...e,
            user_name: userMap.get(e.user_id) || null,
        }));
    }

    async getActivePoliciesCount(tenantId) {
        return prisma.llm_gateway_policies.count({
            where: { tenant_id: tenantId, enabled: true, type: { not: 'gateway_config' } },
        });
    }
}

export const securityDashboardService = new SecurityDashboardService();
export default securityDashboardService;
