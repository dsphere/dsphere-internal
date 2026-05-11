/**
 * HR Employee Directory: "consumed / fair-share quota" cell (bytes strings from API).
 */

function parseBytes(s: string | undefined | null): bigint {
    if (s == null || s === '') return 0n;
    try {
        return BigInt(String(s).trim());
    } catch {
        return 0n;
    }
}

function formatOneSize(n: bigint): string {
    const x = Number(n);
    if (!Number.isFinite(x) || x < 0) return '0 B';
    if (x >= 1e9) return `${(x / 1e9).toFixed(2)} GB`;
    if (x >= 1e6) return `${(x / 1e6).toFixed(1)} MB`;
    if (x >= 1e3) return `${(x / 1e3).toFixed(0)} KB`;
    return `${Math.round(x)} B`;
}

/**
 * @param consumedBytes - bytes attributed to this user (tracked modules)
 * @param perUserQuotaBytes - floor(tenant total quota / seat count), or null when unlimited
 */
export function formatMemberStorageDirectoryCell(
    consumedBytes: string | undefined,
    perUserQuotaBytes: string | null | undefined,
    unlimited: boolean
): string {
    const used = formatOneSize(parseBytes(consumedBytes));
    if (unlimited || perUserQuotaBytes == null || perUserQuotaBytes === '') {
        return `${used} / —`;
    }
    return `${used} / ${formatOneSize(parseBytes(perUserQuotaBytes))}`;
}
