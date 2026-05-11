import { jest } from '@jest/globals';
import { quoteSubscriptionChange, normalizeCreditRechargeMillions } from '../../../../modules/billing/billing.service.js';

jest.mock('../../../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

const basePlan = {
    id: 2,
    name: 'Pro',
    unit_price_monthly: 100,
    unit_price_yearly: 1000,
    storage_unit_price_monthly: 1,
    storage_unit_price_yearly: 10,
    yearly_discount_rate: 0,
    included_storage_gb: 0,
};

describe('quoteSubscriptionChange bundled credit recharge', () => {
    test('normalizeCreditRechargeMillions caps at wallet max (10M units)', () => {
        expect(normalizeCreditRechargeMillions(3)).toBe(3);
        expect(normalizeCreditRechargeMillions(99)).toBe(10);
        expect(normalizeCreditRechargeMillions(0)).toBe(0);
        expect(normalizeCreditRechargeMillions(-1)).toBe(0);
    });

    test('adds creditTopupCny to totalDue for initial purchase', () => {
        const requested = {
            planId: 2,
            seatCount: 1,
            storagePerSeatGb: 0,
            billingCycle: 'monthly',
            creditRechargeMillions: 1,
        };
        const q = quoteSubscriptionChange(null, requested, basePlan);
        expect(q.breakdown.creditTopupCny).toBe(10_000);
        expect(q.breakdown.subscriptionDueBeforeCredit).toBe(100);
        expect(q.totalDue).toBe(10_100);
    });

    test('credit-only payment when subscription portion is zero (downgrade)', () => {
        const currentSub = {
            status: 'active',
            plan_id: 3,
            plan_name: 'Enterprise',
            seat_count: 5,
            storage_per_seat_gb: 10,
            billing_cycle: 'monthly',
            current_period_start: new Date(Date.now() - 86400000 * 10),
            current_period_end: new Date(Date.now() + 86400000 * 20),
            unit_price_monthly: 500,
            unit_price_yearly: 5000,
            storage_unit_price_monthly: 2,
            storage_unit_price_yearly: 20,
            yearly_discount_rate: 0,
            included_storage_gb: 0,
        };
        const cheapPlan = {
            ...basePlan,
            id: 1,
            unit_price_monthly: 50,
            unit_price_yearly: 500,
        };
        const requested = {
            planId: 1,
            seatCount: 2,
            storagePerSeatGb: 1,
            billingCycle: 'monthly',
            creditRechargeMillions: 0.5,
        };
        const q = quoteSubscriptionChange(currentSub, requested, cheapPlan);
        expect(q.changeType).toBe('downgrade');
        expect(q.breakdown.subscriptionDueBeforeCredit).toBe(0);
        expect(q.breakdown.creditTopupCny).toBe(5000);
        expect(q.totalDue).toBe(5000);
    });

    test('handles zero credit recharge', () => {
        const requested = {
            planId: 2,
            seatCount: 1,
            storagePerSeatGb: 0,
            billingCycle: 'monthly',
            creditRechargeMillions: 0,
        };
        const q = quoteSubscriptionChange(null, requested, basePlan);
        expect(q.breakdown.creditTopupCny).toBe(0);
    });

    test('handles negative credit recharge', () => {
        const requested = {
            planId: 2,
            seatCount: 1,
            storagePerSeatGb: 0,
            billingCycle: 'monthly',
            creditRechargeMillions: -5,
        };
        const q = quoteSubscriptionChange(null, requested, basePlan);
        expect(q.breakdown.creditTopupCny).toBe(0);
    });
});
