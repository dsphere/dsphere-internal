/**
 * Migration: Add preferences JSON column to users table.
 * Used by /auth/me and profile update endpoints to store user UI preferences.
 */

export const up = async function (knex) {
    const has = await knex.schema.hasColumn('users', 'preferences');
    if (!has) {
        await knex.schema.alterTable('users', (table) => {
            table.json('preferences').nullable().after('preferred_language');
        });
    }
};

export const down = async function (knex) {
    const has = await knex.schema.hasColumn('users', 'preferences');
    if (has) {
        await knex.schema.alterTable('users', (table) => {
            table.dropColumn('preferences');
        });
    }
};
