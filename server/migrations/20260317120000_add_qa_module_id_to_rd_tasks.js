// Add qa_module_id column to rd_tasks for linking defects to QA modules.
// Column must use same charset/collation as qa_modules.id for FK compatibility (read from DB).
// Up is idempotent: skips add if column/index/FK already exist (e.g. after a previous partial run).

export const up = async function (knex) {
    const [rows] = await knex.raw(
        "SELECT CHARACTER_SET_NAME AS cs, COLLATION_NAME AS coll FROM information_schema.COLUMNS WHERE table_schema = DATABASE() AND table_name = 'qa_modules' AND column_name = 'id' LIMIT 1"
    );
    const refCol = (Array.isArray(rows) && rows[0]) ? rows[0] : null;
    const charset = (refCol && (refCol.cs || refCol.CS)) || 'utf8mb4';
    const collation = (refCol && (refCol.coll || refCol.COLL)) || 'utf8mb4_unicode_ci';
    const colDef = `VARCHAR(36) CHARACTER SET ${charset} COLLATE ${collation} NULL DEFAULT NULL`;

    const hasColumn = await knex.schema.hasColumn('rd_tasks', 'qa_module_id');
    if (!hasColumn) {
        await knex.schema.raw(
            `ALTER TABLE \`rd_tasks\` ADD COLUMN \`qa_module_id\` ${colDef} AFTER \`parent_id\``
        );
    } else {
        await knex.schema.raw(
            `ALTER TABLE \`rd_tasks\` MODIFY COLUMN \`qa_module_id\` ${colDef}`
        );
    }

    const [indexRows] = await knex.raw(
        "SELECT 1 FROM information_schema.STATISTICS WHERE table_schema = DATABASE() AND table_name = 'rd_tasks' AND index_name = 'idx_rd_tasks_qa_module_id' LIMIT 1"
    );
    if (!indexRows || indexRows.length === 0) {
        await knex.schema.raw(
            'ALTER TABLE `rd_tasks` ADD INDEX `idx_rd_tasks_qa_module_id` (`qa_module_id`)'
        );
    }

    const [fkRows] = await knex.raw(
        "SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE table_schema = DATABASE() AND table_name = 'rd_tasks' AND constraint_name = 'rd_tasks_ibfk_6' AND constraint_type = 'FOREIGN KEY' LIMIT 1"
    );
    if (!fkRows || fkRows.length === 0) {
        await knex.schema.raw(
            'ALTER TABLE `rd_tasks` ADD CONSTRAINT `rd_tasks_ibfk_6` FOREIGN KEY (`qa_module_id`) REFERENCES `qa_modules` (`id`) ON DELETE SET NULL'
        );
    }
};

export const down = function (knex) {
    return knex.schema.raw(
        'ALTER TABLE `rd_tasks` DROP FOREIGN KEY `rd_tasks_ibfk_6`'
    )
    .then(() => knex.schema.raw(
        'ALTER TABLE `rd_tasks` DROP INDEX `idx_rd_tasks_qa_module_id`'
    ))
    .then(() => knex.schema.alterTable('rd_tasks', (table) => {
        table.dropColumn('qa_module_id');
    }));
};
