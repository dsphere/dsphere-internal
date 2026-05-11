import { promptInput } from '../../../sessionStore.js';

const normalize = (value) => String(value || '').trim();
const INTAKE_START = '[Extraction Intake]';
const INTAKE_END = '[/Extraction Intake]';

const extractFirstUrl = (text) => {
    const source = normalize(text);
    if (!source) return '';
    const matched = source.match(/https?:\/\/[^\s",]+/i);
    return normalize(matched?.[0]);
};

const parseExpectedRowCount = (text) => {
    const src = normalize(text);
    if (!src) return null;
    const m = src.match(/\b(?:expected\s+)?(?:row|rows|record|records|item|items)\s*(?:count)?\s*[:=]?\s*(\d{1,8})\b/i)
        || src.match(/\b(\d{1,8})\s*(?:rows|records|items)\b/i);
    const n = Number.parseInt(String(m?.[1] || ''), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
};

const parseFieldPairsFromIntakeBlock = (blockText) => {
    const lines = String(blockText || '')
        .split(/\r?\n/)
        .map((line) => normalize(line))
        .filter(Boolean);
    const pairs = [];
    for (const line of lines) {
        if (!line.startsWith('-')) continue;
        const raw = normalize(line.slice(1));
        const idx = raw.indexOf('=>');
        if (idx < 0) continue;
        const fieldName = normalize(raw.slice(0, idx));
        const exampleValue = normalize(raw.slice(idx + 2));
        if (!fieldName || !exampleValue) continue;
        pairs.push({ fieldName, exampleValue });
    }
    return pairs;
};

const parseIntakeFromGoalText = (goalText) => {
    const goal = String(goalText || '');
    const start = goal.indexOf(INTAKE_START);
    const end = goal.indexOf(INTAKE_END);
    if (start < 0 || end <= start) return null;
    const body = goal.slice(start + INTAKE_START.length, end);
    const urlMatch = body.match(/^\s*URL:\s*(.+)\s*$/im);
    const rowMatch = body.match(/^\s*Expected Row Count:\s*(\d+)\s*$/im);
    const rowCount = Number.parseInt(String(rowMatch?.[1] || ''), 10);
    return {
        url: normalize(urlMatch?.[1]),
        expectedRowCount: Number.isFinite(rowCount) && rowCount > 0 ? rowCount : null,
        fields: parseFieldPairsFromIntakeBlock(body),
        start,
        end: end + INTAKE_END.length
    };
};

const parseFieldNamesFromGoal = (goalText) => {
    const text = normalize(goalText);
    if (!text) return [];
    const m = text.match(/\b(?:find|extract|collect)\s+all\s+(.+?)\s+\b(?:from|in)\b/i);
    if (!m?.[1]) return [];
    return m[1]
        .split(/,| and /i)
        .map((v) => normalize(v))
        .filter(Boolean)
        .slice(0, 32);
};

const stripExistingIntakeBlock = (goalText) => {
    const parsed = parseIntakeFromGoalText(goalText);
    if (!parsed) return normalize(goalText);
    const before = goalText.slice(0, parsed.start).trim();
    const after = goalText.slice(parsed.end).trim();
    return [before, after].filter(Boolean).join('\n\n').trim();
};

const buildIntakeBlock = ({ url, fields, expectedRowCount }) => {
    const lines = [
        INTAKE_START,
        `URL: ${normalize(url)}`,
        'Fields:'
    ];
    for (const item of Array.isArray(fields) ? fields : []) {
        const name = normalize(item?.fieldName);
        const example = normalize(item?.exampleValue);
        if (!name || !example) continue;
        lines.push(`- ${name} => ${example}`);
    }
    lines.push(`Expected Row Count: ${String(expectedRowCount || '')}`);
    lines.push(INTAKE_END);
    return lines.join('\n');
};

const isLikelyWebExtractionGoal = (goalText) => {
    const goal = normalize(goalText).toLowerCase();
    if (!goal) return false;
    return /\b(extract|find|collect|scrap|scrape|export)\b/.test(goal);
};

const ensureInteractiveTTY = () => {
    if (process.stdin?.isTTY && process.stdout?.isTTY) return;
    throw new Error(
        'interactive_extraction_intake_requires_tty: missing URL/fields/examples/expected row count and no interactive terminal is available.'
    );
};

const askUntil = async ({ question, validate, onInvalid, ask = promptInput }) => {
    while (true) {
        const answer = normalize(await ask(question));
        const verdict = validate(answer);
        if (verdict.ok) return verdict.value;
        if (typeof onInvalid === 'function') onInvalid(verdict.reason);
    }
};

const dedupeFieldPairs = (pairs = []) => {
    const out = [];
    const seen = new Set();
    for (const pair of pairs) {
        const fieldName = normalize(pair?.fieldName);
        const exampleValue = normalize(pair?.exampleValue);
        if (!fieldName || !exampleValue) continue;
        const key = `${fieldName.toLowerCase()}|${exampleValue}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ fieldName, exampleValue });
    }
    return out;
};

export const collectInteractiveExtractionIntake = async ({
    goalText = '',
    taskType = '',
    ask = promptInput,
    skipTtyCheck = false,
    printInfo = () => {},
    printWarn = () => {}
} = {}) => {
    const baseGoal = normalize(goalText);
    const webTask = normalize(taskType).toLowerCase() === 'bridge.generic.web_task';
    const extractionIntent = isLikelyWebExtractionGoal(baseGoal);
    if (!webTask || !extractionIntent) {
        return { goalText: baseGoal, intake: null, asked: false };
    }

    const parsedIntake = parseIntakeFromGoalText(baseGoal);
    let url = normalize(parsedIntake?.url) || extractFirstUrl(baseGoal);
    let expectedRowCount = parsedIntake?.expectedRowCount || parseExpectedRowCount(baseGoal);
    let fields = dedupeFieldPairs(parsedIntake?.fields || []);
    const candidateFieldNames = parseFieldNamesFromGoal(baseGoal);

    const missingAny = !url || !expectedRowCount || fields.length <= 0;
    if (missingAny) {
        if (!skipTtyCheck) ensureInteractiveTTY();
        printInfo('\nInteractive Extraction Intake');
    }

    if (!url) {
        url = await askUntil({
            question: 'URL address: ',
            ask,
            validate: (answer) => {
                try {
                    const u = new URL(answer);
                    if (!/^https?:$/i.test(String(u.protocol || ''))) {
                        return { ok: false, reason: 'url_must_be_http_or_https' };
                    }
                    return { ok: true, value: u.toString() };
                } catch {
                    return { ok: false, reason: 'invalid_url' };
                }
            },
            onInvalid: () => printWarn('Please enter a valid http(s) URL.')
        });
    }

    if (fields.length <= 0) {
        const seeds = candidateFieldNames.slice(0, 32);
        for (const fieldName of seeds) {
            const exampleValue = await askUntil({
                question: `Example value for field "${fieldName}": `,
                ask,
                validate: (answer) => ({ ok: Boolean(answer), value: answer, reason: 'empty_example_value' }),
                onInvalid: () => printWarn('Example value cannot be empty.')
            });
            fields.push({ fieldName, exampleValue });
        }
        let shouldAddAnother = fields.length <= 0;
        if (!shouldAddAnother) {
            const more = normalize(await ask('Add another field? (y/n): ')).toLowerCase();
            shouldAddAnother = more === 'y' || more === 'yes';
        }
        while (shouldAddAnother) {
            const fieldName = await askUntil({
                question: 'Field name: ',
                ask,
                validate: (answer) => ({ ok: Boolean(answer), value: answer, reason: 'empty_field_name' }),
                onInvalid: () => printWarn('Field name cannot be empty.')
            });
            const exampleValue = await askUntil({
                question: `Example value for "${fieldName}": `,
                ask,
                validate: (answer) => ({ ok: Boolean(answer), value: answer, reason: 'empty_example_value' }),
                onInvalid: () => printWarn('Example value cannot be empty.')
            });
            fields.push({ fieldName, exampleValue });
            const more = normalize(await ask('Add another field? (y/n): ')).toLowerCase();
            shouldAddAnother = more === 'y' || more === 'yes';
        }
    }

    if (!expectedRowCount) {
        expectedRowCount = await askUntil({
            question: 'Expected data row count: ',
            ask,
            validate: (answer) => {
                const n = Number.parseInt(answer, 10);
                if (!Number.isFinite(n) || n <= 0) return { ok: false, reason: 'invalid_row_count' };
                return { ok: true, value: n };
            },
            onInvalid: () => printWarn('Please enter a positive integer for expected row count.')
        });
    }

    fields = dedupeFieldPairs(fields);
    if (!url || !expectedRowCount || fields.length <= 0) {
        throw new Error('interactive_extraction_intake_incomplete');
    }
    const cleanedGoal = stripExistingIntakeBlock(baseGoal);
    const intake = { url, expectedRowCount, fields };
    const intakeBlock = buildIntakeBlock(intake);
    const mergedGoal = [cleanedGoal, intakeBlock].filter(Boolean).join('\n\n').trim();
    return {
        goalText: mergedGoal,
        intake,
        asked: missingAny
    };
};

