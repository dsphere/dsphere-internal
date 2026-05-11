/**
 * Rename projects table to sales_project.
 */
export const up = async function up(knex) {
  const hasProjects = await knex.schema.hasTable('projects');
  const hasSalesProject = await knex.schema.hasTable('sales_project');
  if (hasProjects && !hasSalesProject) {
    await knex.schema.renameTable('projects', 'sales_project');
  }
};

export const down = async function down(knex) {
  const hasSalesProject = await knex.schema.hasTable('sales_project');
  const hasProjects = await knex.schema.hasTable('projects');
  if (hasSalesProject && !hasProjects) {
    await knex.schema.renameTable('sales_project', 'projects');
  }
};
