/**
 * JSON-safe serialization for capacity assessment Prisma rows (BigInt, Decimal, Date).
 */

export function serializeCapValue(v) {
  if (v === null || v === undefined) return v;
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object' && v !== null) {
    if (typeof v.toFixed === 'function' && typeof v.toString === 'function') {
      const n = Number(v);
      return Number.isFinite(n) ? n : v.toString();
    }
  }
  return v;
}

export function serializeRow(row) {
  if (!row || typeof row !== 'object') return row;
  const o = {};
  for (const [k, v] of Object.entries(row)) {
    o[k] = serializeCapValue(v);
  }
  return o;
}

export function serializeRows(rows) {
  return Array.isArray(rows) ? rows.map(serializeRow) : [];
}
