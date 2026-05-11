/**
 * Planner/model payload shaping: normalize and cap extracted tables, parse loose JSON from model text,
 * recover `extractor_script` / `emit_extracted_data` when the structured planner response is incomplete,
 * and merge hints from raw `aiResponse`.
 */
const MAX_MODEL_EXTRACT_ROWS = 2000;
const MAX_MODEL_EXTRACT_COLS = 64;
const MAX_MODEL_EXTRACT_CELL_LEN = 8000;
const MAX_EXTRACTOR_SCRIPT_LEN = 24000;

export const normalizeModelExtractedTable = (action) => {
    const colName = (c) => {
        if (c == null) return '';
        if (typeof c === 'string') return String(c).trim();
        if (typeof c === 'object' && c.name != null) return String(c.name).trim();
        return '';
    };
    let columns = (Array.isArray(action?.columns)
        ? action.columns.map((c) => colName(c).slice(0, MAX_MODEL_EXTRACT_CELL_LEN)).filter(Boolean)
        : []
    ).slice(0, MAX_MODEL_EXTRACT_COLS);
    const rawRows = Array.isArray(action?.rows) ? action.rows.slice(0, MAX_MODEL_EXTRACT_ROWS) : [];
    const rows = [];
    for (const row of rawRows) {
        if (Array.isArray(row)) {
            rows.push(row.map((c) => String(c ?? '').trim().slice(0, MAX_MODEL_EXTRACT_CELL_LEN)));
            continue;
        }
        if (row && typeof row === 'object') {
            if (columns.length <= 0) {
                columns = Object.keys(row)
                    .map((k) => String(k).trim())
                    .filter(Boolean)
                    .slice(0, MAX_MODEL_EXTRACT_COLS)
                    .map((k) => k.slice(0, MAX_MODEL_EXTRACT_CELL_LEN));
            }
            rows.push(columns.map((h) => String(row[h] ?? '').trim().slice(0, MAX_MODEL_EXTRACT_CELL_LEN)));
            continue;
        }
        rows.push([]);
    }
    let outColumns = columns;
    let outRows = rows;
    if (outColumns.length <= 0 && outRows.length > 0) {
        const w = Math.min(
            MAX_MODEL_EXTRACT_COLS,
            Math.max(...outRows.map((r) => (Array.isArray(r) ? r.length : 0)), 0)
        );
        outColumns = Array.from({ length: w }, (_, i) => `col_${i + 1}`);
    }
    const w = outColumns.length > 0 ? outColumns.length : 0;
    outRows = outRows.map((r) => {
        const cells = Array.isArray(r) ? [...r] : [];
        while (cells.length < w) cells.push('');
        return cells.slice(0, w);
    });
    return { columns: outColumns, rows: outRows };
};

export const getExtractorScriptFromAction = (action) => String(
    action?.extractorScript
    || action?.script
    || ''
).trim().slice(0, MAX_EXTRACTOR_SCRIPT_LEN);

const stripMarkdownCodeFence = (s) => {
    let t = String(s || '').trim();
    if (t.startsWith('```')) {
        t = t.replace(/^```[a-zA-Z0-9]*\r?\n?/, '').replace(/\r?\n?```\s*$/, '').trim();
    }
    return t;
};

/** Extract innermost `{...}` block starting at `openBraceIndex` (must be `{`). */
const sliceBlockInnerFromOpenBrace = (source, openBraceIndex) => {
    if (
        openBraceIndex < 0
        || openBraceIndex >= source.length
        || source[openBraceIndex] !== '{'
    ) {
        return null;
    }
    let depth = 0;
    for (let i = openBraceIndex; i < source.length; i++) {
        const c = source[i];
        if (c === '{') depth++;
        else if (c === '}') {
            depth--;
            if (depth === 0) return source.slice(openBraceIndex + 1, i);
        }
    }
    return null;
};

/**
 * Planner contract asks for a function *body* compiled as `new Function("context", '"use strict";\\n' + body)`.
 * Models often return `function (context) { ... }`, `(context) => { ... }`, or `(function () { ... return {...}; })();`.
 * The latter as a whole body makes `new Function` return undefined (IIFE result discarded) — strip to the inner statements.
 *
 * Used by CLI-side `runModelExtractorScriptInNode` (jsdom + vm); extension only passes the body through the bridge.
 */
export const normalizeExtractorScriptBodyForNewFunction = (raw) => {
    let s = stripMarkdownCodeFence(raw);
    if (!s) return s;

    const iifeWrapped = /^\(\s*(async\s+)?function(?:\s+\w+)?\s*\([^)]*\)\s*\{/;
    const iifeM = s.match(iifeWrapped);
    if (iifeM) {
        const braceIdx = iifeM.index + iifeM[0].length - 1;
        const inner = sliceBlockInnerFromOpenBrace(s, braceIdx);
        if (inner != null) return inner.trim();
    }

    const funcHead = /^(async\s+)?function(?:\s+\w+)?\s*\([^)]*\)\s*\{/;
    const fm = s.match(funcHead);
    if (fm) {
        const braceIdx = fm.index + fm[0].length - 1;
        const inner = sliceBlockInnerFromOpenBrace(s, braceIdx);
        if (inner != null) return inner.trim();
    }

    const parenOrAsyncArrow = /^(async\s*)?\([^)]*\)\s*=>\s*\{/;
    const am = s.match(parenOrAsyncArrow);
    if (am) {
        const braceIdx = am.index + am[0].length - 1;
        const inner = sliceBlockInnerFromOpenBrace(s, braceIdx);
        if (inner != null) return inner.trim();
    }

    const identArrow = /^[A-Za-z_$][\w$]*\s*=>\s*\{/;
    if (identArrow.test(s)) {
        const open = s.indexOf('{');
        const inner = sliceBlockInnerFromOpenBrace(s, open);
        if (inner != null) return inner.trim();
    }

    return s;
};

export const modelExtractPayloadHasNonEmptyCells = (action) => {
    const { columns, rows } = normalizeModelExtractedTable(action);
    if (columns.length <= 0) return false;
    return rows.some(
        (row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim().length > 0)
    );
};

/**
 * Brace-aware JSON slice — keep aligned with `server/modules/dsphere_cli/shared/dspherecli.shared.js`
 * so extension can recover `nextAction.rows` when the structured WS payload omits them
 * (truncation) while `aiResponse` still contains valid planner JSON.
 */
const sliceBalancedJsonObjectExtensionPlanner = (text, startIdx) => {
    if (startIdx < 0 || startIdx >= text.length || text[startIdx] !== '{') return null;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = startIdx; i < text.length; i += 1) {
        const c = text[i];
        if (inStr) {
            if (esc) {
                esc = false;
                continue;
            }
            if (c === '\\') {
                esc = true;
                continue;
            }
            if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') {
            inStr = true;
            continue;
        }
        if (c === '{') depth += 1;
        else if (c === '}') {
            depth -= 1;
            if (depth === 0) return text.slice(startIdx, i + 1);
        }
    }
    return null;
};

const parsePlannerJsonWithBalancedBracesExtension = (text, tryParse) => {
    const needles = ['{"done"', '{"nextAction"'];
    for (const needle of needles) {
        let searchEnd = text.length;
        while (searchEnd > 0) {
            const idx = text.lastIndexOf(needle, searchEnd - 1);
            if (idx < 0) break;
            const slice = sliceBalancedJsonObjectExtensionPlanner(text, idx);
            if (slice) {
                const o = tryParse(slice);
                if (o && typeof o === 'object' && ('nextAction' in o || 'done' in o)) {
                    return o;
                }
            }
            searchEnd = idx;
        }
    }
    return null;
};

export const parseExtensionPlannerJsonFromText = (value) => {
    const text = String(value || '').trim();
    if (!text) return null;
    const tryParse = (t) => {
        try {
            const o = JSON.parse(String(t || '').trim());
            return o && typeof o === 'object' ? o : null;
        } catch {
            return null;
        }
    };
    let p = tryParse(text);
    if (p) return p;
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
        p = tryParse(text.slice(start, end + 1));
        if (p) return p;
    }
    const parseAfterThinkClose = (closeTag) => {
        const idx = text.lastIndexOf(closeTag);
        if (idx < 0) return null;
        const after = text.slice(idx + closeTag.length).trim();
        let out = tryParse(after);
        if (out) return out;
        const a0 = after.indexOf('{');
        const a1 = after.lastIndexOf('}');
        if (a0 >= 0 && a1 > a0) {
            out = tryParse(after.slice(a0, a1 + 1));
            if (out) return out;
        }
        return null;
    };
    p = parseAfterThinkClose('`</think>`');
    if (p) return p;
    p = parseAfterThinkClose('</think>');
    if (p) return p;
    for (let i = text.lastIndexOf('{'); i >= 0; i = text.lastIndexOf('{', i - 1)) {
        const slice = text.slice(i);
        const eOnly = slice.lastIndexOf('}');
        if (eOnly <= 0) continue;
        p = tryParse(slice.slice(0, eOnly + 1));
        if (p && ('nextAction' in p || 'done' in p)) return p;
    }
    p = parsePlannerJsonWithBalancedBracesExtension(text, tryParse);
    return p || null;
};

/** Re-parse `aiResponse` when `nextAction.rows` did not survive the WS round-trip but raw text did. */
export const recoverEmitExtractedTableFromPlannerResponse = (plannerResponse, action) => {
    const raw = String(plannerResponse?.aiResponse || '').trim();
    if (!raw) return null;
    const parsedRoot = parseExtensionPlannerJsonFromText(raw);
    if (!parsedRoot || typeof parsedRoot !== 'object') return null;
    const na = parsedRoot.nextAction && typeof parsedRoot.nextAction === 'object'
        ? parsedRoot.nextAction
        : null;
    if (!na) return null;
    const naType = String(na.type || '').trim().toLowerCase();
    if (
        naType
        && naType !== 'emit_extracted_data'
        && naType !== 'finish'
    ) {
        return null;
    }
    const merged = {
        ...(action && typeof action === 'object' ? action : {}),
        type: 'emit_extracted_data',
        columns: Array.isArray(na.columns) && na.columns.length > 0 ? na.columns : action?.columns,
        rows: Array.isArray(na.rows) && na.rows.length > 0 ? na.rows : action?.rows
    };
    const { columns, rows } = normalizeModelExtractedTable(merged);
    const has = columns.length > 0 && rows.some(
        (row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim().length > 0)
    );
    return has ? { columns, rows } : null;
};

/** Re-parse `aiResponse` when `nextAction.extractorScript` was dropped by transport/normalization. */
export const recoverExtractorScriptFromPlannerResponse = (plannerResponse, action) => {
    const current = getExtractorScriptFromAction(action || {});
    if (current) return current;
    const raw = String(plannerResponse?.aiResponse || '').trim();
    if (!raw) return '';
    const parsedRoot = parseExtensionPlannerJsonFromText(raw);
    if (!parsedRoot || typeof parsedRoot !== 'object') return '';
    const na = parsedRoot.nextAction && typeof parsedRoot.nextAction === 'object'
        ? parsedRoot.nextAction
        : null;
    if (!na) return '';
    const naType = String(na.type || '').trim().toLowerCase();
    if (naType && naType !== 'extractor_script' && naType !== 'finish') return '';
    return getExtractorScriptFromAction(na);
};

/**
 * When the WS payload normalizes a missing/invalid `nextAction` to `{ type: wait }` or drops `type`,
 * but `aiResponse` still contains the planner's strict JSON, merge so completion / emit_extracted_data
 * paths run instead of looping on premature-finish or empty extract.
 */
export const enrichPlannerResponseFromAiResponse = (plannerResponse) => {
    if (!plannerResponse || typeof plannerResponse !== 'object') return;
    const existing = plannerResponse.nextAction && typeof plannerResponse.nextAction === 'object'
        ? plannerResponse.nextAction
        : null;
    const existingType = String(existing?.type || '').trim().toLowerCase();
    if (
        existingType === 'emit_extracted_data'
        && modelExtractPayloadHasNonEmptyCells(existing)
    ) {
        return;
    }
    if (
        existingType
        && ![
            '',
            'wait',
            'finish',
            'emit_extracted_data',
            'extractor_script'
        ].includes(existingType)
    ) {
        return;
    }
    const raw = String(plannerResponse.aiResponse || '').trim();
    if (!raw) return;
    const parsed = parseExtensionPlannerJsonFromText(raw);
    if (!parsed || typeof parsed !== 'object') return;
    const na = parsed.nextAction && typeof parsed.nextAction === 'object' ? parsed.nextAction : null;
    if (!na) return;
    const nt = String(na.type || '').trim().toLowerCase();
    if (!nt) return;
    plannerResponse.nextAction = {
        ...(existing || {}),
        ...na,
        type: nt
    };
    if (typeof parsed.done === 'boolean' && parsed.done) {
        plannerResponse.done = true;
    }
    const pr = String(parsed.reason || '').trim();
    if (pr && !String(plannerResponse.reason || '').trim()) {
        plannerResponse.reason = pr;
    }
};
