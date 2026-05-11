/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function up(knex) {
    return knex.schema.createTable('product_requirements', function (table) {
        table.string('id', 36).primary();
        table.string('title', 255).notNullable();
        table.text('description');
        table.enum('priority', ['Low', 'Medium', 'High', 'Critical']).defaultTo('Medium');
        table.enum('status', ['Pending', 'In Progress', 'Completed', 'Cancelled']).defaultTo('Pending');
        table.enum('source', ['Sales Project', 'Ticket', 'Internal']).defaultTo('Internal');
        table.date('expected_delivery_date');
        table.string('requirement_field', 500); // Field from sales project

        // Foreign keys (stored as JSON arrays for multi-select)
        table.json('project_ids'); // Sales projects
        table.json('ticket_ids'); // Tickets
        table.json('customer_ids'); // Related customers
        table.json('product_line_ids'); // Product lines

        // Audit fields
        table.string('created_by', 36);
        table.string('updated_by', 36);
        table.timestamps(true, true);

        // Indexes
        table.index('source');
        table.index('status');
        table.index('priority');
        table.index('created_at');
    });
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
export async function down(knex) {
    return knex.schema.dropTableIfExists('product_requirements');
}
