/**
 * Shared tabular extraction quality gate (browser-safe: no Node-only imports).
 * Used by deferred CLI extraction and extension-side emit completion.
 */

const normalize = (value) => String(value || '').trim();

/**
 * Estimate the number of repeated entities in content from structural signals.
 * Browser-safe (no Node APIs). Uses heuristics only — the result is advisory.
 * @param {{ markdownText?: string, domCompilerJson?: object, contentType?: string, explicitCount?: number }} opts
 * @returns {{ count: number, confidence: 'high'|'medium'|'low'|'none', source: string }}
 */
export const estimateExpectedItemCount = ({
    markdownText = '',
    domCompilerJson = null,
    contentType = 'markdown',
    explicitCount = 0
} = {}) => {
    if (Number.isFinite(explicitCount) && explicitCount > 0) {
        return { count: Math.floor(explicitCount), confidence: 'high', source: 'explicit' };
    }
    const meta = domCompilerJson?.metadata && typeof domCompilerJson.metadata === 'object'
        ? domCompilerJson.metadata
        : null;
    if (meta && Number(meta.collectionsDetected) > 0) {
        const sections = Array.isArray(domCompilerJson.sections) ? domCompilerJson.sections : [];
        let maxItems = 0;
        const walk = (node) => {
            if (!node || typeof node !== 'object') return;
            if (String(node.type || '').toLowerCase() === 'collection') {
                const kids = Array.isArray(node.children) ? node.children.length : 0;
                maxItems = Math.max(maxItems, kids);
            }
            for (const child of (Array.isArray(node.children) ? node.children : [])) walk(child);
            for (const sec of (Array.isArray(node.sections) ? node.sections : [])) walk(sec);
        };
        sections.forEach(walk);
        if (maxItems > 0) return { count: maxItems, confidence: 'high', source: 'dom_compiler_collection' };
    }

    const text = normalize(markdownText);
    if (!text) return { count: 0, confidence: 'none', source: 'empty' };

    if (contentType === 'json') {
        try {
            const parsed = JSON.parse(text);
            const arr = Array.isArray(parsed)
                ? parsed
                : (parsed && typeof parsed === 'object'
                    ? Object.values(parsed).find(Array.isArray) || []
                    : []);
            if (arr.length > 0) return { count: arr.length, confidence: 'high', source: 'json_array_length' };
        } catch { /* not json */ }
    }

    const h2Count = (text.match(/^## /gm) || []).length;
    if (h2Count >= 3) return { count: h2Count, confidence: 'medium', source: 'h2_headings' };

    const h3Count = (text.match(/^### /gm) || []).length;
    if (h3Count >= 3) return { count: h3Count, confidence: 'medium', source: 'h3_headings' };

    const hrSplits = text.split(/\n---+\n/).length - 1;
    if (hrSplits >= 2) return { count: hrSplits + 1, confidence: 'medium', source: 'horizontal_rules' };

    const trCount = (text.match(/<tr[\s>]/gi) || []).length;
    if (trCount >= 3) return { count: Math.max(0, trCount - 1), confidence: 'medium', source: 'table_rows' };

    const bulletBlocks = text.split(/\n\n/).filter((b) => (b.match(/^- /gm) || []).length >= 2);
    if (bulletBlocks.length >= 3) return { count: bulletBlocks.length, confidence: 'low', source: 'bullet_blocks' };

    return { count: 0, confidence: 'none', source: 'no_pattern_detected' };
};

const DEFAULT_EXPECTED_COUNT_MIN_RATIO = 0.4;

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

const fuzzyNorm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();

const toWords = (s) => fuzzyNorm(s).split(' ').filter(Boolean);

/**
 * Levenshtein-based similarity ratio (0..1, 1 = identical). Browser-safe.
 */
const editDistanceRatio = (a, b) => {
    if (a === b) return 1;
    const la = a.length;
    const lb = b.length;
    if (la === 0 || lb === 0) return 0;
    const maxLen = Math.max(la, lb);
    if (maxLen > 200) return 0;
    const prev = new Array(lb + 1);
    const curr = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) prev[j] = j;
    for (let i = 1; i <= la; i++) {
        curr[0] = i;
        for (let j = 1; j <= lb; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        }
        for (let j = 0; j <= lb; j++) prev[j] = curr[j];
    }
    return 1 - prev[lb] / maxLen;
};

const wordOverlap = (wordsA, wordsB) => {
    if (wordsA.length === 0 || wordsB.length === 0) return 0;
    let matches = 0;
    for (const w of wordsA) {
        if (wordsB.some((x) => x === w || (w.length > 3 && x.length > 3 && w.slice(0, -2) === x.slice(0, -2)))) {
            matches++;
        }
    }
    return matches / Math.max(wordsA.length, wordsB.length);
};

const FUZZY_COLUMN_THRESHOLD = 0.75;

/**
 * Find the best matching column index for a required field name.
 * Tries exact, normalized, word-overlap, and edit-distance matching.
 * @param {string[]} safeColumns — normalized column names
 * @param {string} field — lowercase required field name
 * @returns {{ index: number, method: string }}
 */
const findBestColumnIndex = (safeColumns, field) => {
    const exactIdx = safeColumns.findIndex((c) => c.toLowerCase() === field);
    if (exactIdx >= 0) return { index: exactIdx, method: 'exact' };

    const normField = fuzzyNorm(field);
    const normIdx = safeColumns.findIndex((c) => fuzzyNorm(c) === normField);
    if (normIdx >= 0) return { index: normIdx, method: 'normalized' };

    const fieldWords = toWords(field);
    let bestIdx = -1;
    let bestScore = 0;
    let bestMethod = 'none';

    for (let i = 0; i < safeColumns.length; i++) {
        const colNorm = fuzzyNorm(safeColumns[i]);
        const colWords = toWords(safeColumns[i]);

        const wo = wordOverlap(fieldWords, colWords);
        if (wo > bestScore && wo >= FUZZY_COLUMN_THRESHOLD) {
            bestScore = wo;
            bestIdx = i;
            bestMethod = 'word_overlap';
        }

        const ed = editDistanceRatio(normField, colNorm);
        if (ed > bestScore && ed >= FUZZY_COLUMN_THRESHOLD) {
            bestScore = ed;
            bestIdx = i;
            bestMethod = 'edit_distance';
        }
    }

    return { index: bestIdx, method: bestMethod };
};

/**
 * @param {{
 *  columns?: string[],
 *  rows?: unknown[][],
 *  requiredFields?: string[],
 *  minRows?: number,
 *  minFieldCoverage?: number,
 *  expectedItemCount?: number,
 *  expectedCountMinRatio?: number
 * }=} opts
 * @returns {{ valid: boolean, metrics: { item_count: number, required_field_coverage: Record<string, number>, expected_count_ratio?: number }, errors: string[] }}
 */
export const validateExtractedTableQuality = ({
    columns = [],
    rows = [],
    requiredFields = [],
    minRows = 1,
    minFieldCoverage = 0.6,
    expectedItemCount = 0,
    expectedCountMinRatio = DEFAULT_EXPECTED_COUNT_MIN_RATIO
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

    const expected = Number.isFinite(expectedItemCount) && expectedItemCount > 0 ? Math.floor(expectedItemCount) : 0;
    if (expected > 0) {
        const ratio = safeRows.length / expected;
        out.metrics.expected_count_ratio = Number(ratio.toFixed(4));
        const minRatio = Math.max(0, Math.min(1, Number(expectedCountMinRatio) || DEFAULT_EXPECTED_COUNT_MIN_RATIO));
        if (ratio < minRatio) {
            out.valid = false;
            out.errors.push(`item_count_below_expected:${safeRows.length}/${expected}:${ratio.toFixed(4)}`);
        }
    }

    const normalizedRequired = Array.isArray(requiredFields)
        ? requiredFields.map((f) => normalize(f).toLowerCase()).filter(Boolean)
        : [];
    for (const field of normalizedRequired) {
        const { index: colIdx, method: matchMethod } = findBestColumnIndex(safeColumns, field);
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
        const matchedCol = safeColumns[colIdx] || '';
        const fieldLabel = matchMethod !== 'exact' ? `${field}→${matchedCol.toLowerCase()}` : field;
        out.metrics.required_field_coverage[fieldLabel] = Number(coverage.toFixed(4));
        if (coverage < Math.max(0, Number(minFieldCoverage) || 0)) {
            out.valid = false;
            out.errors.push(`required_field_low_coverage:${fieldLabel}:${coverage.toFixed(4)}`);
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
 * @param {{ record?: Record<string, unknown>, extractionSchema?: { requiredFields?: string[], fields?: Array<{ name?: string, type?: string, required?: boolean }> }, minNonEmptyFields?: number, minUsefulFieldRatio?: number|null }} opts
 * @returns {{ valid: boolean, errors: string[], fieldCoverage: Record<string, number> }}
 */
export const validateExtractedRecordQuality = ({
    record = {},
    extractionSchema = {},
    minNonEmptyFields = 1,
    minUsefulFieldRatio = null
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

    const nonSourceFieldNames = fieldNames.filter(
        (n) => String(n || '').trim().toLowerCase() !== 'sourceurl'
    );
    const namesForOtherCheck = nonSourceFieldNames.length > 0
        ? nonSourceFieldNames
        : Object.keys(rec).filter((k) => String(k || '').trim().toLowerCase() !== 'sourceurl');
    let otherNonEmpty = 0;
    for (const name of namesForOtherCheck) {
        if (normalize(rec[name]).length > 0) otherNonEmpty += 1;
    }
    if (otherNonEmpty < 1) {
        out.valid = false;
        out.errors.push('non_sourceurl_field_required');
    }

    const ratioDenom = nonSourceFieldNames.length > 0
        ? nonSourceFieldNames.length
        : namesForOtherCheck.length;
    const ratioThreshold = minUsefulFieldRatio != null && Number.isFinite(Number(minUsefulFieldRatio))
        ? Math.max(0, Math.min(1, Number(minUsefulFieldRatio)))
        : null;
    if (ratioThreshold != null && ratioDenom > 0) {
        const ratio = otherNonEmpty / ratioDenom;
        if (ratio < ratioThreshold - 1e-9) {
            out.valid = false;
            out.errors.push(`useful_field_ratio_below:${ratio.toFixed(4)}`);
        }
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
 * Stricter gate for listing-page probe short-circuit (avoid declaring success too early on rich schemas).
 * @param {Record<string, unknown>} record
 * @param {{ requiredFields?: string[], fields?: Array<{ name?: string, required?: boolean|string }> }} extractionSchema
 * @param {{ minUsefulFieldRatio?: number, minNonEmptyFields?: number }=} options
 * @returns {{ accepted: boolean, validationResult: { valid: boolean, errors: string[], fieldCoverage: Record<string, number> }, overrideReason: string }}
 */
export const validateListingProbeAcceptance = (
    record = {},
    extractionSchema = {},
    options = {}
) => {
    const fieldsMeta = Array.isArray(extractionSchema?.fields) ? extractionSchema.fields : [];
    const fieldCount = fieldsMeta.length;
    const requiredFromSchema = Array.isArray(extractionSchema?.requiredFields)
        ? extractionSchema.requiredFields
        : [];
    const requiredFromFlags = fieldsMeta.filter(
        (f) => f && (f.required === true || String(f.required || '').toLowerCase() === 'true')
    );
    const requiredKeySet = new Set([
        ...requiredFromSchema.map((f) => normalize(f).toLowerCase()).filter(Boolean),
        ...requiredFromFlags.map((f) => normalizeRecordFieldName(f?.name).toLowerCase()).filter(Boolean)
    ]);
    const requiredCount = requiredKeySet.size;

    const ratio = Number.isFinite(Number(options.minUsefulFieldRatio))
        ? Math.max(0, Math.min(1, Number(options.minUsefulFieldRatio)))
        : 0.6;

    let minNonEmptyFields = options.minNonEmptyFields;
    let overrideReason = 'listing_probe_default';

    if (minNonEmptyFields == null || !Number.isFinite(Number(minNonEmptyFields))) {
        if (fieldCount >= 4 && requiredCount >= 2) {
            minNonEmptyFields = Math.max(1, Math.ceil(fieldCount * 0.5));
            overrideReason = 'listing_probe_rich_schema';
        } else if (fieldCount >= 8) {
            minNonEmptyFields = Math.max(1, Math.ceil(fieldCount * 0.5));
            overrideReason = 'listing_probe_many_fields';
        } else {
            minNonEmptyFields = 1;
        }
    } else {
        overrideReason = 'listing_probe_custom_thresholds';
    }

    const validationResult = validateExtractedRecordQuality({
        record,
        extractionSchema,
        minNonEmptyFields: Math.max(0, Math.floor(Number(minNonEmptyFields) || 0)),
        minUsefulFieldRatio: ratio
    });

    return {
        accepted: validationResult.valid,
        validationResult,
        overrideReason
    };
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
    browserFallbackCount = 0,
    extractionScriptCache = null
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
    const base = {
        processedUrlCount: Math.max(0, Math.floor(Number(processedCount) || 0)),
        successfulRecordCount: Math.max(0, Math.floor(Number(successCount) || 0)),
        failedUrlCount: Math.max(0, Math.floor(Number(failedCount) || 0)),
        perFieldFillRate: fill,
        retryCount: Math.max(0, Math.floor(Number(retryCount) || 0)),
        browserFallbackCount: Math.max(0, Math.floor(Number(browserFallbackCount) || 0))
    };
    if (extractionScriptCache && typeof extractionScriptCache === 'object') {
        base.extractionScriptCache = extractionScriptCache;
    }
    return base;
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
