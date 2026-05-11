/**
 * Migration: Add software subtype to release_documents
 * Stores Client/Plugin as a separate subtype while keeping release_documents.type
 * on the supported Software enum value.
 */

export const up = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('release_documents', 'software_subtype');
    if (hasColumn) return;

    await knex.schema.alterTable('release_documents', function (table) {
        table.string('software_subtype', 20).nullable().after('type');
        table.index(['software_subtype'], 'idx_release_documents_software_subtype');
    });
};

export const down = async function (knex) {
    const hasColumn = await knex.schema.hasColumn('release_documents', 'software_subtype');
    if (!hasColumn) return;

    await knex.schema.alterTable('release_documents', function (table) {
        table.dropIndex(['software_subtype'], 'idx_release_documents_software_subtype');
        table.dropColumn('software_subtype');
    });
};
