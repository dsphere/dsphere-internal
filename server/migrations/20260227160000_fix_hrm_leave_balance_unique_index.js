const hasTable = async (knex, tableName) => knex.schema.hasTable(tableName);

const getIndexColumns = async (knex, tableName) => {
    const [rows] = await knex.raw(`SHOW INDEX FROM ${tableName}`);
    const map = new Map();
    for (const row of rows) {
        const keyName = row.Key_name;
        if (!map.has(keyName)) map.set(keyName, []);
        map.get(keyName).push({
            seq: Number(row.Seq_in_index || 0),
            col: row.Column_name,
            nonUnique: Number(row.Non_unique || 1)
        });
    }
    const normalized = new Map();
    for (const [key, cols] of map.entries()) {
        const sorted = cols.sort((a, b) => a.seq - b.seq);
        normalized.set(key, {
            columns: sorted.map((item) => item.col),
            nonUnique: sorted[0]?.nonUnique ?? 1
        });
    }
    return normalized;
};

export async function up(knex) {
    const tableName = 'hrm_leave_balances';
    if (!(await hasTable(knex, tableName))) return;

    const indexes = await getIndexColumns(knex, tableName);
    const expectedColumns = ['user_id', 'leave_type', 'year'];

    for (const [indexName, meta] of indexes.entries()) {
        if (meta.nonUnique === 0 && (
            indexName === 'uq_hrm_leave_balance_profile_type_year' ||
            indexName === 'uq_hrm_leave_balance_team_member_type_year'
        )) {
            await knex.schema.alterTable(tableName, (table) => {
                table.dropUnique([], indexName);
            });
        }
    }

    const refreshedIndexes = await getIndexColumns(knex, tableName);
    const existingTarget = refreshedIndexes.get('uq_hrm_leave_balance_user_type_year');
    if (!existingTarget) {
        await knex.schema.alterTable(tableName, (table) => {
            table.unique(expectedColumns, { indexName: 'uq_hrm_leave_balance_user_type_year' });
        });
    }
}

export async function down(_knex) {
    // No-op rollback: this migration normalizes legacy unique indexes safely
    // and should not drop indexes that may be required by foreign key constraints.
}

