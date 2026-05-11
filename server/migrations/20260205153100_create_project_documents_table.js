/**
 * Migration: Create project_documents table
 * Date: 2026-02-05 15:31:00
 * Description: Adds project_documents table for managing project-related documents and URLs
 */

export const up = function (knex) {
    return knex.schema.createTable('project_documents', function (table) {
        table.increments('id').primary();
        table.integer('project_id').notNullable();
        table.string('name', 255).notNullable();
        table.enum('type', [
            'Contract',
            'Proposal',
            'Technical',
            'Report',
            'Product',
            'Changelog',
            'User_Manual',
            'Software',
            'Other'
        ]).notNullable().defaultTo('Other');
        table.enum('source_type', [
            'Upload',
            'URL'
        ]).notNullable().defaultTo('Upload');
        table.string('file_path', 500).nullable(); // For uploaded files
        table.string('url', 1000).nullable(); // For web URLs
        table.string('file_type', 50).nullable(); // pdf, doc, xls, etc.
        table.bigInteger('file_size').nullable(); // in bytes
        table.text('comments', 'longtext').nullable();
        table.string('uploaded_by', 255).nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        // Foreign key
        table.foreign('project_id')
            .references('id')
            .inTable('projects')
            .onDelete('CASCADE');

        // Indexes
        table.index('project_id', 'idx_project_documents_project_id');
        table.index('type', 'idx_project_documents_type');
        table.index('source_type', 'idx_project_documents_source_type');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('project_documents');
};
