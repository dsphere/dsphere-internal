/**
 * Adds `sales_phase` and `delivery_status` columns to `projects`, then
 * migrates existing `status` data into the two new fields.
 *
 * Mapping (old → new):
 *   Planning    → sales_phase='Initiating',  delivery_status='Not Started'
 *   In Progress → sales_phase='Contracted',  delivery_status='Delivering'
 *   Completed   → sales_phase='Contracted',  delivery_status='Completed'
 *   On Hold     → sales_phase='Contracted',  delivery_status='On Hold'
 */

export const up = async function (knex) {
  await knex.schema.alterTable('projects', (table) => {
    table
      .enum('sales_phase', ['Initiating', 'Initiated', 'Quoting', 'Contracted', 'Cancelled'])
      .defaultTo('Initiating')
      .after('status');
    table
      .enum('delivery_status', ['Not Started', 'Delivering', 'Completed', 'On Hold'])
      .defaultTo('Not Started')
      .after('sales_phase');
  });

  await knex.raw(`
    UPDATE projects SET
      sales_phase = CASE status
        WHEN 'Planning'     THEN 'Initiating'
        WHEN 'In Progress'  THEN 'Contracted'
        WHEN 'Completed'    THEN 'Contracted'
        WHEN 'On Hold'      THEN 'Contracted'
        ELSE 'Initiating'
      END,
      delivery_status = CASE status
        WHEN 'Planning'     THEN 'Not Started'
        WHEN 'In Progress'  THEN 'Delivering'
        WHEN 'Completed'    THEN 'Completed'
        WHEN 'On Hold'      THEN 'On Hold'
        ELSE 'Not Started'
      END
  `);
};

export const down = async function (knex) {
  await knex.schema.alterTable('projects', (table) => {
    table.dropColumn('sales_phase');
    table.dropColumn('delivery_status');
  });
};
