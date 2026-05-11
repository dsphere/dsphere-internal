import type { Customer, ProductIteration } from '../types';

/**
 * Resolve a raw name against the customer directory (case-insensitive).
 * Prefers directory shortName when the row matches.
 */
export function iterationCustomerLabelFromDirectoryName(directory: Customer[], raw: string): string {
    const n = String(raw || '').trim();
    if (!n) return '';
    const nl = n.toLowerCase();
    const c = directory.find(
        (x) =>
            (x.companyName || '').trim().toLowerCase() === nl ||
            (x.shortName || '').trim().toLowerCase() === nl
    );
    if (c) {
        const s = (c.shortName || '').trim();
        if (s) return s;
        return (c.companyName || n).trim();
    }
    return n;
}

/**
 * Single customer chip/label for an iteration row: directory shortName first, then the
 * parallel `customerNames[i]` snapshot (saved as shortName||companyName on edit), then directory companyName.
 */
export function displayLabelForIterationCustomerId(
    iteration: ProductIteration,
    directory: Customer[],
    customerId: string | number
): string {
    const idStr = String(customerId);
    const c = directory.find((x) => String(x.id) === idStr);
    const idx = (iteration.customerIds || []).findIndex((x) => String(x) === idStr);
    const iterSnapshot =
        idx >= 0 && iteration.customerNames?.[idx] != null ? String(iteration.customerNames[idx]).trim() : '';
    const dirShort = (c?.shortName || '').trim();
    const dirCompany = (c?.companyName || '').trim();

    if (dirShort) return dirShort;
    if (iterSnapshot) return iterSnapshot;
    if (dirCompany) return dirCompany;
    return '';
}

/**
 * Merged customers column: iteration customerIds + task-linked ids, de-duplicated.
 * Order: iteration.customerIds order, then remaining union ids. Name-only rows (no id) appended after.
 */
export function getMergedIterationCustomersLabel(
    iteration: ProductIteration,
    directory: Customer[],
    taskCustomerIds: string[]
): string {
    const unionIds = new Set<string>();
    (iteration.customerIds || []).forEach((id) => unionIds.add(String(id)));
    (taskCustomerIds || []).forEach((id) => {
        if (id != null && String(id).trim()) unionIds.add(String(id));
    });

    const seen = new Set<string>();
    const parts: string[] = [];
    const add = (s: string) => {
        const x = s.trim();
        if (!x) return;
        const k = x.toLowerCase();
        if (seen.has(k)) return;
        seen.add(k);
        parts.push(x);
    };

    const emitId = (id: string) => {
        const lab = displayLabelForIterationCustomerId(iteration, directory, id);
        if (lab) add(lab);
    };

    const emittedIds = new Set<string>();
    for (const id of iteration.customerIds || []) {
        const sid = String(id);
        if (!unionIds.has(sid) || emittedIds.has(sid)) continue;
        emittedIds.add(sid);
        emitId(sid);
    }
    for (const id of unionIds) {
        if (emittedIds.has(id)) continue;
        emittedIds.add(id);
        emitId(id);
    }

    const ids = iteration.customerIds || [];
    const names = iteration.customerNames || [];
    for (let i = 0; i < names.length; i += 1) {
        if (i < ids.length && ids[i] != null && String(ids[i]).trim() !== '') continue;
        const lab = iterationCustomerLabelFromDirectoryName(directory, String(names[i]));
        if (lab) add(lab);
    }

    return parts.join(', ');
}
