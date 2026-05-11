/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
  const hasTable = await knex.schema.hasTable('calendar_workdays');
  if (!hasTable) {
    await knex.schema.createTable('calendar_workdays', function(table) {
      table.string('id', 36).primary();
      table.string('region', 10).notNullable();
      table.date('date').notNullable();
      table.enum('type', ['WORKDAY', 'WEEKEND', 'HOLIDAY']).notNullable();
      table.string('name', 255).nullable();
      table.integer('created_by').nullable();
      table.datetime('created_at').nullable();
      table.datetime('updated_at').nullable();
      
      table.unique(['region', 'date'], 'uq_calendar_workdays_region_date');
      table.index(['region', 'date'], 'idx_calendar_workdays_region_date');
      table.index(['type'], 'idx_calendar_workdays_type');
    });
  }
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export function down(knex) {
  return knex.schema.dropTable('calendar_workdays');
}
