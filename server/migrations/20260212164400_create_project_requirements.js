export async function up(knex) {
    await knex.schema.createTable('project_requirements', (table) => {
        table.string('id', 36).primary().defaultTo(knex.raw('(UUID())'));
        table.integer('project_id').notNullable();
        table.string('title', 500).notNullable();
        table.text('description');
        table.string('priority', 20).defaultTo('Medium'); // High, Medium, Low
        table.string('status', 50).defaultTo('Pending'); // Pending, In Progress, Completed, Cancelled
        table.integer('created_by');
        table.string('created_by_name', 100);
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        // Foreign key
        table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');
        table.foreign('created_by').references('id').inTable('users').onDelete('SET NULL');

        // Indexes
        table.index('project_id');
        table.index('status');
        table.index('priority');
        table.index('created_at');
    });
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('project_requirements');
}
