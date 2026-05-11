/**
 * Add prd_id mapping to product_requirements.
 *
 * @param {import('knex').Knex} knex
 * @returns {Promise<void>}
 */
export async function up(knex) {
    const hasColumn = await knex.schema.hasColumn('product_requirements', 'prd_id');
    if (!hasColumn) {
        await knex.schema.table('product_requirements', (table) => {
            table.string('prd_id', 36).nullable().comment('Linked PRD document ID');
            table.index(['prd_id'], 'product_requirements_prd_id_index');
        });
    }

    const [fkRows] = await knex.raw(`
        SELECT CONSTRAINT_NAME
        FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'product_requirements'
          AND COLUMN_NAME = 'prd_id'
          AND REFERENCED_TABLE_NAME = 'prd_documents'
    `);

    if (!fkRows || fkRows.length === 0) {
        await knex.raw(`
            ALTER TABLE product_requirements
            ADD CONSTRAINT product_requirements_prd_id_foreign
            FOREIGN KEY (prd_id) REFERENCES prd_documents(id)
            ON DELETE SET NULL
            ON UPDATE NO ACTION
        `);
    }
}

/**
 * @param {import('knex').Knex} knex
 * @returns {Promise<void>}
 */
export async function down(knex) {
    const [fkRows] = await knex.raw(`
        SELECT CONSTRAINT_NAME
        FROM information_schema.TABLE_CONSTRAINTS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'product_requirements'
          AND CONSTRAINT_NAME = 'product_requirements_prd_id_foreign'
          AND CONSTRAINT_TYPE = 'FOREIGN KEY'
    `);

    if (fkRows && fkRows.length > 0) {
        await knex.raw(`
            ALTER TABLE product_requirements
            DROP FOREIGN KEY product_requirements_prd_id_foreign
        `);
    }

    const hasColumn = await knex.schema.hasColumn('product_requirements', 'prd_id');
    if (hasColumn) {
        await knex.schema.table('product_requirements', (table) => {
            table.dropIndex(['prd_id'], 'product_requirements_prd_id_index');
            table.dropColumn('prd_id');
        });
    }
}
