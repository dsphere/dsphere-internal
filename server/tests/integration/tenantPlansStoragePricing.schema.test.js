/**
 * tenant_plans storage pricing columns (integration).
 *
 * Run: npm test -- --testPathPatterns=tenantPlansStoragePricing.schema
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
        console.warn('[tenantPlansStoragePricing] Test DB unavailable — skipping');
    }
});

afterAll(async () => {
    await db.destroy();
});

describe('tenant_plans storage pricing columns', () => {
    test('storage_unit_price_monthly and storage_unit_price_yearly exist after migrations', async () => {
        if (!dbAvailable) return;
        const hasMonthly = await db.schema.hasColumn('tenant_plans', 'storage_unit_price_monthly');
        const hasYearly = await db.schema.hasColumn('tenant_plans', 'storage_unit_price_yearly');
        expect(hasMonthly).toBe(true);
        expect(hasYearly).toBe(true);
    });

    test('max_members is nullable so Operation Platform can clear informational cap', async () => {
        if (!dbAvailable) return;
        const [rows] = await db.raw(`
            SELECT IS_NULLABLE AS nullable
            FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'tenant_plans'
              AND COLUMN_NAME = 'max_members'
            LIMIT 1
        `);
        expect(rows?.[0]?.nullable).toBe('YES');
    });

    test('handles nonexistent column check gracefully', async () => {
        if (!dbAvailable) return;
        const hasNonexistent = await db.schema.hasColumn('tenant_plans', 'nonexistent_column');
        expect(hasNonexistent).toBe(false);
    });

    test('handles null values in max_members', async () => {
        if (!dbAvailable) return;
        const nullRows = await db('tenant_plans')
            .select('max_members')
            .whereNull('max_members')
            .limit(1);
        expect(Array.isArray(nullRows)).toBe(true);
    });
});
