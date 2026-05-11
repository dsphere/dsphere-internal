/**
 * Add sort_order to hr_okr_objectives and hr_okr_key_results for OKR ordering.
 * Backfill: objectives by (level, period_end DESC, created_at DESC); KRs by (objective_id, created_at ASC).
 */

export async function up(knex) {
    await knex.schema.alterTable('hr_okr_objectives', (table) => {
        table.integer('sort_order').notNullable().defaultTo(0);
    });
    await knex.schema.alterTable('hr_okr_key_results', (table) => {
        table.integer('sort_order').notNullable().defaultTo(0);
    });

    const levels = await knex('hr_okr_objectives').distinct('level').pluck('level');
    for (const level of levels) {
        const ids = await knex('hr_okr_objectives')
            .where('level', level)
            .orderBy('period_end', 'desc')
            .orderBy('created_at', 'desc')
            .pluck('id');
        for (let i = 0; i < ids.length; i++) {
            await knex('hr_okr_objectives').where('id', ids[i]).update({ sort_order: i });
        }
    }

    const objectiveIds = await knex('hr_okr_key_results').distinct('objective_id').pluck('objective_id');
    for (const oid of objectiveIds) {
        const ids = await knex('hr_okr_key_results')
            .where('objective_id', oid)
            .orderBy('created_at', 'asc')
            .pluck('id');
        for (let i = 0; i < ids.length; i++) {
            await knex('hr_okr_key_results').where('id', ids[i]).update({ sort_order: i });
        }
    }
}

export async function down(knex) {
    await knex.schema.alterTable('hr_okr_objectives', (table) => {
        table.dropColumn('sort_order');
    });
    await knex.schema.alterTable('hr_okr_key_results', (table) => {
        table.dropColumn('sort_order');
    });
}
