/**
 * Vendored for MV3: imports must stay inside the extension package.
 * Canonical: dsphere-cli/src/automation/prompt/codingAgentInterruptPrompt.js — keep in sync.
 */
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
    if (!m?.[1]) return [];
    let chunk = normalize(m[1]);
    if (/\bincluding\s*:/i.test(chunk)) {
        chunk = chunk.replace(/^[\s\S]*?\bincluding\s*:\s*/i, '');
    }
    return splitFieldList(chunk);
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
