export async function up(knex) {
    const hasObjectiveTable = await knex.schema.hasTable('hr_okr_objectives');
    const hasKeyResultTable = await knex.schema.hasTable('hr_okr_key_results');
    if (!hasObjectiveTable || !hasKeyResultTable) return;

    const hasLinkTable = await knex.schema.hasTable('hr_okr_objective_linked_key_results');
    if (!hasLinkTable) {
        await knex.schema.createTable('hr_okr_objective_linked_key_results', function (table) {
            table.string('objective_id', 36).notNullable();
            table.string('key_result_id', 36).notNullable();
            table.timestamp('created_at').nullable().defaultTo(knex.fn.now());
            table.primary(['objective_id', 'key_result_id'], 'pk_hr_okr_obj_linked_krs');
            table.index(['objective_id'], 'idx_hr_okr_obj_linked_krs_objective');
            table.index(['key_result_id'], 'idx_hr_okr_obj_linked_krs_kr');
            table
                .foreign('objective_id', 'fk_hr_okr_obj_linked_krs_objective')
                .references('id')
                .inTable('hr_okr_objectives')
                .onDelete('CASCADE');
            table
                .foreign('key_result_id', 'fk_hr_okr_obj_linked_krs_kr')
                .references('id')
                .inTable('hr_okr_key_results')
                .onDelete('CASCADE');
        });
    }

    const rows = await knex('hr_okr_objectives')
        .select('id', 'linked_key_result_id')
        .whereNotNull('linked_key_result_id');
    if (rows.length > 0) {
        await knex('hr_okr_objective_linked_key_results')
            .insert(rows.map((row) => ({
                objective_id: row.id,
                key_result_id: row.linked_key_result_id
            })))
            .onConflict(['objective_id', 'key_result_id'])
            .ignore();
    }
}

export async function down(knex) {
    const hasLinkTable = await knex.schema.hasTable('hr_okr_objective_linked_key_results');
    if (hasLinkTable) {
        await knex.schema.dropTable('hr_okr_objective_linked_key_results');
    }
}
