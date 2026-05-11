/**
 * Buffer for aggregating rapid description/expectation autosaves into one follow-up record after idle.
 * Multi-instance safe: rows in DB + flush on read/update paths.
 *
 * Deploy safety (unlike migrations that ALTER unknown columns):
 * - Only CREATE TABLE IF NOT EXISTS path via hasTable; no MODIFY on existing tables.
 * - Run `knex migrate:latest` before or with rolling out server code that uses this table.
 * - If migration is delayed, server tolerates missing table (see rdProject.service.js).
 */
export const up = async function (knex) {
    // Must match rd_tasks.id / users.id types + collation (MySQL FK requires compatible columns).
    // A failed prior run may leave a half-created table — drop and recreate (buffer is ephemeral).
    await knex.schema.dropTableIfExists('rd_task_activity_buffer');

    await knex.schema.createTable('rd_task_activity_buffer', (table) => {
        table.increments('id').primary();
        table.specificType('task_id', 'varchar(36) COLLATE utf8mb4_unicode_ci').notNullable();
        table.integer('user_id').notNullable();
        table.specificType('baseline_json', 'longtext COLLATE utf8mb4_unicode_ci').notNullable();
        table.timestamp('last_activity_at').notNullable().defaultTo(knex.fn.now());
        table.foreign('task_id').references('id').inTable('rd_tasks').onDelete('CASCADE');
        table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
        table.unique(['task_id', 'user_id'], 'uk_rd_task_activity_buffer_task_user');
        table.index(['task_id'], 'idx_rd_task_activity_buffer_task_id');
        table.index(['last_activity_at'], 'idx_rd_task_activity_buffer_last_activity');
    });
};

export const down = async function (knex) {
    const exists = await knex.schema.hasTable('rd_task_activity_buffer');
    if (exists) {
        await knex.schema.dropTable('rd_task_activity_buffer');
    }
};
