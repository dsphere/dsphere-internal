/**
 * Shared styles and parsers for capacity assessment admin form editors (no raw JSON fields for known columns).
 */

export const CAP_FORM_INPUT_CLASS =
  'w-full border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500';
export const CAP_FORM_TEXTAREA_CLASS = `${CAP_FORM_INPUT_CLASS} min-h-[88px] font-sans resize-y`;
export const CAP_FORM_READONLY_CLASS = `${CAP_FORM_INPUT_CLASS} bg-gray-50 text-gray-600`;

export function formatIdList(ids: unknown): string {
  if (ids == null) return '';
  if (!Array.isArray(ids)) return '';
  return ids.map((x) => String(x)).join('\n');
}

/** Comma or whitespace separated; uses numbers when every token is a safe integer, otherwise strings. */
export function parseIdListText(text: string): string[] | number[] {
  const parts = text
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return [];
  const asNums = parts.map((p) => Number(p));
  const allSafeInt =
    asNums.every((n, i) => Number.isFinite(n) && String(n) === parts[i]) &&
    asNums.every((n) => Math.abs(n) <= Number.MAX_SAFE_INTEGER);
  if (allSafeInt) return asNums;
  return parts;
}

export function optionalDecimalString(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return String(v);
}

export function parseDecimalOrNull(s: string): number | null {
  const t = s.trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function parseIntOrDefault(s: string, def: number): number {
  const n = Number.parseInt(s.trim(), 10);
  return Number.isFinite(n) ? n : def;
}

export function parseOptionalInt(s: string): number | null {
  const t = s.trim();
  if (t === '') return null;
  const n = Number.parseInt(t, 10);
  return Number.isFinite(n) ? n : null;
}

export function splitPreserved(
  row: Record<string, unknown>,
  owned: ReadonlySet<string>,
): { preserved: Record<string, unknown>; core: Record<string, unknown> } {
  const preserved: Record<string, unknown> = {};
  const core: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (owned.has(k)) core[k] = v;
    else preserved[k] = v;
  }
  return { preserved, core };
}

/** Plain object → key / value rows; value shown as JSON if not a primitive. */
export function jsonObjectToKeyValueRows(obj: Record<string, unknown>): Array<{ key: string; valueText: string }> {
  return Object.keys(obj).map((key) => {
    const v = obj[key];
    let valueText: string;
    if (v === null || v === undefined) valueText = '';
    else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') valueText = String(v);
    else valueText = JSON.stringify(v, null, 2);
    return { key, valueText };
  });
}

/** Parse JSON id list from API into stable string ids for multi-select state. */
export function parseIdListUnknownToStringArray(ids: unknown): string[] {
  if (ids == null) return [];
  if (!Array.isArray(ids)) return [];
  return ids.map((x) => String(x)).filter(Boolean);
}

/**
 * Same numeric vs string rules as {@link parseIdListText} but from picked id strings.
 * Used when saving template / calculation rule payloads.
 */
export function idStringArrayToPayload(ids: string[]): number[] | string[] {
  const parts = ids.map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return [];
  const asNums = parts.map((p) => Number(p));
  const allSafeInt =
    asNums.every((n, i) => Number.isFinite(n) && String(n) === parts[i]) &&
    asNums.every((n) => Math.abs(n) <= Number.MAX_SAFE_INTEGER);
  if (allSafeInt) return asNums;
  return parts;
}

/** Parse template `condition_order` JSON (array of codes or objects) into branch code strings. */
export function parseConditionOrderCodesFromUnknown(co: unknown): string[] {
  if (!co || !Array.isArray(co)) return [];
  return co
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (typeof item === 'number' && Number.isFinite(item)) return String(item);
      if (item && typeof item === 'object' && item !== null && 'code' in item) {
        const c = (item as { code?: unknown }).code;
        return typeof c === 'string' ? c.trim() : '';
      }
      return '';
    })
    .filter(Boolean);
}

export function keyValueRowsToJsonObject(rows: Array<{ key: string; valueText: string }>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const { key, valueText } of rows) {
    const k = key.trim();
    if (k === '') continue;
    const t = valueText.trim();
    if (t === '') {
      out[k] = null;
      continue;
    }
    try {
      out[k] = JSON.parse(t) as unknown;
    } catch {
      out[k] = t;
    }
  }
  return out;
}
