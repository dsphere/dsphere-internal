/**
 * Create tenant_plans table — defines the SaaS subscription tiers
 * (free / starter / pro / enterprise) with per-seat and storage caps.
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('tenant_plans');
    if (exists) return;

    await knex.schema.createTable('tenant_plans', (table) => {
        table.increments('id').primary();
        table.string('name', 50).notNullable().comment('free | starter | pro | enterprise');
        table.decimal('price_monthly', 10, 2).defaultTo(0).notNullable();
        table.decimal('price_yearly', 10, 2).defaultTo(0).notNullable();
        table.integer('max_members').defaultTo(10).notNullable();
        table.integer('max_storage_gb').defaultTo(5).notNullable();
        table.text('description').nullable();
        table.boolean('is_public').defaultTo(true).notNullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.unique(['name'], 'uq_tenant_plans_name');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('tenant_plans');
};
