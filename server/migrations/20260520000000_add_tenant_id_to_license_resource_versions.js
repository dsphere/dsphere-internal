export async function up(knex) {
  // Check if tenant_id column already exists
  const hasTenantId = await knex.schema.hasColumn('license_resource_versions', 'tenant_id');

  if (!hasTenantId) {
    // Add tenant_id column to license_resource_versions table
    await knex.schema.alterTable('license_resource_versions', (table) => {
      table.string('tenant_id', 36).nullable().comment('Tenant isolation key - derived from product_lines.tenant_id');
    });

    // Add index for tenant_id
    await knex.raw('CREATE INDEX idx_license_resource_versions_tenant_id ON license_resource_versions (tenant_id)');

    // Backfill tenant_id from product_lines relationship
    // This ensures existing records get the correct tenant_id based on their product_line
    await knex.raw(`
      UPDATE license_resource_versions lrv
      INNER JOIN product_lines pl ON lrv.product_line_id = pl.id
      SET lrv.tenant_id = pl.tenant_id
      WHERE lrv.tenant_id IS NULL AND lrv.product_line_id IS NOT NULL
    `);
  } else {
    // Column already exists, just ensure the index exists
    const [indexRows] = await knex.raw(`
      SELECT COUNT(*) as cnt FROM information_schema.statistics
      WHERE table_schema = DATABASE()
        AND table_name = 'license_resource_versions'
        AND index_name = 'idx_license_resource_versions_tenant_id'
    `);

    if (indexRows?.[0]?.cnt === 0) {
      await knex.raw('CREATE INDEX idx_license_resource_versions_tenant_id ON license_resource_versions (tenant_id)');
    }
  }
}

export async function down(knex) {
  // MySQL doesn't support DROP INDEX IF EXISTS, so we need to check first
  const [indexRows] = await knex.raw(`
    SELECT COUNT(*) as cnt FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'license_resource_versions'
      AND index_name = 'idx_license_resource_versions_tenant_id'
  `);

  if (indexRows?.[0]?.cnt > 0) {
    await knex.raw('DROP INDEX idx_license_resource_versions_tenant_id ON license_resource_versions');
  }

  const hasColumn = await knex.schema.hasColumn('license_resource_versions', 'tenant_id');
  if (hasColumn) {
    await knex.schema.alterTable('license_resource_versions', (table) => {
      table.dropColumn('tenant_id');
    });
  }
}
