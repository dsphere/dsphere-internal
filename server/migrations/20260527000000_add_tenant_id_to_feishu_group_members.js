/**
 * Migration: Add tenant_id to feishu_group_members
 *
 * feishu_group_members links users to groups (via ticket_feishu_groups).
 * tenant_id can be derived from ticket_feishu_groups since group_id is ticket_feishu_groups.id.
 */

export async function up(knex) {
  // Step 1: Add tenant_id column (skip if already exists)
  const hasTenantId = await knex.schema.hasColumn('feishu_group_members', 'tenant_id');
  if (!hasTenantId) {
    await knex.schema.alterTable('feishu_group_members', (table) => {
      table.string('tenant_id', 36).nullable().comment('Tenant ID for multi-tenancy isolation');
    });
  }

  // Step 2: Backfill tenant_id from ticket_feishu_groups (only if column was newly added)
  if (!hasTenantId) {
    const [nullCount] = await knex('feishu_group_members').whereNull('tenant_id').count('id as count');
    if (nullCount.count > 0) {
      await knex.raw(`
        UPDATE feishu_group_members fgm
        INNER JOIN ticket_feishu_groups tfg ON fgm.group_id = tfg.id
        SET fgm.tenant_id = tfg.tenant_id
        WHERE fgm.tenant_id IS NULL AND tfg.tenant_id IS NOT NULL
      `);
    }
  }

  // Step 3: Add index (use raw to check existence)
  try {
    const [rows] = await knex.raw(`SHOW INDEX FROM feishu_group_members WHERE Key_name = 'idx_feishu_group_members_tenant_id'`);
    if (rows.length === 0) {
      await knex.schema.alterTable('feishu_group_members', (table) => {
        table.index('tenant_id', 'idx_feishu_group_members_tenant_id');
      });
    }
  } catch {
    // Index may already exist, ignore
  }
}

export async function down(knex) {
  await knex.schema.alterTable('feishu_group_members', (table) => {
    table.dropIndex('tenant_id', 'idx_feishu_group_members_tenant_id');
    table.dropColumn('tenant_id');
  });
}
