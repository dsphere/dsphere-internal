/**
 * Migration: Add iteration_id to rd_tasks
 * Date: 2026-02-10
 * Description: Add iteration_id field to rd_tasks table to link tasks to product iterations
 *              Also ensures product_line_id exists as it seems to be missing in previous migrations.
 */

export const up = async (knex) => {
    const hasProductLineId = await knex.schema.hasColumn('rd_tasks', 'product_line_id');
    const hasIterationId = await knex.schema.hasColumn('rd_tasks', 'iteration_id');

    if (!hasProductLineId) {
        await knex.schema.table('rd_tasks', (table) => {
            table.string('product_line_id', 36).nullable().after('ticket_titles');
            table.index('product_line_id', 'idx_rd_tasks_product_line_id');
        });
    }

    if (!hasIterationId) {
        await knex.schema.table('rd_tasks', (table) => {
            table.string('iteration_id', 36).nullable().after('product_line_id');
            table.index('iteration_id', 'idx_rd_tasks_iteration_id');
        });
    }
};

export const down = async (knex) => {
    await knex.schema.table('rd_tasks', (table) => {
        // We only remove iteration_id as product_line_id might be a shared dependency 
        // or we might want to keep it if it was supposed to be there.
        // But for strict reversibility of *this* operation:
        table.dropIndex('iteration_id', 'idx_rd_tasks_iteration_id');
        table.dropColumn('iteration_id');
    });

    // Optionally remove product_line_id if we want full rollback, 
    // but safer to leave it if we consider it a fix for missing schema.
    // However, since we added it, let's remove it to keep DB clean on rollback.
    const hasProductLineId = await knex.schema.hasColumn('rd_tasks', 'product_line_id');
    if (hasProductLineId) {
         // Check if we should remove it. Since we don't know if it was added by THIS migration 
         // or existed before (if we run on a DB that had it), we have to be careful.
         // But in `up` we check `!hasProductLineId`. 
         // So `down` is hard to make perfectly symmetric without state.
         // I will leave product_line_id alone in down for safety.
    }
};
