/**
 * Migration: Add deployment_checklist_templates table
 *
 * Stores templates for formal deployment checklists, keyed by environment (PRE/PROD),
 * user range (small/medium/large), and middleware (MySQL/MySQL+Redis/full).
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('deployment_checklist_templates');
    if (exists) return;

    await knex.schema.createTable('deployment_checklist_templates', (table) => {
        table.increments('id').primary();
        table.string('tenant_id', 36).notNullable();
        table.string('name', 255).notNullable();
        table.string('environment', 20).notNullable(); // 'PRE' or 'PROD'
        table.string('user_range', 20).notNullable(); // 'small' (<=100), 'medium' (100-500), 'large' (>500)
        table.string('middleware', 100).notNullable(); // 'MySQL', 'MySQL+Redis', 'full'
        table.json('content_json'); // Full template content as JSON
        table.string('created_by', 255).notNullable();
        table.datetime('created_at', { precision: 0 }).defaultTo(knex.fn.now());
        table.datetime('updated_at', { precision: 0 }).defaultTo(knex.fn.now());

        table.index(['tenant_id', 'environment', 'user_range'], 'idx_dc_templates_tenant_env_range');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('deployment_checklist_templates');
};