/**
 * Migration: Add release_team JSON column to release_history
 * Stores team members by role: { pm_ids, frontend_ids, backend_ids, qa_ids, ops_ids }
 */

export const up = async function (knex) {
    const has = await knex.schema.hasColumn('release_history', 'release_team');
    if (!has) {
        await knex.schema.alterTable('release_history', (table) => {
            table.json('release_team').nullable().after('manager_name');
        });
    }
};

export const down = async function (knex) {
    const has = await knex.schema.hasColumn('release_history', 'release_team');
    if (has) {
        await knex.schema.alterTable('release_history', (table) => {
            table.dropColumn('release_team');
        });
    }
};
