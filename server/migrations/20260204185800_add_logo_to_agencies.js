/**
 * Migration: Add logo to agencies table
 * Date: 2026-02-04 18:58:00
 * Description: Adds logo column to agencies table
 */

export const up = function (knex) {
    return knex.schema.alterTable('agencies', function (table) {
        table.specificType('logo', 'LONGTEXT').nullable().after('tags');
    });
};

export const down = function (knex) {
    return knex.schema.alterTable('agencies', function (table) {
        table.dropColumn('logo');
    });
};
