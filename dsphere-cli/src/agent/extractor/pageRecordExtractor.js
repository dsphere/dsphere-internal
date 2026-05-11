/**
 * Single-page record extraction: DOM compile → markdown heuristics / optional DSL fields (site-agnostic).
 */
import { compileDomCached } from '../dom-compiler/compileCache.js';
import { EXTRACTION_STRATEGY, validateExtractedRecordQuality } from './extractionQualityGate.js';

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Seed row first; non-empty extracted values override.
 * @param {Record<string, string>} seedRow
 * @param {Record<string, string>} extracted
 */
export const mergeSeedWithRecord = (seedRow, extracted) => {
    const base = seedRow && typeof seedRow === 'object' && !Array.isArray(seedRow)
        ? { ...seedRow }
        : {};
    for (const [k, v] of Object.entries(extracted || {})) {
        const d = String(v ?? '').trim();
        if (d) base[k] = d;
    }
    return base;
};

/** Split CamelCase into separate words: "CompanyActivity" → "Company Activity" */
const camelToWords = (s) => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2');

/**
 * Extract heading-based blocks from markdown.
 * Returns Map<lowercase heading, content string>.
 */
const buildHeadingBlockMap = (markdown) => {
    const lines = String(markdown || '').split('\n');
    const map = new Map();
    let currentKey = '';
    const buf = [];
    const flush = () => {
        if (currentKey) {
            const text = buf.join('\n').trim();
            if (text) map.set(currentKey, text);
        }
    };
    for (const line of lines) {
        const hm = line.match(/^#{1,4}\s+(.+)$/);
        if (hm) {
            flush();
            currentKey = hm[1].trim().toLowerCase().replace(/\s*\(\d+\)\s*$/, '');
            buf.length = 0;
        } else if (currentKey) {
            buf.push(line);
        }
    }
    flush();
    return map;
};

const heuristicFromMarkdown = (markdown, fieldNames) => {
    const blob = String(markdown || '');
    const rec = {};
    const headingMap = buildHeadingBlockMap(blob);

    for (const name of fieldNames) {
        const n = String(name || '').trim();
        if (!n || n === 'SourceURL') continue;
        const esc = escapeRe(n);
        const spaced = camelToWords(n);
        const spacedEsc = escapeRe(spaced);

        const inlinePatterns = [
            new RegExp(`^\\s*${esc}\\s*[:\\-]\\s*(.+)$`, 'im'),
            new RegExp(`\\*\\*${esc}\\*\\*[:\\s]*(.+)$`, 'im'),
            new RegExp(`^\\s*${spacedEsc}\\s*[:\\-]\\s*(.+)$`, 'im'),
            new RegExp(`\\*\\*${spacedEsc}\\*\\*[:\\s]*(.+)$`, 'im')
        ];
        for (const re of inlinePatterns) {
            const m = blob.match(re);
            if (m?.[1]) {
                rec[n] = m[1].trim();
                break;
            }
        }
        if (rec[n]) continue;

        const candidates = [n.toLowerCase(), spaced.toLowerCase()];
        for (const key of candidates) {
            const val = headingMap.get(key);
            if (val) {
                const first = val.split(/\n#{1,4}\s/)[0].trim();
                if (first) { rec[n] = first; break; }
            }
        }
        if (rec[n]) continue;

        const words = spaced.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
        if (words.length > 0) {
            for (const [hKey, hVal] of headingMap) {
                if (hKey.split(/\s+/).length > words.length + 2) continue;
                const hWords = hKey.split(/\s+/);
                const overlap = words.filter((w) => hWords.some((hw) => hw.includes(w) || w.includes(hw)));
                if (overlap.length >= words.length) {
                    const first = hVal.split(/\n#{1,4}\s/)[0].trim();
                    if (first) { rec[n] = first; break; }
                }
            }
        }
        if (rec[n]) continue;

        const looseRe = [
            new RegExp(`${esc}[\\w\\s()]*[:\\-]\\s*(.+)$`, 'im'),
            new RegExp(`${spacedEsc}[\\w\\s()]*[:\\-]\\s*(.+)$`, 'im')
        ];
        for (const re of looseRe) {
            const m = blob.match(re);
            if (m?.[1]) { rec[n] = m[1].trim(); break; }
        }
        if (rec[n]) continue;

        const nextLineRe = new RegExp(`(?:^|\\n)\\s*${esc}[\\w\\s()]*[:\\-]\\s*\\n\\s*(.+)`, 'i');
        const nextLineSpacedRe = new RegExp(`(?:^|\\n)\\s*${spacedEsc}[\\w\\s()]*[:\\-]\\s*\\n\\s*(.+)`, 'i');
        for (const re of [nextLineRe, nextLineSpacedRe]) {
            const m = blob.match(re);
            if (m?.[1]) { rec[n] = m[1].trim(); break; }
        }
    }

    const firstH = blob.match(/^#{1,4}\s+(.+)$/m);
    const firstHeading = firstH?.[1] ? firstH[1].trim() : '';
    if (firstHeading) {
        for (const name of fieldNames) {
            const n = String(name || '').trim();
            if (!n || n === 'SourceURL' || rec[n]) continue;
            if (/Name$/u.test(n)) rec[n] = firstHeading;
        }
    }

    return rec;
};

const applyDslFieldsToFullMarkdown = (markdownText, fieldsObj) => {
    const text = String(markdownText || '');
    const entries = Object.entries(fieldsObj && typeof fieldsObj === 'object' ? fieldsObj : {})
        .map(([k, v]) => [String(k).trim(), String(v ?? '').trim()])
        .filter(([k, v]) => k && v);
    const rec = {};
    for (const [field, pattern] of entries) {
        try {
            const re = new RegExp(pattern, 'm');
            const m = text.match(re);
            rec[field] = m?.[1] ? m[1].trim() : '';
        } catch {
            rec[field] = '';
        }
    }
    return rec;
};

/**
 * Deterministic DOM→markdown→DSL/heuristic extraction (single pass).
 * @param {{
 *   html: string,
 *   sourceUrl: string,
 *   extractionSchema?: object,
 *   seedRow?: object|null,
 *   taskPayload?: object,
 *   extractionDsl?: { fields?: Record<string,string> }|null
 * }} opts
 */
export const extractDeterministicRecordFromCompiledMarkdown = async ({
    html,
    sourceUrl,
    extractionSchema = {},
    seedRow = null,
    taskPayload = {},
    extractionDsl = null
} = {}) => {
    const fieldsArr = Array.isArray(extractionSchema?.fields) ? extractionSchema.fields : [];
    const fieldNames = fieldsArr
        .map((f) => String(f?.name || '').trim())
        .filter(Boolean);
    const columns = [...fieldNames];

    let strategy = EXTRACTION_STRATEGY.DETERMINISTIC_MARKDOWN_DSL;
    let detailPart = {};
    let compiledMarkdown = '';
    let compiledJson = null;

    try {
        const profile = String(taskPayload?.plannerDomCleanProfile || 'balanced').trim();
        const compiled = await compileDomCached(String(html || ''), { profile });
        const markdown = String(compiled?.markdown || '');
        compiledMarkdown = markdown;
        compiledJson = compiled?.json ?? null;

        const dsl = extractionDsl && typeof extractionDsl === 'object'
            ? extractionDsl
            : (extractionSchema?.extractionDsl && typeof extractionSchema.extractionDsl === 'object'
                ? extractionSchema.extractionDsl
                : null);
        if (dsl?.fields && typeof dsl.fields === 'object' && Object.keys(dsl.fields).length > 0) {
            detailPart = applyDslFieldsToFullMarkdown(markdown, dsl.fields);
            strategy = EXTRACTION_STRATEGY.DETERMINISTIC_MARKDOWN_DSL;
        } else {
            detailPart = heuristicFromMarkdown(markdown, fieldNames.length > 0 ? fieldNames : columns);
            strategy = EXTRACTION_STRATEGY.RELAY_MARKDOWN_JS;
        }
    } catch {
        detailPart = {};
        strategy = EXTRACTION_STRATEGY.SEED_SCRIPT_FALLBACK;
    }

    detailPart.SourceURL = sourceUrl;
    const merged = mergeSeedWithRecord(
        seedRow && typeof seedRow === 'object' ? seedRow : {},
        detailPart
    );
    if (!String(merged.SourceURL || '').trim()) merged.SourceURL = sourceUrl;

    return {
        record: merged,
        columns,
        strategy,
        compiledMarkdown,
        compiledJson
    };
};

/**
 * @param {{
 *   html: string,
 *   url: string,
 *   finalUrl?: string,
 *   extractionSchema?: object,
 *   seedRow?: object|null,
 *   taskPayload?: object,
 *   extractionDsl?: { fields?: Record<string,string> },
 *   relayExtractor?: ((ctx: Record<string, unknown>) => Promise<{ record?: object, strategy?: string }|null>)|null,
 *   relayMinUsefulFieldRatio?: number
 * }} opts
 */
export const extractRecordFromHtml = async ({
    html,
    url,
    finalUrl = '',
    extractionSchema = {},
    seedRow = null,
    taskPayload = {},
    extractionDsl = null,
    relayExtractor = null,
    relayMinUsefulFieldRatio = 0.3
} = {}) => {
    const sourceUrl = String(finalUrl || url || '').trim();
    const base = await extractDeterministicRecordFromCompiledMarkdown({
        html,
        sourceUrl,
        extractionSchema,
        seedRow,
        taskPayload,
        extractionDsl
    });
    let { record: merged, columns, strategy, compiledMarkdown, compiledJson } = base;

    const ratioThresh = Number.isFinite(Number(relayMinUsefulFieldRatio))
        ? Math.max(0, Math.min(1, Number(relayMinUsefulFieldRatio)))
        : 0.3;

    if (typeof relayExtractor === 'function') {
        const probe = validateExtractedRecordQuality({
            record: merged,
            extractionSchema,
            minNonEmptyFields: 1,
            minUsefulFieldRatio: ratioThresh
        });
        if (!probe.valid) {
            try {
                const relayed = await relayExtractor({
                    html: String(html || ''),
                    url: String(url || '').trim(),
                    finalUrl: sourceUrl,
                    extractionSchema,
                    seedRow,
                    taskPayload,
                    extractionDsl,
                    compiledMarkdown,
                    compiledJson,
                    firstPassRecord: merged,
                    firstPassStrategy: strategy
                });
                if (relayed && relayed.record && typeof relayed.record === 'object') {
                    const next = mergeSeedWithRecord(
                        seedRow && typeof seedRow === 'object' ? seedRow : {},
                        relayed.record
                    );
                    if (!String(next.SourceURL || '').trim()) next.SourceURL = sourceUrl;
                    merged = next;
                    strategy = String(relayed.strategy || '').trim() || EXTRACTION_STRATEGY.RELAY_MARKDOWN_JS;
                }
            } catch {
                /* keep deterministic pass */
            }
        }
    }

    return {
        ok: true,
        record: merged,
        columns,
        strategy,
        compiledMarkdown,
        compiledJson
    };
};
