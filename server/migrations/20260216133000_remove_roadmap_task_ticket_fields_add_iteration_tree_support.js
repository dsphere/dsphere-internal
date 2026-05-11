/**
 * Remove deprecated roadmap ticket/rdtask/task storage fields.
 * Iteration/rd-task relationships are sourced from product_iterations + rd_tasks.
 */
export async function up(knex) {
    const hasLinkedTickets = await knex.schema.hasColumn('product_roadmaps', 'linked_ticket_ids');
    const hasLinkedRDTasks = await knex.schema.hasColumn('product_roadmaps', 'linked_rd_task_ids');

    if (hasLinkedTickets || hasLinkedRDTasks) {
        await knex.schema.alterTable('product_roadmaps', function (table) {
            if (hasLinkedTickets) table.dropColumn('linked_ticket_ids');
            if (hasLinkedRDTasks) table.dropColumn('linked_rd_task_ids');
        });
    }

    const hasRoadmapTasks = await knex.schema.hasTable('roadmap_tasks');
    if (hasRoadmapTasks) {
        await knex.schema.dropTable('roadmap_tasks');
    }
}

export async function down(knex) {
    const hasLinkedTickets = await knex.schema.hasColumn('product_roadmaps', 'linked_ticket_ids');
    const hasLinkedRDTasks = await knex.schema.hasColumn('product_roadmaps', 'linked_rd_task_ids');

    if (!hasLinkedTickets || !hasLinkedRDTasks) {
        await knex.schema.alterTable('product_roadmaps', function (table) {
            if (!hasLinkedTickets) table.json('linked_ticket_ids');
            if (!hasLinkedRDTasks) table.json('linked_rd_task_ids');
        });
    }

    const hasRoadmapTasks = await knex.schema.hasTable('roadmap_tasks');
    if (!hasRoadmapTasks) {
        await knex.schema.createTable('roadmap_tasks', function (table) {
            table.string('id', 36).primary();
            table.string('roadmap_id', 36).notNullable().references('id').inTable('product_roadmaps').onDelete('CASCADE');
            table.string('title', 255).notNullable();
            table.enum('status', ['Pending', 'Completed']).defaultTo('Pending');
            table.integer('assigned_to').references('id').inTable('users');
            table.date('due_date');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index('assigned_to');
            table.index('roadmap_id');
        });
    }
}
