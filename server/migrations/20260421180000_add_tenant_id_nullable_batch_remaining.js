/**
 * Batch-add nullable tenant_id + index to tenant-scoped tables still missing the column.
 * Aligns with init_v5.sql (Phase: nullable tenant_id; backfill / NOT NULL may follow later).
 *
 * Excluded from init_v5 patch (global / system): tenants, tenant_plans, tenant_plan_features,
 * operation_platform_*, platform_oss_buckets, vibe_coding_global_rules, industries,
 * deployment_resource_types, license_presets, calendar_workdays, system_settings, knex tables.
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TABLES = JSON.parse(readFileSync(path.join(__dirname, 'tenant-id-batch-tables.json'), 'utf8'));

function indexName(tableName) {
    const base = `idx_${tableName}_tenant_id`;
    return base.length <= 64 ? base : `idx_${tableName}`.slice(0, 64);
}

export const up = async function up(knex) {
    for (const tableName of TABLES) {
        const tableExists = await knex.schema.hasTable(tableName);
        if (!tableExists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (hasCol) continue;

        const hasId = await knex.schema.hasColumn(tableName, 'id');
        const idx = indexName(tableName);
        await knex.schema.alterTable(tableName, (table) => {
            const col = table.string('tenant_id', 36).nullable();
            if (hasId) col.after('id');
            table.index(['tenant_id'], idx);
        });
    }
};

export const down = async function down(knex) {
    for (const tableName of TABLES) {
        const tableExists = await knex.schema.hasTable(tableName);
        if (!tableExists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (!hasCol) continue;
        const idx = indexName(tableName);
        await knex.schema.alterTable(tableName, (table) => {
            table.dropIndex(['tenant_id'], idx);
            table.dropColumn('tenant_id');
        });
    }
};
