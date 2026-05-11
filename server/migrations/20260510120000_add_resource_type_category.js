/**
 * Add category field to resource_types for tab-based filtering.
 * Category maps to MODULE_KEYS: service-topology, server-resources, server-os, desktop-os, deployment-method
 */

export const up = async function (knex) {
  if (!(await knex.schema.hasTable('resource_types'))) return;

  const hasColumn = await knex.schema.hasColumn('resource_types', 'category');
  if (!hasColumn) {
    await knex.schema.alterTable('resource_types', (table) => {
      table.string('category', 50).nullable().comment('Maps to module tab: service-topology, server-resources, server-os, desktop-os, deployment-method');
    });
  }

  // Set default categories for system resource types based on naming patterns
  await knex('resource_types').whereNull('category').update({ category: 'server-resources' });
};

export const down = async function (knex) {
  if (!(await knex.schema.hasTable('resource_types'))) return;
  const hasColumn = await knex.schema.hasColumn('resource_types', 'category');
  if (hasColumn) {
    await knex.schema.alterTable('resource_types', (table) => {
      table.dropColumn('category');
    });
  }
};
