/**
 * Migration: Add acceptance_records table for POC and delivery milestone sign-offs
 *
 * Stores customer acceptance sign-offs for POC and delivery milestones,
 * including acceptance type, title, content, signatory info, and status.
 */
export const up = async function up(knex) {
    const acceptanceExists = await knex.schema.hasTable('acceptance_records');
    if (acceptanceExists) return;

    // Ensure projects table exists (it may be managed by Prisma)
    const projectsExists = await knex.schema.hasTable('projects');
    if (!projectsExists) {
        // Create minimal projects table for FK reference
        await knex.schema.createTable('projects', (table) => {
            table.increments('id').primary();
            table.string('tenant_id', 36);
            table.integer('customer_id').unsigned();
            table.string('name', 255);
            table.datetime('created_at', { precision: 0 }).defaultTo(knex.fn.now());
        });
    }

    await knex.schema.createTable('acceptance_records', (table) => {
        table.increments('id').primary();
        table.string('tenant_id', 36).notNullable();
        table.integer('project_id').unsigned().notNullable();
        table.string('acceptance_type', 100).notNullable(); // 'poc_final', 'delivery_final', 'milestone'
        table.string('title', 512).notNullable();
        table.text('content', 'longtext'); // Rich text or JSON of accepted items
        table.string('signed_by', 255); // Customer signatory name
        table.datetime('signed_at', { precision: 0 });
        table.string('status', 50).notNullable().defaultTo('pending'); // pending/confirmed/rejected
        table.string('created_by', 255).notNullable();
        table.datetime('created_at', { precision: 0 }).defaultTo(knex.fn.now());
        table.datetime('updated_at', { precision: 0 }).defaultTo(knex.fn.now());

        table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');

        table.index(['project_id'], 'idx_acceptance_records_project_id');
        table.index(['tenant_id'], 'idx_acceptance_records_tenant_id');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('acceptance_records');
};
