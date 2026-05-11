/**
 * Add invoice linkage metadata to employee_loan_advances:
 * - need_writeoff: whether this advance still needs writeoff flow
 * - invoice_file_ids: selected invoice record ids
 */
export async function up(knex) {
    const hasTable = await knex.schema.hasTable('employee_loan_advances');
    if (!hasTable) return;

    const hasNeedWriteoff = await knex.schema.hasColumn('employee_loan_advances', 'need_writeoff');
    if (!hasNeedWriteoff) {
        await knex.schema.alterTable('employee_loan_advances', (table) => {
            table.boolean('need_writeoff').notNullable().defaultTo(true);
        });
    }

    const hasInvoiceFileIds = await knex.schema.hasColumn('employee_loan_advances', 'invoice_file_ids');
    if (!hasInvoiceFileIds) {
        await knex.schema.alterTable('employee_loan_advances', (table) => {
            table.json('invoice_file_ids').nullable();
        });
    }
}

export async function down(knex) {
    const hasTable = await knex.schema.hasTable('employee_loan_advances');
    if (!hasTable) return;

    const hasInvoiceFileIds = await knex.schema.hasColumn('employee_loan_advances', 'invoice_file_ids');
    if (hasInvoiceFileIds) {
        await knex.schema.alterTable('employee_loan_advances', (table) => {
            table.dropColumn('invoice_file_ids');
        });
    }

    const hasNeedWriteoff = await knex.schema.hasColumn('employee_loan_advances', 'need_writeoff');
    if (hasNeedWriteoff) {
        await knex.schema.alterTable('employee_loan_advances', (table) => {
            table.dropColumn('need_writeoff');
        });
    }
}
