import { syncStats } from './deliveryCenter.statsService.js';
import prisma from '../../utils/prisma.js';

/**
 * Stats sync cron job - runs every hour at minute 30
 * Syncs delivery_center_stats for all tenants
 */
export async function runStatsSyncJob() {
  const tenants = await prisma.tenants.findMany({ select: { id: true } });
  for (const { id: tenantId } of tenants) {
    try {
      await syncStats(tenantId);
    } catch (e) {
      console.error(`[deliveryCenter.statsJob] Failed for tenant ${tenantId}:`, e.message);
    }
  }
}
