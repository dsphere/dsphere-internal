
export const up = async function (knex) {
    const hasVersionTable = await knex.schema.hasTable('license_resource_versions');
    if (!hasVersionTable) {
        await knex.schema.createTable('license_resource_versions', function (table) {
            table.string('id', 36).primary();
            table.string('version', 50).notNullable().unique();
            table.string('description', 255);
            table.json('menu_json');
            table.json('strategy_json');
            table.json('feature_json');
            table.json('all_feature_json');
            table.json('feature_group_json');
            table.string('created_by', 255);
            table.timestamp('created_at').defaultTo(knex.fn.now());
        });
    }

    const hasRecordTable = await knex.schema.hasTable('license_records');
    if (!hasRecordTable) {
        await knex.schema.createTable('license_records', function (table) {
            table.string('id', 36).primary();
            table.string('resource_version_id', 36).notNullable();
            table.string('resource_version', 50);
            table.string('customer_name', 255).notNullable();
            table.string('contract_no', 100);
            table.string('type', 50);
            table.datetime('valid_from');
            table.datetime('valid_until');
            table.integer('max_users');
            table.integer('max_orgs');
            table.json('config_json');
            table.text('license_key', 'longtext');
            table.string('status', 50);
            table.string('created_by', 255);
            table.timestamp('created_at').defaultTo(knex.fn.now());

            table.foreign('resource_version_id').references('license_resource_versions.id');
        });
    }
};

export const down = function (knex) {
    return knex.schema
        .dropTableIfExists('license_records')
        .dropTableIfExists('license_resource_versions');
};
