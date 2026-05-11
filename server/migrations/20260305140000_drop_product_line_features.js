/**
 * Drop product_line_features table.
 * Feature data is deprecated; RD/QA/requirements will use a new implementation later.
 */
export const up = function (knex) {
    return knex.schema.dropTableIfExists('product_line_features');
};

export const down = function (knex) {
    return knex.schema.createTableIfNotExists('product_line_features', function (table) {
        table.increments('id').primary();
        table.string('product_line_id', 36).notNullable();
        table.string('portal_type', 32).defaultTo('WORK_PORTAL');
        table.string('page_menu', 255).notNullable();
        table.text('product_page_description');
        table.string('sub_menu', 255);
        table.text('sub_menu_description');
        table.string('feature_name', 255).notNullable();
        table.text('feature_description');
        table.integer('sort_order').defaultTo(0);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());
        table.index('product_line_id');
        table.index('page_menu');
        table.foreign('product_line_id').references('id').inTable('product_lines').onDelete('CASCADE').onUpdate('CASCADE');
    });
};
