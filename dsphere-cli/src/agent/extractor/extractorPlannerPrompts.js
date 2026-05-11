/**
 * Prompt templates for the 5-step extractor AI planner pipeline.
 *
 * Each step gets a focused prompt with a concrete output contract:
 *   Step 1 — Explore Structure  → JSON structure report
 *   Step 2 — Design Rules       → JSON extraction plan
 *   Step 3 — Write Script       → Executable JS
 *   Step 4 — Diagnose & Repair  → Revised JS script
 *   Step 5 — Validate           → (uses existing quality gates, no AI prompt)
 */

const normalize = (v) => String(v || '').trim();

const truncate = (text, maxChars) => {
    const s = normalize(text);
    if (s.length <= maxChars) return s;
    return `${s.slice(0, maxChars)}\n\n/* ... truncated at ${maxChars} chars ... */`;
};

const EXPLORE_SAMPLE_MAX_CHARS = 8000;
const DESIGN_PLAN_MAX_CHARS = 6000;
const SCRIPT_SAMPLE_MAX_CHARS = 6000;
const REPAIR_SAMPLE_MAX_CHARS = 4000;

// ─── Step 1: Explore Structure ──────────────────────────────────────────────

/**
 * Build the prompt for Step 1 — explore file structure.
 * The AI should describe content layout, entity separation, and field locations.
 *
 * @param {{
 *   contentSample: string,
 *   contentType: string,
 *   totalChars: number,
 *   goal: string
 * }} opts
 * @returns {string}
 */
export const buildExploreStructurePrompt = ({ contentSample = '', contentType = 'markdown', totalChars = 0, goal = '' } = {}) => {
    const sample = truncate(contentSample, EXPLORE_SAMPLE_MAX_CHARS);
    return [
        'You are a data extraction engine. Output ONLY executable JavaScript code.',
        'No markdown fences. No prose. No explanation.',
        '',
        'Your code runs in a Node.js VM sandbox with these globals:',
        '- `context` object (with goal, domLlmMarkdownText)',
        '- `console`, `require("fs")`, `require("path")`',
        '',
        'Your code MUST be synchronous and MUST return a JSON object with this exact shape:',
        '{ entitySeparator: string, estimatedEntityCount: number,',
        '  fieldsDiscovered: [{ name: string, location: string, example: string }],',
        '  contentPattern: string }',
        '',
        'Analyze the content sample below and describe the repeating data structure.',
        '- entitySeparator: describe how entities/records are delimited',
        '- estimatedEntityCount: count how many entities exist in the full content',
        '- fieldsDiscovered: list each data field with where it appears and one real example value',
        '- contentPattern: one-paragraph description of the repeating structure',
        '',
        `Content type: ${contentType}`,
        `Total content size: ${totalChars} characters`,
        `Extraction goal: ${normalize(goal)}`,
        '',
        '## Content sample',
        sample,
        '',
        'Output ONLY the JavaScript code. No explanation. The code must return the JSON object described above.'
    ].join('\n');
};

/**
 * Validate the JSON output from Step 1.
 * @param {object} parsed
 * @returns {{ valid: boolean, error?: string }}
 */
export const validateExploreOutput = (parsed) => {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { valid: false, error: 'not_a_json_object' };
    }
    if (typeof parsed.entitySeparator !== 'string' || !parsed.entitySeparator) {
        return { valid: false, error: 'missing_entitySeparator' };
    }
    if (typeof parsed.estimatedEntityCount !== 'number' || parsed.estimatedEntityCount < 0) {
        return { valid: false, error: 'invalid_estimatedEntityCount' };
    }
    if (!Array.isArray(parsed.fieldsDiscovered) || parsed.fieldsDiscovered.length === 0) {
        return { valid: false, error: 'missing_or_empty_fieldsDiscovered' };
    }
    for (const f of parsed.fieldsDiscovered) {
        if (!f || typeof f !== 'object') return { valid: false, error: 'fieldsDiscovered_item_not_object' };
        if (!normalize(f.name)) return { valid: false, error: 'fieldsDiscovered_item_missing_name' };
    }
    if (typeof parsed.contentPattern !== 'string' || !parsed.contentPattern) {
        return { valid: false, error: 'missing_contentPattern' };
    }
    return { valid: true };
};

/**
 * Build a retry prompt for Step 1 when the initial response was invalid.
 */
export const buildExploreRetryPrompt = ({ originalPrompt = '', previousAnswer = '', validationError = '' } = {}) => {
    return [
        originalPrompt,
        '',
        '[RETRY]',
        'Your previous response was invalid.',
        `Error: ${validationError}`,
        'Previous response (first 500 chars):',
        normalize(previousAnswer).slice(0, 500),
        '',
        'Please output ONLY a valid JSON object matching the contract above. No prose, no fences.'
    ].join('\n');
};

// ─── Step 2: Design Extraction Rules ────────────────────────────────────────

/**
 * Build the prompt for Step 2 — design extraction rules based on structure report.
 *
 * @param {{
 *   structureReport: object,
 *   goal: string,
 *   requiredFields: string[],
 *   contentSample: string,
 *   contentType: string
 * }} opts
 * @returns {string}
 */
export const buildDesignRulesPrompt = ({ structureReport = {}, goal = '', requiredFields = [], contentSample = '', contentType = 'markdown' } = {}) => {
    const sample = truncate(contentSample, DESIGN_PLAN_MAX_CHARS);
    return [
        'You are a data extraction engine. Output ONLY executable JavaScript code.',
        'No markdown fences. No prose. No explanation.',
        '',
        'Your code runs in a Node.js VM sandbox with these globals:',
        '- `context` object (with goal, domLlmMarkdownText)',
        '- `console`, `require("fs")`, `require("path")`',
        '',
        'Your code MUST be synchronous and MUST return a JSON object with this exact shape:',
        '{ splitStrategy: string, fieldRules: [{ field: string, rule: string }], edgeCases: string[] }',
        '',
        'Given the structure analysis below, design extraction rules:',
        '- splitStrategy: a regex pattern or description to split the content into individual entity blocks',
        '- fieldRules: for each output column, a specific extraction rule (regex, line pattern, or position)',
        '- edgeCases: potential issues to handle',
        '',
        `Content type: ${contentType}`,
        `Extraction goal: ${normalize(goal)}`,
        requiredFields.length > 0 ? `Required output columns: ${requiredFields.join(', ')}` : 'Required output columns: infer from goal and discovered fields',
        '',
        '## Structure report (from analysis step)',
        JSON.stringify(structureReport, null, 2),
        '',
        '## Content sample (for reference)',
        sample,
        '',
        'Output ONLY the JavaScript code. No explanation. The code must return the JSON object described above.'
    ].join('\n');
};

/**
 * Validate the JSON output from Step 2.
 * @param {object} parsed
 * @returns {{ valid: boolean, error?: string }}
 */
export const validateDesignOutput = (parsed) => {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { valid: false, error: 'not_a_json_object' };
    }
    if (typeof parsed.splitStrategy !== 'string' || !parsed.splitStrategy) {
        return { valid: false, error: 'missing_splitStrategy' };
    }
    if (!Array.isArray(parsed.fieldRules) || parsed.fieldRules.length === 0) {
        return { valid: false, error: 'missing_or_empty_fieldRules' };
    }
    for (const r of parsed.fieldRules) {
        if (!r || typeof r !== 'object') return { valid: false, error: 'fieldRules_item_not_object' };
        if (!normalize(r.field)) return { valid: false, error: 'fieldRules_item_missing_field' };
        if (!normalize(r.rule)) return { valid: false, error: 'fieldRules_item_missing_rule' };
    }
    return { valid: true };
};

/**
 * Build a retry prompt for Step 2 when the initial response was invalid.
 */
export const buildDesignRetryPrompt = ({ originalPrompt = '', previousAnswer = '', validationError = '' } = {}) => {
    return [
        originalPrompt,
        '',
        '[RETRY]',
        'Your previous response was invalid.',
        `Error: ${validationError}`,
        'Previous response (first 500 chars):',
        normalize(previousAnswer).slice(0, 500),
        '',
        'Please output ONLY a valid JSON object matching the contract above. No prose, no fences.'
    ].join('\n');
};

// ─── Step 3: Write Initial Script ───────────────────────────────────────────

/**
 * Build the prompt for Step 3 — write the JS extraction script.
 *
 * @param {{
 *   extractionPlan: object,
 *   sampleBlocks: string[],
 *   contentType: string,
 *   hasFilePath: boolean,
 *   goal: string,
 *   requiredFields: string[]
 * }} opts
 * @returns {string}
 */
export const buildWriteScriptPrompt = ({ extractionPlan = {}, sampleBlocks = [], contentType = 'markdown', hasFilePath = true, goal = '', requiredFields = [] } = {}) => {
    const sampleText = sampleBlocks.map((b, i) => `--- Entity block ${i + 1} ---\n${b}`).join('\n\n');
    const sample = truncate(sampleText, SCRIPT_SAMPLE_MAX_CHARS);

    const readMethod = hasFilePath
        ? "const text = require('fs').readFileSync(context.domLlmMarkdownFilePath, 'utf8');"
        : 'const text = context.domLlmMarkdownText;';

    return [
        'You are a data extraction engine. Output ONLY executable JavaScript code.',
        'No markdown fences. No prose. No explanation. No introductory text.',
        '',
        '## Sandbox environment',
        'Your code runs in a Node.js VM sandbox with these globals:',
        '- `context` object with: goal, domLlmMarkdownText, domLlmMarkdownFilePath, url, title, requiredFields',
        '- `console`, `Buffer`',
        '- `require("fs")` and `require("path")` are available',
        '',
        '## Code contract',
        'Your code MUST be synchronous and MUST return: { columns: string[], rows: any[][] }',
        'Where columns is an array of header names and rows is an array of arrays (one per entity).',
        '',
        '## Code skeleton',
        '```',
        readMethod,
        '',
        '// Split text into entity blocks',
        '// Extract fields from each block',
        '// Return { columns, rows }',
        '',
        'const columns = [/* field names */];',
        'const rows = [];',
        '// ... your extraction logic ...',
        'return { columns, rows };',
        '```',
        '',
        '## Extraction plan (from design step)',
        JSON.stringify(extractionPlan, null, 2),
        '',
        `Content type: ${contentType}`,
        `Extraction goal: ${normalize(goal)}`,
        requiredFields.length > 0 ? `Required columns: ${requiredFields.join(', ')}` : '',
        '',
        '## Sample entity blocks (from the actual file)',
        sample,
        '',
        'IMPORTANT: Follow the extraction plan exactly. Use the splitStrategy to divide content into blocks,',
        'then apply each fieldRule to extract values. Handle edge cases noted in the plan.',
        'Output ONLY the JavaScript code body. No markdown, no explanation.'
    ].join('\n');
};

// ─── Step 4: Diagnose & Repair ──────────────────────────────────────────────

/**
 * Build a diagnostic report from execution results.
 * This report is sent to the AI so it can understand what went wrong.
 *
 * @param {{
 *   script: string,
 *   runtimeError?: string,
 *   columns?: string[],
 *   rows?: any[][],
 *   estimatedEntityCount: number,
 *   sourceText: string,
 *   requiredFields?: string[]
 * }} opts
 * @returns {object}
 */
export const buildDiagnosticReport = ({
    script = '',
    runtimeError = '',
    columns = [],
    rows = [],
    estimatedEntityCount = 0,
    sourceText = '',
    requiredFields = []
} = {}) => {
    const report = {
        runtimeError: normalize(runtimeError) || null,
        rowCount: rows.length,
        expectedCount: estimatedEntityCount,
        coverageRatio: estimatedEntityCount > 0 ? +(rows.length / estimatedEntityCount).toFixed(3) : null,
        columns,
        sampleRows: rows.slice(0, 3).map((r) => Array.isArray(r) ? r : []),
        emptyCellDensity: {},
        spotCheckIssues: []
    };

    if (columns.length > 0 && rows.length > 0) {
        for (let ci = 0; ci < columns.length; ci++) {
            let empty = 0;
            for (const row of rows) {
                const cell = Array.isArray(row) ? normalize(row[ci]) : '';
                if (!cell) empty++;
            }
            const density = +(empty / rows.length).toFixed(3);
            if (density > 0.3) {
                report.emptyCellDensity[columns[ci]] = density;
            }
        }
    }

    const text = normalize(sourceText);
    if (text && rows.length > 0) {
        const sampleIndices = [];
        const step = Math.max(1, Math.floor(rows.length / 3));
        for (let i = 0; i < Math.min(3, rows.length); i++) {
            sampleIndices.push(Math.min(i * step, rows.length - 1));
        }
        for (const idx of sampleIndices) {
            const row = Array.isArray(rows[idx]) ? rows[idx] : [];
            for (let ci = 0; ci < row.length; ci++) {
                const cell = normalize(row[ci]);
                if (!cell || cell.length < 2) continue;
                const needle = cell.length > 80 ? cell.slice(0, 80) : cell;
                if (!text.includes(needle)) {
                    report.spotCheckIssues.push({
                        rowIndex: idx,
                        column: columns[ci] || `col_${ci}`,
                        value: cell.slice(0, 100),
                        reason: 'value_not_found_in_source'
                    });
                }
            }
        }
        report.spotCheckIssues = report.spotCheckIssues.slice(0, 10);
    }

    return report;
};

/**
 * Build the repair prompt for Step 4 — diagnose and fix a broken script.
 *
 * @param {{
 *   currentScript: string,
 *   diagnosticReport: object,
 *   extractionPlan: object,
 *   contentType: string,
 *   hasFilePath: boolean,
 *   sampleBlocks: string[],
 *   iteration: number
 * }} opts
 * @returns {string}
 */
export const buildRepairPrompt = ({
    currentScript = '',
    diagnosticReport = {},
    extractionPlan = {},
    contentType = 'markdown',
    hasFilePath = true,
    sampleBlocks = [],
    iteration = 1
} = {}) => {
    const diag = diagnosticReport;
    const problems = [];

    if (diag.runtimeError) {
        problems.push(`RUNTIME ERROR: ${diag.runtimeError}`);
    }
    if (diag.expectedCount > 0 && diag.rowCount < diag.expectedCount * 0.5) {
        problems.push(`LOW ROW COUNT: Got ${diag.rowCount} rows but expected ~${diag.expectedCount}. The split strategy may be wrong.`);
    }
    if (diag.rowCount === 0 && !diag.runtimeError) {
        problems.push('ZERO ROWS: The script returned no data. The split regex likely does not match the content.');
    }

    const highEmptyFields = Object.entries(diag.emptyCellDensity || {})
        .filter(([, d]) => d > 0.5);
    for (const [field, density] of highEmptyFields) {
        problems.push(`FIELD "${field}" is ${(density * 100).toFixed(0)}% empty — the extraction rule for this field is likely wrong.`);
    }

    for (const issue of (diag.spotCheckIssues || []).slice(0, 5)) {
        problems.push(`SPOT-CHECK FAIL: row[${issue.rowIndex}].${issue.column} = "${issue.value}" was not found in source text.`);
    }

    const sampleText = sampleBlocks.map((b, i) => `--- Entity block ${i + 1} ---\n${b}`).join('\n\n');
    const sample = truncate(sampleText, REPAIR_SAMPLE_MAX_CHARS);

    const readMethod = hasFilePath
        ? "const text = require('fs').readFileSync(context.domLlmMarkdownFilePath, 'utf8');"
        : 'const text = context.domLlmMarkdownText;';

    return [
        `You are a data extraction debugger. This is repair iteration ${iteration}.`,
        'The current extraction script has problems. Fix them and output ONLY the corrected JavaScript code.',
        'No markdown fences. No prose. No explanation.',
        '',
        '## Sandbox environment',
        '- `context` object with: goal, domLlmMarkdownText, domLlmMarkdownFilePath, url, title, requiredFields',
        '- `require("fs")` and `require("path")` are available',
        `- Read content: ${readMethod}`,
        '- Code MUST be synchronous and return: { columns: string[], rows: any[][] }',
        '',
        '## Problems detected',
        problems.length > 0 ? problems.join('\n') : 'No specific problems detected, but results need improvement.',
        '',
        '## Diagnostic details',
        `Row count: ${diag.rowCount} (expected: ~${diag.expectedCount})`,
        diag.sampleRows?.length > 0 ? `First 3 extracted rows:\n${JSON.stringify(diag.sampleRows, null, 2)}` : 'No rows extracted.',
        '',
        '## Original extraction plan',
        JSON.stringify(extractionPlan, null, 2),
        '',
        '## Sample entity blocks (from actual file)',
        sample,
        '',
        '## Current script (to fix)',
        currentScript,
        '',
        'Output ONLY the corrected JavaScript code. Follow the extraction plan, fix the identified problems.'
    ].join('\n');
};
