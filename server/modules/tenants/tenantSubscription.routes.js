/**
 * Tenant Subscription Routes — authenticated, tenant-scoped.
 * Mounted at /api/subscription in server/index.js.
 */

import express from 'express';
import pool from '../../db.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import {
    bytesToBillableGb,
    computeFullSubscriptionTotal,
    resolveBillableStorageBytes,
} from '../billing/billing.service.js';
import { getTenantStorageUsageSummary } from './storageUsage.service.js';
import { getTenantStorageQuotaState } from './storageQuota.service.js';
import { tenantUsesPlatformOssForPrimaryStorage } from './tenantPrimaryOss.service.js';
import {
    loadPlanMenuFeatureRows,
    resolveSubscriptionPlanNav,
    PLAN_NAV_UI_PREFIX,
    PLAN_TRIAL_NAV_UI_PREFIX,
} from './planNavAccess.js';

const router = express.Router();

/**
 * GET /api/subscription
 * Returns the current tenant's subscription, plan, and feature flags.
 */
router.get('/', async (req, res) => {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
    if (!tenantId) {
        // Pre-migration / single-tenant mode — return a synthetic "legacy" subscription
        return res.json({
            tenantId: null,
            status: 'active',
            plan: {
                name: 'Legacy',
                price_monthly: 0,
                unit_price_monthly: 0,
                unit_price_yearly: 0,
                yearly_discount_rate: 0,
                storage_unit_price_monthly: 0,
                storage_unit_price_yearly: 0,
                max_members: null
            },
            features: {},
            planNavRestricted: false,
            planNavAccess: {},
            trial: {
                endsAt: null,
                description: null,
                isTrialMenusActive: false,
                trialMenuKeys: [],
                activeTrialMenuKeys: []
            },
            billingCycle: null,
            seatCount: 1,
            storagePerSeatGb: 0,
            totalPrice: 0,
            storage: {
                totalBytes: '0',
                categories: [],
                gb: 0,
                quota: {
                    usedBytes: '0',
                    includedGb: 0,
                    purchasedPoolGb: 0,
                    totalQuotaGb: 0,
                    totalQuotaBytes: null,
                    unlimited: true,
                    storageQuotaEnforced: false,
                },
            },
            trialEndsAt: null,
            currentPeriodEnd: null
        });
    }

    try {
        // Tenant info
        const [tenantRows] = await pool.execute(
            `SELECT t.id, t.name, t.slug, t.status, t.plan_id,
                    tp.name AS plan_name, tp.price_monthly, tp.price_yearly,
                    tp.max_members, tp.unit_price_monthly, tp.unit_price_yearly,
                    tp.storage_unit_price_monthly, tp.storage_unit_price_yearly,
                    tp.yearly_discount_rate, tp.description,
                    tp.trial_period_days AS plan_trial_period_days,
                    tp.trial_features_description AS plan_trial_features_description,
                    tp.included_storage_gb AS plan_included_storage_gb
             FROM tenants t
             LEFT JOIN tenant_plans tp ON tp.id = t.plan_id
             WHERE t.id = ? LIMIT 1`,
            [tenantId]
        );
        if (!tenantRows.length) {
            return res.status(404).json({ error: 'Tenant not found' });
        }
        const tenant = tenantRows[0];

        // Active subscription
        const [subRows] = await pool.execute(
            `SELECT id, status, billing_cycle, seat_count, storage_per_seat_gb, trial_ends_at, current_period_start, current_period_end, created_at
             FROM tenant_subscriptions
             WHERE tenant_id = ?
             ORDER BY created_at DESC LIMIT 1`,
            [tenantId]
        );
        let sub = subRows[0] || null;

        if (sub?.status === 'trial' && sub.trial_ends_at) {
            const endMs = new Date(sub.trial_ends_at).getTime();
            if (!Number.isNaN(endMs) && endMs <= Date.now()) {
                await pool.execute(
                    `UPDATE tenant_subscriptions SET status = 'active', updated_at = NOW() WHERE id = ?`,
                    [sub.id]
                );
                sub = { ...sub, status: 'active' };
            }
        }

        // Plan features (from plan defaults)
        const [featureRows] = await pool.execute(
            `SELECT tpf.feature_key, tpf.value
             FROM tenant_plan_features tpf
             WHERE tpf.plan_id = ?`,
            [tenant.plan_id || 0]
        );

        // Per-tenant overrides
        const [overrideRows] = await pool.execute(
            'SELECT feature_key, value FROM tenant_feature_overrides WHERE tenant_id = ?',
            [tenantId]
        );

        // Merge: overrides win over plan defaults
        const features = {};
        for (const row of featureRows) {
            features[row.feature_key] = row.value;
        }
        for (const row of overrideRows) {
            features[row.feature_key] = row.value;
        }

        const planId = Number(tenant.plan_id || 0);
        const planMenuRows = planId > 0
            ? await loadPlanMenuFeatureRows(pool, planId)
            : [];
        const menuOverrideRows = overrideRows.filter((r) => {
            const fk = String(r.feature_key || '');
            return fk.startsWith(PLAN_NAV_UI_PREFIX) || fk.startsWith(PLAN_TRIAL_NAV_UI_PREFIX);
        });
        const planTrialPeriodDays = tenant.plan_trial_period_days != null
            ? Number(tenant.plan_trial_period_days)
            : null;
        const navResolved = resolveSubscriptionPlanNav({
            planId,
            planMenuRows,
            planTrialDescription: tenant.plan_trial_features_description ?? null,
            planTrialPeriodDays: Number.isFinite(planTrialPeriodDays) ? planTrialPeriodDays : null,
            subscription: sub,
            overrideRows: menuOverrideRows,
        });

        // Member count
        const [memberCountRows] = await pool.execute(
            'SELECT COUNT(*) AS cnt FROM users WHERE tenant_id = ?',
            [tenantId]
        );
        const memberCount = Number(memberCountRows[0]?.cnt || 0);

        const seatCount = Number(sub?.seat_count || 1);
        const billingCycle = sub?.billing_cycle || 'monthly';
        const storagePerSeatGb = Number(sub?.storage_per_seat_gb ?? 0);
        const planForPrice = {
            unit_price_monthly: tenant.unit_price_monthly,
            unit_price_yearly: tenant.unit_price_yearly,
            yearly_discount_rate: tenant.yearly_discount_rate,
            price_monthly: tenant.price_monthly,
            price_yearly: tenant.price_yearly,
            storage_unit_price_monthly: tenant.storage_unit_price_monthly,
            storage_unit_price_yearly: tenant.storage_unit_price_yearly,
        };

        const storageSummary = await getTenantStorageUsageSummary(String(tenantId));
        const usageBytes = BigInt(storageSummary.totalBytes || '0');
        const billableBytes = resolveBillableStorageBytes(usageBytes, seatCount, storagePerSeatGb);
        const billableGb = bytesToBillableGb(billableBytes);
        const totalPrice = computeFullSubscriptionTotal(
            planForPrice,
            seatCount,
            billingCycle,
            billableBytes,
        );

        const quotaState = await getTenantStorageQuotaState(String(tenantId), { storageSummary });
        const storageQuotaEnforced = await tenantUsesPlatformOssForPrimaryStorage(String(tenantId));
        const quotaForUi = storageQuotaEnforced
            ? quotaState
            : {
                ...quotaState,
                unlimited: true,
                totalQuotaBytes: null,
            };

        return res.json({
            tenantId,
            tenantName: tenant.name,
            tenantSlug: tenant.slug,
            tenantStatus: tenant.status,
            plan: {
                name: tenant.plan_name || 'Free',
                price_monthly: Number(tenant.price_monthly || 0),
                price_yearly: Number(tenant.price_yearly || 0),
                unit_price_monthly: Number(tenant.unit_price_monthly || 0),
                unit_price_yearly: Number(tenant.unit_price_yearly || 0),
                yearly_discount_rate: Number(tenant.yearly_discount_rate || 0),
                storage_unit_price_monthly: Number(tenant.storage_unit_price_monthly || 0),
                storage_unit_price_yearly: Number(tenant.storage_unit_price_yearly || 0),
                max_members: tenant.max_members,
                description: tenant.description,
                trial_period_days: tenant.plan_trial_period_days != null
                    ? Number(tenant.plan_trial_period_days)
                    : null,
                trial_features_description: tenant.plan_trial_features_description ?? null,
                included_storage_gb: Number(tenant.plan_included_storage_gb ?? 0),
            },
            subscription: sub ? {
                id: sub.id,
                status: sub.status,
                billingCycle: sub.billing_cycle,
                seatCount,
                storagePerSeatGb,
                totalPrice,
                trialEndsAt: sub.trial_ends_at,
                currentPeriodStart: sub.current_period_start,
                currentPeriodEnd: sub.current_period_end
            } : null,
            features,
            planNavRestricted: navResolved.planNavRestricted,
            planNavAccess: navResolved.planNavAccess,
            trial: navResolved.trial,
            memberCount,
            totalPrice,
            storage: {
                totalBytes: storageSummary.totalBytes,
                categories: storageSummary.categories,
                gb: Number(billableGb.toFixed(9)),
                quota: {
                    usedBytes: quotaForUi.usedBytes,
                    includedGb: quotaForUi.includedGb,
                    purchasedPoolGb: quotaForUi.purchasedPoolGb,
                    totalQuotaGb: storageQuotaEnforced ? quotaState.totalQuotaGb : 0,
                    totalQuotaBytes: quotaForUi.totalQuotaBytes,
                    unlimited: quotaForUi.unlimited,
                    storageQuotaEnforced,
                },
            },
        });
    } catch (err) {
        reportErrorToSystemLog(err, req);
        console.error('[subscription] Error:', err);
        return res.status(500).json({ error: 'Failed to fetch subscription details' });
    }
});

export default router;
