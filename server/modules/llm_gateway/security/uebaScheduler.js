import cron from 'node-cron';
import prisma from '../../../utils/prisma.js';
import logger from '../../../utils/logger.js';
import { uebaService } from './uebaService.js';

class UEBAScheduler {
    constructor() {
        this.jobs = new Map();
        this.running = false;
    }

    async getTenantsWithUEBAEnabled() {
        try {
            const policies = await prisma.llm_gateway_policies.findMany({
                where: { type: 'gateway_config', enabled: true },
                select: { tenant_id: true, config: true },
            });

            return policies
                .filter(p => p.config?.security?.ueba?.enabled === true)
                .map(p => ({
                    tenantId: p.tenant_id,
                    intervalHours: p.config.security.ueba.analysisIntervalHours || 4,
                }));
        } catch (error) {
            logger.error('ueba_get_enabled_tenants_failed', { error: error?.message });
            return [];
        }
    }

    async getRecentlyActiveUsers(tenantId, windowMs) {
        const since = new Date(Date.now() - windowMs);
        const userIds = new Set();

        try {
            const gatewayUsers = await prisma.llm_gateway_requests.findMany({
                where: { tenant_id: tenantId, created_at: { gte: since } },
                select: { user_id: true },
                distinct: ['user_id'],
            });
            gatewayUsers.forEach(u => u.user_id && userIds.add(u.user_id));
        } catch { /* ignore */ }

        try {
            const aiUsers = await prisma.ai_call_audit?.findMany({
                where: { tenant_id: tenantId, started_at: { gte: since } },
                select: { user_id: true },
                distinct: ['user_id'],
            });
            (aiUsers || []).forEach(u => u.user_id && userIds.add(u.user_id));
        } catch { /* ignore */ }

        return [...userIds].filter(Boolean);
    }

    async runTenantAnalysis(tenantId, intervalHours) {
        logger.info('ueba_tenant_analysis_started', { tenantId, intervalHours });

        const windowMs = intervalHours * 60 * 60 * 1000;
        const activeUsers = await this.getRecentlyActiveUsers(tenantId, windowMs);

        if (activeUsers.length === 0) {
            logger.info('ueba_tenant_no_active_users', { tenantId });
            return { tenantId, usersAnalyzed: 0 };
        }

        let analyzed = 0;
        let anomaliesFound = 0;

        for (const userId of activeUsers) {
            try {
                const result = await uebaService.runAnalysis(tenantId, userId);
                if (!result.skipped) {
                    analyzed++;
                    anomaliesFound += result.anomaliesFound || 0;
                }
            } catch (error) {
                logger.error('ueba_user_analysis_error', {
                    tenantId,
                    userId,
                    error: error?.message,
                });
            }
        }

        logger.info('ueba_tenant_analysis_completed', {
            tenantId,
            usersAnalyzed: analyzed,
            anomaliesFound,
        });

        return { tenantId, usersAnalyzed: analyzed, anomaliesFound };
    }

    async runScheduledAnalysis() {
        if (this.running) {
            logger.warn('ueba_analysis_already_running');
            return;
        }

        this.running = true;
        logger.info('ueba_scheduled_analysis_started');

        try {
            const tenants = await this.getTenantsWithUEBAEnabled();
            logger.info('ueba_enabled_tenants', { count: tenants.length });

            for (const { tenantId, intervalHours } of tenants) {
                try {
                    await this.runTenantAnalysis(tenantId, intervalHours);
                } catch (error) {
                    logger.error('ueba_tenant_analysis_failed', {
                        tenantId,
                        error: error?.message,
                    });
                }
            }
        } finally {
            this.running = false;
            logger.info('ueba_scheduled_analysis_completed');
        }
    }

    schedule() {
        this.jobs.set('frequent', cron.schedule('0 */4 * * *', async () => {
            await this.runScheduledAnalysis();
        }));

        this.jobs.set('daily', cron.schedule('0 2 * * *', async () => {
            logger.info('ueba_daily_comprehensive_analysis_started');
            await this.runScheduledAnalysis();
        }));

        logger.info('ueba_scheduler_initialized', {
            jobs: [...this.jobs.keys()],
        });
    }

    stop() {
        for (const [name, job] of this.jobs) {
            job.stop();
            logger.info('ueba_job_stopped', { name });
        }
        this.jobs.clear();
    }
}

export const uebaScheduler = new UEBAScheduler();

export function scheduleUEBAAnalysis() {
    uebaScheduler.schedule();
}

export default uebaScheduler;
