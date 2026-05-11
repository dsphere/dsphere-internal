import type { ProductIteration } from '../types';

/**
 * When exactly one customer is selected on an RD task, keep iterations that either
 * have no customer restriction (empty) or include that customer.
 */
export function filterIterationsForSingleCustomer(
    iterations: ProductIteration[],
    customerId: string
): ProductIteration[] {
    const cid = String(customerId || '').trim();
    if (!cid) return iterations;
    return iterations.filter((it) => {
        const cids = it.customerIds || [];
        if (!cids.length) return true;
        return cids.some((id) => String(id) === cid);
    });
}

/** Newest first (directory API orders by created_at DESC; this keeps that after client-side filter). */
export function pickLatestIteration(iterations: ProductIteration[]): ProductIteration | undefined {
    if (!iterations.length) return undefined;
    const sorted = [...iterations].sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (tb !== ta) return tb - ta;
        return String(b.id).localeCompare(String(a.id));
    });
    return sorted[0];
}

/** If current selection is not in the filtered list (e.g. edit + filter), prepend it so the row stays visible. */
export function mergeIterationPickerList(
    filtered: ProductIteration[],
    full: ProductIteration[],
    currentIterationId: string | undefined
): ProductIteration[] {
    const id = String(currentIterationId || '').trim();
    if (!id) return filtered;
    if (filtered.some((it) => String(it.id) === id)) return filtered;
    const missing = full.find((it) => String(it.id) === id);
    return missing ? [missing, ...filtered] : filtered;
}
