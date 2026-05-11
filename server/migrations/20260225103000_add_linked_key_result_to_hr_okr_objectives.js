export async function up(knex) {
    const hasTable = await knex.schema.hasTable('hr_okr_objectives');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('hr_okr_objectives', 'linked_key_result_id');
    if (!hasColumn) {
        await knex.schema.alterTable('hr_okr_objectives', function (table) {
            table.string('linked_key_result_id', 36).nullable()
                .references('id')
                .inTable('hr_okr_key_results')
                .onDelete('SET NULL');
            table.index(['linked_key_result_id'], 'idx_hr_okr_obj_linked_kr');
        });
    }
}

export async function down(knex) {
    const hasTable = await knex.schema.hasTable('hr_okr_objectives');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('hr_okr_objectives', 'linked_key_result_id');
    if (hasColumn) {
        await knex.schema.alterTable('hr_okr_objectives', function (table) {
            table.dropIndex(['linked_key_result_id'], 'idx_hr_okr_obj_linked_kr');
            table.dropColumn('linked_key_result_id');
        });
    }
}
