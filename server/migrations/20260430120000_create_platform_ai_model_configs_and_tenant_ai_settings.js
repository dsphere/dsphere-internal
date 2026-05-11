/**
 * Platform-managed AI model catalog (Operation Platform). API keys encrypted with global app key.
 * tenant_ai_settings: per-tenant mode (custom BYOK vs platform catalog selection).
 */
export const up = async function up(knex) {
    const hasPlatformAi = await knex.schema.hasTable('platform_ai_model_configs');
    if (!hasPlatformAi) {
        await knex.schema.createTable('platform_ai_model_configs', (table) => {
            table.increments('id').unsigned().primary();
            table.string('display_name', 255).notNullable();
            table.string('provider', 50).notNullable();
            table.string('model_name', 100).notNullable().defaultTo('');
            table.string('base_url', 255).nullable();
            table.text('api_key_ciphertext').notNullable();
            table.json('categories').nullable();
            table.boolean('is_multimodal').notNullable().defaultTo(false);
            table.boolean('is_enabled').notNullable().defaultTo(true);
            table.integer('sort_order').notNullable().defaultTo(0);
            table.decimal('billing_input_credits_per_1m', 12, 4).notNullable().defaultTo(0);
            table.decimal('billing_output_credits_per_1m', 12, 4).notNullable().defaultTo(0);
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
            table.unique(['provider', 'model_name'], { indexName: 'uq_platform_ai_provider_model_name' });
            table.index(['is_enabled', 'sort_order'], 'idx_platform_ai_models_enabled_sort');
        });
    }

    const hasTenantAi = await knex.schema.hasTable('tenant_ai_settings');
    if (!hasTenantAi) {
        await knex.schema.createTable('tenant_ai_settings', (table) => {
            table.string('tenant_id', 36).primary();
            table.string('ai_models_mode', 32).notNullable().defaultTo('custom');
            table.json('ai_platform_model_ids').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
            table.foreign('tenant_id').references('id').inTable('tenants').onDelete('CASCADE');
        });
    }
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('tenant_ai_settings');
    await knex.schema.dropTableIfExists('platform_ai_model_configs');
};
