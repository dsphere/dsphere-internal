/**
 * Migration: Drop page_access from users table
 * Date: 2026-02-04 11:00:00
 * Description: Removes the page_access column from users table as we now rely on roles.permissions.
 */

export const up = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('users', 'page_access');
    if (hasColumn) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('page_access');
        });
    }
};

export const down = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('users', 'page_access');
    if (!hasColumn) {
        await knex.schema.alterTable('users', (table) => {
            table.json('page_access').nullable();
        });
    }
};
