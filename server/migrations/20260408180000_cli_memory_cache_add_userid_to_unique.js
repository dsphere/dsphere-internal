/**
 * Migration: include user_id in the cli_memory_cache unique constraint.
 *
 * The original unique key (workspace_id, cache_type, cache_key) prevented per-user
 * copies of the same cache entry. Adding user_id allows sharing to create real
 * per-user rows via INSERT … ON DUPLICATE KEY UPDATE.
 */

export const up = async function (knex) {
    await knex.schema.alterTable('cli_memory_cache', (t) => {
        t.dropUnique(
            ['workspace_id', 'cache_type', 'cache_key'],
            'uq_cli_memory_cache_entry'
        );
        t.unique(
            ['user_id', 'workspace_id', 'cache_type', 'cache_key'],
            { indexName: 'uq_cli_memory_cache_user_entry' }
        );
    });
};

export const down = async function (knex) {
    await knex.schema.alterTable('cli_memory_cache', (t) => {
        t.dropUnique(
            ['user_id', 'workspace_id', 'cache_type', 'cache_key'],
            'uq_cli_memory_cache_user_entry'
        );
        t.unique(
            ['workspace_id', 'cache_type', 'cache_key'],
            { indexName: 'uq_cli_memory_cache_entry' }
        );
    });
};
