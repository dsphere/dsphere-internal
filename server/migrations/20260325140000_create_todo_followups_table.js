/**
 * Sales project todos: follow-up records (parity with rd_task_followups).
 */
export const up = async function (knex) {
  const exists = await knex.schema.hasTable('todo_followups');
  if (exists) return;

  await knex.schema.createTable('todo_followups', (table) => {
    table.increments('id').primary();
    // Match `todos.id` / `users.id` (signed INT); unsigned would reject FK on MySQL 8.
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
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('todo_followups');
};
