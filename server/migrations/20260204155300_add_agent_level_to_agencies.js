/**
 * Migration: Add agent_level to agencies table
 * Date: 2026-02-04 15:53:00
 * Description: Adds agent_level column to agencies table to support agency tier classification (Diamond, Gold, Silver, Personal)
 */

export const up = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('agencies', 'agent_level');
    if (!hasColumn) {
        return knex.schema.alterTable('agencies', function (table) {
            table.enum('agent_level', ['Diamond', 'Gold', 'Silver', 'Personal'])
                .defaultTo('Personal')
                .after('partnership_status');
        });
    }
};

export const down = function (knex) {
    return knex.schema.alterTable('agencies', function (table) {
        table.dropColumn('agent_level');
    });
};
