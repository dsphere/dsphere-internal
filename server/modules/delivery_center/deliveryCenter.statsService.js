import prisma from '../../utils/prisma.js';

async function syncStats(tenantId, productLineId) {
  const stats = { poc_in_progress: 0, delivering: 0, pending_count: 0, completed: 0, maintenance: 0, license_expiring: 0 };

  const stageCountsRaw = await prisma.$queryRawUnsafe(
    `SELECT pdp.current_stage, COUNT(*) as cnt
     FROM project_delivery_phase pdp
     JOIN sales_project p ON pdp.project_id = p.id
     WHERE pdp.tenant_id = ?
       AND p.tenant_id = ?
       AND (? IS NULL OR JSON_CONTAINS(p.product_line_ids, JSON_QUOTE(?)))
     GROUP BY pdp.current_stage`,
    tenantId,
    tenantId,
    productLineId || null,
    productLineId || ''
  );

  for (const row of stageCountsRaw) {
    if (row.current_stage === 'pre_poc') stats.poc_in_progress += Number(row.cnt);
    else if (row.current_stage === 'poc') stats.poc_in_progress += Number(row.cnt);
    else if (['pre_prod', 'prod'].includes(row.current_stage)) stats.delivering += Number(row.cnt);
    else if (row.current_stage === 'maintenance') stats.maintenance = Number(row.cnt);
  }

  const completedCountRaw = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*) as cnt FROM sales_project p
     WHERE p.tenant_id = ?
       AND p.delivery_status = 'Completed'
       AND (? IS NULL OR JSON_CONTAINS(p.product_line_ids, JSON_QUOTE(?)))`,
    tenantId,
    productLineId || null,
    productLineId || ''
  );
  stats.completed = Number(completedCountRaw[0]?.cnt || 0);

  const pendingChecklistsRaw = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*) as cnt FROM project_delivery_phase_checklist c
     JOIN sales_project p ON c.project_id = p.id
     WHERE c.is_completed = 0
       AND c.is_required = 1
       AND p.tenant_id = ?
       AND (? IS NULL OR JSON_CONTAINS(p.product_line_ids, JSON_QUOTE(?)))`,
    tenantId,
    productLineId || null,
    productLineId || ''
  );
  stats.pending_count = Number(pendingChecklistsRaw[0]?.cnt || 0);

  const expiringLicensesRaw = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*) as cnt FROM license_records lr
     WHERE lr.tenant_id = ?
       AND lr.status = 'Expiring'
       AND (? IS NULL OR lr.resource_version_id IN (SELECT id FROM license_resource_versions WHERE product_line_id = ?))`,
    tenantId,
    productLineId || null,
    productLineId || ''
  );
  stats.license_expiring = Number(expiringLicensesRaw[0]?.cnt || 0);

  if (!productLineId) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    try {
      // Use update + create (two separate calls) to handle race condition where
      // another syncStats call inserts the row between our findUnique and create.
      await prisma.delivery_center_stats.update({
        where: { tenant_id_stat_date: { tenant_id: tenantId, stat_date: today } },
        data: stats
      });
    } catch (e) {
      if (e.code === 'P2025') {
        // Row doesn't exist yet — create it
        try {
          await prisma.delivery_center_stats.create({
            data: { tenant_id: tenantId, stat_date: today, ...stats }
          });
        } catch (createErr) {
          if (createErr.code !== 'P2002') {
            // Another concurrent insert won — ignore, data is already correct
            console.error('[syncStats] failed to create stats row:', createErr.message);
          }
        }
      } else if (e.code !== 'P2002') {
        // P2002 = unique constraint (another concurrent upsert), data is correct — ignore
        console.error('[syncStats] failed to update stats:', e.message);
      }
    }
  }

  return stats;
}

async function getStats(tenantId, productLineId) {
  if (productLineId) {
    return syncStats(tenantId, productLineId);
  }

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const cached = await prisma.delivery_center_stats.findUnique({
    where: { tenant_id_stat_date: { tenant_id: tenantId, stat_date: today } }
  });
  if (cached) {
    // Ensure all numeric fields are plain numbers (Prisma may return BigInt for INT columns)
    return {
      poc_in_progress: Number(cached.poc_in_progress),
      delivering: Number(cached.delivering),
      pending_count: Number(cached.pending_count),
      completed: Number(cached.completed),
      maintenance: Number(cached.maintenance),
      license_expiring: Number(cached.license_expiring),
    };
  }

  return syncStats(tenantId, null);
}

export { syncStats, getStats };
