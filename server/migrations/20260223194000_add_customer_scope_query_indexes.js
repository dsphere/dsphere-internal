const hasIndex = async (knex, tableName, indexName) => {
  try {
    const result = await knex.raw('SHOW INDEX FROM ?? WHERE Key_name = ?', [tableName, indexName]);
    const rows = Array.isArray(result) ? result[0] : result;
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
};

const hasColumn = async (knex, tableName, columnName) => {
  try {
    return await knex.schema.hasColumn(tableName, columnName);
  } catch {
    return false;
  }
};

const addIndexIfPossible = async (knex, tableName, columnName, indexName) => {
  const tableExists = await knex.schema.hasTable(tableName);
  if (!tableExists) return;
  if (!(await hasColumn(knex, tableName, columnName))) return;
  if (await hasIndex(knex, tableName, indexName)) return;

  await knex.schema.alterTable(tableName, (table) => {
    table.index([columnName], indexName);
  });
};

const dropIndexIfExists = async (knex, tableName, columnName, indexName) => {
  const tableExists = await knex.schema.hasTable(tableName);
  if (!tableExists) return;
  if (!(await hasIndex(knex, tableName, indexName))) return;

  await knex.schema.alterTable(tableName, (table) => {
    table.dropIndex([columnName], indexName);
  });
};

export const up = async function (knex) {
  await addIndexIfPossible(knex, 'quotes', 'customer_id', 'idx_quotes_customer_id');
  await addIndexIfPossible(knex, 'quotes', 'status', 'idx_quotes_status');
  await addIndexIfPossible(knex, 'quotes', 'updated_at', 'idx_quotes_updated_at');

  await addIndexIfPossible(knex, 'orders', 'customer_id', 'idx_orders_customer_id');
  await addIndexIfPossible(knex, 'orders', 'status', 'idx_orders_status');
  await addIndexIfPossible(knex, 'orders', 'updated_at', 'idx_orders_updated_at');

  await addIndexIfPossible(knex, 'tickets', 'customer_id', 'idx_tickets_customer_id');
  await addIndexIfPossible(knex, 'tickets', 'status', 'idx_tickets_status');
  await addIndexIfPossible(knex, 'tickets', 'updated_at', 'idx_tickets_updated_at');
  await addIndexIfPossible(knex, 'tickets', 'assigned_to', 'idx_tickets_assigned_to');
  await addIndexIfPossible(knex, 'tickets', 'due_date', 'idx_tickets_due_date');
  await addIndexIfPossible(knex, 'tickets', 'resolution_due_at', 'idx_tickets_resolution_due_at');

  await addIndexIfPossible(knex, 'rd_tasks', 'assigned_to', 'idx_rd_tasks_assigned_to');
  await addIndexIfPossible(knex, 'rd_tasks', 'status', 'idx_rd_tasks_status');
  await addIndexIfPossible(knex, 'rd_tasks', 'updated_at', 'idx_rd_tasks_updated_at');
  await addIndexIfPossible(knex, 'rd_tasks', 'due_date', 'idx_rd_tasks_due_date');

  await addIndexIfPossible(knex, 'product_requirements', 'status', 'idx_product_requirements_status');
  await addIndexIfPossible(knex, 'product_requirements', 'updated_at', 'idx_product_requirements_updated_at');
};

export const down = async function (knex) {
  await dropIndexIfExists(knex, 'quotes', 'customer_id', 'idx_quotes_customer_id');
  await dropIndexIfExists(knex, 'quotes', 'status', 'idx_quotes_status');
  await dropIndexIfExists(knex, 'quotes', 'updated_at', 'idx_quotes_updated_at');

  await dropIndexIfExists(knex, 'orders', 'customer_id', 'idx_orders_customer_id');
  await dropIndexIfExists(knex, 'orders', 'status', 'idx_orders_status');
  await dropIndexIfExists(knex, 'orders', 'updated_at', 'idx_orders_updated_at');

  await dropIndexIfExists(knex, 'tickets', 'customer_id', 'idx_tickets_customer_id');
  await dropIndexIfExists(knex, 'tickets', 'status', 'idx_tickets_status');
  await dropIndexIfExists(knex, 'tickets', 'updated_at', 'idx_tickets_updated_at');
  await dropIndexIfExists(knex, 'tickets', 'assigned_to', 'idx_tickets_assigned_to');
  await dropIndexIfExists(knex, 'tickets', 'due_date', 'idx_tickets_due_date');
  await dropIndexIfExists(knex, 'tickets', 'resolution_due_at', 'idx_tickets_resolution_due_at');

  await dropIndexIfExists(knex, 'rd_tasks', 'assigned_to', 'idx_rd_tasks_assigned_to');
  await dropIndexIfExists(knex, 'rd_tasks', 'status', 'idx_rd_tasks_status');
  await dropIndexIfExists(knex, 'rd_tasks', 'updated_at', 'idx_rd_tasks_updated_at');
  await dropIndexIfExists(knex, 'rd_tasks', 'due_date', 'idx_rd_tasks_due_date');

  await dropIndexIfExists(knex, 'product_requirements', 'status', 'idx_product_requirements_status');
  await dropIndexIfExists(knex, 'product_requirements', 'updated_at', 'idx_product_requirements_updated_at');
};
