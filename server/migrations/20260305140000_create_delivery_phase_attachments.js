/**
 * Migration: Create project_delivery_phase_attachments table
 * Date: 2026-03-05 14:00:00
 * Description: Attachments per stage for customer feedback (screenshots, contract scans, etc.)
 */

export const up = async function (knex) {
  if (await knex.schema.hasTable('project_delivery_phase_attachments')) return;

  await knex.schema.createTable('project_delivery_phase_attachments', function (table) {
    table.increments('id').primary();
    table.integer('project_id').notNullable();
    table.string('stage', 20).notNullable();
    table.string('name', 255).notNullable();
    table.string('file_path', 500).notNullable();
    table.string('file_type', 50).nullable();
    table.bigInteger('file_size').nullable();
    table.text('note', 'longtext').nullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');
    table.index(['project_id', 'stage'], 'idx_delivery_phase_attachments_project_stage');
  });
};

export const down = async function (knex) {
  await knex.schema.dropTableIfExists('project_delivery_phase_attachments');
};
