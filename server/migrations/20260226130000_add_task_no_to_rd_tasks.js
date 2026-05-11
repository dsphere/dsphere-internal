const hasIndex = async (knex, tableName, indexName) => {
  const [rows] = await knex.raw(`SHOW INDEX FROM \`${tableName}\` WHERE Key_name = ?`, [indexName]);
  return Array.isArray(rows) && rows.length > 0;
};

export const up = async (knex) => {
  const hasTaskNo = await knex.schema.hasColumn('rd_tasks', 'task_no');
  if (!hasTaskNo) {
    await knex.schema.table('rd_tasks', (table) => {
      table.integer('task_no').unsigned().nullable().after('id');
    });
  }

  // Backfill existing rows deterministically from 1000.
  await knex.raw('SET @next_task_no := 999');
  await knex.raw(`
    UPDATE rd_tasks
    SET task_no = (@next_task_no := @next_task_no + 1)
    WHERE task_no IS NULL
    ORDER BY created_at ASC, id ASC
  `);

  const taskNoIndexExists = await hasIndex(knex, 'rd_tasks', 'uk_rd_tasks_task_no');
  if (!taskNoIndexExists) {
    await knex.schema.table('rd_tasks', (table) => {
      table.unique(['task_no'], 'uk_rd_tasks_task_no');
    });
  }
};

export const down = async (knex) => {
  const hasTaskNo = await knex.schema.hasColumn('rd_tasks', 'task_no');
  if (!hasTaskNo) return;

  const taskNoIndexExists = await hasIndex(knex, 'rd_tasks', 'uk_rd_tasks_task_no');
  await knex.schema.table('rd_tasks', (table) => {
    if (taskNoIndexExists) {
      table.dropUnique(['task_no'], 'uk_rd_tasks_task_no');
    }
    table.dropColumn('task_no');
  });
};
