/**
 * Migration: Create work_calendar_exceptions table
 * Stores statutory holidays and makeup workdays for Feishu automation
 * push scheduling (PRD 055/056/057 shared workday logic).
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('work_calendar_exceptions');
    if (hasTable) return;

    await knex.schema.createTable('work_calendar_exceptions', function (table) {
        table.date('calendar_date').primary();
        table.boolean('is_workday').notNullable().defaultTo(false);
        table.string('label', 100).nullable();
        table.timestamp('updated_at').defaultTo(knex.fn.now());
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('work_calendar_exceptions');
};
