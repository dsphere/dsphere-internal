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

export const up = async (knex) => {
    const hasReleaseHistory = await knex.schema.hasTable('release_history');
    if (hasReleaseHistory) {
        const hasLegacyIssueTaskIds = await knex.schema.hasColumn('release_history', 'legacy_issue_task_ids');
        const hasTechnicalDetails = await knex.schema.hasColumn('release_history', 'technical_details');
        const hasBrowserClients = await knex.schema.hasColumn('release_history', 'browser_clients');
        const hasExtensions = await knex.schema.hasColumn('release_history', 'extensions');
        const hasDeploymentNacosConfig = await knex.schema.hasColumn('release_history', 'deployment_nacos_config');
        const hasDeploymentNginxConfig = await knex.schema.hasColumn('release_history', 'deployment_nginx_config');

        await knex.schema.alterTable('release_history', (table) => {
            if (!hasLegacyIssueTaskIds) table.json('legacy_issue_task_ids').nullable();
            if (!hasTechnicalDetails) table.json('technical_details').nullable();
            if (!hasBrowserClients) table.json('browser_clients').nullable();
            if (!hasExtensions) table.json('extensions').nullable();
            if (!hasDeploymentNacosConfig) table.text('deployment_nacos_config', 'longtext').nullable();
            if (!hasDeploymentNginxConfig) table.text('deployment_nginx_config', 'longtext').nullable();
        });
    }

    const hasReleaseDocuments = await knex.schema.hasTable('release_documents');
    if (!hasReleaseDocuments) {
        await knex.schema.createTable('release_documents', (table) => {
            table.increments('id').primary();
            table.string('release_id', 36).notNullable();
            table.string('name', 255).notNullable();
            table.enum('type', DOCUMENT_TYPES).notNullable().defaultTo('Other');
            table.enum('source_type', ['Upload', 'URL']).notNullable().defaultTo('Upload');
            table.string('file_path', 500).nullable();
            table.string('url', 1000).nullable();
            table.string('file_type', 50).nullable();
            table.bigInteger('file_size').nullable();
            table.text('comments', 'longtext').nullable();
            table.string('uploaded_by', 255).nullable();
            table.json('confirmed_contact_ids').nullable();
            table.json('confirmed_member_ids').nullable();
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.foreign('release_id')
                .references('id')
                .inTable('release_history')
                .onDelete('CASCADE');

            table.index('release_id', 'idx_release_documents_release_id');
            table.index('type', 'idx_release_documents_type');
            table.index('source_type', 'idx_release_documents_source_type');
        });
    }
};

export const down = async (knex) => {
    const hasReleaseDocuments = await knex.schema.hasTable('release_documents');
    if (hasReleaseDocuments) {
        await knex.schema.dropTable('release_documents');
    }

    const hasReleaseHistory = await knex.schema.hasTable('release_history');
    if (!hasReleaseHistory) return;

    const hasLegacyIssueTaskIds = await knex.schema.hasColumn('release_history', 'legacy_issue_task_ids');
    const hasTechnicalDetails = await knex.schema.hasColumn('release_history', 'technical_details');
    const hasBrowserClients = await knex.schema.hasColumn('release_history', 'browser_clients');
    const hasExtensions = await knex.schema.hasColumn('release_history', 'extensions');
    const hasDeploymentNacosConfig = await knex.schema.hasColumn('release_history', 'deployment_nacos_config');
    const hasDeploymentNginxConfig = await knex.schema.hasColumn('release_history', 'deployment_nginx_config');

    await knex.schema.alterTable('release_history', (table) => {
        if (hasLegacyIssueTaskIds) table.dropColumn('legacy_issue_task_ids');
        if (hasTechnicalDetails) table.dropColumn('technical_details');
        if (hasBrowserClients) table.dropColumn('browser_clients');
        if (hasExtensions) table.dropColumn('extensions');
        if (hasDeploymentNacosConfig) table.dropColumn('deployment_nacos_config');
        if (hasDeploymentNginxConfig) table.dropColumn('deployment_nginx_config');
    });
};
