/**
 * Migration: Extend project documents for customer-confirmed workflows
 * Date: 2026-02-15 20:00:00
 */

const DOCUMENT_TYPES = [
    'Contract',
    'Proposal',
    'Technical',
    'Report',
    'Product',
    'Changelog',
    'User_Manual',
    'Software',
    'Customer_Confirmed',
    'Other'
];

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('project_documents');
    if (!hasTable) return;

    await knex.raw(`
        ALTER TABLE project_documents
        MODIFY COLUMN type ENUM('${DOCUMENT_TYPES.join("','")}')
        COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Other'
    `);

    const hasConfirmedContactIds = await knex.schema.hasColumn('project_documents', 'confirmed_contact_ids');
    if (!hasConfirmedContactIds) {
        await knex.schema.alterTable('project_documents', (table) => {
            table.json('confirmed_contact_ids').nullable().comment('Linked customer contacts for customer-confirmed documents');
        });
    }

    const hasConfirmedMemberIds = await knex.schema.hasColumn('project_documents', 'confirmed_member_ids');
    if (!hasConfirmedMemberIds) {
        await knex.schema.alterTable('project_documents', (table) => {
            table.json('confirmed_member_ids').nullable().comment('Linked internal members for customer-confirmed documents');
        });
    }
};

export const down = async function (knex) {
    const hasTable = await knex.schema.hasTable('project_documents');
    if (!hasTable) return;

    const hasConfirmedContactIds = await knex.schema.hasColumn('project_documents', 'confirmed_contact_ids');
    const hasConfirmedMemberIds = await knex.schema.hasColumn('project_documents', 'confirmed_member_ids');

    if (hasConfirmedContactIds || hasConfirmedMemberIds) {
        await knex.schema.alterTable('project_documents', (table) => {
            if (hasConfirmedContactIds) table.dropColumn('confirmed_contact_ids');
            if (hasConfirmedMemberIds) table.dropColumn('confirmed_member_ids');
        });
    }

    const rollbackTypes = DOCUMENT_TYPES.filter((item) => item !== 'Customer_Confirmed');
    await knex.raw(`
        ALTER TABLE project_documents
        MODIFY COLUMN type ENUM('${rollbackTypes.join("','")}')
        COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Other'
    `);
};
