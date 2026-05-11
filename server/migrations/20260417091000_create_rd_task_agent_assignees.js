/**
 * Persist RD Task assignee when target is an AI agent.
 * Keeps member assignee (`rd_tasks.assigned_to`) untouched and stores agent assignee in a side table.
 *
 * task_id (and string peers) must use utf8mb4_unicode_ci to match rd_tasks.id — MySQL rejects FKs when
 * collations differ (see 20260409130000_create_rd_task_activity_buffer.js, init_v5.sql).
 */
export const up = async function up(knex) {
    const exists = await knex.schema.hasTable('rd_task_agent_assignees');
    if (exists) return;

    await knex.schema.createTable('rd_task_agent_assignees', (table) => {
        table.specificType('task_id', 'varchar(36) COLLATE utf8mb4_unicode_ci').notNullable().primary();
        table.specificType('agent_type', 'varchar(32) COLLATE utf8mb4_unicode_ci').notNullable();
        table.specificType('agent_name', 'varchar(255) COLLATE utf8mb4_unicode_ci').notNullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.index(['agent_type'], 'idx_rd_task_agent_assignees_agent_type');
        table.foreign('task_id', 'rd_task_agent_assignees_ibfk_1').references('id').inTable('rd_tasks').onDelete('CASCADE');
    });
};

export const down = async function down(knex) {
    await knex.schema.dropTableIfExists('rd_task_agent_assignees');
};
