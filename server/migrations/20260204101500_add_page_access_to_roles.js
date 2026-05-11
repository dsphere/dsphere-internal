/**
 * Migration: Add page_access column to roles table
 * Date: 2026-02-04 10:15:00
 * Description: Adds a JSON column 'page_access' to the roles table to store
 *              default page access rights for each role.
 */

export const up = async function (knex) {
    const hasPageAccess = await knex.schema.hasColumn('roles', 'page_access');
    if (!hasPageAccess) {
        await knex.schema.table('roles', function (table) {
            table.json('page_access').nullable();
        });
    }
};

export const down = async function (knex) {
    await knex.schema.table('roles', function (table) {
        table.dropColumn('page_access');
    });
};
