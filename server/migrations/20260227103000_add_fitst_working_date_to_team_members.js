const hasColumn = async (knex, tableName, columnName) => knex.schema.hasColumn(tableName, columnName);

export async function up(knex) {
    const hasTeamMembers = await knex.schema.hasTable('team_members');
    if (!hasTeamMembers) return;

    if (!(await hasColumn(knex, 'team_members', 'fitst_working_date'))) {
        await knex.schema.alterTable('team_members', (table) => {
            table.date('fitst_working_date').nullable();
        });
    }
}

export async function down(knex) {
    const hasTeamMembers = await knex.schema.hasTable('team_members');
    if (!hasTeamMembers) return;

    if (await hasColumn(knex, 'team_members', 'fitst_working_date')) {
        await knex.schema.alterTable('team_members', (table) => {
            table.dropColumn('fitst_working_date');
        });
    }
}
