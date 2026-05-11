/**
 * Migration: Add created_via to tickets for prod issue automation
 * - Identifies tickets created by automation (value 'automation') for status sync to error_reports
 */

export const up = async function (knex) {
  const hasColumn = await knex.schema.hasColumn('tickets', 'created_via');
  if (!hasColumn) {
    await knex.schema.alterTable('tickets', (table) => {
      table.string('created_via', 32).defaultTo(null);
    });
  }
};

export const down = async function (knex) {
  if (await knex.schema.hasColumn('tickets', 'created_via')) {
    await knex.schema.alterTable('tickets', (table) => {
      table.dropColumn('created_via');
    });
  }
};
