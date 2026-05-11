/**
 * subscription_invoice_requests.wallet_topup_order_id (integration).
 *
 * Run: npm test -- --testPathPatterns=subscriptionInvoiceRequests.walletTopup.schema
 */

import { jest } from '@jest/globals';
import knex from 'knex';

jest.mock('../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));
import knexConfig from '../../knexfile.js';

const db = knex(knexConfig.test);
let dbAvailable = false;

beforeAll(async () => {
    try {
        await db.raw('SELECT 1');
        dbAvailable = true;
    } catch {
        console.warn('[subscriptionInvoiceRequests.walletTopup] Test DB unavailable — skipping');
    }
});

afterAll(async () => {
    await db.destroy();
});

describe('subscription_invoice_requests wallet_topup_order_id', () => {
    test('column exists after migrations', async () => {
        if (!dbAvailable) return;
        const has = await db.schema.hasColumn('subscription_invoice_requests', 'wallet_topup_order_id');
        expect(has).toBe(true);
    });

    test('handles nonexistent column check gracefully', async () => {
        if (!dbAvailable) return;
        const hasNonexistent = await db.schema.hasColumn('subscription_invoice_requests', 'nonexistent_col');
        expect(hasNonexistent).toBe(false);
    });

    test('handles empty table name gracefully', async () => {
        if (!dbAvailable) return;
        const hasEmpty = await db.schema.hasColumn('', 'some_column');
        expect(hasEmpty).toBe(false);
    });
});
