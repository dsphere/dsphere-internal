// Add parent_id to rd_tasks for unlimited subtask hierarchy
export const up = async function (knex) {
  const [cols] = await knex.raw(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rd_tasks' AND COLUMN_NAME = 'parent_id'`
  );
  if (cols.length === 0) {
    await knex.schema.alterTable('rd_tasks', (table) => {
      table.string('parent_id', 36).nullable().after('blocker_reason');
    });
  }

  const [idxs] = await knex.raw(
    `SELECT INDEX_NAME FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rd_tasks' AND INDEX_NAME = 'idx_rd_tasks_parent_id'`
  );
  if (idxs.length === 0) {
    await knex.raw(`ALTER TABLE rd_tasks ADD INDEX idx_rd_tasks_parent_id (parent_id)`);
  }

  const [fks] = await knex.raw(
    `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rd_tasks' AND CONSTRAINT_NAME = 'rd_tasks_ibfk_5'`
  );
  if (fks.length === 0) {
    await knex.raw(
      `ALTER TABLE rd_tasks ADD CONSTRAINT rd_tasks_ibfk_5
       FOREIGN KEY (parent_id) REFERENCES rd_tasks(id) ON DELETE SET NULL ON UPDATE NO ACTION`
    );
  }
};

export const down = function (knex) {
  return knex.schema.alterTable('rd_tasks', (table) => {
    table.dropForeign('parent_id', 'rd_tasks_ibfk_5');
    table.dropIndex('parent_id', 'idx_rd_tasks_parent_id');
    table.dropColumn('parent_id');
  });
};
