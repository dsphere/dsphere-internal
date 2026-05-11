/**
 * Adds qa_resource_menu_ref JSON column to rd_tasks so defects can store
 * the same cascade module reference that QA test cases use.
 */

export const up = async function (knex) {
  const hasCol = await knex.schema.hasColumn('rd_tasks', 'qa_resource_menu_ref');
  if (!hasCol) {
    await knex.schema.alterTable('rd_tasks', (table) => {
      table.json('qa_resource_menu_ref').nullable().defaultTo(null).after('qa_module_id');
    });
  }
};

export const down = async function (knex) {
  const hasCol = await knex.schema.hasColumn('rd_tasks', 'qa_resource_menu_ref');
  if (hasCol) {
    await knex.schema.alterTable('rd_tasks', (table) => {
      table.dropColumn('qa_resource_menu_ref');
    });
  }
};
