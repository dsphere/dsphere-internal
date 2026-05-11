/**
 * Small helper to count grid rows that contain at least one non-empty cell (used for extract metadata/validation).
 */
export const countNonEmptyRows = (rows) => {
    if (!Array.isArray(rows)) return 0;
    let n = 0;
    for (const row of rows) {
        if (!Array.isArray(row)) continue;
        if (row.some((c) => String(c ?? '').trim().length > 0)) n += 1;
    }
    return n;
};
