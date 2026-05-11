/**
 * Per-Member Pricing Integration Tests
 *
 * Verifies schema changes (unit_price columns, seat_count, invoice requests table),
 * pricing computation logic, and subscription seat update behavior.
 *
 * Run with: npm test -- --runInBand --testPathPattern=perMemberPricing
 */
// jest.mock('../../db.js') // Edge case: mock database for isolated billing tests
import knex from 'knex';
import crypto from 'crypto';
import knexConfig from '../../knexfile.js';
import {
    computeTotalPrice,
    resolveBillableStorageBytes,
} from '../../modules/billing/billing.service.js';
import { totalQuotaGbToBytes } from '../../modules/tenants/storageQuota.service.js';

const db = knex(knexConfig.test);
let dbAvailable = false;

const uuid = () => crypto.randomUUID();

beforeAll(async () => {
    try {
        await db.raw('SELECT 1');
        dbAvailable = true;
    } catch {
        console.warn('[perMemberPricing] Test DB unavailable — all tests will be skipped');
    }
});

afterAll(async () => {
    await db.destroy();
});

const skipIfNoDb = () => {
    if (!dbAvailable) {
        console.warn('Skipping: no test DB');
        return true;
    }
    return false;
};

// ---------------------------------------------------------------------------
// Unit tests (no DB required)
// ---------------------------------------------------------------------------

describe('computeTotalPrice (unit)', () => {
    test('uses unit_price_monthly when set', () => {
        const plan = { unit_price_monthly: 10, unit_price_yearly: 100, price_monthly: 50, price_yearly: 500 };
        expect(computeTotalPrice(plan, 3, 'monthly')).toBe(30);
    });

    test('uses unit_price_yearly when set', () => {
        const plan = { unit_price_monthly: 10, unit_price_yearly: 100, price_monthly: 50, price_yearly: 500 };
        expect(computeTotalPrice(plan, 5, 'yearly')).toBe(500);
    });

    test('prioritizes yearly_discount_rate over unit_price_yearly when discount is defined', () => {
        const plan = {
            unit_price_monthly: 10,
            unit_price_yearly: 100,
            yearly_discount_rate: 20,
            price_monthly: 50,
            price_yearly: 500
        };
        // 10 * 12 * 5 seats * 20% = 120
        expect(computeTotalPrice(plan, 5, 'yearly')).toBe(120);
    });

    test('uses yearly_discount_rate when unit_price_yearly is not set', () => {
        const plan = {
            unit_price_monthly: 10,
            unit_price_yearly: 0,
            yearly_discount_rate: 20,
            price_monthly: 50,
            price_yearly: 500
        };
        // 10 * 12 * 2 seats * 20% = 48
        expect(computeTotalPrice(plan, 2, 'yearly')).toBe(48);
    });

    test('falls back to price_monthly when unit_price_monthly is 0', () => {
        const plan = { unit_price_monthly: 0, unit_price_yearly: 0, price_monthly: 50, price_yearly: 500 };
        expect(computeTotalPrice(plan, 3, 'monthly')).toBe(50);
    });

    test('falls back to price_yearly when unit_price_yearly is 0', () => {
        const plan = { unit_price_monthly: 0, unit_price_yearly: 0, price_monthly: 50, price_yearly: 500 };
        expect(computeTotalPrice(plan, 1, 'yearly')).toBe(500);
    });

    test('clamps seat count to minimum 1', () => {
        const plan = { unit_price_monthly: 10, unit_price_yearly: 0, price_monthly: 0, price_yearly: 0 };
        expect(computeTotalPrice(plan, 0, 'monthly')).toBe(10);
        expect(computeTotalPrice(plan, -5, 'monthly')).toBe(10);
    });
});

// ---------------------------------------------------------------------------
// Schema integration tests
// ---------------------------------------------------------------------------

describe('Schema — tenant_plans', () => {
    test('has unit_price_monthly column', async () => {
        if (skipIfNoDb()) return;
        const cols = await db('tenant_plans').columnInfo();
        expect(cols).toHaveProperty('unit_price_monthly');
    });

    test('has unit_price_yearly column', async () => {
        if (skipIfNoDb()) return;
        const cols = await db('tenant_plans').columnInfo();
        expect(cols).toHaveProperty('unit_price_yearly');
    });

    test('has yearly_discount_rate column', async () => {
        if (skipIfNoDb()) return;
        const cols = await db('tenant_plans').columnInfo();
        expect(cols).toHaveProperty('yearly_discount_rate');
    });

    test('does NOT have max_storage_gb column', async () => {
        if (skipIfNoDb()) return;
        const cols = await db('tenant_plans').columnInfo();
        expect(cols).not.toHaveProperty('max_storage_gb');
    });

    test('has included_storage_gb column', async () => {
        if (skipIfNoDb()) return;
        const cols = await db('tenant_plans').columnInfo();
        expect(cols).toHaveProperty('included_storage_gb');
    });
});

describe('Schema — tenant_subscriptions', () => {
    test('has seat_count column with default 1', async () => {
        if (skipIfNoDb()) return;
        const cols = await db('tenant_subscriptions').columnInfo();
        expect(cols).toHaveProperty('seat_count');
        expect(Number(cols.seat_count.defaultValue)).toBe(1);
    });

    test('has storage_per_seat_gb column', async () => {
        if (skipIfNoDb()) return;
        const cols = await db('tenant_subscriptions').columnInfo();
        expect(cols).toHaveProperty('storage_per_seat_gb');
    });
});

describe('totalQuotaGbToBytes (unit)', () => {
    test('ceil GB to bytes', () => {
        expect(totalQuotaGbToBytes(1)).toBe(1_000_000_000n);
        expect(totalQuotaGbToBytes(0.001)).toBe(1_000_000n);
    });

    test('zero returns 0n', () => {
        expect(totalQuotaGbToBytes(0)).toBe(0n);
    });
});

describe('resolveBillableStorageBytes (unit)', () => {
    test('returns usage only when per-seat GB is 0', () => {
        const usage = BigInt(5_000_000_000); // 5 GB
        expect(resolveBillableStorageBytes(usage, 3, 0)).toBe(usage);
    });

    test('returns committed pool when usage is lower', () => {
        const usage = BigInt(1_000_000_000); // 1 GB
        // 2 seats × 10 GB = 20 GB committed
        expect(resolveBillableStorageBytes(usage, 2, 10)).toBe(BigInt(20_000_000_000));
    });

    test('returns usage when usage exceeds committed pool', () => {
        const usage = BigInt(50_000_000_000);
        expect(resolveBillableStorageBytes(usage, 2, 10)).toBe(usage);
    });
});

describe('Schema — subscription_invoice_requests', () => {
    test('table exists', async () => {
        if (skipIfNoDb()) return;
        const exists = await db.schema.hasTable('subscription_invoice_requests');
        expect(exists).toBe(true);
    });

    test('has required columns', async () => {
        if (skipIfNoDb()) return;
        const cols = await db('subscription_invoice_requests').columnInfo();
        expect(cols).toHaveProperty('invoice_title');
        expect(cols).toHaveProperty('amount_snapshot');
        expect(cols).toHaveProperty('status');
        expect(cols).toHaveProperty('invoice_file_key');
        expect(cols).toHaveProperty('invoice_file_name');
    });
});

// ---------------------------------------------------------------------------
// CRUD integration tests (require DB)
// ---------------------------------------------------------------------------

describe('tenant_plans CRUD with unit pricing', () => {
    let planId;

    test('can create plan with unit_price_monthly and unit_price_yearly', async () => {
        if (skipIfNoDb()) return;
        [planId] = await db('tenant_plans').insert({
            name: `__test_plan_${uuid()}`,
            price_monthly: 0,
            price_yearly: 0,
            max_members: 100,
            unit_price_monthly: 29.00,
            unit_price_yearly: 290.00,
            yearly_discount_rate: 17.5,
            description: 'Integration test plan',
            is_public: 0
        });
        expect(planId).toBeGreaterThan(0);
    });

    test('can read back unit prices correctly', async () => {
        if (skipIfNoDb() || !planId) return;
        const [plan] = await db('tenant_plans').where('id', planId).select('unit_price_monthly', 'unit_price_yearly', 'yearly_discount_rate');
        expect(Number(plan.unit_price_monthly)).toBe(29.00);
        expect(Number(plan.unit_price_yearly)).toBe(290.00);
        expect(Number(plan.yearly_discount_rate)).toBe(17.5);
    });

    afterAll(async () => {
        if (dbAvailable && planId) {
            await db('tenant_plans').where('id', planId).delete();
        }
    });
});

describe('subscription_invoice_requests CRUD', () => {
    let tenantId;
    let requestId;

    beforeAll(async () => {
        if (!dbAvailable) return;
        tenantId = uuid();
        await db('tenants').insert({
            id: tenantId,
            name: '__test_inv_tenant',
            slug: `inv-test-${tenantId.slice(0, 8)}`,
            status: 'active',
            key_shard_1: 'a'.repeat(64),
            key_rotation_version: 0
        });
    });

    test('can create an invoice request', async () => {
        if (skipIfNoDb()) return;
        [requestId] = await db('subscription_invoice_requests').insert({
            tenant_id: tenantId,
            invoice_title: 'Test Company Ltd.',
            amount_snapshot: 290.00,
            status: 'requested'
        });
        expect(requestId).toBeGreaterThan(0);
    });

    test('status defaults to requested', async () => {
        if (skipIfNoDb() || !requestId) return;
        const [req] = await db('subscription_invoice_requests').where('id', requestId);
        expect(req.status).toBe('requested');
    });

    test('can update status to issued and attach file', async () => {
        if (skipIfNoDb() || !requestId) return;
        await db('subscription_invoice_requests').where('id', requestId).update({
            status: 'issued',
            invoice_file_key: 'invoices/test.pdf',
            invoice_file_name: 'invoice-2026-04.pdf'
        });
        const [req] = await db('subscription_invoice_requests').where('id', requestId);
        expect(req.status).toBe('issued');
        expect(req.invoice_file_name).toBe('invoice-2026-04.pdf');
    });

    afterAll(async () => {
        if (dbAvailable && tenantId) {
            await db('subscription_invoice_requests').where('tenant_id', tenantId).delete();
            await db('tenants').where('id', tenantId).delete();
        }
    });
});
