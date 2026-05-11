/**
 * Add archive module snapshot table and case-level notes snapshot.
 * This preserves full product module hierarchy (including empty modules)
 * at archive creation time.
 */
export const up = async function(knex) {
    const hasItemsTable = await knex.schema.hasTable('qa_test_case_archive_items');
    if (hasItemsTable) {
        const hasCaseNotes = await knex.schema.hasColumn('qa_test_case_archive_items', 'case_notes');
        if (!hasCaseNotes) {
            await knex.schema.alterTable('qa_test_case_archive_items', (table) => {
                table.text('case_notes', 'longtext').nullable().after('preconditions');
            });
        }
    }

    const hasModulesTable = await knex.schema.hasTable('qa_test_case_archive_modules');
    if (hasModulesTable) {
        // Drop existing table with potentially incorrect column types to ensure clean FK constraint
        await knex.schema.dropTable('qa_test_case_archive_modules');
    }
    await knex.schema.createTable('qa_test_case_archive_modules', (table) => {
        table.string('id', 36).primary();
        // Use specificType with explicit varchar(36) to match qa_test_case_archives.id type for FK compatibility
        // Using raw SQL to ensure exact type and collation match
        table.specificType('archive_id', 'varchar(36) collate utf8mb4_unicode_ci').notNullable();
        table.string('module_key', 255).notNullable();
        table.string('module_uid', 200).nullable();
        table.string('module_name', 255).notNullable();
        table.string('module_path', 1000).notNullable();
        table.string('parent_module_key', 255).nullable();
        table.integer('depth').unsigned().notNullable().defaultTo(0);
        table.integer('sort_order').notNullable().defaultTo(0);
        table.timestamp('created_at').defaultTo(knex.fn.now());

        table.index(['archive_id'], 'idx_qa_archive_modules_archive_id');
        table.index(['module_key'], 'idx_qa_archive_modules_module_key');
        table.index(['parent_module_key'], 'idx_qa_archive_modules_parent_key');

        table.foreign('archive_id', 'qa_archive_modules_ibfk_1')
            .references('id')
            .inTable('qa_test_case_archives')
            .onDelete('CASCADE');
    });
};

export const down = async function(knex) {
    const hasModulesTable = await knex.schema.hasTable('qa_test_case_archive_modules');
    if (hasModulesTable) {
        await knex.schema.dropTable('qa_test_case_archive_modules');
    }

    const hasItemsTable = await knex.schema.hasTable('qa_test_case_archive_items');
    if (!hasItemsTable) return;
    const hasCaseNotes = await knex.schema.hasColumn('qa_test_case_archive_items', 'case_notes');
    if (!hasCaseNotes) return;
    await knex.schema.alterTable('qa_test_case_archive_items', (table) => {
        table.dropColumn('case_notes');
    });
};
