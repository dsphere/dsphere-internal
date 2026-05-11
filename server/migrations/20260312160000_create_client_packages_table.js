/**
 * Migration: Create client_packages table
 * Date: 2026-03-12 16:00:00
 * Description: Stores client/extension installable packages with file references
 *              for the Delivery Assets management module.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('client_packages');
    if (hasTable) return;

    return knex.schema.createTable('client_packages', function (table) {
        table.increments('id').primary();
        table.enum('asset_type', ['Client', 'Extension']).notNullable();
        table.string('asset_name', 200).notNullable();
        table.string('category', 100).nullable();
        table.string('version', 100).notNullable();
        table.string('gitlab_branch', 255).nullable();
        table.string('file_url', 1000).notNullable();
        table.string('file_name', 500).nullable();
        table.bigInteger('file_size').nullable();
        table.text('changelog').nullable();
        table.enum('status', ['Active', 'Deprecated']).notNullable().defaultTo('Active');
        table.integer('created_by').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('created_by')
            .references('id')
            .inTable('users')
            .onDelete('SET NULL');

        table.index('asset_type', 'idx_client_packages_asset_type');
        table.index('version', 'idx_client_packages_version');
        table.index('status', 'idx_client_packages_status');
        table.index('created_by', 'idx_client_packages_created_by');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('client_packages');
};
