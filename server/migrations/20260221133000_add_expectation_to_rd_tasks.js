export const up = async (knex) => {
    const exists = await knex.schema.hasColumn('rd_tasks', 'expectation');
    if (!exists) {
        await knex.schema.table('rd_tasks', (table) => {
            table.text('expectation').nullable().after('description');
        });
    }
};

export const down = async (knex) => {
    const exists = await knex.schema.hasColumn('rd_tasks', 'expectation');
    if (exists) {
        await knex.schema.table('rd_tasks', (table) => {
            table.dropColumn('expectation');
        });
    }
};
