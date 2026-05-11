/**
 * Migration: Create PRD Documents Table
 * Date: 2026-02-13 18:54:58
 * Description: Add prd_documents table for managing Product Requirements Documents
 *              with fields for name, file upload, version, owner, AI risk evaluation, and status
 */

export const up = function (knex) {
    return knex.schema.hasTable('prd_documents').then((exists) => {
        if (exists) return;
        return knex.schema.createTable('prd_documents', function (table) {
            table.string('id', 36).primary();
            table.string('name', 255).notNullable();
            table.string('file_path', 500).nullable();
            table.string('version', 50).nullable();
            table.integer('owner_id').nullable();
            table.text('risk_evaluation').nullable();
            table.enum('status', ['Draft', 'Evaluating', 'Approved', 'Rejected']).defaultTo('Draft');
            table.string('created_by', 36).nullable();
            table.string('updated_by', 36).nullable();
            table.timestamps(true, true);

            // Indexes
            table.index('owner_id');
            table.index('status');
            table.index('created_at');

            // Foreign key
            table.foreign('owner_id').references('id').inTable('users').onDelete('SET NULL');
        });
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('prd_documents');
};
