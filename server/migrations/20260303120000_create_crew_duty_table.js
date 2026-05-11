/**
 * Migration: Create crew_duty table
 * Date: 2026-03-03
 * Description:
 * - Stores daily duty/day-off roster for ticket support team.
 * - UNIQUE(date, member_id) ensures one entry per person per day.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('crew_duty');
    if (!hasTable) {
        await knex.schema.createTable('crew_duty', (table) => {
            table.increments('id').primary();
            table.date('date').notNullable();
            table.integer('member_id').notNullable();
            table.enum('type', ['duty', 'day_off']).notNullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));

            table.unique(['date', 'member_id'], { indexName: 'uq_crew_duty_date_member' });
            table.index(['date'], 'idx_crew_duty_date');

            table.foreign('member_id').references('id').inTable('users').onDelete('CASCADE');
        });
    }
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('crew_duty');
};
