/**
 * Migration: index cli_memory_items for Technical Center Automation Tasks list
 * Date: 2026-03-24 18:30:00
 * Description: Composite index for filtering by user, category, session (grouped runs).
 */

const hasIndex = async (knex, tableName, indexName) => {
    const [rows] = await knex.raw(`SHOW INDEX FROM \`${tableName}\` WHERE Key_name = ?`, [indexName]);
    return Array.isArray(rows) && rows.length > 0;
};

export const up = async function (knex) {
    const tableName = 'cli_memory_items';
    const indexName = 'idx_cli_memory_user_category_session_time';
    if (await hasIndex(knex, tableName, indexName)) return;
    await knex.raw(
        'ALTER TABLE `cli_memory_items` ADD INDEX `idx_cli_memory_user_category_session_time` (`user_id`, `category`, `session_id`, `created_at`)'
    );
};

export const down = async function (knex) {
    const tableName = 'cli_memory_items';
    const indexName = 'idx_cli_memory_user_category_session_time';
    if (!(await hasIndex(knex, tableName, indexName))) return;
    await knex.raw('ALTER TABLE `cli_memory_items` DROP INDEX `idx_cli_memory_user_category_session_time`');
};
