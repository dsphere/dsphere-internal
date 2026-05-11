import type { SystemRole } from '../types';

/**
 * Strips tenant/disambiguation suffixes from role labels shown in the UI, e.g.
 * `Admin (e108219e)` → `Admin`, `Sales (00000000-0000-0000-0000-000000000001)` → `Sales`.
 * Only removes a final parenthetical that looks like a hex id, UUID, or long numeric id.
 */
export function stripRoleDisplayTechnicalSuffix(label: string | null | undefined): string {
    let s = String(label ?? '').trim();
    if (!s) return '';
    s = s.replace(
        /\s*\([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\)$/i,
        '',
    );
    s = s.replace(/\s*\([0-9a-f]{8,}\)$/i, '');
    s = s.replace(/\s*\(\d{6,}\)$/, '');
    return s.trim();
}

/** User-visible role label; canonical `name` stays the stable key for APIs and storage. */
export function formatRoleDisplayLabel(
    role: Pick<SystemRole, 'name'> & { display_name?: string | null },
): string {
    const d = role.display_name?.trim();
    const raw = d || String(role.name ?? '').trim();
    return stripRoleDisplayTechnicalSuffix(raw);
}
