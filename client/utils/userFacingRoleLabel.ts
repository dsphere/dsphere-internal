import type { SystemRole } from '../types';
import { formatRoleDisplayLabel, stripRoleDisplayTechnicalSuffix } from './formatRoleDisplayLabel';

/** DB role id leaked into API strings (e.g. `"12"`) — hide from end-user UI. */
export function isLikelyNumericRoleId(value: string | null | undefined): boolean {
  const s = String(value ?? '').trim();
  if (!s) return false;
  return /^\d+$/.test(s);
}

/**
 * Human-readable role names for profile / member lists.
 * Drops numeric-only tokens; when `catalog` is provided, maps those ids to role display labels.
 */
export function resolveUserFacingRoleLabels(
  role: string | null | undefined,
  roles: string[] | null | undefined,
  catalog?: SystemRole[] | null,
): string[] {
  const raw = [...(roles?.length ? roles : role ? [role] : [])]
    .map((x) => String(x ?? '').trim())
    .filter(Boolean);
  const out: string[] = [];
  const seen = new Set<string>();

  for (const token of raw) {
    if (isLikelyNumericRoleId(token) && catalog?.length) {
      const idNum = Number(token);
      const match = catalog.find((r) => Number(r.id) === idNum || String(r.id) === token);
      if (match) {
        const label = formatRoleDisplayLabel(match);
        if (label && !seen.has(label)) {
          seen.add(label);
          out.push(label);
        }
      }
      continue;
    }
    if (!isLikelyNumericRoleId(token)) {
      const cleaned = stripRoleDisplayTechnicalSuffix(token);
      if (cleaned && !seen.has(cleaned)) {
        seen.add(cleaned);
        out.push(cleaned);
      }
    }
  }
  return out;
}

export function formatUserFacingRolesSummary(
  role: string | null | undefined,
  roles: string[] | null | undefined,
  catalog?: SystemRole[] | null,
): string {
  const list = resolveUserFacingRoleLabels(role, roles, catalog);
  return list.length ? list.join(', ') : '';
}
