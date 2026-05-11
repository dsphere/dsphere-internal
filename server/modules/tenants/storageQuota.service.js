/**
 * Tenant storage quota: plan included GB + purchased pool (seats × storage_per_seat_gb).
 * Enforcement is skipped when total quota GB is 0 (legacy unlimited).
 * Billable bytes for pricing remain in billing.service resolveBillableStorageBytes — separate concern.
 */

import pool from '../../db.js';
import { getTenantStorageUsageSummary } from './storageUsage.service.js';
import { tenantUsesPlatformOssForPrimaryStorage } from './tenantPrimaryOss.service.js';

export const STORAGE_QUOTA_EXCEEDED = 'STORAGE_QUOTA_EXCEEDED';

/**
 * Convert a non-negative decimal GB sum to byte cap (ceil at byte granularity).
 * @param {number} totalGb
 * @returns {bigint}
 */
export function totalQuotaGbToBytes(totalGb) {
    const n = Number(totalGb);
    if (!Number.isFinite(n) || n <= 0) return 0n;
    return BigInt(Math.ceil(n * 1_000_000_000));
}

/**
 * @param {string|null|undefined} tenantId
 * @param {{ storageSummary?: Awaited<ReturnType<typeof getTenantStorageUsageSummary>> }} [options] Pass summary to avoid a second usage aggregation (e.g. GET /api/subscription).
 * @returns {Promise<{
 *   usedBytes: string,
 *   includedGb: number,
 *   purchasedPoolGb: number,
 *   totalQuotaGb: number,
 *   totalQuotaBytes: string | null,
 *   unlimited: boolean
 * }>}
 */
export async function getTenantStorageQuotaState(tenantId, options = {}) {
    if (!tenantId) {
        return {
            usedBytes: '0',
            includedGb: 0,
            purchasedPoolGb: 0,
            totalQuotaGb: 0,
            totalQuotaBytes: null,
            unlimited: true,
        };
    }

    const tid = String(tenantId);
    const storageSummary =
        options.storageSummary ?? (await getTenantStorageUsageSummary(tid));
    const usedBytes = BigInt(storageSummary.totalBytes || '0');

    const [subRows] = await pool.execute(
        `SELECT ts.seat_count, ts.storage_per_seat_gb, tp.included_storage_gb
         FROM tenant_subscriptions ts
         INNER JOIN tenant_plans tp ON tp.id = ts.plan_id
         WHERE ts.tenant_id = ?
           AND ts.status <> 'cancelled'
         ORDER BY ts.created_at DESC
         LIMIT 1`,
        [tid]
    );

    let includedGb = 0;
    let purchasedPoolGb = 0;

    if (subRows[0]) {
        const seats = Math.max(1, Number(subRows[0].seat_count) || 1);
        const perSeat = Math.max(0, Number(subRows[0].storage_per_seat_gb) || 0);
        purchasedPoolGb = seats * perSeat;
        includedGb = Math.max(0, Number(subRows[0].included_storage_gb) || 0);
    } else {
        const [tRows] = await pool.execute(
            `SELECT tp.included_storage_gb
             FROM tenants t
             LEFT JOIN tenant_plans tp ON tp.id = t.plan_id
             WHERE t.id = ?
             LIMIT 1`,
            [tid]
        );
        includedGb = Math.max(0, Number(tRows[0]?.included_storage_gb) || 0);
        purchasedPoolGb = 0;
    }

    const totalQuotaGb = includedGb + purchasedPoolGb;
    const unlimited = totalQuotaGb <= 0;
    const totalQuotaBytes = unlimited ? null : totalQuotaGbToBytes(totalQuotaGb).toString();

    return {
        usedBytes: usedBytes.toString(),
        includedGb,
        purchasedPoolGb,
        totalQuotaGb,
        totalQuotaBytes,
        unlimited,
    };
}

/**
 * @param {string|null|undefined} tenantId
 * @param {bigint|number|string} additionalBytes
 * @returns {Promise<{ ok: true } | { ok: false, code: typeof STORAGE_QUOTA_EXCEEDED }>}
 */
/**
 * @param {string|null|undefined} tenantId
 * @param {number} byteLength
 */
export async function throwIfStorageQuotaExceeded(tenantId, byteLength) {
    if (!tenantId || !byteLength || byteLength <= 0) return;
    const r = await assertStorageHeadroom(tenantId, byteLength);
    if (!r.ok) {
        const err = new Error('Storage quota exceeded. Upgrade your subscription to add capacity.');
        err.code = STORAGE_QUOTA_EXCEEDED;
        throw err;
    }
}

export async function assertStorageHeadroom(tenantId, additionalBytes) {
    if (!(await tenantUsesPlatformOssForPrimaryStorage(tenantId))) {
        return { ok: true };
    }

    const state = await getTenantStorageQuotaState(tenantId);
    if (state.unlimited) {
        return { ok: true };
    }

    const add =
        typeof additionalBytes === 'bigint'
            ? additionalBytes
            : BigInt(String(Math.max(0, Math.floor(Number(additionalBytes) || 0))));

    const used = BigInt(state.usedBytes);
    const cap = BigInt(state.totalQuotaBytes || '0');

    if (used >= cap) {
        return { ok: false, code: STORAGE_QUOTA_EXCEEDED };
    }
    if (add > 0n && used + add > cap) {
        return { ok: false, code: STORAGE_QUOTA_EXCEEDED };
    }
    return { ok: true };
}
