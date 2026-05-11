/**
 * Migration: Create rd_task_design_docs table
 * Stores per-task design document links by type (PRD, frontend, backend, test case, etc.)
 * task_id must match rd_tasks.id charset/collation (utf8mb4_unicode_ci) for FK compatibility.
 */

export const up = async function (knex) {
    const hasTable = await knex.schema.hasTable('rd_task_design_docs');
    if (!hasTable) {
        await knex.schema.raw(`
            CREATE TABLE \`rd_task_design_docs\` (
                \`id\` int unsigned NOT NULL AUTO_INCREMENT,
                \`task_id\` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
                \`doc_type\` varchar(50) NOT NULL,
                \`doc_url\` varchar(2048) NOT NULL,
                \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
                \`updated_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (\`id\`),
                UNIQUE KEY \`uk_rd_task_design_docs_task_type\` (\`task_id\`, \`doc_type\`),
                KEY \`idx_rd_task_design_docs_task_id\` (\`task_id\`),
                CONSTRAINT \`rd_task_design_docs_task_id_foreign\` FOREIGN KEY (\`task_id\`) REFERENCES \`rd_tasks\` (\`id\`) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        return;
    }

    const [fkRows] = await knex.raw(
        "SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE table_schema = DATABASE() AND table_name = 'rd_task_design_docs' AND constraint_name = 'rd_task_design_docs_task_id_foreign' AND constraint_type = 'FOREIGN KEY' LIMIT 1"
    );
    if (fkRows && fkRows.length > 0) return;

    await knex.schema.raw(
        'ALTER TABLE `rd_task_design_docs` MODIFY COLUMN `task_id` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL'
    );
    await knex.schema.raw(
        'ALTER TABLE `rd_task_design_docs` ADD CONSTRAINT `rd_task_design_docs_task_id_foreign` FOREIGN KEY (`task_id`) REFERENCES `rd_tasks` (`id`) ON DELETE CASCADE'
    );
};

export const down = function (knex) {
    return knex.schema.dropTableIfExists('rd_task_design_docs');
};
