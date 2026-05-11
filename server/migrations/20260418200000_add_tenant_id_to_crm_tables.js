/**
 * Phase 2 batch A — Add tenant_id to CRM tables:
 * customers, agencies, agency_contacts, contacts,
 * customer_addresses, customer_costs, customer_follow_ups,
 * customer_deploy_logs, customer_marketing_docs
 *
 * tenant_id is nullable during migration; Phase 8 populates it and makes it NOT NULL.
 */

const CRM_TABLES = [
    'customers',
    'agencies',
    'agency_contacts',
    'contacts',
    'customer_addresses',
    'customer_costs',
    'customer_follow_ups',
    'customer_deploy_logs',
    'customer_marketing_docs',
];

export const up = async function up(knex) {
    for (const tableName of CRM_TABLES) {
        const tableExists = await knex.schema.hasTable(tableName);
        if (!tableExists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (hasCol) continue;

        const hasId = await knex.schema.hasColumn(tableName, 'id');
        await knex.schema.alterTable(tableName, (table) => {
            const col = table.string('tenant_id', 36).nullable();
            if (hasId) col.after('id');
            table.index(['tenant_id'], `idx_${tableName}_tenant_id`);
        });
    }
};

export const down = async function down(knex) {
    for (const tableName of CRM_TABLES) {
        const tableExists = await knex.schema.hasTable(tableName);
        if (!tableExists) continue;
        const hasCol = await knex.schema.hasColumn(tableName, 'tenant_id');
        if (!hasCol) continue;
        await knex.schema.alterTable(tableName, (table) => {
            table.dropIndex(['tenant_id'], `idx_${tableName}_tenant_id`);
            table.dropColumn('tenant_id');
        });
    }
};
