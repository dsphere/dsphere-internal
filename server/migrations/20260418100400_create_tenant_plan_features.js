/**
 * Create tenant_plan_features table — defines which features are included
 * in each subscription plan, with JSON value for boolean flags or numeric limits.
 *
 * Feature keys: ai_chat, dsphere_cli, qa_module, vibe_coding_agent,
 *   skill_marketplace, api_access, feishu_integration, custom_domain,
 *   sso, audit_log_export, max_members, max_storage_gb
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('tenant_plan_features');
    if (exists) return;

    await knex.schema.createTable('tenant_plan_features', (table) => {
        table.increments('id').primary();
        table.integer('plan_id').unsigned().notNullable();
        table.string('feature_key', 100).notNullable();
        table.json('value').notNullable().comment('Boolean true/false or numeric limit');
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.unique(['plan_id', 'feature_key'], 'uq_tenant_plan_features_plan_key');

        table
            .foreign('plan_id', 'fk_tenant_plan_features_plan_id')
            .references('id')
            .inTable('tenant_plans')
            .onDelete('CASCADE');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('tenant_plan_features');
};
