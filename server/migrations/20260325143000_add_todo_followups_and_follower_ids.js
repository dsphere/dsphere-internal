/**
 * Add follower_ids to todos and ensure todo_followups matches canonical schema (user_id).
 * Why: support todo watchers and follow-up timeline notifications.
 *
 * Note: `20260325140000_create_todo_followups_table.js` may already create `todo_followups`
 * with `user_id`. This migration must not reference `created_by` as the final column name.
 */
export const up = async function (knex) {
    const hasFollowerIds = await knex.schema.hasColumn('todos', 'follower_ids');
    if (!hasFollowerIds) {
        await knex.schema.alterTable('todos', (table) => {
            table.json('follower_ids').nullable().after('assigned_to');
        });
    }

    const hasFollowupsTable = await knex.schema.hasTable('todo_followups');
    if (!hasFollowupsTable) {
        await knex.schema.createTable('todo_followups', (table) => {
            table.increments('id').primary();
            table.integer('todo_id').notNullable();
            table.integer('user_id').notNullable();
            table.text('content');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.foreign('todo_id').references('id').inTable('todos').onDelete('CASCADE');
            table.foreign('user_id').references('id').inTable('users').onDelete('CASCADE');
            table.index(['todo_id'], 'idx_todo_followups_todo_id');
            table.index(['user_id'], 'idx_todo_followups_user_id');
        });
    }

    let hasUserId = await knex.schema.hasColumn('todo_followups', 'user_id');
    const hasCreatedBy = await knex.schema.hasColumn('todo_followups', 'created_by');
    if (hasCreatedBy && hasUserId) {
        await knex.schema.alterTable('todo_followups', (table) => {
            table.dropColumn('created_by');
        });
    } else if (hasCreatedBy && !hasUserId) {
        await knex.raw(
            'ALTER TABLE `todo_followups` CHANGE COLUMN `created_by` `user_id` int NOT NULL'
        );
        hasUserId = true;
    }
    if (!hasUserId) {
        throw new Error('todo_followups must have user_id (align migrations with schema)');
    }

    try {
        await knex.raw('ALTER TABLE `todo_followups` MODIFY COLUMN `todo_id` int NOT NULL');
    } catch {
        /* ignore if already applied */
    }
    try {
        await knex.raw('ALTER TABLE `todo_followups` MODIFY COLUMN `user_id` int NOT NULL');
    } catch {
        /* ignore if already applied */
    }

    try {
        await knex.raw('ALTER TABLE `todo_followups` ADD INDEX `idx_todo_followups_todo_id` (`todo_id`)');
    } catch {
        /* ignore duplicate */
    }
    try {
        await knex.raw('ALTER TABLE `todo_followups` ADD INDEX `idx_todo_followups_user_id` (`user_id`)');
    } catch {
        /* ignore duplicate */
    }
    try {
        await knex.raw('ALTER TABLE `todo_followups` ADD INDEX `idx_todo_followups_created_at` (`created_at`)');
    } catch {
        /* ignore duplicate */
    }

    try {
        await knex.raw(
            'ALTER TABLE `todo_followups` ADD CONSTRAINT `todo_followups_ibfk_1` FOREIGN KEY (`todo_id`) REFERENCES `todos` (`id`) ON DELETE CASCADE'
        );
    } catch {
        /* ignore duplicate */
    }
    try {
        await knex.raw(
            'ALTER TABLE `todo_followups` ADD CONSTRAINT `todo_followups_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE'
        );
    } catch {
        /* ignore duplicate */
    }
};

export const down = async function (knex) {
    const hasFollowupsTable = await knex.schema.hasTable('todo_followups');
    if (hasFollowupsTable) {
        await knex.schema.dropTable('todo_followups');
    }

    const hasFollowerIds = await knex.schema.hasColumn('todos', 'follower_ids');
    if (hasFollowerIds) {
        await knex.schema.alterTable('todos', (table) => {
            table.dropColumn('follower_ids');
        });
    }
};
