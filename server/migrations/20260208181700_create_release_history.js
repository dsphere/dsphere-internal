export const up = async function (knex) {
    const exists = await knex.schema.hasTable('release_history');
    if (!exists) {
        return knex.schema.createTable('release_history', function (table) {
            table.string('id', 36).primary();
            table.date('release_date').notNullable();
            table.string('product_line_id', 36);
            table.string('product_name', 255).notNullable();
            table.string('module_name', 255);
            table.string('version', 50).notNullable();
            table.text('release_notes');
            table.string('prd_link', 500);
            table.integer('manager_id').references('id').inTable('users').onDelete('SET NULL');
            table.string('manager_name', 100);
            table.integer('created_by');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            table.index('release_date', 'idx_release_date');
            table.index('product_line_id', 'idx_product_line_id');
            table.index('manager_id', 'idx_manager_id');
        });
    }
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('release_history');
};
