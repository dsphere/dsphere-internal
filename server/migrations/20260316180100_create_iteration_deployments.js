/**
 * Migration: Create iteration_deployments table
 * Date: 2026-03-16 18:01:00
 * Description: Tracks external deployment jobs triggered from iterations.
 *   Stores environment, application, external job ID, monitor URL, and status.
 */

export const up = async function (knex) {
    await knex.schema.createTable('iteration_deployments', (table) => {
        table.string('id', 36).primary();
        table.string('iteration_id', 36).notNullable();
        table.string('environment', 100).notNullable();
        table.string('application', 100).notNullable();
        table.string('external_job_id', 255).nullable();
        table.text('monitor_url').nullable();
        table.string('status', 50).notNullable().defaultTo('pending')
            .comment('pending | deploying | success | failed');
        table.integer('triggered_by').nullable();
        table.string('triggered_by_name', 255).nullable();
        table.timestamp('triggered_at').defaultTo(knex.fn.now());
        table.timestamp('completed_at').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.index('iteration_id', 'idx_iter_deploy_iteration_id');
    });
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('iteration_deployments');
};
