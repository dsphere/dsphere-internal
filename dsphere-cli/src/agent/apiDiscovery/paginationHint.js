/**
 * Non-LLM pagination hints from JSON response shape + common param names.
 */

const PAGE_KEYS = ['page', 'pageNum', 'pageNumber', 'currentPage', 'p'];
const OFFSET_KEYS = ['offset', 'skip', 'start'];
const SIZE_KEYS = ['pageSize', 'limit', 'size', 'perPage', 'page_size'];
const TOTAL_KEYS = ['total', 'totalCount', 'totalElements', 'count', 'recordCount'];
const CURSOR_KEYS = ['cursor', 'nextCursor', 'next_token', 'nextPageToken'];

const findNumericField = (obj, keys) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    for (const k of keys) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) {
            const v = obj[k];
            if (typeof v === 'number' && Number.isFinite(v)) return { key: k, value: v };
            if (typeof v === 'string' && /^\d+$/.test(v)) return { key: k, value: Number(v) };
        }
    }
    return null;
};

/**
 * @param {*} json — parsed response body
 * @returns {{ type: string, param?: string, start?: number, step?: number, has_more_field?: string } | null}
 */
export const inferPaginationHint = (json) => {
    if (json == null) return { type: 'none' };
    if (Array.isArray(json)) {
        return { type: 'none' };
    }
    if (typeof json !== 'object') {
        return { type: 'none' };
    }
    const data = json.data && typeof json.data === 'object' ? json.data : json;
    const meta = json.meta && typeof json.meta === 'object' ? json.meta : null;
    const pageInfo = json.pageInfo && typeof json.pageInfo === 'object' ? json.pageInfo : null;
    const combined = { ...json, ...(meta || {}), ...(pageInfo || {}) };

    for (const ck of CURSOR_KEYS) {
        if (Object.prototype.hasOwnProperty.call(combined, ck) && combined[ck] != null && combined[ck] !== '') {
            return { type: 'cursor', param: ck, has_more_field: combined.hasMore === false ? undefined : 'hasMore' };
        }
    }

    const page = findNumericField(combined, PAGE_KEYS);
    const offset = findNumericField(combined, OFFSET_KEYS);
    const total = findNumericField(combined, TOTAL_KEYS);
    const size = findNumericField(combined, SIZE_KEYS);

    if (page) {
        return {
            type: 'page',
            param: page.key,
            start: page.value,
            step: 1,
            ...(total ? { total: total.value } : {}),
            ...(size ? { page_size_param: size.key } : {})
        };
    }
    if (offset) {
        return {
            type: 'offset',
            param: offset.key,
            start: offset.value,
            step: size?.value || 20,
            ...(total ? { total: total.value } : {}),
            ...(size ? { size_param: size.key } : {})
        };
    }
    if (typeof data === 'object' && data && Array.isArray(data.list) && (combined.hasMore === true || combined.has_more === true)) {
        return { type: 'page', param: 'page', start: 1, step: 1, has_more_field: 'hasMore' };
    }
    return { type: 'none' };
};
