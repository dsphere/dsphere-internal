/**
 * Migration: Add content field to prd_documents
 * Date: 2026-02-15 21:00:00
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('prd_documents');
    if (!hasTable) return;

    const hasContent = await knex.schema.hasColumn('prd_documents', 'content');
    if (!hasContent) {
        await knex.schema.alterTable('prd_documents', (table) => {
            table.text('content').nullable().after('file_path');
        });
    }
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('prd_documents');
    if (!hasTable) return;

    const hasContent = await knex.schema.hasColumn('prd_documents', 'content');
    if (hasContent) {
        await knex.schema.alterTable('prd_documents', (table) => {
            table.dropColumn('content');
        });
    }
};
