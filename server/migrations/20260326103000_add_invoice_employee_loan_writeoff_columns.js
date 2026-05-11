/**
 * Invoices: link to employee loan writeoffs (payment orders) for usage lifecycle:
 * in_flow while draft/submitted, posted when writeoff is posted; cleared on reject.
 */

export async function up(knex) {
    if (!(await knex.schema.hasColumn('invoices', 'employee_loan_writeoff_id'))) {
        await knex.schema.alterTable('invoices', (table) => {
            table.integer('employee_loan_writeoff_id').unsigned().nullable();
            table.string('employee_loan_writeoff_invoice_status', 32).nullable();
            table.index(['employee_loan_writeoff_id'], 'idx_invoices_el_writeoff_id');
            table.index(['employee_loan_writeoff_invoice_status'], 'idx_invoices_el_writeoff_status');
        });
    }

    try {
        await knex.raw(`
            ALTER TABLE \`invoices\`
            ADD CONSTRAINT \`invoices_el_writeoff_fk\`
            FOREIGN KEY (\`employee_loan_writeoff_id\`) REFERENCES \`employee_loan_writeoffs\` (\`id\`) ON DELETE SET NULL
        `);
    } catch (e) {
        const msg = String(e?.message || e || '');
        if (!/Duplicate|already exists|Duplicate foreign key/i.test(msg)) throw e;
    }
}

export async function down(knex) {
    try {
        await knex.raw('ALTER TABLE `invoices` DROP FOREIGN KEY `invoices_el_writeoff_fk`');
    } catch (e) {
        const msg = String(e?.message || e || '');
        if (!/check that column|Unknown|doesn't exist|does not exist/i.test(msg)) throw e;
    }

    if (await knex.schema.hasColumn('invoices', 'employee_loan_writeoff_id')) {
        await knex.schema.alterTable('invoices', (table) => {
            table.dropIndex(['employee_loan_writeoff_id'], 'idx_invoices_el_writeoff_id');
            table.dropIndex(['employee_loan_writeoff_invoice_status'], 'idx_invoices_el_writeoff_status');
            table.dropColumn('employee_loan_writeoff_id');
            table.dropColumn('employee_loan_writeoff_invoice_status');
        });
    }
}
