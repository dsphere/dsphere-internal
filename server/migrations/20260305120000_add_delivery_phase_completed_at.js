/**
 * Migration: Add phase_completed_at to project_delivery_phase
 * Date: 2026-03-05 12:00:00
 * Description: When set, the delivery phase is finalized and all stages become read-only.
 */

export const up = async function (knex) {
  const hasColumn = await knex.schema.hasColumn('project_delivery_phase', 'phase_completed_at');
  if (hasColumn) return;
  await knex.schema.alterTable('project_delivery_phase', (table) => {
    table.dateTime('phase_completed_at').nullable();
  });
};

export const down = async function (knex) {
  const hasColumn = await knex.schema.hasColumn('project_delivery_phase', 'phase_completed_at');
  if (!hasColumn) return;
  await knex.schema.alterTable('project_delivery_phase', (table) => {
    table.dropColumn('phase_completed_at');
  });
};
