export async function up(knex) {
    const hasTable = await knex.schema.hasTable('customer_follow_ups');
    if (hasTable) return;

    await knex.schema.createTable('customer_follow_ups', function (table) {
        table.increments('id').primary();
        table.integer('customer_id').notNullable()
            .references('id')
            .inTable('customers')
            .onDelete('CASCADE');
        table.string('type', 50).notNullable().defaultTo('Update');
        table.text('description').notNullable();
        table.string('created_by', 255).nullable();
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.timestamp('updated_at').defaultTo(knex.fn.now());

        table.index(['customer_id', 'created_at'], 'idx_customer_follow_ups_customer_created_at');
        table.index(['type'], 'idx_customer_follow_ups_type');
    });
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('customer_follow_ups');
}
