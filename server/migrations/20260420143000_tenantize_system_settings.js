/**
 * Tenantize `system_settings`:
 * - move from global key-value storage to tenant-scoped rows
 * - preserve existing values by copying each legacy key to every tenant
 * - enforce composite primary key (tenant_id, setting_key)
 */
export const up = async function up(knex) {
    const hasTable = await knex.schema.hasTable('system_settings');
    if (!hasTable) return;

    const hasTenantId = await knex.schema.hasColumn('system_settings', 'tenant_id');
    if (hasTenantId) return;

    const legacyRows = await knex('system_settings')
        .select('setting_key', 'setting_value')
        .orderBy('setting_key', 'asc');

    const tenantRows = await knex('tenants').select('id');
    if (legacyRows.length > 0 && tenantRows.length === 0) {
        throw new Error('Cannot tenantize system_settings: tenants table is empty while legacy settings rows exist');
    }

    const backupTable = 'system_settings_legacy_backup_20260420143000';
    await knex.schema.renameTable('system_settings', backupTable);

    await knex.schema.createTable('system_settings', (table) => {
        table.string('tenant_id', 36).notNullable();
        table.string('setting_key', 50).notNullable();
        table.text('setting_value').nullable();
        table.primary(['tenant_id', 'setting_key']);
        table.index(['tenant_id'], 'idx_system_settings_tenant_id');
        table
            .foreign('tenant_id', 'fk_system_settings_tenant_id')
            .references('id')
            .inTable('tenants')
            .onDelete('CASCADE');
    });

    if (legacyRows.length > 0) {
        const inserts = [];
        for (const tenant of tenantRows) {
            for (const row of legacyRows) {
                inserts.push({
                    tenant_id: tenant.id,
                    setting_key: row.setting_key,
                    setting_value: row.setting_value
                });
            }
        }
        if (inserts.length > 0) {
            await knex.batchInsert('system_settings', inserts, 200);
        }
    }

    await knex.schema.dropTable(backupTable);
};

export const down = async function down(knex) {
    const hasTable = await knex.schema.hasTable('system_settings');
    if (!hasTable) return;

    const hasTenantId = await knex.schema.hasColumn('system_settings', 'tenant_id');
    if (!hasTenantId) return;

    const dedupRowsResult = await knex.raw(`
        SELECT s.setting_key, s.setting_value
        FROM system_settings s
        INNER JOIN (
            SELECT setting_key, MIN(tenant_id) AS tenant_id
            FROM system_settings
            GROUP BY setting_key
        ) picked
            ON picked.setting_key = s.setting_key
           AND picked.tenant_id = s.tenant_id
        ORDER BY s.setting_key ASC
    `);

    const dedupRows = dedupRowsResult?.[0] || [];
    const backupTable = 'system_settings_tenantized_backup_20260420143000';
    await knex.schema.renameTable('system_settings', backupTable);

    await knex.schema.createTable('system_settings', (table) => {
        table.string('setting_key', 50).notNullable().primary();
        table.text('setting_value').nullable();
    });

    if (Array.isArray(dedupRows) && dedupRows.length > 0) {
        await knex.batchInsert('system_settings', dedupRows, 200);
    }

    await knex.schema.dropTable(backupTable);
};
