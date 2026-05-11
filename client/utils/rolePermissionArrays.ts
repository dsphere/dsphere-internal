import type { SystemRole } from '../types';
import { normalizePermissionKey } from '../constants/permissions';

/**
 * Normalize DB/API permission payloads: arrays, JSON strings, or null.
 * (Prisma usually returns arrays for `Json` columns; legacy or hand-edited rows may be strings.)
 */
export function normalizeJsonStringPermissionArray(val: unknown): string[] {
    if (val == null) return [];
    if (Array.isArray(val)) {
        return val.map((x) => String(x ?? '').trim()).filter(Boolean);
    }
    if (typeof val === 'string') {
        try {
            const p = JSON.parse(val);
            return Array.isArray(p) ? normalizeJsonStringPermissionArray(p) : [];
        } catch {
            return [];
        }
    }
    return [];
}

/**
 * Merge `permissions` and `page_access` like server `mergedRolePermissionArrays`, then normalize keys
 * so catalog checkboxes match (`API_*`, `UI_*`, legacy keys).
 */
export function mergeRoleEditorPermissionKeys(role: Partial<SystemRole> | null | undefined): string[] {
    if (!role) return [];
    const raw = [
        ...normalizeJsonStringPermissionArray(role.permissions),
        ...normalizeJsonStringPermissionArray(role.page_access),
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const x of raw) {
        const k = normalizePermissionKey(x);
        if (!k || seen.has(k)) continue;
        seen.add(k);
        out.push(k);
    }
    return out;
}
