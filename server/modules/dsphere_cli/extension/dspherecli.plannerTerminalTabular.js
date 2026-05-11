/**
 * Holds terminal `emit_extracted_data` tables for bridge tasks until `POST .../complete`
 * (extension sends `metadata.serverStoredPlannerTabular` and omits `rows` on the wire).
 * In-memory only; invalidated on bridge complete (after merge) or fail.
 */

const store = new Map();

const nonEmptyTabular = (columns, rows) => {
    const cols = Array.isArray(columns) ? columns : [];
    const r = Array.isArray(rows) ? rows : [];
    if (cols.length <= 0) return false;
    return r.some(
        (row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim().length > 0)
    );
};

/**
 * @param {string} taskSessionId bridge taskSessionId
 * @param {{ columns?: string[], rows?: any[][], plannerReason?: string }} payload
 * @returns {boolean}
 */
export const storePlannerTerminalTabularForBridge = (taskSessionId, payload = {}) => {
    const id = String(taskSessionId || '').trim();
    if (!id) return false;
    const columns = Array.isArray(payload.columns) ? payload.columns : [];
    const rows = Array.isArray(payload.rows) ? payload.rows : [];
    if (!nonEmptyTabular(columns, rows)) return false;
    store.set(id, {
        columns,
        rows,
        plannerReason: String(payload.plannerReason || '').trim()
    });
    return true;
};

/**
 * @param {string} taskSessionId
 * @returns {{ columns: string[], rows: any[][], plannerReason: string } | null}
 */
export const takePlannerTerminalTabularForBridge = (taskSessionId) => {
    const id = String(taskSessionId || '').trim();
    if (!id) return null;
    const row = store.get(id);
    if (!row) return null;
    store.delete(id);
    return row;
};

/**
 * @param {string} taskSessionId
 */
export const invalidatePlannerTerminalTabularForBridge = (taskSessionId) => {
    const id = String(taskSessionId || '').trim();
    if (!id) return;
    store.delete(id);
};

/** @test-only */
export const __plannerTerminalTabularTestOnly = {
    reset() {
        store.clear();
    },
    size() {
        return store.size;
    },
    peek(id) {
        return store.get(String(id || '').trim()) ?? null;
    }
};
