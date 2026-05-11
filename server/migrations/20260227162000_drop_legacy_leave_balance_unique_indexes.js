const hasTable = async (knex, tableName) => knex.schema.hasTable(tableName);

const getIndexNames = async (knex, tableName) => {
    const [rows] = await knex.raw(`SHOW INDEX FROM ${tableName}`);
    return new Set(rows.map((row) => row.Key_name));
};

export async function up(knex) {
    const tableName = 'hrm_leave_balances';
    if (!(await hasTable(knex, tableName))) return;

    const indexes = await getIndexNames(knex, tableName);
    const dropTargets = [
        'uq_hrm_leave_balance_profile_type_year',
        'uq_hrm_leave_balance_team_member_type_year'
    ];

    for (const indexName of dropTargets) {
        if (indexes.has(indexName)) {
            await knex.raw(`ALTER TABLE ${tableName} DROP INDEX ${indexName}`);
        }
    }
}

export async function down() {
    // Intentionally no-op; do not recreate legacy broken unique indexes.
}

