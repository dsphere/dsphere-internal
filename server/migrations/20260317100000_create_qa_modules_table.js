/**
 * Create qa_modules table for QA module management.
 * Stores a per-product-line tree of functional modules that can be
 * synchronised from license_resource_versions.menu_json while still
 * allowing local CRUD that survives future syncs.
 */
export const up = async function (knex) {
    await knex.schema.createTable('qa_modules', (table) => {
        table.string('id', 36).notNullable().primary();
        table.string('product_line_id', 36).notNullable();
        table.string('parent_id', 36).nullable();
        table.string('source_uid', 255).nullable();
        table.string('name', 255).notNullable();
        table.string('original_name', 255).nullable();
        table.text('description').nullable();
        table.integer('sort_order').notNullable().defaultTo(0);
        table.boolean('is_local').notNullable().defaultTo(false);
        table.boolean('is_deleted').notNullable().defaultTo(false);
        table.string('synced_version_id', 36).nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.index('product_line_id', 'idx_qa_modules_product_line');
        table.index('parent_id', 'idx_qa_modules_parent');
        table.index(['product_line_id', 'source_uid'], 'idx_qa_modules_source_uid');

        table
            .foreign('product_line_id', 'qa_modules_product_line_fk')
            .references('id')
            .inTable('product_lines')
            .onDelete('CASCADE');

        table
            .foreign('parent_id', 'qa_modules_parent_fk')
            .references('id')
            .inTable('qa_modules')
            .onDelete('CASCADE');
    });
};

export const down = async function (knex) {
    await knex.schema.dropTableIfExists('qa_modules');
};
