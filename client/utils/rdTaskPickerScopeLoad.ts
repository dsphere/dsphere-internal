import { api } from '../services/api';
import type { RDTask } from '../types';

const PAGE_LIMIT = 200;
const MAX_PAGES = 25;

async function concatPaginatedProjectTasks(projectId: string): Promise<RDTask[]> {
    const out: RDTask[] = [];
    let page = 1;
    for (;;) {
        const res = await api.getRDProjectTasks(projectId, undefined, page, PAGE_LIMIT, {});
        const data = Array.isArray(res?.data) ? res.data : [];
        out.push(...data);
        const totalPages = Number(res?.pagination?.totalPages) || 1;
        if (page >= totalPages || data.length < PAGE_LIMIT) break;
        page += 1;
        if (page > MAX_PAGES) break;
    }
    return out;
}

async function concatPaginatedListTasks(filters: {
    productLineIds?: string[];
    iterationId?: string;
}): Promise<RDTask[]> {
    const out: RDTask[] = [];
    let page = 1;
    const listFilters: {
        productLineIds?: string[];
        iterationId?: string;
    } = {};
    if (filters.productLineIds?.length) listFilters.productLineIds = filters.productLineIds.map(String);
    if (filters.iterationId) listFilters.iterationId = filters.iterationId;
    for (;;) {
        const res = await api.getRDTasksList(undefined, page, PAGE_LIMIT, listFilters);
        const data = Array.isArray(res?.data) ? res.data : [];
        out.push(...data);
        const totalPages = Number(res?.pagination?.totalPages) || 1;
        if (page >= totalPages || data.length < PAGE_LIMIT) break;
        page += 1;
        if (page > MAX_PAGES) break;
    }
    return out;
}

/** Tasks eligible to link to an iteration: same RD project first; else same product line(s) as the iteration. */
export async function loadRdTasksForIterationLinkPicker(iteration: {
    projectId?: string | null;
    productLineIds?: string[] | null;
}): Promise<RDTask[]> {
    const pid = iteration.projectId != null && String(iteration.projectId).trim() !== '' ? String(iteration.projectId) : '';
    if (pid) {
        return concatPaginatedProjectTasks(pid);
    }
    const plIds = Array.isArray(iteration.productLineIds)
        ? iteration.productLineIds.map((id) => String(id).trim()).filter(Boolean)
        : [];
    if (plIds.length > 0) {
        return concatPaginatedListTasks({ productLineIds: plIds });
    }
    return [];
}

/** Tasks for release legacy-issue picker: product line when set; otherwise iteration-only scope. */
export async function loadRdTasksForReleasePicker(form: {
    product_line_id?: string | null;
    iteration_id?: string | null;
}): Promise<RDTask[]> {
    const plId = form.product_line_id != null && String(form.product_line_id).trim() !== '' ? String(form.product_line_id) : '';
    const iterId = form.iteration_id != null && String(form.iteration_id).trim() !== '' ? String(form.iteration_id) : '';
    if (plId) {
        return concatPaginatedListTasks({ productLineIds: [plId] });
    }
    if (iterId) {
        return concatPaginatedListTasks({ iterationId: iterId });
    }
    return [];
}
