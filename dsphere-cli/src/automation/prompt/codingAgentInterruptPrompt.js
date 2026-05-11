const normalize = (value) => String(value || '').trim();

/** Max chars for prior/seed script embedded in extractor relay JSON (CLI + browser paths). */
export const EXTRACTOR_RELAY_SEED_SCRIPT_MAX_CHARS = 24_000;

/**
 * Strip heavy fields before embedding relay context in prompts.
 * Only compiled markdown is sent to the LLM.
 */
export const omitHeavyDomSourcesForLlmPrompt = (contextPayload = {}) => {
    if (!contextPayload || typeof contextPayload !== 'object') return contextPayload;
    const clean = { ...contextPayload };
    delete clean.domCompilerJson;
    delete clean.domLlmStructuredText;
    delete clean.domLlmStructuredFilePath;
    delete clean.domHtml;
    delete clean.domHtmlSegments;
    delete clean.domHtmlFilePath;
    delete clean.domHtmlSample;
    delete clean.domHtmlProvided;
    delete clean.domHtmlSegmentCount;
    return clean;
};

const splitFieldList = (raw) => String(raw || '')
    .replace(/\.\s*$/, '')
    .split(/,| and /i)
    .map((v) => normalize(v).replace(/^`+|`+$/g, ''))
    .filter(Boolean)
    .slice(0, 32);

/**
 * Derive required / target field names from a natural-language browser goal.
 * Prefer explicit CSV column lists and "including:" clauses over the loose "extract all X from Y" pattern
 * (which otherwise captures only "exhibitor data" for exhibitor-directory style prompts).
 */
export const parseRequiredFieldsFromGoal = (goal = '') => {
    const text = normalize(goal);
    if (!text) return [];

    const csvCols = text.match(/\bcolumns\s*:\s*([^\n]+)/i);
    if (csvCols?.[1]) {
        const fields = splitFieldList(csvCols[1]);
        if (fields.length > 0) return fields;
    }

    const including = text.match(/\bincluding\s*:\s*([^.]+?)(?:\.|\bExport\b|\bSave\b|$)/is);
    if (including?.[1]) {
        const fields = splitFieldList(including[1]);
        if (fields.length > 0) return fields;
    }

    const extractFrom = text.match(/\bextract\s+(?:from\s+)?(?:each\s+)?(?:detail\s+)?page\s*:\s*(.+)/i);
    if (extractFrom?.[1]) {
        const fields = splitFieldList(extractFrom[1]);
        if (fields.length > 0) return fields;
    }

    const backtickFields = [...text.matchAll(/`([^`]+)`/g)].map((m) => normalize(m[1])).filter(Boolean);
    if (backtickFields.length >= 2) return backtickFields.slice(0, 32);

    const m = text.match(/\b(?:find|extract)\s+all\s+(.+?)\s+\b(?:from|in)\b/i);
    if (m?.[1]) {
        let chunk = normalize(m[1]);
        if (/\bincluding\s*:/i.test(chunk)) {
            chunk = chunk.replace(/^[\s\S]*?\bincluding\s*:\s*/i, '');
        }
        const fields = splitFieldList(chunk);
        if (fields.length > 0) return fields;
    }

    const simpleExtract = text.match(/\b(?:find|extract)\s+(.+)/i);
    if (simpleExtract?.[1]) {
        const raw = normalize(simpleExtract[1]).replace(/\s+from\s+.*/i, '');
        const fields = splitFieldList(raw);
        if (fields.length >= 2) return fields;
    }

    return [];
};

export const toExtractionOnlyGoal = (goal = '') => {
    const text = normalize(goal);
    if (!text) return '';
    const allFields = parseRequiredFieldsFromGoal(text);
    if (allFields.length > 0) {
        return `Extract these fields from the provided markdown content only: ${allFields.join(', ')}.`;
    }
    return text
        .replace(/\b(?:navigate|open|scroll|click|wait|switch tab|go to)\b[\s\S]*?(?=\b(?:extract|find)\b|$)/i, '')
        .trim() || text;
};

const buildGlobalDeterministicRules = () => ([
    'You are a deterministic markdown extraction engine.',
    'Output must be valid JSON only.',
    'Do not output markdown fences, code fences, comments, or explanations.',
    'Do not guess unseen fields.',
    'Use only the provided compiled markdown content.',
    'DO NOT reference HTML, DOM, CSS selectors, or any HTML-related concepts.',
    'The extraction target is always the compiled markdown text, never raw HTML.',
    'If uncertain, return null values or empty objects based on task contract.'
].join('\n'));

const buildContractForStage = (stage = '') => {
    const s = normalize(stage).toLowerCase();
    if (s === 'infer_schema') {
        return {
            type: 'object',
            required: ['type', 'items'],
            properties: {
                type: { const: 'array' },
                items: {
                    type: 'object',
                    additionalProperties: {
                        type: 'string',
                        enum: ['string', 'number', 'boolean']
                    }
                }
            }
        };
    }
    if (s === 'generate_selectors') {
        return {
            type: 'object',
            required: ['list_separator', 'fields'],
            description: 'Markdown extraction patterns: list_separator splits text into entity blocks; each field regex extracts from within a block.',
            properties: {
                list_separator: { type: 'string', description: 'Regex pattern that splits the markdown into per-entity blocks' },
                fields: {
                    type: 'object',
                    additionalProperties: { type: 'string', description: 'Regex with a capture group (group 1) to extract the field value from a block' }
                }
            }
        };
    }
    if (s === 'build_extraction_config') {
        return {
            type: 'object',
            required: ['list', 'fields'],
            properties: {
                list: { type: 'string', description: 'Regex pattern to split markdown into entity blocks' },
                fields: {
                    type: 'object',
                    additionalProperties: { type: 'string', description: 'Regex pattern (capture group 1) to extract field from each block' }
                }
            }
        };
    }
    if (s === 'repair_selectors') {
        return {
            type: 'object',
            required: ['fields'],
            properties: {
                list_separator: { type: 'string', description: 'Updated regex to split markdown into entity blocks (optional, only if broken)' },
                fields: {
                    type: 'object',
                    additionalProperties: { type: 'string', description: 'Updated regex extraction pattern for the field' }
                }
            }
        };
    }
    return {
        type: 'object',
        additionalProperties: true
    };
};

export const buildDeterministicExtractorStagePromptText = ({
    stage = '',
    goal = '',
    contextPayload = {},
    memoryHint = null,
    schema = null,
    selectors = null,
    extractionDsl = null,
    validationFeedback = null,
    retryFeedback = null
} = {}) => {
    const safeStage = normalize(stage).toLowerCase();
    const requiredFields = parseRequiredFieldsFromGoal(goal);
    const extractionGoal = toExtractionOnlyGoal(goal);
    const safeContextPayload = omitHeavyDomSourcesForLlmPrompt(contextPayload);
    const hasDomMarkdown = Boolean(
        normalize(safeContextPayload?.domLlmMarkdownText)
        || normalize(safeContextPayload?.domLlmMarkdownFilePath)
    );
    const stageInstructions = [];
    if (safeStage === 'infer_schema') {
        stageInstructions.push(
            'Task: infer_schema.',
            'Identify the repeated data entity from the compiled markdown text.',
            'Look at headings, bullet lists, tables, and link patterns to identify repeated entities.',
            'Output 3-8 semantic fields when possible.',
            'Return JSON with type=array and items field map.'
        );
        if (hasDomMarkdown) {
            stageInstructions.push(
                'The page markdown is in extractor_stage_inputs.contextPayload (domLlmMarkdownText or domLlmMarkdownFilePath).',
                'Use headings, lists, and tables to infer repeated entities and field names.',
                'DO NOT reference any HTML structure — only the markdown text is available.'
            );
        }
    } else if (safeStage === 'generate_selectors') {
        stageInstructions.push(
            'Task: generate_selectors (markdown extraction patterns).',
            'The extraction target is the compiled MARKDOWN TEXT, not HTML.',
            'Generate regex-based extraction patterns that work on the markdown text:',
            '  - "list_separator": a regex pattern that splits the markdown into per-entity blocks (e.g. a heading pattern like "\\n## " or a horizontal rule "\\n---\\n").',
            '  - "fields": for each schema field, a regex with a capture group (group 1) that extracts the field value from within an entity block.',
            '',
            'Guidelines for generating patterns:',
            '- Examine the markdown structure: headings (##, ###), links ([text](url)), bullet lists (- item), key-value lines (Label: value).',
            '- The list_separator should reliably split the markdown so each resulting block represents one entity.',
            '- Field regex patterns operate on individual blocks after splitting.',
            '- Use non-greedy quantifiers and multiline mode where needed.',
            '- Prefer patterns anchored to labels/headings visible in the markdown.',
            '- DO NOT use CSS selectors, DOM queries, or reference HTML in any way.'
        );
    } else if (safeStage === 'build_extraction_config') {
        stageInstructions.push(
            'Task: build_extraction_config.',
            'Convert the markdown extraction patterns into a final DSL without changing pattern values.',
            'Output: { "list": regex_separator_pattern, "fields": { field_name: regex_pattern, ... } }.',
            'The "list" field is the separator regex, and each field value is a regex with capture group 1.'
        );
    } else if (safeStage === 'repair_selectors') {
        stageInstructions.push(
            'Task: repair_selectors (repair markdown extraction patterns).',
            'Fix only the patterns identified by validation feedback errors.',
            'Do not alter patterns for fields that are already working.',
            'Keep list_separator unchanged unless explicitly required by errors.',
            'All patterns must work on the compiled MARKDOWN TEXT (not HTML).',
            'Each field pattern must use a capture group (group 1) to extract the value.'
        );
    }
    return [
        buildGlobalDeterministicRules(),
        '',
        ...stageInstructions,
        '',
        `Extraction goal: ${extractionGoal}`,
        requiredFields.length > 0 ? `Required fields: ${requiredFields.join(', ')}` : 'Required fields: infer from goal',
        '',
        '[extractor_stage]',
        JSON.stringify({ stage: safeStage }),
        '',
        '[extractor_stage_contract]',
        JSON.stringify(buildContractForStage(safeStage)),
        '',
        '[extractor_memory_hint]',
        JSON.stringify(memoryHint && typeof memoryHint === 'object' ? memoryHint : null),
        '',
        '[extractor_stage_inputs]',
        JSON.stringify({
            contextPayload: safeContextPayload && typeof safeContextPayload === 'object' ? safeContextPayload : {},
            schema: schema && typeof schema === 'object' ? schema : null,
            selectors: selectors && typeof selectors === 'object' ? selectors : null,
            extractionDsl: extractionDsl && typeof extractionDsl === 'object' ? extractionDsl : null,
            validationFeedback: validationFeedback && typeof validationFeedback === 'object' ? validationFeedback : null
        }),
        retryFeedback
            ? ['', '[retry_feedback]', JSON.stringify({ message: normalize(retryFeedback) })].join('\n')
            : ''
    ].filter(Boolean).join('\n');
};

// ---------------------------------------------------------------------------
// V2 prompt — format-aware, example-driven, with code skeleton
// ---------------------------------------------------------------------------

const V2_DOM_CHARS = 48_000;

/**
 * Detect content type from extension + first bytes (browser-safe).
 * @param {string} filePath
 * @param {string} content
 * @returns {'html'|'markdown'|'json'|'csv'|'text'}
 */
export const detectContentType = (filePath, content) => {
    const ext = String(filePath || '').split('.').pop()?.toLowerCase() || '';
    if (['html', 'htm', 'xhtml'].includes(ext)) return 'html';
    if (['md', 'markdown', 'mdx'].includes(ext)) return 'markdown';
    if (ext === 'json') return 'json';
    if (['csv', 'tsv'].includes(ext)) return 'csv';
    const head = String(content || '').slice(0, 512).trimStart();
    if (/^<!DOCTYPE\b/i.test(head) || /^<html[\s>]/i.test(head)) return 'html';
    if (/^[\[{]/.test(head)) {
        try { JSON.parse(String(content || '')); return 'json'; } catch { /* */ }
    }
    if (/^#\s/.test(head)) return 'markdown';
    return 'text';
};

const describeInputFormat = (contentType, hasFilePath, hasInlineText) => {
    const readLine = hasFilePath
        ? 'const fs = require("fs");\nconst text = fs.readFileSync(context.domLlmMarkdownFilePath, "utf8");'
        : 'const text = context.markdownText || context.domLlmMarkdownText || "";';

    if (contentType === 'html') {
        const htmlRead = hasFilePath
            ? 'const fs = require("fs");\nconst html = fs.readFileSync(context.domHtmlFilePath || context.domLlmMarkdownFilePath, "utf8");'
            : 'const html = context.markdownText || context.domLlmMarkdownText || "";';
        return [
            'INPUT FORMAT: Raw HTML.',
            `Read the content with:\n${htmlRead}`,
            'Parse it as text using regex or string operations.',
            'DO NOT use document, DOM, DOMParser, querySelector — they are NOT available in this sandbox.',
            ''
        ].join('\n');
    }
    if (contentType === 'json') {
        const jsonRead = hasFilePath
            ? 'const fs = require("fs");\nconst data = JSON.parse(fs.readFileSync(context.domLlmMarkdownFilePath, "utf8"));'
            : 'const data = JSON.parse(context.markdownText || context.domLlmMarkdownText || "[]");';
        return [
            'INPUT FORMAT: JSON data.',
            `Read and parse the content with:\n${jsonRead}`,
            'Navigate the object/array structure to extract target fields.',
            ''
        ].join('\n');
    }
    if (contentType === 'csv') {
        return [
            'INPUT FORMAT: CSV/TSV data.',
            `Read the content with:\n${readLine}`,
            'Split by lines and delimiters to extract fields.',
            ''
        ].join('\n');
    }
    if (contentType === 'markdown') {
        return [
            'INPUT FORMAT: Compiled markdown (LLM-friendly).',
            `Read the content with:\n${readLine}`,
            'Parse using string operations, regex, or line splitting.',
            'The markdown contains headings, bullet lists, tables, and links representing entities.',
            'Split into repeated blocks (one per entity) and extract fields from each block.',
            'DO NOT use document, DOM, DOMParser, querySelector — they are NOT available.',
            ''
        ].join('\n');
    }
    return [
        'INPUT FORMAT: Plain text.',
        `Read the content with:\n${readLine}`,
        'Parse using string splitting, regex, or line-based logic.',
        ''
    ].join('\n');
};

const buildCodeSkeleton = (contentType, hasFilePath) => {
    const readExpr = hasFilePath
        ? 'const fs = require("fs");\nconst text = fs.existsSync(context.domLlmMarkdownFilePath)\n  ? fs.readFileSync(context.domLlmMarkdownFilePath, "utf8")\n  : (context.markdownText || context.domLlmMarkdownText || "");'
        : 'const text = context.markdownText || context.domLlmMarkdownText || "";';

    if (contentType === 'json') {
        const jsonRead = hasFilePath
            ? 'const fs = require("fs");\nconst raw = fs.existsSync(context.domLlmMarkdownFilePath)\n  ? fs.readFileSync(context.domLlmMarkdownFilePath, "utf8")\n  : (context.markdownText || context.domLlmMarkdownText || "[]");\nconst data = JSON.parse(raw);'
            : 'const data = JSON.parse(context.markdownText || context.domLlmMarkdownText || "[]");';
        return [
            '// --- CODE SKELETON (modify extraction logic, keep return shape) ---',
            jsonRead,
            '',
            '// Extract from the JSON structure',
            'const items = Array.isArray(data) ? data : [];',
            'const columns = [/* field names */];',
            'const rows = items.map(item => [/* field values */]);',
            '',
            'return { columns, rows };',
            '// --- END SKELETON ---'
        ].join('\n');
    }
    return [
        '// --- CODE SKELETON (modify extraction logic, keep return shape) ---',
        readExpr,
        '',
        '// Split text into entity blocks and extract fields',
        'const columns = [/* field names */];',
        'const rows = [/* [field1, field2, ...] per entity */];',
        '',
        'return { columns, rows };',
        '// --- END SKELETON ---'
    ].join('\n');
};

const extractPromptSampleBlocks = (content, contentType, maxBlocks = 3) => {
    const text = normalize(content);
    if (!text) return '';

    if (contentType === 'json') {
        try {
            const parsed = JSON.parse(text);
            const arr = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' ? Object.values(parsed).find(Array.isArray) || [] : []);
            if (arr.length > 0) {
                const sample = arr.slice(0, maxBlocks).map((i) => JSON.stringify(i, null, 2)).join(',\n');
                return `=== CONTENT SAMPLE (first ${Math.min(maxBlocks, arr.length)} of ~${arr.length} items) ===\n[\n${sample}\n]\n=== END SAMPLE ===`;
            }
        } catch { /* */ }
    }

    if (contentType === 'markdown' || contentType === 'text') {
        const h2 = text.split(/^(?=## )/m).filter((b) => b.trim());
        if (h2.length >= 3) {
            const sample = h2.slice(0, maxBlocks).join('\n').slice(0, 3000);
            return `=== CONTENT SAMPLE (first ${maxBlocks} of ~${h2.length} entities, separated by "## " headings) ===\n${sample}\n=== END SAMPLE ===`;
        }
        const h3 = text.split(/^(?=### )/m).filter((b) => b.trim());
        if (h3.length >= 3) {
            const sample = h3.slice(0, maxBlocks).join('\n').slice(0, 3000);
            return `=== CONTENT SAMPLE (first ${maxBlocks} of ~${h3.length} entities, separated by "### " headings) ===\n${sample}\n=== END SAMPLE ===`;
        }
    }

    if (contentType === 'html') {
        const trs = text.match(/<tr[\s>][\s\S]*?<\/tr>/gi);
        if (trs && trs.length >= 3) {
            const sample = trs.slice(0, maxBlocks).join('\n').slice(0, 3000);
            return `=== CONTENT SAMPLE (first ${maxBlocks} of ~${trs.length} <tr> rows) ===\n${sample}\n=== END SAMPLE ===`;
        }
    }

    const lines = text.split(/\r?\n/).slice(0, 40).join('\n').slice(0, 4000);
    return `=== CONTENT SAMPLE (first 40 lines) ===\n${lines}\n=== END SAMPLE ===`;
};

const summarizeStructureForPrompt = (content, contentType, structureMeta) => {
    const meta = structureMeta && typeof structureMeta === 'object' ? structureMeta : {};
    const totalChars = Number(meta.totalChars) || String(content || '').length;
    const entities = Number(meta.estimatedEntities) || 0;
    const separator = String(meta.separator || 'unknown');
    const fields = Array.isArray(meta.detectedFields) ? meta.detectedFields : [];
    const lines = [`Content structure:`];
    lines.push(`- Total: ${totalChars.toLocaleString()} chars`);
    if (entities > 0) lines.push(`- Estimated entities: ~${entities} (separated by ${separator})`);
    if (fields.length > 0) lines.push(`- Detected field labels: ${fields.join(', ')}`);
    return lines.join('\n');
};

/**
 * Format-aware, example-driven prompt for extraction script generation.
 */
export const buildExtractorPromptV2 = ({
    goal = '',
    contextPayload = {},
    memoryHint = null,
    contentType = '',
    sampleContent = '',
    structureMeta = null,
    retryFeedback = ''
} = {}) => {
    const ct = normalize(contentType) || 'markdown';
    const requiredFields = parseRequiredFieldsFromGoal(goal);
    const extractionGoal = toExtractionOnlyGoal(goal);
    const safeContext = omitHeavyDomSourcesForLlmPrompt(contextPayload);
    const hasFilePath = Boolean(normalize(safeContext?.domLlmMarkdownFilePath) || normalize(safeContext?.domHtmlFilePath));
    const hasInlineText = Boolean(normalize(safeContext?.domLlmMarkdownText));

    const sections = [];

    // A — Role
    sections.push([
        'You are a data extraction engine. Output ONLY executable JavaScript code.',
        'No markdown fences. No prose. No explanation. No introductory text.',
        '',
        'Your code runs in a Node.js VM sandbox with these globals:',
        '- `context` object (goal, markdownText, domLlmMarkdownText, domLlmMarkdownFilePath, domHtmlFilePath, url, title, extractor_relay_context)',
        '- `console`, `Buffer`',
        '- `require("fs")` and `require("path")` are available for file reading',
        '',
        'Your code MUST be synchronous and MUST return: { columns: string[], rows: any[][] }'
    ].join('\n'));

    // B — Input format
    sections.push(describeInputFormat(ct, hasFilePath, hasInlineText));

    // C — Code skeleton
    sections.push(buildCodeSkeleton(ct, hasFilePath));

    // D — Content sample
    const inlineText = normalize(sampleContent) || normalize(safeContext?.domLlmMarkdownText);
    if (inlineText) {
        const sample = extractPromptSampleBlocks(inlineText, ct);
        if (sample) sections.push(sample);
    }

    // E — Structure metadata
    if (structureMeta) {
        sections.push(summarizeStructureForPrompt(inlineText, ct, structureMeta));
    }

    // F — Goal and fields
    sections.push([
        `Extraction goal: ${extractionGoal}`,
        requiredFields.length > 0 ? `Required fields: ${requiredFields.join(', ')}` : 'Required fields: infer from content structure and goal'
    ].join('\n'));

    // G — Seed script revision
    const seedScript = normalize(safeContext?.seedExtractorScript || '');
    if (seedScript) {
        sections.push([
            'A prior extractor script is included in the context payload as seedExtractorScript.',
            'Revise it so the result satisfies the extraction goal above.',
            'Output a complete replacement function body (not a diff).'
        ].join('\n'));
    }

    // H — Memory hint + retry feedback
    if (memoryHint && typeof memoryHint === 'object') {
        sections.push(`[extractor_memory_hint]\n${JSON.stringify(memoryHint)}`);
    }
    const feedback = normalize(retryFeedback);
    if (feedback) {
        sections.push(`[retry_feedback]\n${feedback}`);
    }

    // I — Context payload (condensed, at the end)
    const contextText = normalize(safeContext?.domLlmMarkdownText || '');
    if (contextText.length > V2_DOM_CHARS && hasFilePath) {
        safeContext.domLlmMarkdownText = `${contextText.slice(0, 5000)}\n\n/* ... ${contextText.length - 10000} chars omitted — full content at file path above ... */\n\n${contextText.slice(-5000)}`;
    } else if (contextText.length > V2_DOM_CHARS) {
        safeContext.domLlmMarkdownText = `${contextText.slice(0, V2_DOM_CHARS)}\n\n/* truncated at ${V2_DOM_CHARS} chars */`;
    }

    sections.push(`[extractor_relay_context]\n${JSON.stringify(safeContext && typeof safeContext === 'object' ? safeContext : {})}`);

    return sections.join('\n\n');
};
