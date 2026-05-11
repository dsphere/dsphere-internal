/**
 * Migration: Drop user_roles table
 * Date: 2026-02-04 10:40:00
 * Description: Drops the legacy user_roles table. Role management is now handled
 *              via the users.role column (linking key to roles.name) and the roles table.
 */

export const up = async function (knex) {
    await knex.schema.dropTableIfExists('user_roles');
};

export const down = async function (knex) {
    await knex.schema.createTable('user_roles', (table) => {
        table.increments('id').primary();
        table.integer('user_id').unsigned().notNullable();
        table.string('role', 50).notNullable().collate('utf8mb4_unicode_ci');
        table.timestamp('created_at').defaultTo(knex.fn.now());

        table.unique(['user_id', 'role'], 'unique_user_role');

        table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
    });
};
