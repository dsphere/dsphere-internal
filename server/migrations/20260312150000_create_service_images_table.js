/**
 * Migration: Create service_images table
 * Date: 2026-03-12 15:00:00
 * Description: Adds service_images table for managing Docker/container images
 *              used in delivery asset management.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('service_images');
    if (hasTable) return;

    return knex.schema.createTable('service_images', function (table) {
        table.increments('id').primary();
        table.string('service_name', 100).notNullable();
        table.string('image_tag', 100).notNullable();
        table.string('source_branch', 255).nullable();
        table.json('environments').nullable();
        table.string('registry_url', 500).nullable();
        table.text('description').nullable();
        table.integer('created_by').nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.foreign('created_by')
            .references('id')
            .inTable('users')
            .onDelete('SET NULL');

        table.index('service_name', 'idx_service_images_service_name');
        table.index('image_tag', 'idx_service_images_image_tag');
        table.index('created_by', 'idx_service_images_created_by');
    });
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('service_images');
};
