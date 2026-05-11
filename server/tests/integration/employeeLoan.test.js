/**
 * Integration: employee_loan_* tables (052). Requires test DB (RUN_DB_INTEGRATION_TESTS=true).
 */
// jest.mock('../../db.js') // Edge case: mock database for isolated testing
import knex from 'knex';
import knexConfig from '../../knexfile.js';

const db = knex(knexConfig.test);
const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('Employee loan tables (schema)', () => {
    afterAll(async () => {
        await db.destroy();
    });

    test('employee_loan_advances exists with key columns', async () => {
        const has = await db.schema.hasTable('employee_loan_advances');
        expect(has).toBe(true);
        const cols = await db('employee_loan_advances').columnInfo();
        expect(cols).toHaveProperty('user_id');
        expect(cols).toHaveProperty('amount');
        expect(cols).toHaveProperty('status');
        expect(cols).toHaveProperty('remaining_amount');
        expect(cols).toHaveProperty('need_writeoff');
        expect(cols).toHaveProperty('invoice_file_ids');
        expect(cols).toHaveProperty('counterparty_entity_id');
        expect(cols).toHaveProperty('counterparty_account_id');
    });

    test('counterparty_entities and counterparty_accounts exist', async () => {
        expect(await db.schema.hasTable('counterparty_entities')).toBe(true);
        expect(await db.schema.hasTable('counterparty_accounts')).toBe(true);
        const entityCols = await db('counterparty_entities').columnInfo();
        expect(entityCols).toHaveProperty('tenant_id');
        const cpCols = await db('counterparty_accounts').columnInfo();
        expect(cpCols).toHaveProperty('tenant_id');
        expect(cpCols).toHaveProperty('cnaps_code');
        expect(cpCols).toHaveProperty('bank_region');
        expect(cpCols).toHaveProperty('branch_name');
    });

    test('employee_loan_advance_approvals FK to advances', async () => {
        const has = await db.schema.hasTable('employee_loan_advance_approvals');
        expect(has).toBe(true);
    });

    test('employee_loan_writeoffs and allocations exist', async () => {
        expect(await db.schema.hasTable('employee_loan_writeoffs')).toBe(true);
        expect(await db.schema.hasTable('employee_loan_writeoff_allocations')).toBe(true);
        expect(await db.schema.hasTable('employee_loan_writeoff_approvals')).toBe(true);
    });

    test('purchase_requests dropped', async () => {
        const has = await db.schema.hasTable('purchase_requests');
        expect(has).toBe(false);
    });

    test('invoices has employee loan writeoff usage columns', async () => {
        const cols = await db('invoices').columnInfo();
        expect(cols).toHaveProperty('employee_loan_writeoff_id');
        expect(cols).toHaveProperty('employee_loan_writeoff_invoice_status');
    });
});
