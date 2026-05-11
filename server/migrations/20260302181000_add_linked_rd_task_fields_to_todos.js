/**
 * Migration: add linked RD task fields to todos
 * Why: support sales task -> RD task conversion and persistent link rendering.
 */
export const up = async function (knex) {
    const hasLinkedRDTaskId = await knex.schema.hasColumn('todos', 'linked_rd_task_id');
    const hasLinkedRDTaskTitle = await knex.schema.hasColumn('todos', 'linked_rd_task_title');
    const hasLinkedRDProjectId = await knex.schema.hasColumn('todos', 'linked_rd_project_id');
    const hasLinkedRDProjectName = await knex.schema.hasColumn('todos', 'linked_rd_project_name');

    await knex.schema.alterTable('todos', function (table) {
        if (!hasLinkedRDTaskId) table.string('linked_rd_task_id', 36).nullable().after('customer_ids');
        if (!hasLinkedRDTaskTitle) table.string('linked_rd_task_title', 255).nullable().after('linked_rd_task_id');
        if (!hasLinkedRDProjectId) table.string('linked_rd_project_id', 36).nullable().after('linked_rd_task_title');
        if (!hasLinkedRDProjectName) table.string('linked_rd_project_name', 255).nullable().after('linked_rd_project_id');
    });

    try {
        await knex.raw('ALTER TABLE `todos` ADD INDEX `idx_todos_linked_rd_task_id` (`linked_rd_task_id`)');
    } catch {}

    try {
        await knex.raw('ALTER TABLE `todos` ADD INDEX `idx_todos_linked_rd_project_id` (`linked_rd_project_id`)');
    } catch {}
};

export const down = async function (knex) {
    try {
        await knex.raw('ALTER TABLE `todos` DROP INDEX `idx_todos_linked_rd_task_id`');
    } catch {}

    try {
        await knex.raw('ALTER TABLE `todos` DROP INDEX `idx_todos_linked_rd_project_id`');
    } catch {}

    const hasLinkedRDTaskId = await knex.schema.hasColumn('todos', 'linked_rd_task_id');
    const hasLinkedRDTaskTitle = await knex.schema.hasColumn('todos', 'linked_rd_task_title');
    const hasLinkedRDProjectId = await knex.schema.hasColumn('todos', 'linked_rd_project_id');
    const hasLinkedRDProjectName = await knex.schema.hasColumn('todos', 'linked_rd_project_name');

    await knex.schema.alterTable('todos', function (table) {
        if (hasLinkedRDProjectName) table.dropColumn('linked_rd_project_name');
        if (hasLinkedRDProjectId) table.dropColumn('linked_rd_project_id');
        if (hasLinkedRDTaskTitle) table.dropColumn('linked_rd_task_title');
        if (hasLinkedRDTaskId) table.dropColumn('linked_rd_task_id');
    });
};
