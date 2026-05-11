/**
 * Migration: Add tenant_id to ticket_feishu_groups
 *
 * Enables per-tenant isolation for Feishu ticket group reminders.
 * Tenant ID is derived from the associated tickets.tenant_id via backfill script.
 *
 * Related: feishu.ticket-reminder.service.js tenant-scoped fix.
 */

const TABLE = 'ticket_feishu_groups';

export const up = async function up(knex) {
    const exists = await knex.schema.hasTable(TABLE);
    if (!exists) return;

    const hasTenant = await knex.schema.hasColumn(TABLE, 'tenant_id');
    if (hasTenant) {
        console.log(`[migrate] ${TABLE} already has tenant_id, skipping`);
        return;
    }

    await knex.schema.alterTable(TABLE, (table) => {
        table.string('tenant_id', 36).nullable().after('id');
        table.index(['tenant_id'], 'idx_ticket_feishu_tenant');
    });

    console.log(`[migrate] Added tenant_id to ${TABLE}`);
};

export const down = async function down(knex) {
    const exists = await knex.schema.hasTable(TABLE);
    if (!exists) return;

    const hasTenant = await knex.schema.hasColumn(TABLE, 'tenant_id');
    if (!hasTenant) return;

    await knex.schema.alterTable(TABLE, (table) => {
        table.dropIndex(['tenant_id'], 'idx_ticket_feishu_tenant');
        table.dropColumn('tenant_id');
    });

    console.log(`[migrate] Dropped tenant_id from ${TABLE}`);
};