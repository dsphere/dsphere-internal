export const up = async (knex) => {
    const hasBlockedByTaskId = await knex.schema.hasColumn('rd_tasks', 'blocked_by_task_id');
    const hasBlockerReason = await knex.schema.hasColumn('rd_tasks', 'blocker_reason');

    if (!hasBlockedByTaskId || !hasBlockerReason) {
        await knex.schema.table('rd_tasks', (table) => {
            if (!hasBlockedByTaskId) {
                table.string('blocked_by_task_id', 36).nullable().after('product_page');
            }
            if (!hasBlockerReason) {
                table.text('blocker_reason').nullable().after('blocked_by_task_id');
            }
        });
    }

    if (!hasBlockedByTaskId) {
        await knex.schema.table('rd_tasks', (table) => {
            table.index(['blocked_by_task_id'], 'idx_rd_tasks_blocked_by_task_id');
        });
    }

    try {
        await knex.schema.alterTable('rd_tasks', (table) => {
            table
                .foreign('blocked_by_task_id', 'rd_tasks_ibfk_4')
                .references('id')
                .inTable('rd_tasks')
                .onDelete('SET NULL');
        });
    } catch {
        // Ignore if foreign key already exists.
    }
};

export const down = async (knex) => {
    const hasBlockedByTaskId = await knex.schema.hasColumn('rd_tasks', 'blocked_by_task_id');
    const hasBlockerReason = await knex.schema.hasColumn('rd_tasks', 'blocker_reason');

    if (hasBlockedByTaskId) {
        try {
            await knex.schema.alterTable('rd_tasks', (table) => {
                table.dropForeign(['blocked_by_task_id'], 'rd_tasks_ibfk_4');
            });
        } catch {
            // Ignore if foreign key does not exist.
        }

        try {
            await knex.schema.table('rd_tasks', (table) => {
                table.dropIndex(['blocked_by_task_id'], 'idx_rd_tasks_blocked_by_task_id');
            });
        } catch {
            // Ignore if index does not exist.
        }
    }

    if (hasBlockedByTaskId || hasBlockerReason) {
        await knex.schema.table('rd_tasks', (table) => {
            if (hasBlockerReason) {
                table.dropColumn('blocker_reason');
            }
            if (hasBlockedByTaskId) {
                table.dropColumn('blocked_by_task_id');
            }
        });
    }
};
