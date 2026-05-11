/**
 * Migration: Add in_progress_at to product_iterations
 * Records the first time an iteration enters InProgress status.
 * Used by PRD 057 to calculate "Day N" for scheduled progress pushes.
 */

export const up = async function (knex) {
    if (await knex.schema.hasColumn('product_iterations', 'in_progress_at')) return;

    await knex.schema.alterTable('product_iterations', function (table) {
        table.datetime('in_progress_at').nullable().after('bugfix_only');
    });
};

export const down = async function (knex) {
    if (!(await knex.schema.hasColumn('product_iterations', 'in_progress_at'))) return;

    await knex.schema.alterTable('product_iterations', function (table) {
        table.dropColumn('in_progress_at');
    });
};
