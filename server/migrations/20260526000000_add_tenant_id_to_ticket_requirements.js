/**
 * Migration: Add tenant_id to ticket_requirements and backfill
 *
 * Since ticket_requirements has a ticket_id FK to tickets, we can backfill
 * tenant_id by joining with tickets table.
 */

export async function up(knex) {
  // Step 1: Add tenant_id column (skip if already exists)
  const hasTenantId = await knex.schema.hasColumn('ticket_requirements', 'tenant_id');
  if (!hasTenantId) {
    await knex.schema.alterTable('ticket_requirements', (table) => {
      table.string('tenant_id', 36).nullable().comment('Tenant ID for multi-tenancy isolation');
    });
  }

  // Step 2: Backfill tenant_id from tickets table (only if column was newly added)
  if (!hasTenantId) {
    const [nullCount] = await knex('ticket_requirements')
      .whereNull('tenant_id')
      .count('id as count');
    if (nullCount.count > 0) {
      await knex.raw(`
        UPDATE ticket_requirements tr
        INNER JOIN tickets t ON tr.ticket_id = t.id
        SET tr.tenant_id = t.tenant_id
        WHERE tr.tenant_id IS NULL AND t.tenant_id IS NOT NULL
      `);
    }

    // Step 3: Set tenant_id to a default placeholder for any remaining nulls
    const [remaining] = await knex('ticket_requirements').whereNull('tenant_id').count('id as count');
    if (remaining.count > 0) {
      console.warn(`[migration] ${remaining.count} ticket_requirements have no tenant_id after backfill, setting to 'unassigned'`);
      await knex('ticket_requirements')
        .whereNull('tenant_id')
        .update({ tenant_id: 'unassigned' });
    }
  }

  // Step 4: Add index (use raw to check existence)
  try {
    const [rows] = await knex.raw(`SHOW INDEX FROM ticket_requirements WHERE Key_name = 'idx_ticket_requirements_tenant_id'`);
    if (rows.length === 0) {
      await knex.schema.alterTable('ticket_requirements', (table) => {
        table.index('tenant_id', 'idx_ticket_requirements_tenant_id');
      });
    }
  } catch {
    // Index may already exist, ignore
  }
}

export async function down(knex) {
  await knex.schema.alterTable('ticket_requirements', (table) => {
    table.dropIndex('tenant_id', 'idx_ticket_requirements_tenant_id');
    table.dropColumn('tenant_id');
  });
}
