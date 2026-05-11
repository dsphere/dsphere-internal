/**
 * Align MySQL `rd_tasks` with Prisma: workflow progress label from automation workflow-callback.
 */
export const up = function (knex) {
  return knex.schema.alterTable('rd_tasks', (table) => {
    table.string('ai_workflow_progress', 512).nullable().defaultTo(null);
  });
};

export const down = function (knex) {
  return knex.schema.alterTable('rd_tasks', (table) => {
    table.dropColumn('ai_workflow_progress');
  });
};
