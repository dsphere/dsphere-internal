export async function up(knex) {
    const hasTable = await knex.schema.hasTable('hr_okr_kr_progress_followups');
    if (!hasTable) {
        await knex.schema.createTable('hr_okr_kr_progress_followups', function (table) {
            table.string('id', 36).primary();
            table.string('key_result_id', 36).notNullable()
                .references('id')
                .inTable('hr_okr_key_results')
                .onDelete('CASCADE');
            table.date('follow_up_date').notNullable();
            table.text('comment').notNullable();
            table.integer('created_by').nullable().references('id').inTable('users');
            table.timestamp('created_at').defaultTo(knex.fn.now());
            table.timestamp('updated_at').defaultTo(knex.fn.now());
            table.index(['key_result_id', 'follow_up_date'], 'idx_hr_okr_kr_followups_key_result_date');
        });
    }
}

export async function down(knex) {
    await knex.schema.dropTableIfExists('hr_okr_kr_progress_followups');
}

