/**
 * Shared tabular extraction quality gate (browser-safe: no Node-only imports).
 * Used by deferred CLI extraction and extension-side emit completion.
 *
 * Vendored under browser-extension/ so MV3 service worker imports stay inside the
 * extension package. Canonical copy: agent/extractor/extractionQualityGate.js — keep in sync.
 */

const normalize = (value) => String(value || '').trim();

/** Standard vocabulary for extraction strategy telemetry (extension + CLI). */
export const EXTRACTION_STRATEGY = {
    EXTENSION_EMIT_EXTRACTED_DATA: 'extension_emit_extracted_data',
    DETERMINISTIC_MARKDOWN_DSL: 'deterministic_markdown_dsl',
    RELAY_MARKDOWN_JS: 'relay_markdown_js',
    SEED_SCRIPT_FALLBACK: 'seed_script_fallback',
    LEGACY_EXTRACT_TABLE: 'legacy_extract_table',
    PLANNER_BYPASSED_MARKDOWN_FIRST: 'planner_bypassed_markdown_first',
    EXTRACTOR_SCRIPT_DEFERRED_TO_CLI: 'extractor_script_deferred_to_cli',
    MULTI_PAGE_URL_DISCOVERY: 'multi_page_url_discovery'
};

/**
 * @param {{
 *   columns?: string[],
 *   rows?: unknown[][],
 *   requiredFields?: string[],
 *   minRows?: number,
 *   minFieldCoverage?: number
 * }=} opts
 * @returns {{ valid: boolean, metrics: { item_count: number, required_field_coverage: Record<string, number> }, errors: string[] }}
 */
export const validateExtractedTableQuality = ({
    columns = [],
    rows = [],
    requiredFields = [],
    minRows = 1,
    minFieldCoverage = 0.6
} = {}) => {
    const out = {
        valid: true,
        metrics: {
            item_count: Array.isArray(rows) ? rows.length : 0,
            required_field_coverage: {}
        },
        errors: []
    };
    const safeColumns = Array.isArray(columns) ? columns.map((c) => normalize(c)) : [];
    const safeRows = Array.isArray(rows) ? rows : [];
    if (safeRows.length < Math.max(0, Number(minRows) || 0)) {
        out.valid = false;
        out.errors.push(`item_count_below_threshold:${safeRows.length}`);
    }
    const normalizedRequired = Array.isArray(requiredFields)
        ? requiredFields.map((f) => normalize(f).toLowerCase()).filter(Boolean)
        : [];
    for (const field of normalizedRequired) {
        const colIdx = safeColumns.findIndex((c) => c.toLowerCase() === field);
        if (colIdx < 0) {
            out.valid = false;
            out.metrics.required_field_coverage[field] = 0;
            out.errors.push(`required_field_missing:${field}`);
            continue;
        }
        const nonEmpty = safeRows.reduce((acc, row) => {
            const v = Array.isArray(row) ? row[colIdx] : '';
            return acc + (normalize(v) ? 1 : 0);
        }, 0);
        const coverage = safeRows.length > 0 ? nonEmpty / safeRows.length : 0;
        out.metrics.required_field_coverage[field] = Number(coverage.toFixed(4));
        if (coverage < Math.max(0, Number(minFieldCoverage) || 0)) {
            out.valid = false;
            out.errors.push(`required_field_low_coverage:${field}:${coverage.toFixed(4)}`);
        }
    }
    if (safeColumns.length <= 0) {
        out.valid = false;
        out.errors.push('columns_empty');
    }
    return out;
};

const EXTENSION_EMIT_MAX_COLUMNS = 5;

/**
 * Policy: simple tables may complete in-extension; schema-heavy goals defer to CLI.
 * @param {{ columns?: string[], rows?: unknown[][], requiredFields?: string[] }=} opts
 * @returns {{ defer: boolean, reason: string }}
 */
const normalizeRecordFieldName = (name) => String(name || '').trim();

const looksLikeEmail = (value) => {
    const s = normalize(value);
    if (!s) return true;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(s);
};

const looksLikePhone = (value) => {
    const s = normalize(value).replace(/[\s().-]/g, '');
    if (!s) return true;
    return /^\+?[0-9]{7,15}$/.test(s);
};

const looksLikeUrl = (value) => {
    const s = normalize(value);
    if (!s) return true;
    try {
        const u = new URL(s);
        return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
        return false;
    }
};

/**
 * Per-record validation for detail fanout / object-shaped extracts.
 * @param {{ record?: Record<string, unknown>, extractionSchema?: { requiredFields?: string[], fields?: Array<{ name?: string, type?: string, required?: boolean }> } }} opts
 * @returns {{ valid: boolean, errors: string[], fieldCoverage: Record<string, number> }}
 */
export const validateExtractedRecordQuality = ({
    record = {},
    extractionSchema = {},
    minNonEmptyFields = 1
} = {}) => {
    const out = {
        valid: true,
        errors: [],
        fieldCoverage: {}
    };
    const rec = record && typeof record === 'object' && !Array.isArray(record) ? record : {};
    const fieldsMeta = Array.isArray(extractionSchema?.fields) ? extractionSchema.fields : [];
    const fieldNames = fieldsMeta.length > 0
        ? fieldsMeta.map((f) => normalizeRecordFieldName(f?.name)).filter(Boolean)
        : Object.keys(rec).map((k) => normalizeRecordFieldName(k)).filter(Boolean);
    const requiredFromSchema = Array.isArray(extractionSchema?.requiredFields)
        ? extractionSchema.requiredFields.map((f) => normalizeRecordFieldName(f).toLowerCase()).filter(Boolean)
        : [];
    const requiredFromFields = fieldsMeta
        .filter((f) => f && (f.required === true || String(f.required || '').toLowerCase() === 'true'))
        .map((f) => normalizeRecordFieldName(f.name).toLowerCase())
        .filter(Boolean);
    const requiredSet = new Set([...requiredFromSchema, ...requiredFromFields]);

    let nonEmpty = 0;
    for (const name of fieldNames) {
        const v = rec[name];
        const filled = normalize(v).length > 0 ? 1 : 0;
        out.fieldCoverage[name] = filled;
        if (filled) nonEmpty += 1;
    }

    const sourceUrl = normalize(rec.SourceURL);
    if (!sourceUrl) {
        out.valid = false;
        out.errors.push('missing_source_url');
    }

    for (const req of requiredSet) {
        const meta = fieldsMeta.find((f) => normalizeRecordFieldName(f?.name).toLowerCase() === req);
        const colName = meta ? normalizeRecordFieldName(meta.name) : req;
        const keyMatch = Object.keys(rec).find((k) => normalizeRecordFieldName(k).toLowerCase() === req);
        const val = keyMatch != null ? rec[keyMatch] : rec[colName];
        if (!normalize(val)) {
            out.valid = false;
            out.errors.push(`required_field_empty:${req}`);
        }
    }

    const typeByName = {};
    for (const f of fieldsMeta) {
        const n = normalizeRecordFieldName(f?.name);
        if (n) typeByName[n.toLowerCase()] = String(f?.type || '').trim().toLowerCase();
    }
    for (const [k, v] of Object.entries(rec)) {
        const t = typeByName[String(k || '').trim().toLowerCase()] || '';
        const s = normalize(v);
        if (!s) continue;
        if (t === 'email' && !looksLikeEmail(s)) {
            out.valid = false;
            out.errors.push(`invalid_email:${k}`);
        }
        if (t === 'phone' && !looksLikePhone(s)) {
            out.valid = false;
            out.errors.push(`invalid_phone:${k}`);
        }
        if (t === 'url' && !looksLikeUrl(s)) {
            out.valid = false;
            out.errors.push(`invalid_url:${k}`);
        }
    }

    const minNE = Math.max(0, Number(minNonEmptyFields) || 0);
    if (nonEmpty < minNE) {
        out.valid = false;
        out.errors.push(`non_empty_field_count_below:${nonEmpty}`);
    }

    return out;
};

/**
 * @param {{
 *   processedCount?: number,
 *   successCount?: number,
 *   failedCount?: number,
 *   records?: Record<string, unknown>[],
 *   extractionSchema?: { fields?: Array<{ name?: string }> },
 *   retryCount?: number,
 *   browserFallbackCount?: number
 * }} opts
 */
export const summarizeCrawlCoverage = ({
    processedCount = 0,
    successCount = 0,
    failedCount = 0,
    records = [],
    extractionSchema = {},
    retryCount = 0,
    browserFallbackCount = 0
} = {}) => {
    const fieldsMeta = Array.isArray(extractionSchema?.fields) ? extractionSchema.fields : [];
    const fieldNames = fieldsMeta.length > 0
        ? fieldsMeta.map((f) => normalizeRecordFieldName(f?.name)).filter(Boolean)
        : [];
    const list = Array.isArray(records) ? records : [];
    const fill = {};
    for (const name of fieldNames) {
        let n = 0;
        for (const r of list) {
            if (r && typeof r === 'object' && normalize(r[name]).length > 0) n += 1;
        }
        fill[name] = list.length > 0 ? Number((n / list.length).toFixed(4)) : 0;
    }
    return {
        processedUrlCount: Math.max(0, Math.floor(Number(processedCount) || 0)),
        successfulRecordCount: Math.max(0, Math.floor(Number(successCount) || 0)),
        failedUrlCount: Math.max(0, Math.floor(Number(failedCount) || 0)),
        perFieldFillRate: fill,
        retryCount: Math.max(0, Math.floor(Number(retryCount) || 0)),
        browserFallbackCount: Math.max(0, Math.floor(Number(browserFallbackCount) || 0))
    };
};

export const shouldDeferToCliExtraction = ({
    columns = [],
    rows: _rows = [],
    requiredFields = []
} = {}) => {
    const fields = Array.isArray(requiredFields) ? requiredFields.map((f) => normalize(f)).filter(Boolean) : [];
    if (fields.length > 0) {
        return { defer: true, reason: 'goal_specifies_required_fields' };
    }
    const colCount = Array.isArray(columns) ? columns.length : 0;
    if (colCount > EXTENSION_EMIT_MAX_COLUMNS) {
        return { defer: true, reason: 'table_wider_than_extension_threshold' };
    }
    return { defer: false, reason: 'extension_emit_allowed' };
};

export { EXTENSION_EMIT_MAX_COLUMNS };
