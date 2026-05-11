export const up = async function (knex) {
    const exists = await knex.schema.hasTable('business_plan_records');
    if (!exists) {
        return knex.schema.createTable('business_plan_records', function (table) {
            table.increments('id').primary();
            table.integer('project_id').notNullable();
            table.enum('stage', [
                'Proposing',
                'Sending_Quotes',
                'Finalization_Order',
                'Signing_Contract',
                'Closed'
            ]).notNullable();
            table.date('date').notNullable();
            table.string('member', 100);
            table.text('comments');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());

            // Foreign key
            table.foreign('project_id').references('id').inTable('projects').onDelete('CASCADE');

            // Index
            table.index('project_id');
        });
    }
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('business_plan_records');
};
