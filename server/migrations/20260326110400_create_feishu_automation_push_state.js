/**
 * Migration: Create feishu_automation_push_state table
 * Tracks push watermark and dedup for Feishu automation (PRD 055/056/057).
 * Each (entity_type, entity_id, push_kind) has at most one active state row.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('feishu_automation_push_state');
    if (hasTable) return;

    await knex.schema.createTable('feishu_automation_push_state', function (table) {
        table.increments('id').primary();
        table.string('entity_type', 30).notNullable();
        table.string('entity_id', 36).notNullable();
        table.string('push_kind', 50).notNullable();
        table.datetime('last_pushed_at').nullable();
        table.string('last_push_slot_key', 100).nullable();
        table.json('metadata').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.unique(['entity_type', 'entity_id', 'push_kind'], 'uk_push_state_entity_kind');
        table.index(['entity_type', 'entity_id'], 'idx_push_state_entity');
        table.index(['push_kind'], 'idx_push_state_kind');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('feishu_automation_push_state');
};
