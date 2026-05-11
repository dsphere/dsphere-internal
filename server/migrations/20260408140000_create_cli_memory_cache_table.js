/**
 * Migration: create cli_memory_cache table for bidirectional CLI cache sync.
 * Stores navigator route cache, extractor script cache, code agent memory, skill hints.
 */

export const up = async function (knex) {
    const exists = await knex.schema.hasTable('cli_memory_cache');
    if (exists) return;

    await knex.schema.createTable('cli_memory_cache', (t) => {
        t.bigIncrements('id').unsigned();
        t.integer('user_id').nullable();
        t.string('workspace_id', 128).notNullable();
        t.string('cache_type', 64).notNullable();
        t.string('cache_key', 512).notNullable();
        t.json('payload_json').notNullable();
        t.integer('success_count').notNullable().defaultTo(0);
        t.integer('fail_count').notNullable().defaultTo(0);
        t.string('source_url', 1024).nullable();
        t.string('target_label', 512).nullable();
        t.bigInteger('version').unsigned().notNullable().defaultTo(0);
        t.timestamp('created_at').defaultTo(knex.fn.now());
        t.timestamp('updated_at').defaultTo(knex.fn.now());

        t.unique(['workspace_id', 'cache_type', 'cache_key'], { indexName: 'uq_cli_memory_cache_entry' });
        t.index(['user_id', 'cache_type', 'updated_at'], 'idx_cli_memory_cache_user_type');
        t.index(['version'], 'idx_cli_memory_cache_version');

        t.foreign('user_id')
            .references('id')
            .inTable('users')
            .onDelete('SET NULL')
            .onUpdate('NO ACTION')
            .withKeyName('fk_cli_memory_cache_user');
    });
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('cli_memory_cache');
};
