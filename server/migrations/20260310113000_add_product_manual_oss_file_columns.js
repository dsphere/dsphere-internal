/**
 * Store product manual content in OSS files instead of DB long text fields.
 */
export const up = async function(knex) {
    const hasTable = await knex.schema.hasTable('product_manual_documents');
    if (!hasTable) return;

    const hasMarkdownFilePath = await knex.schema.hasColumn('product_manual_documents', 'manual_markdown_file_path');
    if (!hasMarkdownFilePath) {
        await knex.schema.alterTable('product_manual_documents', (table) => {
            table.string('manual_markdown_file_path', 1024).nullable();
        });
    }

    const hasMarkdownFileUrl = await knex.schema.hasColumn('product_manual_documents', 'manual_markdown_file_url');
    if (!hasMarkdownFileUrl) {
        await knex.schema.alterTable('product_manual_documents', (table) => {
            table.string('manual_markdown_file_url', 1024).nullable();
        });
    }

    const hasContextFilePath = await knex.schema.hasColumn('product_manual_documents', 'manual_context_file_path');
    if (!hasContextFilePath) {
        await knex.schema.alterTable('product_manual_documents', (table) => {
            table.string('manual_context_file_path', 1024).nullable();
        });
    }

    const hasContextFileUrl = await knex.schema.hasColumn('product_manual_documents', 'manual_context_file_url');
    if (!hasContextFileUrl) {
        await knex.schema.alterTable('product_manual_documents', (table) => {
            table.string('manual_context_file_url', 1024).nullable();
        });
    }
};

export const down = async function(knex) {
    const hasTable = await knex.schema.hasTable('product_manual_documents');
    if (!hasTable) return;

    const hasMarkdownFilePath = await knex.schema.hasColumn('product_manual_documents', 'manual_markdown_file_path');
    const hasMarkdownFileUrl = await knex.schema.hasColumn('product_manual_documents', 'manual_markdown_file_url');
    const hasContextFilePath = await knex.schema.hasColumn('product_manual_documents', 'manual_context_file_path');
    const hasContextFileUrl = await knex.schema.hasColumn('product_manual_documents', 'manual_context_file_url');

    if (hasMarkdownFilePath || hasMarkdownFileUrl || hasContextFilePath || hasContextFileUrl) {
        await knex.schema.alterTable('product_manual_documents', (table) => {
            if (hasMarkdownFilePath) table.dropColumn('manual_markdown_file_path');
            if (hasMarkdownFileUrl) table.dropColumn('manual_markdown_file_url');
            if (hasContextFilePath) table.dropColumn('manual_context_file_path');
            if (hasContextFileUrl) table.dropColumn('manual_context_file_url');
        });
    }
};
