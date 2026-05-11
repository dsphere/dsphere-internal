/**
 * Repair legacy todo_followups schema drift:
 * - legacy column `created_by` -> canonical `user_id`
 * - enforce canonical indexes/FKs for Prisma model `todo_followups`
 */
export const up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('todo_followups');
  if (!hasTable) {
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
    return;
  }

  const hasUserId = await knex.schema.hasColumn('todo_followups', 'user_id');
  const hasCreatedBy = await knex.schema.hasColumn('todo_followups', 'created_by');

  if (!hasUserId && hasCreatedBy) {
    const [legacyUserFks] = await knex.raw(`
      SELECT CONSTRAINT_NAME
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'todo_followups'
        AND COLUMN_NAME = 'created_by'
        AND REFERENCED_TABLE_NAME = 'users'
    `);
    for (const row of legacyUserFks || []) {
      await knex.raw(`ALTER TABLE \`todo_followups\` DROP FOREIGN KEY \`${row.CONSTRAINT_NAME}\``);
    }
    try {
      await knex.raw('ALTER TABLE `todo_followups` DROP INDEX `idx_todo_followups_created_by`');
    } catch {}
    await knex.raw('ALTER TABLE `todo_followups` CHANGE COLUMN `created_by` `user_id` int NULL');
  }

  if (!hasUserId && !hasCreatedBy) {
    throw new Error('todo_followups missing both user_id and created_by; manual repair required');
  }

  // Normalize canonical types.
  await knex.raw('ALTER TABLE `todo_followups` MODIFY COLUMN `todo_id` int NOT NULL');
  await knex.raw('DELETE FROM `todo_followups` WHERE `user_id` IS NULL');
  await knex.raw('ALTER TABLE `todo_followups` MODIFY COLUMN `user_id` int NOT NULL');

  // Add missing indexes (idempotent via try/catch).
  try {
    await knex.raw('ALTER TABLE `todo_followups` ADD INDEX `idx_todo_followups_todo_id` (`todo_id`)');
  } catch {}
  try {
    await knex.raw('ALTER TABLE `todo_followups` ADD INDEX `idx_todo_followups_user_id` (`user_id`)');
  } catch {}
  try {
    await knex.raw('ALTER TABLE `todo_followups` ADD INDEX `idx_todo_followups_created_at` (`created_at`)');
  } catch {}

  // Add missing canonical foreign keys when absent.
  const [todoFkRows] = await knex.raw(`
    SELECT CONSTRAINT_NAME
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'todo_followups'
      AND COLUMN_NAME = 'todo_id'
      AND REFERENCED_TABLE_NAME = 'todos'
  `);
  if (!Array.isArray(todoFkRows) || todoFkRows.length === 0) {
    await knex.raw(
      'ALTER TABLE `todo_followups` ADD CONSTRAINT `todo_followups_ibfk_1` FOREIGN KEY (`todo_id`) REFERENCES `todos` (`id`) ON DELETE CASCADE'
    );
  }

  const [userFkRows] = await knex.raw(`
    SELECT CONSTRAINT_NAME
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'todo_followups'
      AND COLUMN_NAME = 'user_id'
      AND REFERENCED_TABLE_NAME = 'users'
  `);
  if (!Array.isArray(userFkRows) || userFkRows.length === 0) {
    await knex.raw(
      'ALTER TABLE `todo_followups` ADD CONSTRAINT `todo_followups_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE'
    );
  }
};

export const down = async function down(knex) {
  const hasTable = await knex.schema.hasTable('todo_followups');
  if (!hasTable) return;

  const hasUserId = await knex.schema.hasColumn('todo_followups', 'user_id');
  const hasCreatedBy = await knex.schema.hasColumn('todo_followups', 'created_by');
  if (hasUserId && !hasCreatedBy) {
    await knex.raw('ALTER TABLE `todo_followups` CHANGE COLUMN `user_id` `created_by` int NOT NULL');
  }
};
