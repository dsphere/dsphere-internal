// Add iteration_id and status columns to release_history table
// to support auto-creating release records from iterations and tracking release status.

export const up = async function (knex) {
    const hasCols = await knex.schema.hasColumn('release_history', 'iteration_id');
    if (hasCols) return;
    return knex.schema.alterTable('release_history', (table) => {
        table.string('iteration_id', 36).nullable().after('release_team');
        table.string('status', 50).nullable().defaultTo('planned').after('iteration_id');
        table.index(['iteration_id'], 'idx_release_history_iteration_id');
        table.index(['status'], 'idx_release_history_status');
    });
};

export const down = function (knex) {
    return knex.schema.alterTable('release_history', (table) => {
        table.dropIndex([], 'idx_release_history_status');
        table.dropIndex([], 'idx_release_history_iteration_id');
        table.dropColumn('status');
        table.dropColumn('iteration_id');
    });
};
