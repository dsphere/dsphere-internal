// Add severity column to rd_tasks for defect severity tracking (Hint/Normal/Serious/Fatal)

export const up = function (knex) {
    return knex.schema.alterTable('rd_tasks', (table) => {
        table.string('severity', 20).nullable().after('qa_module_id');
    });
};

export const down = function (knex) {
    return knex.schema.alterTable('rd_tasks', (table) => {
        table.dropColumn('severity');
    });
};
