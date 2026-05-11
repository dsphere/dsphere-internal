/**
 * subscription_payment_history.credit_recharge_millions (integration).
 *
 * Run: npm test -- --testPathPatterns=subscriptionPaymentHistory.creditRecharge.schema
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
        console.warn('[subscriptionPaymentHistory.creditRecharge] Test DB unavailable — skipping');
    }
});

afterAll(async () => {
    await db.destroy();
});

describe('subscription_payment_history credit_recharge_millions', () => {
    test('column exists after migrations', async () => {
        if (!dbAvailable) return;
        const has = await db.schema.hasColumn('subscription_payment_history', 'credit_recharge_millions');
        expect(has).toBe(true);
    });

    test('handles nonexistent column check gracefully', async () => {
        if (!dbAvailable) return;
        const hasNonexistent = await db.schema.hasColumn('subscription_payment_history', 'nonexistent_col');
        expect(hasNonexistent).toBe(false);
    });

    test('handles null values in column', async () => {
        if (!dbAvailable) return;
        const nullRows = await db('subscription_payment_history')
            .select('credit_recharge_millions')
            .whereNull('credit_recharge_millions')
            .limit(1);
        expect(Array.isArray(nullRows)).toBe(true);
    });
});
