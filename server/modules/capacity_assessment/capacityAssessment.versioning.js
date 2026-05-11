/** Response header: matches JSON `configVersion` on evaluate; list aggregate on GET /templates. */
export const CAPACITY_CONFIG_VERSION_HEADER = 'X-Capacity-Config-Version';

/**
 * Numeric fingerprint for "which template row revision" drove an evaluation or list (milliseconds from `updated_at`, else id).
 * Aligns with `evaluate` JSON `configVersion` (see `capacityAssessment.service.js`).
 *
 * @param {{ id: bigint, updated_at?: Date | null }} row
 */
export function configVersionFromTemplateRow(row) {
  const t = row.updated_at?.getTime?.();
  if (Number.isFinite(t)) return t;
  try {
    return Number(row.id) || 1;
  } catch {
    return 1;
  }
}

/**
 * @param {Array<{ id: bigint, updated_at?: Date | null }>} rows
 */
export function maxConfigVersionFromTemplateRows(rows) {
  if (!rows?.length) return 0;
  let m = 0;
  for (const r of rows) {
    const v = configVersionFromTemplateRow(r);
    if (v > m) m = v;
  }
  return m;
}
