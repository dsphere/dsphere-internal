/**
 * Billing Service — subscription lifecycle management.
 *
 * Wraps tenant subscription CRUD operations.
 * External payment integrations (Stripe etc.) plug in via BILLING_WEBHOOK_SECRET
 * and update these records through the webhook handler.
 */

import { randomUUID } from 'crypto';
import pool from '../../db.js';
import { isAlipayConfigured, alipayPagePayUrl } from './alipayClient.js';
import feishuClient from '../feishu/feishu.client.js';
import { grantWalletCreditsForBundledSubscriptionPayment } from '../wallet/wallet.service.js';

const PLAN_DISPLAY_FEATURE_PREFIX = 'display_feature__';

/** Align with wallet MAX_TOPUP_CNY — max CNY for a single bundled credit recharge line item. */
const CREDIT_RECHARGE_CNY_PER_MILLION = 10_000;
const MAX_CREDIT_RECHARGE_CNY = 100_000;

/**
 * @param {unknown} value
 * @returns {number} millions of credits, capped (4 dp)
 */
export function normalizeCreditRechargeMillions(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const maxMillions = MAX_CREDIT_RECHARGE_CNY / CREDIT_RECHARGE_CNY_PER_MILLION;
    const capped = Math.min(n, maxMillions);
    return Math.round(capped * 10_000) / 10_000;
}

/**
 * Get the current active subscription for a tenant.
 * @param {string} tenantId
 */
export async function getActiveSubscription(tenantId) {
    const [rows] = await pool.execute(
        `SELECT ts.*, tp.name AS plan_name, tp.price_monthly, tp.price_yearly,
                tp.max_members, tp.unit_price_monthly, tp.unit_price_yearly,
                tp.storage_unit_price_monthly, tp.storage_unit_price_yearly, tp.yearly_discount_rate,
                tp.included_storage_gb
         FROM tenant_subscriptions ts
         JOIN tenant_plans tp ON tp.id = ts.plan_id
         WHERE ts.tenant_id = ? AND ts.status IN ('active', 'trial')
         ORDER BY ts.current_period_end DESC LIMIT 1`,
        [tenantId]
    );
    return rows[0] || null;
}

/**
 * Determine the type of subscription change by comparing current state to requested config.
 *
 * @param {Object|null} currentSub - Current active subscription row (with plan join), or null
 * @param {{ planId: number, seatCount: number, storagePerSeatGb: number, billingCycle: string }} requested
 * @param {Object} [plan] - Target plan row from tenant_plans (used for cross-plan price comparison)
 * @returns {'initial'|'renew'|'add_seats'|'add_storage'|'add_capacity'|'upgrade'|'downgrade'}
 */
export function determineChangeType(currentSub, requested, plan) {
    if (!currentSub || currentSub.status === 'cancelled') return 'initial';

    const now = new Date();
    const periodEnd = currentSub.current_period_end ? new Date(currentSub.current_period_end) : null;
    if (periodEnd && periodEnd <= now) return 'initial';

    const curSeats = Number(currentSub.seat_count) || 1;
    const curStorage = Number(currentSub.storage_per_seat_gb) || 0;
    const curPlan = Number(currentSub.plan_id);

    const reqSeats = Number(requested.seatCount) || 1;
    const reqStorage = Number(requested.storagePerSeatGb) || 0;
    const reqPlan = Number(requested.planId);

    if (reqPlan !== curPlan) {
        const curUnitPrice = Number(currentSub.unit_price_monthly) || 0;
        const newUnitPrice = plan ? Number(plan.unit_price_monthly) || 0 : 0;
        if (newUnitPrice && curUnitPrice) {
            return newUnitPrice > curUnitPrice ? 'upgrade' : 'downgrade';
        }
        return reqPlan > curPlan ? 'upgrade' : 'downgrade';
    }

    const seatsUp = reqSeats > curSeats;
    const seatsDown = reqSeats < curSeats;
    const storageUp = reqStorage > curStorage;
    const storageDown = reqStorage < curStorage;

    if (!seatsUp && !seatsDown && !storageUp && !storageDown) return 'renew';

    const anyDown = seatsDown || storageDown;
    const anyUp = seatsUp || storageUp;
    if (anyDown && !anyUp) return 'downgrade';

    if (seatsUp && storageUp) return 'add_capacity';
    if (seatsUp) return 'add_seats';
    if (storageUp) return 'add_storage';

    return 'downgrade';
}

/**
 * Calculate proration amounts for a mid-cycle subscription change.
 * @param {Object} currentSub - Active subscription row (with plan join fields)
 * @param {{ seatCount: number, storagePerSeatGb: number, billingCycle: string }} requested
 * @returns {{ ratio: number, remainingDays: number, totalDays: number,
 *             seatDelta: number, storageDeltaGb: number,
 *             seatProration: number, storageProration: number, totalDue: number }}
 */
export function calculateProration(currentSub, requested) {
    const now = new Date();
    const periodStart = new Date(currentSub.current_period_start);
    const periodEnd = new Date(currentSub.current_period_end);
    const totalDays = Math.max(1, Math.round((periodEnd - periodStart) / 86400000));
    const remainingDays = Math.max(0, Math.ceil((periodEnd - now) / 86400000));
    const ratio = remainingDays / totalDays;

    const curSeats = Number(currentSub.seat_count) || 1;
    const reqSeats = Number(requested.seatCount) || 1;
    const seatDelta = Math.max(0, reqSeats - curSeats);

    const isYearly = (requested.billingCycle || currentSub.billing_cycle) === 'yearly';
    const seatUnitPrice = isYearly
        ? Number(currentSub.unit_price_yearly || 0)
        : Number(currentSub.unit_price_monthly || 0);
    const discountRate = isYearly ? Number(currentSub.yearly_discount_rate || 0) : 0;
    const discountMultiplier = discountRate > 0 ? (1 - discountRate / 100) : 1;

    const seatProration = Math.round(seatDelta * seatUnitPrice * discountMultiplier * ratio * 100) / 100;

    const curStorage = Number(currentSub.storage_per_seat_gb) || 0;
    const reqStorage = Number(requested.storagePerSeatGb) || 0;
    const curTotalGb = curSeats * curStorage;
    const reqTotalGb = reqSeats * reqStorage;
    const includedGb = Number(currentSub.included_storage_gb) || 0;
    const storageDeltaGb = Math.max(0, (reqTotalGb - includedGb) - Math.max(0, curTotalGb - includedGb));

    const storageUnitPrice = isYearly
        ? Number(currentSub.storage_unit_price_yearly || 0)
        : Number(currentSub.storage_unit_price_monthly || 0);
    const storageProration = Math.round(storageDeltaGb * storageUnitPrice * ratio * 100) / 100;

    const totalDue = Math.round((seatProration + storageProration) * 100) / 100;

    return {
        ratio: Math.round(ratio * 10000) / 10000,
        remainingDays,
        totalDays,
        seatDelta,
        storageDeltaGb,
        seatProration,
        storageProration,
        totalDue,
    };
}

/**
 * Single source of truth for subscription pricing.
 * All paths (preview, alipay-qr, changePlan) MUST call this.
 *
 * @param {Object|null} currentSub - from getActiveSubscription (with plan join)
 * @param {{ planId: number, seatCount: number, storagePerSeatGb: number, billingCycle: string, creditRechargeMillions?: number }} requested
 * @param {Object} plan - target plan row from tenant_plans
 * @returns {{ changeType, totalDue, prorationRatio, breakdown, effectiveImmediately, billingNote }}
 */
export function quoteSubscriptionChange(currentSub, requested, plan) {
    const changeType = determineChangeType(currentSub, requested, plan);

    const seats = Math.max(1, Number(requested.seatCount) || 1);
    const perSeatGb = Math.max(0, Number(requested.storagePerSeatGb) || 0);
    const isYearly = requested.billingCycle === 'yearly';

    const seatUnit = isYearly ? Number(plan.unit_price_yearly || 0) : Number(plan.unit_price_monthly || 0);
    const discountRate = isYearly ? Number(plan.yearly_discount_rate || 0) : 0;
    const discountMul = discountRate > 0 ? (1 - discountRate / 100) : 1;
    const seatSubtotal = Math.round(seats * seatUnit * discountMul * 100) / 100;

    const totalStorageGb = seats * perSeatGb;
    const includedGb = Number(plan.included_storage_gb || 0);
    const billableStorageGb = Math.max(0, totalStorageGb - includedGb);
    const storageUnit = isYearly
        ? Number(plan.storage_unit_price_yearly || 0)
        : Number(plan.storage_unit_price_monthly || 0);
    const storageSubtotal = Math.round(billableStorageGb * storageUnit * 100) / 100;

    const fullPrice = Math.round((seatSubtotal + storageSubtotal) * 100) / 100;

    const creditRechargeMillions = normalizeCreditRechargeMillions(requested.creditRechargeMillions);
    const creditTopupCny = Math.round(creditRechargeMillions * CREDIT_RECHARGE_CNY_PER_MILLION * 100) / 100;

    let subscriptionDue = 0;
    let prorationRatio = null;
    let effectiveImmediately = true;

    if (changeType === 'downgrade') {
        subscriptionDue = 0;
        effectiveImmediately = false;
    } else if (changeType === 'add_seats' || changeType === 'add_storage' || changeType === 'add_capacity') {
        const proration = calculateProration(currentSub, requested);
        subscriptionDue = proration.totalDue;
        prorationRatio = proration.ratio;
    } else if (changeType === 'renew') {
        subscriptionDue = fullPrice;
        effectiveImmediately = false;
    } else {
        subscriptionDue = fullPrice;
    }

    const totalDue = Math.round((subscriptionDue + creditTopupCny) * 100) / 100;

    const billingNote = buildBillingNoteForQuote(changeType, prorationRatio, currentSub, requested, plan, {
        creditRechargeMillions,
        creditTopupCny,
    });

    return {
        changeType,
        totalDue,
        prorationRatio,
        breakdown: {
            seatSubtotal,
            storageSubtotal,
            discount: discountRate,
            billableStorageGb,
            fullPrice,
            subscriptionDueBeforeCredit: subscriptionDue,
            creditRechargeMillions,
            creditTopupCny,
        },
        effectiveImmediately,
        billingNote,
    };
}

function buildBillingNoteForQuote(ct, ratio, currentSub, requested, plan, credit = null) {
    const parts = [];
    if (ct === 'upgrade' || ct === 'downgrade') {
        const prevName = currentSub?.plan_name || '—';
        const newName = plan?.name || '—';
        parts.push(`套餐：${prevName} → ${newName}`);
    }
    const prevSeats = currentSub ? Number(currentSub.seat_count) || 1 : null;
    const newSeats = Number(requested.seatCount) || 1;
    if ((ct === 'add_seats' || ct === 'add_capacity' || ct === 'upgrade' || ct === 'downgrade') && prevSeats != null) {
        const delta = newSeats - prevSeats;
        parts.push(`席位：${prevSeats} → ${newSeats}（${delta > 0 ? '+' : ''}${delta}）`);
    }
    const prevStorage = currentSub ? Number(currentSub.storage_per_seat_gb) || 0 : null;
    const newStorage = Number(requested.storagePerSeatGb) || 0;
    if ((ct === 'add_storage' || ct === 'add_capacity' || ct === 'upgrade' || ct === 'downgrade') && prevStorage != null) {
        parts.push(`存储/席位：${prevStorage} GB → ${newStorage} GB`);
    }
    if (ct === 'add_seats' || ct === 'add_storage' || ct === 'add_capacity') {
        const pct = ratio != null ? `${(ratio * 100).toFixed(1)}%` : '';
        parts.push(`按剩余周期比例计费${pct ? `（${pct}）` : ''}，仅收增量差额`);
    } else if (ct === 'upgrade') {
        parts.push('按新套餐全额收费，立即生效');
    } else if (ct === 'downgrade') {
        parts.push('无需付款，下个周期生效');
    } else if (ct === 'renew') {
        parts.push('同配置全额续期，到期后开始新周期');
    } else {
        parts.push('全额开通');
    }
    if (credit?.creditTopupCny > 0 && credit?.creditRechargeMillions > 0) {
        parts.push(`积分加购：${credit.creditRechargeMillions} 百万积分（¥${Number(credit.creditTopupCny).toFixed(2)}）`);
    }
    return parts.join('；');
}

/**
 * Get all plans available for upgrade / subscription UI.
 * Includes every `is_public = 1` tier plus the canonical `free` row even when `is_public = 0`
 * (seed_default_tenant inserts free as non-public so it is not a "sellable" SKU on external pricing,
 * but the in-app /subscription page still needs at least the free tier to render).
 */
export async function getPublicPlans() {
    const [rows] = await pool.execute(
        `SELECT id, name, price_monthly, price_yearly, max_members,
                unit_price_monthly, unit_price_yearly,
                storage_unit_price_monthly, storage_unit_price_yearly,
                yearly_discount_rate, description, is_public, included_storage_gb,
                created_at, updated_at
         FROM tenant_plans
         WHERE is_public = 1 OR LOWER(name) = 'free'
         ORDER BY unit_price_monthly ASC`
    );
    if (!rows.length) return rows;
    const placeholders = rows.map(() => '?').join(', ');
    const [featureRows] = await pool.execute(
        `SELECT plan_id, feature_key, value
         FROM tenant_plan_features
         WHERE plan_id IN (${placeholders}) AND feature_key LIKE ?
         ORDER BY id ASC`,
        [...rows.map((row) => Number(row.id)), `${PLAN_DISPLAY_FEATURE_PREFIX}%`]
    );

    const featuresByPlanId = new Map();
    featureRows.forEach((row) => {
        const planId = Number(row?.plan_id || 0);
        if (!featuresByPlanId.has(planId)) featuresByPlanId.set(planId, []);
        let parsed = row?.value;
        if (typeof parsed === 'string') {
            try { parsed = JSON.parse(parsed); } catch { /* keep original raw string */ }
        }
        const featureKey = String(row?.feature_key || '');
        const label = typeof parsed?.label === 'string' && parsed.label.trim()
            ? parsed.label.trim()
            : featureKey.replace(PLAN_DISPLAY_FEATURE_PREFIX, '').replace(/_/g, ' ').trim();
        const enabled = parsed?.enabled !== false;
        featuresByPlanId.get(planId).push({ feature_key: featureKey, label, enabled });
    });

    return rows.map((row) => ({
        ...row,
        display_features: featuresByPlanId.get(Number(row.id)) || []
    }));
}

/**
 * List tenant purchase/payment history records (newest first).
 * @param {string} tenantId
 */
export async function getTenantPurchaseHistory(tenantId) {
    const [rows] = await pool.execute(
        `SELECT sph.*
         FROM subscription_payment_history sph
         WHERE sph.tenant_id = ?
         ORDER BY sph.created_at DESC`,
        [tenantId]
    );
    return rows;
}

/**
 * Change a tenant's plan (admin or self-service upgrade/downgrade).
 * Creates a new subscription row; does NOT cancel the existing one synchronously
 * (let the webhook do that for real billing integrations).
 *
 * @param {{ tenantId: string, planId: number, billingCycle?: string, trialDays?: number, storagePerSeatGb?: number }} opts
 */
export async function changePlan({
    tenantId,
    planId,
    billingCycle = 'monthly',
    seatCount = 1,
    trialDays = 0,
    storagePerSeatGb = 0,
}) {
    const seats = Math.max(1, Number(seatCount) || 1);
    const perSeatGb = Math.max(0, Number(storagePerSeatGb) || 0);
    const cycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';

    const currentSub = await getActiveSubscription(tenantId);

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        const [[plan]] = await conn.execute(
            `SELECT id, name, unit_price_monthly, unit_price_yearly, storage_unit_price_monthly, storage_unit_price_yearly,
                    yearly_discount_rate, price_monthly, price_yearly, included_storage_gb
             FROM tenant_plans WHERE id = ? LIMIT 1`,
            [planId]
        );
        if (!plan) throw new Error('Plan not found');

        const requested = { planId: Number(planId), seatCount: seats, storagePerSeatGb: perSeatGb, billingCycle: cycle };
        const quote = quoteSubscriptionChange(currentSub, requested, plan);

        const prevSeats = currentSub ? Number(currentSub.seat_count) : null;
        const prevStorage = currentSub ? Number(currentSub.storage_per_seat_gb) : null;
        const prevPlanId = currentSub ? Number(currentSub.plan_id) : null;

        let subscriptionId;
        const isInPlaceUpdate = ['add_seats', 'add_storage', 'add_capacity'].includes(quote.changeType) && currentSub;

        if (isInPlaceUpdate) {
            await conn.execute(
                `UPDATE tenant_subscriptions SET seat_count = ?, storage_per_seat_gb = ?, updated_at = NOW() WHERE id = ?`,
                [seats, perSeatGb, currentSub.id]
            );
            subscriptionId = currentSub.id;
        } else {
            const [existingSubs] = await conn.execute(
                `SELECT current_period_end FROM tenant_subscriptions
                 WHERE tenant_id = ? AND status NOT IN ('cancelled')
                 ORDER BY current_period_end DESC LIMIT 1`,
                [tenantId]
            );
            const now = new Date();
            const existingEnd = existingSubs[0]?.current_period_end ? new Date(existingSubs[0].current_period_end) : null;
            const periodStart = (quote.changeType === 'renew' && existingEnd && existingEnd > now) ? existingEnd : now;

            await conn.execute(
                "UPDATE tenant_subscriptions SET status = 'cancelled', updated_at = NOW() WHERE tenant_id = ? AND status NOT IN ('cancelled')",
                [tenantId]
            );

            subscriptionId = randomUUID();
            const trialEndsAt = trialDays > 0 ? new Date(periodStart.getTime() + trialDays * 86400000) : null;
            const periodEnd = new Date(periodStart.getTime() + (cycle === 'yearly' ? 365 : 30) * 86400000);

            await conn.execute(
                `INSERT INTO tenant_subscriptions
                 (id, tenant_id, plan_id, status, billing_cycle, seat_count, storage_per_seat_gb, trial_ends_at, current_period_start, current_period_end, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [subscriptionId, tenantId, planId, trialDays > 0 ? 'trial' : 'active', cycle, seats, perSeatGb, trialEndsAt, periodStart, periodEnd]
            );
        }

        const changePlanSubDue = Number(quote.breakdown?.subscriptionDueBeforeCredit ?? quote.totalDue);
        const changePlanProrationAmount = quote.prorationRatio != null ? changePlanSubDue : null;

        await conn.execute(
            `INSERT INTO subscription_payment_history
             (tenant_id, subscription_id, plan_id, billing_cycle, seat_count, storage_per_seat_gb,
              unit_price_monthly, unit_price_yearly, yearly_discount_rate, total_amount, currency, status,
              change_type, previous_seat_count, previous_storage_per_seat_gb, previous_plan_id,
              proration_ratio, proration_amount, credit_recharge_millions,
              paid_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CNY', 'paid', ?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), NOW())`,
            [
                tenantId, subscriptionId, Number(plan.id), cycle, seats, perSeatGb,
                Number(plan.unit_price_monthly || 0), Number(plan.unit_price_yearly || 0),
                Number(plan.yearly_discount_rate || 0), Number(quote.totalDue),
                quote.changeType, prevSeats, prevStorage, prevPlanId,
                quote.prorationRatio, changePlanProrationAmount,
                null,
            ]
        );

        await conn.execute('UPDATE tenants SET plan_id = ?, updated_at = NOW() WHERE id = ?', [planId, tenantId]);

        await conn.commit();
        return { subscriptionId };
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}

/**
 * Update seat count and/or billing cycle for the current active subscription.
 * @param {{ tenantId: string, seatCount?: number, billingCycle?: string, storagePerSeatGb?: number }} opts
 */
export async function updateSubscriptionSeats({ tenantId, seatCount, billingCycle, storagePerSeatGb }) {
    const updates = [];
    const vals = [];

    if (seatCount !== undefined) {
        updates.push('seat_count = ?');
        vals.push(Math.max(1, Number(seatCount) || 1));
    }
    if (billingCycle !== undefined && ['monthly', 'yearly'].includes(billingCycle)) {
        updates.push('billing_cycle = ?');
        vals.push(billingCycle);
    }
    if (storagePerSeatGb !== undefined) {
        updates.push('storage_per_seat_gb = ?');
        vals.push(Math.max(0, Number(storagePerSeatGb) || 0));
    }
    if (!updates.length) return null;

    updates.push('updated_at = NOW()');
    vals.push(tenantId);

    await pool.execute(
        `UPDATE tenant_subscriptions SET ${updates.join(', ')}
         WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 1`,
        vals
    );

    const updatedSub = await getActiveSubscription(tenantId);
    if (updatedSub) {
        await pool.execute(
            `INSERT INTO subscription_payment_history
             (tenant_id, subscription_id, plan_id, billing_cycle, seat_count, storage_per_seat_gb,
              unit_price_monthly, unit_price_yearly, yearly_discount_rate, total_amount, currency, status,
              change_type, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'CNY', 'paid', 'internal_adjustment', NOW(), NOW())`,
            [
                tenantId,
                updatedSub.id || null,
                updatedSub.plan_id || null,
                String(updatedSub.billing_cycle || 'monthly'),
                Number(updatedSub.seat_count || 1),
                Number(updatedSub.storage_per_seat_gb ?? 0),
                Number(updatedSub.unit_price_monthly || 0),
                Number(updatedSub.unit_price_yearly || 0),
                Number(updatedSub.yearly_discount_rate || 0),
            ]
        );
    }

    return updatedSub;
}

/**
 * Cancel a subscription.
 * @param {string} tenantId
 * @param {string} subscriptionId
 */
export async function cancelSubscription(tenantId, subscriptionId) {
    const [result] = await pool.execute(
        "UPDATE tenant_subscriptions SET status = 'cancelled', updated_at = NOW() WHERE id = ? AND tenant_id = ?",
        [subscriptionId, tenantId]
    );
    return result.affectedRows > 0;
}

/**
 * Handle an incoming webhook event from a billing provider.
 * Maps provider-specific event types to subscription state changes.
 *
 * @param {{ eventType: string, data: object, externalBillingId?: string }} opts
 */
export async function handleBillingWebhook({ eventType, data, externalBillingId }) {
    switch (eventType) {
        case 'subscription.activated':
        case 'invoice.paid': {
            const tenantId = data?.metadata?.tenantId || data?.tenant_id;
            const subscriptionId = data?.metadata?.subscriptionId;
            if (!tenantId) break;
            await pool.execute(
                `UPDATE tenant_subscriptions
                 SET status = 'active',
                     external_billing_id = COALESCE(?, external_billing_id),
                     current_period_end = COALESCE(?, current_period_end),
                     updated_at = NOW()
                 WHERE tenant_id = ? AND (id = ? OR 1=1)
                 ORDER BY created_at DESC LIMIT 1`,
                [externalBillingId || null, data?.current_period_end || null, tenantId, subscriptionId || '']
            );
            break;
        }
        case 'subscription.cancelled':
        case 'invoice.payment_failed': {
            const tenantId = data?.metadata?.tenantId || data?.tenant_id;
            if (!tenantId) break;
            const newStatus = eventType === 'subscription.cancelled' ? 'cancelled' : 'past_due';
            await pool.execute(
                "UPDATE tenant_subscriptions SET status = ?, updated_at = NOW() WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 1",
                [newStatus, tenantId]
            );
            break;
        }
        default:
            console.log('[billing] Unhandled webhook event:', eventType);
    }
}

/**
 * Check whether the tenant may add another member.
 * Uses the latest non-cancelled subscription row: effective cap is min(purchased seat_count, plan max_members)
 * when max_members is set; otherwise purchased seat_count only. Minimum purchased seats is 1.
 * If there is no qualifying subscription, returns allowed: true (legacy / non-billing tenants).
 *
 * @returns {{ allowed: boolean, current: number, max: number | null }}
 */
export async function checkMemberLimit(tenantId) {
    if (!tenantId) {
        return { allowed: true, current: 0, max: null };
    }

    const [subRows] = await pool.execute(
        `SELECT ts.seat_count, tp.max_members
         FROM tenant_subscriptions ts
         INNER JOIN tenant_plans tp ON tp.id = ts.plan_id
         WHERE ts.tenant_id = ?
           AND ts.status <> 'cancelled'
         ORDER BY ts.created_at DESC
         LIMIT 1`,
        [tenantId]
    );
    const sub = subRows[0];

    const [countRows] = await pool.execute(
        'SELECT COUNT(*) AS cnt FROM users WHERE tenant_id = ?',
        [tenantId]
    );
    const current = Number(countRows[0]?.cnt || 0);

    if (!sub) {
        return { allowed: true, current, max: null };
    }

    const purchasedSeats = Math.max(1, Number(sub.seat_count) || 1);
    const planMaxRaw = sub.max_members;
    const planMax =
        planMaxRaw != null && planMaxRaw !== '' && Number.isFinite(Number(planMaxRaw))
            ? Number(planMaxRaw)
            : null;
    const cap =
        planMax != null && planMax > 0 ? Math.min(purchasedSeats, planMax) : purchasedSeats;

    const allowed = current < cap;
    return { allowed, current, max: cap };
}

/**
 * Compute the total price for a given plan + seat count + billing cycle.
 * Uses unit_price_monthly / unit_price_yearly if set, falls back to price_monthly / price_yearly.
 * @param {{ unitPriceMonthly: number, unitPriceYearly: number, priceMonthly: number, priceYearly: number }} plan
 * @param {number} seatCount
 * @param {'monthly'|'yearly'} billingCycle
 * @returns {number}
 */
/** Decimal GB (bytes / 1e9) for storage metering. */
export function bytesToBillableGb(storageBytes) {
    const n = typeof storageBytes === 'bigint' ? storageBytes : BigInt(String(storageBytes || '0'));
    return Number(n) / 1e9;
}

/**
 * Billable bytes for storage pricing: max(actual usage, seats × per-seat GB) when per-seat GB > 0; else usage only.
 * @param {bigint|number|string} usageBytes
 * @param {number} seatCount
 * @param {number|string|null|undefined} storagePerSeatGb
 * @returns {bigint}
 */
export function resolveBillableStorageBytes(usageBytes, seatCount, storagePerSeatGb) {
    const usage = typeof usageBytes === 'bigint' ? usageBytes : BigInt(String(usageBytes || '0'));
    const seats = Math.max(1, Number(seatCount) || 1);
    const perSeat = Math.max(0, Number(storagePerSeatGb) || 0);
    if (perSeat <= 0) return usage;
    const committedGb = seats * perSeat;
    const committedBytes = BigInt(Math.ceil(committedGb * 1e9));
    return usage > committedBytes ? usage : committedBytes;
}

/**
 * Storage line item: ¥ per GB × billable GB, parallel rules to seat yearly discount when yearly storage rate unset.
 * @param {object} plan — rows from tenant_plans or joined subscription
 * @param {bigint|number|string} storageBytes
 * @param {'monthly'|'yearly'} billingCycle
 */
export function computeStorageTotalPrice(plan, storageBytes, billingCycle) {
    const gb = bytesToBillableGb(storageBytes);
    if (gb <= 0) return 0;

    const storageMonthly = Number(plan.storage_unit_price_monthly ?? 0);
    const storageYearly = Number(plan.storage_unit_price_yearly ?? 0);
    const yearlyDiscountRate = Math.min(100, Math.max(0, Number(plan.yearly_discount_rate || 0)));

    if (billingCycle === 'yearly') {
        if (storageYearly > 0) return Number((gb * storageYearly).toFixed(2));
        if (storageMonthly > 0 && yearlyDiscountRate > 0) {
            const yearlyBase = storageMonthly * 12 * gb;
            return Number((yearlyBase * (yearlyDiscountRate / 100)).toFixed(2));
        }
        if (storageMonthly > 0) return Number((storageMonthly * 12 * gb).toFixed(2));
        return 0;
    }
    if (storageMonthly > 0) return Number((gb * storageMonthly).toFixed(2));
    return 0;
}

/**
 * @param {object} plan
 * @param {number} seatCount
 * @param {'monthly'|'yearly'} billingCycle
 * @param {bigint|number|string} storageBytes — already-resolved billable bytes (or raw usage if no per-seat commit)
 */
export function computeFullSubscriptionTotal(plan, seatCount, billingCycle, storageBytes) {
    const seats = computeTotalPrice(plan, seatCount, billingCycle);
    const storage = computeStorageTotalPrice(plan, storageBytes, billingCycle);
    return Number((seats + storage).toFixed(2));
}

export function computeTotalPrice(plan, seatCount, billingCycle) {
    const seats = Math.max(1, Number(seatCount) || 1);
    const unitMonthly = Number(plan.unit_price_monthly || 0);
    const unitYearly = Number(plan.unit_price_yearly || 0);
    const yearlyDiscountRate = Math.min(100, Math.max(0, Number(plan.yearly_discount_rate || 0)));

    if (billingCycle === 'yearly') {
        if (unitMonthly > 0 && yearlyDiscountRate > 0) {
            const yearlyBase = unitMonthly * 12 * seats;
            const discounted = yearlyBase * (yearlyDiscountRate / 100);
            return Number(discounted.toFixed(2));
        }
        if (unitYearly > 0) return unitYearly * seats;
        if (unitMonthly > 0) {
            return Number((unitMonthly * 12 * seats).toFixed(2));
        }
        return Number(plan.price_yearly || 0);
    }
    return unitMonthly > 0 ? unitMonthly * seats : Number(plan.price_monthly || 0);
}

/**
 * Server-side subscription payment QR payload. Amount is always derived server-side.
 *
 * When ALIPAY_APP_ID / ALIPAY_PRIVATE_KEY / ALIPAY_PUBLIC_KEY are all set:
 *   - Calls alipay.trade.precreate and returns the real QR URL.
 *   - Saves a 'pending' subscription_payment_history row (activated via notify / poll).
 *
 * Fallback (any credential missing):
 *   - If ALIPAY_SUBSCRIPTION_QR_CODE env var is set, uses it as a template.
 *   - Otherwise returns a JSON intent string for local testing.
 *
 * @param {{ tenantId: string, planId: number, billingCycle?: string, seatCount?: number, storagePerSeatGb?: number }} opts
 * @returns {Promise<{ orderId: string, totalAmount: number, qrContent: string }>}
 */
export async function buildSubscriptionAlipayQrIntent({
    tenantId,
    planId,
    billingCycle = 'monthly',
    seatCount = 1,
    storagePerSeatGb = 0,
    creditRechargeMillions = 0,
}) {
    const seats = Math.max(1, Number(seatCount) || 1);
    const perSeatGb = Math.max(0, Number(storagePerSeatGb) || 0);
    const cycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';

    const [[plan]] = await pool.execute(
        `SELECT id, name, unit_price_monthly, unit_price_yearly, storage_unit_price_monthly, storage_unit_price_yearly,
                yearly_discount_rate, price_monthly, price_yearly, included_storage_gb
         FROM tenant_plans WHERE id = ? LIMIT 1`,
        [planId]
    );
    if (!plan) throw new Error('Plan not found');

    const currentSub = await getActiveSubscription(tenantId);
    const requested = {
        planId: Number(planId),
        seatCount: seats,
        storagePerSeatGb: perSeatGb,
        billingCycle: cycle,
        creditRechargeMillions,
    };
    const quote = quoteSubscriptionChange(currentSub, requested, plan);

    if (quote.totalDue <= 0) {
        return { orderId: null, totalAmount: 0, qrContent: null, changeType: quote.changeType, noPaymentRequired: true, quote };
    }

    const prevSeats = currentSub ? Number(currentSub.seat_count) : null;
    const prevStorage = currentSub ? Number(currentSub.storage_per_seat_gb) : null;
    const prevPlanId = currentSub ? Number(currentSub.plan_id) : null;

    const orderId = `subpay${randomUUID().replace(/-/g, '').slice(0, 26)}`;
    let payUrl = null;

    const subscriptionPortion = Number(quote.breakdown?.subscriptionDueBeforeCredit ?? 0);
    const prorationAmount = quote.prorationRatio != null ? subscriptionPortion : null;
    const creditMillionsStored = quote.breakdown?.creditRechargeMillions ?? 0;

    // Save pending payment record
    await pool.execute(
        `INSERT INTO subscription_payment_history
         (tenant_id, plan_id, billing_cycle, seat_count, storage_per_seat_gb,
          unit_price_monthly, unit_price_yearly, yearly_discount_rate,
          total_amount, currency, status, out_trade_no,
          change_type, previous_seat_count, previous_storage_per_seat_gb, previous_plan_id,
          proration_ratio, proration_amount, credit_recharge_millions,
          created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CNY', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        [
            tenantId, Number(plan.id), cycle, seats, perSeatGb,
            Number(plan.unit_price_monthly || 0), Number(plan.unit_price_yearly || 0),
            Number(plan.yearly_discount_rate || 0), Number(quote.totalDue), orderId,
            quote.changeType, prevSeats, prevStorage, prevPlanId,
            quote.prorationRatio, prorationAmount,
            creditMillionsStored > 0 ? creditMillionsStored : null,
        ]
    );

    if (!(await isAlipayConfigured())) {
        throw new Error('AliPay settings are incomplete. Configure AliPay in Operation Platform first.');
    }
    const alipayUrl = await alipayPagePayUrl({
        outTradeNo: orderId,
        totalAmount: quote.totalDue,
        subject: `DSphere订阅-${plan.name || planId}`,
    });
    payUrl = alipayUrl;

    return { orderId, totalAmount: quote.totalDue, payUrl, changeType: quote.changeType, quote };
}

/**
 * Activate a subscription after Alipay payment is confirmed.
 * Called by both the notify webhook and the polling status endpoint.
 *
 * Idempotent: if the record is already 'paid', subscription rows are not updated again;
 * bundled credit top-up is still applied once (idempotent grant).
 *
 * @param {{ outTradeNo: string, alipayTradeNo?: string }} opts
 * @returns {Promise<boolean>} true if subscription was just activated
 */
export async function activateSubscriptionAfterPayment({ outTradeNo, alipayTradeNo }) {
    const [rows] = await pool.execute(
        `SELECT id, tenant_id, plan_id, billing_cycle, seat_count, storage_per_seat_gb,
                unit_price_monthly, unit_price_yearly, yearly_discount_rate, total_amount,
                currency, status, change_type, previous_seat_count, previous_storage_per_seat_gb,
                previous_plan_id, proration_ratio, credit_recharge_millions
         FROM subscription_payment_history
         WHERE out_trade_no = ? LIMIT 1`,
        [outTradeNo]
    );
    const record = rows[0];
    if (!record) return false;
    if (record.status === 'paid') {
        await grantWalletCreditsForBundledSubscriptionPayment({
            tenantId: record.tenant_id,
            subscriptionPaymentHistoryId: record.id,
            creditRechargeMillions: record.credit_recharge_millions,
        }).catch((e) => console.error('[billing] bundled credit grant (already-paid path) failed:', e?.message || e));
        return false;
    }

    const changeType = record.change_type || 'initial';
    const seats = Math.max(1, Number(record.seat_count) || 1);
    const perSeatGb = Math.max(0, Number(record.storage_per_seat_gb) || 0);
    const cycle = record.billing_cycle || 'monthly';

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        await conn.execute(
            `UPDATE subscription_payment_history
             SET status = 'paid', alipay_trade_no = COALESCE(?, alipay_trade_no), paid_at = NOW(), updated_at = NOW()
             WHERE out_trade_no = ? AND status = 'pending'`,
            [alipayTradeNo || null, outTradeNo]
        );

        let periodStart, periodEnd;

        if (changeType === 'add_seats' || changeType === 'add_storage' || changeType === 'add_capacity') {
            // In-place UPDATE: just change seat_count / storage on the active row
            const [activeSubs] = await conn.execute(
                `SELECT id, current_period_start, current_period_end FROM tenant_subscriptions
                 WHERE tenant_id = ? AND status NOT IN ('cancelled')
                 ORDER BY created_at DESC LIMIT 1`,
                [record.tenant_id]
            );
            if (activeSubs[0]) {
                await conn.execute(
                    `UPDATE tenant_subscriptions
                     SET seat_count = ?, storage_per_seat_gb = ?, updated_at = NOW()
                     WHERE id = ?`,
                    [seats, perSeatGb, activeSubs[0].id]
                );
                periodStart = new Date(activeSubs[0].current_period_start);
                periodEnd = new Date(activeSubs[0].current_period_end);
            } else {
                // Fallback: no active sub found, treat as initial
                const now = new Date();
                periodStart = now;
                periodEnd = new Date(now.getTime() + (cycle === 'yearly' ? 365 : 30) * 86400000);
                const id = randomUUID();
                await conn.execute(
                    `INSERT INTO tenant_subscriptions
                     (id, tenant_id, plan_id, status, billing_cycle, seat_count, storage_per_seat_gb,
                      trial_ends_at, current_period_start, current_period_end, created_at, updated_at)
                     VALUES (?, ?, ?, 'active', ?, ?, ?, NULL, ?, ?, NOW(), NOW())`,
                    [id, record.tenant_id, record.plan_id, cycle, seats, perSeatGb, periodStart, periodEnd]
                );
            }
        } else {
            // renew / initial / upgrade / downgrade: cancel old + INSERT new
            const [existingSubs] = await conn.execute(
                `SELECT current_period_end FROM tenant_subscriptions
                 WHERE tenant_id = ? AND status NOT IN ('cancelled')
                 ORDER BY current_period_end DESC LIMIT 1`,
                [record.tenant_id]
            );
            const now = new Date();
            const existingEnd = existingSubs[0]?.current_period_end
                ? new Date(existingSubs[0].current_period_end) : null;

            if (changeType === 'renew') {
                periodStart = existingEnd && existingEnd > now ? existingEnd : now;
            } else {
                periodStart = now;
            }
            periodEnd = new Date(periodStart.getTime() + (cycle === 'yearly' ? 365 : 30) * 86400000);

            await conn.execute(
                "UPDATE tenant_subscriptions SET status = 'cancelled', updated_at = NOW() WHERE tenant_id = ? AND status NOT IN ('cancelled')",
                [record.tenant_id]
            );

            const id = randomUUID();
            await conn.execute(
                `INSERT INTO tenant_subscriptions
                 (id, tenant_id, plan_id, status, billing_cycle, seat_count, storage_per_seat_gb,
                  trial_ends_at, current_period_start, current_period_end, created_at, updated_at)
                 VALUES (?, ?, ?, 'active', ?, ?, ?, NULL, ?, ?, NOW(), NOW())`,
                [id, record.tenant_id, record.plan_id, cycle, seats, perSeatGb, periodStart, periodEnd]
            );
        }

        await conn.execute(
            'UPDATE tenants SET plan_id = ?, updated_at = NOW() WHERE id = ?',
            [record.plan_id, record.tenant_id]
        );

        await conn.commit();

        await grantWalletCreditsForBundledSubscriptionPayment({
            tenantId: record.tenant_id,
            subscriptionPaymentHistoryId: record.id,
            creditRechargeMillions: record.credit_recharge_millions,
        }).catch((e) => console.error('[billing] bundled credit grant failed:', e?.message || e));

        sendPaymentFeishuNotify({
            tenantId: record.tenant_id,
            planId: record.plan_id,
            previousPlanId: record.previous_plan_id || null,
            billingCycle: cycle,
            changeType,
            seatCount: seats,
            storagePerSeatGb: perSeatGb,
            previousSeatCount: Number(record.previous_seat_count) || null,
            previousStoragePerSeatGb: Number(record.previous_storage_per_seat_gb) || null,
            prorationRatio: Number(record.proration_ratio) || null,
            unitPriceMonthly: Number(record.unit_price_monthly || 0),
            unitPriceYearly: Number(record.unit_price_yearly || 0),
            yearlyDiscountRate: Number(record.yearly_discount_rate || 0),
            totalAmount: Number(record.total_amount || 0),
            currency: record.currency || 'CNY',
            outTradeNo,
            alipayTradeNo: alipayTradeNo || null,
            periodStart,
            periodEnd,
        }).catch((e) => console.error('[billing] Feishu payment notify failed:', e?.message || e));

        return true;
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}

/**
 * Send a Feishu card message when a subscription payment succeeds.
 * Reads BILLING_FEISHU_CHAT_ID from env. Non-blocking — caller should .catch().
 */
export async function sendPaymentFeishuNotify({
    tenantId, planId, previousPlanId, billingCycle, changeType, seatCount, storagePerSeatGb,
    previousSeatCount, previousStoragePerSeatGb, prorationRatio,
    unitPriceMonthly, unitPriceYearly, yearlyDiscountRate,
    totalAmount, currency, outTradeNo, alipayTradeNo,
    periodStart, periodEnd,
}) {
    const chatId = String(process.env.BILLING_FEISHU_CHAT_ID || '').trim();
    if (!chatId) {
        console.warn('[billing] BILLING_FEISHU_CHAT_ID not set, skipping Feishu notification');
        return;
    }

    let tenantName = tenantId;
    let planName = String(planId);
    let previousPlanName = '';
    let storagePriceMonthly = 0;
    let storagePriceYearly = 0;
    let includedStorageGb = 0;
    try {
        const [[t]] = await pool.execute('SELECT name FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
        if (t?.name) tenantName = t.name;
        const [[p]] = await pool.execute(
            'SELECT name, storage_unit_price_monthly, storage_unit_price_yearly, included_storage_gb FROM tenant_plans WHERE id = ? LIMIT 1',
            [planId]
        );
        if (p) {
            planName = p.name || planName;
            storagePriceMonthly = Number(p.storage_unit_price_monthly || 0);
            storagePriceYearly = Number(p.storage_unit_price_yearly || 0);
            includedStorageGb = Number(p.included_storage_gb || 0);
        }
        if (previousPlanId) {
            const [[pp]] = await pool.execute('SELECT name FROM tenant_plans WHERE id = ? LIMIT 1', [previousPlanId]);
            if (pp?.name) previousPlanName = pp.name;
        }
    } catch { /* best effort */ }

    const fmtDate = (d) => {
        if (!d) return '-';
        const dt = d instanceof Date ? d : new Date(d);
        return dt.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short' });
    };
    const fmtMoney = (v) => `¥${Number(v || 0).toFixed(2)}`;
    const isYearly = billingCycle === 'yearly';
    const cycleLabel = isYearly ? '年付' : '月付';
    const discountLabel = yearlyDiscountRate > 0 ? ` (${yearlyDiscountRate}% 折扣)` : '';

    const totalStorageGb = seatCount * storagePerSeatGb;
    const billedStorageGb = Math.max(0, totalStorageGb - includedStorageGb);
    const storageUnitPrice = isYearly ? storagePriceYearly : storagePriceMonthly;
    const seatUnitPrice = isYearly ? unitPriceYearly : unitPriceMonthly;
    const seatSubtotal = seatCount * seatUnitPrice * (isYearly && yearlyDiscountRate > 0 ? (1 - yearlyDiscountRate / 100) : 1);
    const storageSubtotal = billedStorageGb * storageUnitPrice;

    const buildBillingNote = () => {
        const parts = [];
        const ct = changeType || 'initial';
        if (ct === 'upgrade' || ct === 'downgrade') {
            parts.push(`套餐：${previousPlanName || '—'} → ${planName}`);
        }
        if ((ct === 'add_seats' || ct === 'add_capacity' || ct === 'upgrade' || ct === 'downgrade') && previousSeatCount != null) {
            const delta = seatCount - previousSeatCount;
            parts.push(`席位：${previousSeatCount} → ${seatCount}（${delta > 0 ? '+' : ''}${delta}）`);
        }
        if ((ct === 'add_storage' || ct === 'add_capacity' || ct === 'upgrade' || ct === 'downgrade') && previousStoragePerSeatGb != null) {
            parts.push(`存储/席位：${previousStoragePerSeatGb} GB → ${storagePerSeatGb} GB`);
        }
        if (ct === 'add_seats' || ct === 'add_storage' || ct === 'add_capacity') {
            const pct = prorationRatio != null ? `${(prorationRatio * 100).toFixed(1)}%` : '';
            parts.push(`按剩余周期比例计费${pct ? `（${pct}）` : ''}，仅收增量差额`);
        } else if (ct === 'upgrade') {
            parts.push('按新套餐全额收费，立即生效');
        } else if (ct === 'downgrade') {
            parts.push('无需付款，下个周期生效');
        } else if (ct === 'renew') {
            parts.push('同配置全额续期，到期后开始新周期');
        } else {
            parts.push('全额开通');
        }
        return parts.join('；');
    };

    const TEMPLATE_ID = process.env.BILLING_FEISHU_CARD_TEMPLATE_ID || 'AAqehXnKLPhpD';

    const cardContent = {
        type: 'template',
        data: {
            template_id: TEMPLATE_ID,
            template_variable: {
                tenant_name: String(tenantName),
                plan_name: String(planName),
                billing_cycle_label: `${cycleLabel}${discountLabel}`,
                payment_method: '支付宝',
                change_type: changeType || 'initial',
                change_type_label: { initial: '新订阅', renew: '续费', add_seats: '加购席位', add_storage: '加购存储', add_capacity: '加购席位+存储', upgrade: '升级', downgrade: '降配' }[changeType] || changeType || '新订阅',
                billing_note: buildBillingNote(),
                seat_count: String(seatCount),
                previous_seat_count: previousSeatCount != null ? String(previousSeatCount) : '-',
                seat_delta: previousSeatCount != null ? String(seatCount - previousSeatCount) : '-',
                storage_per_seat: `${storagePerSeatGb} GB`,
                total_storage: `${totalStorageGb.toFixed(2)} GB`,
                included_storage: `${includedStorageGb} GB`,
                seat_subtotal: fmtMoney(seatSubtotal),
                storage_subtotal: fmtMoney(storageSubtotal),
                total_amount: fmtMoney(totalAmount),
                currency: currency || 'CNY',
                period_start: fmtDate(periodStart),
                period_end: fmtDate(periodEnd),
                out_trade_no: outTradeNo || '-',
                alipay_trade_no: alipayTradeNo || '-',
            },
        },
    };

    await feishuClient.sendCardMessage(chatId, cardContent);
    console.log('[billing] Feishu payment notification sent to', chatId);
}
