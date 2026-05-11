/**
 * Per-GB storage unit prices on subscription plans (Operation Platform + billing).
 */

export const up = async function up(knex) {
    const hasTable = await knex.schema.hasTable('tenant_plans');
    if (!hasTable) return;

    const addCol = async (name, comment) => {
        const exists = await knex.schema.hasColumn('tenant_plans', name);
        if (exists) return;
        await knex.schema.alterTable('tenant_plans', (table) => {
            table.decimal(name, 10, 2).notNullable().defaultTo(0).comment(comment);
        });
    };

    await addCol('storage_unit_price_monthly', 'CNY per GB per month for metered storage');
    await addCol('storage_unit_price_yearly', 'CNY per GB per year when billing_cycle is yearly');
};

export const down = async function down(knex) {
    const hasTable = await knex.schema.hasTable('tenant_plans');
    if (!hasTable) return;

    const dropCol = async (name) => {
        const exists = await knex.schema.hasColumn('tenant_plans', name);
        if (!exists) return;
        await knex.schema.alterTable('tenant_plans', (table) => {
            table.dropColumn(name);
        });
    };

    await dropCol('storage_unit_price_yearly');
    await dropCol('storage_unit_price_monthly');
};
