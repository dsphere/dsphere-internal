export async function up(knex) {
    const hasTable = await knex.schema.hasTable('hr_okr_key_results');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('hr_okr_key_results', 'category');
    if (!hasColumn) {
        await knex.schema.alterTable('hr_okr_key_results', function (table) {
            table.string('category', 50).notNullable().defaultTo('Team').after('description');
            table.index(['category'], 'idx_hr_okr_kr_category');
        });
    }
}

export async function down(knex) {
    const hasTable = await knex.schema.hasTable('hr_okr_key_results');
    if (!hasTable) return;

    const hasColumn = await knex.schema.hasColumn('hr_okr_key_results', 'category');
    if (hasColumn) {
        await knex.schema.alterTable('hr_okr_key_results', function (table) {
            table.dropIndex(['category'], 'idx_hr_okr_kr_category');
            table.dropColumn('category');
        });
    }
}
