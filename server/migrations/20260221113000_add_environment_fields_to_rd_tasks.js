export const up = async (knex) => {
    const columns = [
        ['env_server_address', (table) => table.string('env_server_address', 1000).nullable().after('product_page')],
        ['env_backend_branch', (table) => table.string('env_backend_branch', 255).nullable().after('env_server_address')],
        ['env_frontend_branch', (table) => table.string('env_frontend_branch', 255).nullable().after('env_backend_branch')],
        ['env_extension_base_branch', (table) => table.string('env_extension_base_branch', 255).nullable().after('env_frontend_branch')],
        ['env_extension_biz_branch', (table) => table.string('env_extension_biz_branch', 255).nullable().after('env_extension_base_branch')],
        ['env_browser_version_mac', (table) => table.string('env_browser_version_mac', 255).nullable().after('env_extension_biz_branch')],
        ['env_browser_version_windows', (table) => table.string('env_browser_version_windows', 255).nullable().after('env_browser_version_mac')],
        ['env_extension_base_version', (table) => table.string('env_extension_base_version', 255).nullable().after('env_browser_version_windows')],
        ['env_extension_biz_version', (table) => table.string('env_extension_biz_version', 255).nullable().after('env_extension_base_version')],
        ['env_user_account', (table) => table.string('env_user_account', 255).nullable().after('env_extension_biz_version')],
        ['env_user_password', (table) => table.string('env_user_password', 2048).nullable().after('env_user_account')]
    ];

    for (const [columnName, addColumn] of columns) {
        const exists = await knex.schema.hasColumn('rd_tasks', columnName);
        if (!exists) {
            await knex.schema.table('rd_tasks', (table) => {
                addColumn(table);
            });
        }
    }
};

export const down = async (knex) => {
    const columns = [
        'env_user_password',
        'env_user_account',
        'env_extension_biz_version',
        'env_extension_base_version',
        'env_browser_version_windows',
        'env_browser_version_mac',
        'env_extension_biz_branch',
        'env_extension_base_branch',
        'env_frontend_branch',
        'env_backend_branch',
        'env_server_address'
    ];

    for (const columnName of columns) {
        const exists = await knex.schema.hasColumn('rd_tasks', columnName);
        if (exists) {
            await knex.schema.table('rd_tasks', (table) => {
                table.dropColumn(columnName);
            });
        }
    }
};
