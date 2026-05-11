/**
 * Optional gated pipeline: per-block LLM extraction from domLlmStructuredText or domHtmlSegments.
 * Returns normalized columns/rows or null → caller falls back to full planner step.
 */
import { callAiModel } from '../../../utils/aiModelHelper.js';
import { parseJsonObjectFromText } from '../shared/dspherecli.shared.js';

const MAX_ROWS = 2000;
const MAX_COLS = 64;
const MAX_CELL = 8000;

const MIN_BRACKET_BLOCK_CHARS = 8;

export const segmentBlocksFromStructuredText = (text) => {
    const t = String(text || '').trim();
    if (!t) return [];
    let parts = t.split(/\n-{3,}\n/).map((s) => s.trim()).filter(Boolean);
    /* Directory SPAs often lack top-level h1–h4; one blob may still use `[Title]` lines per hit card. */
    if (parts.length <= 1) {
        const bracketParts = t
            .split(/\n(?=\[)/)
            .map((s) => s.trim())
            .filter((s) => s.length >= MIN_BRACKET_BLOCK_CHARS);
        if (bracketParts.length > 1) {
            parts = bracketParts;
        }
    }
    return parts.length > 0 ? parts : [t];
};

const stripHtmlLite = (html) => String(html || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * @param {object} payload plan step payload (goal, extractionSchema, …)
 * @param {string} goal
 * @returns {string[]}
 */
export const inferExtractionColumns = (payload, goal) => {
    const schema = payload?.extractionSchema;
    if (schema && typeof schema === 'object' && Array.isArray(schema.columns)) {
        return schema.columns
            .map((c) => String(typeof c === 'string' ? c : (c?.name ?? '')).trim())
            .filter(Boolean)
            .slice(0, MAX_COLS);
    }
    const g = String(goal || '');
    const exhibitorListing = /exhibitor|vendor|\bstand\b|booth/i.test(g)
        || (/\bdirectory\b/i.test(g) && /export|extract|csv|tabular/i.test(g));
    if (exhibitorListing) {
        return ['name', 'logo_url', 'description', 'brands', 'summary', 'stand', 'website', 'email', 'phone'];
    }
    if (/customer|company|account/i.test(g)) {
        return ['name', 'url', 'description'];
    }
    return ['title', 'detail', 'url'];
};

const normalizeTable = (columnHeaders, rawRows) => {
    let headers = Array.isArray(columnHeaders)
        ? columnHeaders.map((c) => String(c ?? '').trim()).filter(Boolean).slice(0, MAX_COLS)
        : [];
    const list = Array.isArray(rawRows) ? rawRows.slice(0, MAX_ROWS) : [];
    const rows = [];
    for (const row of list) {
        if (Array.isArray(row)) {
            rows.push(row.map((cell) => String(cell ?? '').trim().slice(0, MAX_CELL)));
            continue;
        }
        if (row && typeof row === 'object') {
            if (headers.length <= 0) {
                headers = Object.keys(row)
                    .map((k) => String(k).trim())
                    .filter(Boolean)
                    .slice(0, MAX_COLS);
            }
            rows.push(headers.map((h) => String(row[h] ?? '').trim().slice(0, MAX_CELL)));
            continue;
        }
        rows.push([]);
    }
    return { columns: headers, rows };
};

const buildBlockMessages = (columns, goal, block) => {
    const schemaObj = Object.fromEntries(columns.map((c) => [c, '']));
    const system = [
        'You are in deterministic JSON extraction mode.',
        'Return strict JSON only: {"row":{...}} where keys are exactly the schema keys.',
        'Use only visible text from input. Missing values must be "".',
        'Do not invent or guess. Same input must yield same output.',
        `Schema keys in order: ${JSON.stringify(columns)}`
    ].join('\n');
    const user = JSON.stringify({
        task: goal,
        schema: schemaObj,
        input: block
    });
    return [
        { role: 'system', content: system },
        { role: 'user', content: user }
    ];
};

/**
 * @param {object} opts
 * @param {object} opts.payload full planStep payload
 * @param {object} opts.pageContext
 * @param {string} opts.goal
 * @param {object} opts.selectedModel
 * @param {number} opts.requestTimeoutMs
 * @param {number} opts.maxRetries
 * @returns {Promise<{ columns: string[], rows: string[][], reason: string } | null>}
 */
export const tryExtensionDeterministicExtract = async ({
    payload,
    pageContext,
    goal,
    selectedModel,
    requestTimeoutMs,
    maxRetries
}) => {
    const markdown = String(pageContext?.domLlmMarkdownText || '').trim();
    const struct = String(pageContext?.domLlmStructuredText || '').trim();
    const segs = Array.isArray(pageContext?.domHtmlSegments) ? pageContext.domHtmlSegments : [];
    let blocks = segmentBlocksFromStructuredText(markdown || struct);
    if (blocks.length <= 0 && segs.length > 1) {
        blocks = segs.map((s) => stripHtmlLite(s)).filter((s) => s.length > 10);
    }
    if (blocks.length <= 0) return null;

    const maxBlocksRaw = Number(process.env.DSPHERE_DETERMINISTIC_EXTRACT_MAX_BLOCKS);
    const maxBlocks = Number.isFinite(maxBlocksRaw) && maxBlocksRaw > 0
        ? Math.min(120, Math.floor(maxBlocksRaw))
        : 40;
    blocks = blocks.slice(0, maxBlocks);

    const columns = inferExtractionColumns(payload, goal);
    if (columns.length <= 0) return null;

    const rows = [];
    for (const block of blocks) {
        const messages = buildBlockMessages(columns, goal, block);
        try {
            const txt = await callAiModel(selectedModel, messages, {
                temperature: 0,
                max_tokens: 2500,
                requestTimeoutMs,
                maxRetries,
                _meta: { operation: 'extension_deterministic_extract_block' }
            });
            const parsed = parseJsonObjectFromText(txt) || {};
            const rowObj = parsed.row && typeof parsed.row === 'object' ? parsed.row : parsed;
            if (!rowObj || typeof rowObj !== 'object') {
                return null;
            }
            rows.push(columns.map((col) => String(rowObj[col] ?? '').trim()));
        } catch {
            return null;
        }
    }

    const { columns: normCols, rows: normRows } = normalizeTable(columns, rows);
    const filled = normRows.filter(
        (r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim().length > 0)
    ).length;
    if (filled < Math.max(1, Math.ceil(blocks.length * 0.25))) {
        return null;
    }
    return {
        columns: normCols,
        rows: normRows,
        reason: 'deterministic_block_extract'
    };
};
