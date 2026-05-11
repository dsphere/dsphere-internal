/**
 * Migration: Create roadmap_attachments table
 * Date: 2026-02-08
 */

export const up = function (knex) {
    return knex.schema.createTable('roadmap_attachments', function (table) {
        table.string('id', 36).primary();
        table.string('roadmap_id', 36).notNullable().references('id').inTable('product_roadmaps').onDelete('CASCADE');
        table.string('file_name', 255).notNullable();
        table.string('file_path', 500).notNullable();
        table.integer('file_size');
        table.string('file_type', 20);
        table.string('uploaded_by', 36);
        table.string('uploaded_by_name', 100);
        table.timestamp('created_at').defaultTo(knex.fn.now());

        table.index('roadmap_id');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('roadmap_attachments');
};
