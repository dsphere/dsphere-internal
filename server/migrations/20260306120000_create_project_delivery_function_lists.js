/**
 * Create project_delivery_function_lists table for sales project "交付功能清单":
 * - project_id (sales project), delivery_mode_id, name, function_item_ids (JSON), created_at, updated_at
 * FK column types are taken from information_schema so they match projects.id and quotation_delivery_modes.id
 * (signed vs unsigned must match in MySQL).
 */

export const up = async function (knex) {
  if (await knex.schema.hasTable('project_delivery_function_lists')) return;

  const [projectIdRows] = await knex.raw(`
    SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects' AND COLUMN_NAME = 'id'
  `);
  const projectIdType = Array.isArray(projectIdRows) && projectIdRows.length
    ? projectIdRows[0].COLUMN_TYPE
    : 'int';
  const projectIdUnsigned = String(projectIdType).toLowerCase().includes('unsigned');

  const [deliveryModeIdRows] = await knex.raw(`
    SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'quotation_delivery_modes' AND COLUMN_NAME = 'id'
  `);
  const deliveryModeIdType = Array.isArray(deliveryModeIdRows) && deliveryModeIdRows.length
    ? deliveryModeIdRows[0].COLUMN_TYPE
    : 'int';
  const deliveryModeIdUnsigned = String(deliveryModeIdType).toLowerCase().includes('unsigned');

  await knex.schema.createTable('project_delivery_function_lists', (table) => {
    table.increments('id').primary();
    const projectIdCol = table.integer('project_id').notNullable().comment('Sales project (projects.id)');
    if (projectIdUnsigned) projectIdCol.unsigned();
    const deliveryModeIdCol = table.integer('delivery_mode_id').notNullable().comment('quotation_delivery_modes.id');
    if (deliveryModeIdUnsigned) deliveryModeIdCol.unsigned();
    table.string('name', 255).nullable().comment('Optional label for this list');
    table.json('function_item_ids').nullable().comment('Selected quotation_function_items ids');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');
    table.index('project_id');
    table.index('delivery_mode_id');
  });
};

export const down = function (knex) {
  return knex.schema.dropTableIfExists('project_delivery_function_lists');
};
