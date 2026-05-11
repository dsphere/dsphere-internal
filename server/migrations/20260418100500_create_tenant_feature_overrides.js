/**
 * Create tenant_feature_overrides table — per-tenant overrides that supersede
 * the plan-level defaults (e.g. granting a specific feature to one tenant
 * outside their normal plan, or imposing a stricter cap).
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('tenant_feature_overrides');
    if (exists) return;

    await knex.schema.createTable('tenant_feature_overrides', (table) => {
        table.increments('id').primary();
        table.string('tenant_id', 36).notNullable();
        table.string('feature_key', 100).notNullable();
        table.json('value').notNullable().comment('Boolean or numeric override');
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.unique(['tenant_id', 'feature_key'], 'uq_tenant_feature_overrides_tenant_key');

        table
            .foreign('tenant_id', 'fk_tenant_feature_overrides_tenant_id')
            .references('id')
            .inTable('tenants')
            .onDelete('CASCADE');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('tenant_feature_overrides');
};
