/**
 * Add auto-increment module_no to qa_modules for user-facing numeric ID.
 * Backfills existing rows with sequential numbers per product_line_id.
 */

export const up = async function (knex) {
    await knex.schema.alterTable('qa_modules', (table) => {
        table.integer('module_no').nullable();
    });

    const rows = await knex('qa_modules')
        .select('id', 'product_line_id')
        .orderBy([{ column: 'product_line_id' }, { column: 'sort_order' }, { column: 'created_at' }]);

    let prevPl = null;
    let counter = 0;
    for (const row of rows) {
        if (row.product_line_id !== prevPl) {
            prevPl = row.product_line_id;
            counter = 0;
        }
        counter++;
        await knex('qa_modules').where('id', row.id).update({ module_no: counter });
    }

    await knex.schema.alterTable('qa_modules', (table) => {
        table.index(['product_line_id', 'module_no'], 'idx_qa_modules_pl_module_no');
    });
};

export const down = async function (knex) {
    await knex.schema.alterTable('qa_modules', (table) => {
        table.dropIndex([], 'idx_qa_modules_pl_module_no');
        table.dropColumn('module_no');
    });
};
