/**
 * Client helpers for tenant storage quota (aligned with GET /api/subscription storage.quota).
 */

export const STORAGE_QUOTA_EXCEEDED_CODE = 'STORAGE_QUOTA_EXCEEDED';

export function isStorageQuotaExceededPayload(body: unknown): boolean {
    return (
        typeof body === 'object' &&
        body !== null &&
        (body as { code?: string }).code === STORAGE_QUOTA_EXCEEDED_CODE
    );
}

export interface SubscriptionQuotaPayload {
    usedBytes?: string;
    unlimited?: boolean;
    totalQuotaBytes?: string | null;
    /** When false, tenant uses BYOK / custom OSS — plan storage cap is not enforced server-side. */
    storageQuotaEnforced?: boolean;
}

/** True when uploading `nextFileSize` bytes would exceed the cap (sequential batch uploads). */
export function batchWouldExceedQuota(
    quota: SubscriptionQuotaPayload | null | undefined,
    priorCommittedBytes: number,
    nextFileSize: number
): boolean {
    if (!quota || quota.unlimited) return false;
    if (quota.storageQuotaEnforced === false) return false;
    const capRaw = quota.totalQuotaBytes;
    if (capRaw == null || capRaw === '') return false;
    try {
        const cap = BigInt(String(capRaw));
        const used = BigInt(String(quota.usedBytes ?? '0'));
        const pending = BigInt(Math.max(0, Math.floor(priorCommittedBytes)));
        const next = BigInt(Math.max(0, Math.floor(nextFileSize)));
        return used + pending + next > cap;
    } catch {
        return false;
    }
}
