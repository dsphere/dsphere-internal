/**
 * Multi-step extractor AI planner pipeline.
 *
 * Replaces the single-shot relay approach with 5 sequential AI planner steps:
 *   1. Explore file structure
 *   2. Design extraction rules
 *   3. Write initial script
 *   4. Execute + diagnose + iterate (loop)
 *   5. Validate output
 *
 * Each step is a separate Code Planner WS call.
 */
import fs from 'node:fs';
import path from 'node:path';
import { getSessionUserId } from '../../sessionStore.js';
import {
    requestCodePlannerViaWs,
    extractScriptFromCodePlannerResult
} from '../../commands/modules/agents/codePlannerRelay.js';
import { runModelExtractorScriptInNode } from './runModelExtractorScriptInNode.js';
import { normalizeModelExtractedTable } from '../browser-extension/src/task-runner/taskRunnerPlannerModel.js';
import { validateExtractedTableQuality } from './extractionQualityGate.js';
import { spotCheckExtractedRows, verifyExtractionResult } from './deferredBridgeExtractor.js';
import { parseRequiredFieldsFromGoal, buildExtractorPromptV2 } from '../../automation/prompt/codingAgentInterruptPrompt.js';
import {
    buildExploreStructurePrompt,
    validateExploreOutput,
    buildExploreRetryPrompt,
    buildDesignRulesPrompt,
    validateDesignOutput,
    buildDesignRetryPrompt,
    buildWriteScriptPrompt,
    buildDiagnosticReport,
    buildRepairPrompt
} from './extractorPlannerPrompts.js';

const normalize = (v) => String(v || '').trim();
const CODE_PLAN_ROUTE = 'runner.cli.code.plan';
const plannerTag = (scope = 'pipeline') => `[${CODE_PLAN_ROUTE}][${scope}]`;
const clipForLog = (text, maxChars = 1600) => {
    const s = String(text || '');
    if (s.length <= maxChars) return s;
    return `${s.slice(0, maxChars)}\n... [truncated ${s.length - maxChars} chars]`;
};
const resolvePlannerModelLabel = (plannerResult = {}) => {
    const provider = normalize(plannerResult?.aiWorker?.provider);
    const modelName = normalize(plannerResult?.aiWorker?.modelName);
    if (provider && modelName) return `${provider}/${modelName}`;
    if (provider) return provider;
    if (modelName) return modelName;
    return 'unknown-model';
};
const extractPlannerResponseText = (plannerResult = {}) => {
    const answer = normalize(plannerResult?.answer);
    const reasoning = normalize(plannerResult?.reasoning);
    const conversation = normalize(plannerResult?.planningConversation);
    const parts = [];
    if (answer) parts.push(`answer:\n${answer}`);
    if (reasoning) parts.push(`reasoning:\n${reasoning}`);
    if (conversation) parts.push(`planningConversation:\n${conversation}`);
    return parts.join('\n\n').trim();
};
const logPlannerConversation = ({
    step = 'step',
    attempt = 1,
    prompt = '',
    plannerResult = {},
    onLog = () => {}
}) => {
    const model = resolvePlannerModelLabel(plannerResult);
    const responseText = extractPlannerResponseText(plannerResult);
    const requestText = String(prompt || '');
    onLog(`${plannerTag(step)} ── AI Request attempt=${attempt} model=${model} chars=${requestText.length}`);
    onLog(`${plannerTag(step)} request:\n${clipForLog(requestText)}`);
    onLog(`${plannerTag(step)} ── AI Response attempt=${attempt} model=${model} chars=${responseText.length}`);
    onLog(`${plannerTag(step)} response:\n${clipForLog(responseText)}`);
};

const STEP1_MAX_ATTEMPTS = 2;
const STEP2_MAX_ATTEMPTS = 2;
const STEP3_MAX_ATTEMPTS = 2;
const DEFAULT_MAX_REPAIR_ITERATIONS = 3;

/**
 * Try to parse a JSON object from a planner response.
 * Handles raw JSON answers, code-fenced JSON, and JSON buried in prose.
 *
 * @param {object} plannerResult
 * @returns {{ ok: boolean, value: object|null, error?: string, rawAnswer?: string }}
 */
export const parseJsonFromPlannerResult = (plannerResult = {}) => {
    let answer = normalize(plannerResult?.answer);
    if (!answer) {
        const reasoning = normalize(plannerResult?.reasoning);
        const conversation = normalize(plannerResult?.planningConversation);
        answer = reasoning || conversation || '';
    }
    if (!answer) {
        return { ok: false, value: null, error: 'planner_answer_empty', rawAnswer: '' };
    }

    // Strip <think>...</think> blocks that some models prepend
    const stripped = answer.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const candidates = stripped || answer;

    const tryParse = (text) => {
        try {
            const parsed = JSON.parse(text);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                return parsed;
            }
        } catch { /* not valid JSON */ }
        return null;
    };

    const direct = tryParse(candidates);
    if (direct) return { ok: true, value: direct, rawAnswer: answer };

    const fenceMatch = candidates.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch?.[1]) {
        const fenced = tryParse(normalize(fenceMatch[1]));
        if (fenced) return { ok: true, value: fenced, rawAnswer: answer };
    }

    // Try to find the outermost { ... } block
    let depth = 0;
    let start = -1;
    let end = -1;
    for (let i = 0; i < candidates.length; i++) {
        if (candidates[i] === '{') {
            if (depth === 0) start = i;
            depth++;
        } else if (candidates[i] === '}') {
            depth--;
            if (depth === 0 && start >= 0) {
                end = i + 1;
                const slice = candidates.slice(start, end);
                const parsed = tryParse(slice);
                if (parsed) return { ok: true, value: parsed, rawAnswer: answer };
            }
        }
    }

    return { ok: false, value: null, error: 'could_not_parse_json', rawAnswer: answer };
};

/**
 * Send a prompt directly to the Code Planner WS endpoint, bypassing the
 * local code agent pipeline. This is used for Steps 1-2 where we need
 * raw JSON from the AI, not code-agent-processed output.
 *
 * @returns {{ answer: string, [key: string]: any }}
 */
const requestRawPlannerViaWs = async ({ wsRequest, userId, commandText, timeoutMs }) => {
    if (typeof wsRequest !== 'function') throw new Error('wsRequest is required');
    const text = normalize(commandText);
    if (!text) throw new Error('commandText is required');
    return wsRequest('runner.cli.code.plan', {
        userId: userId ?? (getSessionUserId() || null),
        commandText: text
    }, timeoutMs);
};

/**
 * Write a step artifact to the workspace directory for debugging.
 */
const writeArtifact = (workspaceDir, filename, data) => {
    if (!workspaceDir) return;
    try {
        fs.mkdirSync(workspaceDir, { recursive: true });
        const content = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
        fs.writeFileSync(path.join(workspaceDir, filename), content, 'utf8');
    } catch { /* non-fatal */ }
};

/**
 * Extract planning analysis from the code planner response fields.
 * The `runner.cli.code.plan` endpoint returns a plan (not code) with
 * `reasoning` and `planningConversation` fields that contain the AI's
 * analysis — we mine these for structured information.
 */
const extractPlannerAnalysis = (plannerResult = {}) => {
    const answer = normalize(plannerResult?.answer);
    const reasoning = normalize(plannerResult?.reasoning);
    const conversation = normalize(plannerResult?.planningConversation);
    const combined = [answer, reasoning, conversation].filter(Boolean).join('\n\n');
    return { answer, reasoning, conversation, combined };
};

// ─── Step 1: Explore Structure ──────────────────────────────────────────────

const runStep1Explore = async ({ wsRequest, userId, contentSample, contentType, totalChars, goal, timeoutMs, workspaceDir, taskSessionId, onLog }) => {
    const prompt = buildExploreStructurePrompt({ contentSample, contentType, totalChars, goal });
    writeArtifact(workspaceDir, 'step1-prompt.txt', prompt);
    onLog(`${plannerTag('step1')} explore structure via planner analysis`);

    const plannerResult = await requestRawPlannerViaWs({
        wsRequest, userId, commandText: prompt, timeoutMs
    });
    logPlannerConversation({ step: 'step1', attempt: 1, prompt, plannerResult, onLog });
    writeArtifact(workspaceDir, 'step1-raw-result.json', plannerResult);

    const analysis = extractPlannerAnalysis(plannerResult);

    const jsonParsed = parseJsonFromPlannerResult(plannerResult);
    if (jsonParsed.ok) {
        const validation = validateExploreOutput(jsonParsed.value);
        if (validation.valid) {
            onLog(`${plannerTag('step1')} ok (JSON) entities=${jsonParsed.value.estimatedEntityCount} fields=${jsonParsed.value.fieldsDiscovered?.length}`);
            writeArtifact(workspaceDir, 'step1-structure.json', jsonParsed.value);
            return { ok: true, structureReport: jsonParsed.value };
        }
    }

    // The code planner returns a plan, not JSON. Synthesize a structure report
    // from the planner's analysis fields plus local heuristics.
    onLog(`${plannerTag('step1')} synthesizing structure report from planner analysis`);
    const structureReport = synthesizeStructureReport({
        analysis,
        contentSample,
        contentType,
        totalChars,
        goal
    });
    writeArtifact(workspaceDir, 'step1-structure.json', structureReport);
    onLog(`${plannerTag('step1')} ok (synthesized) entities=${structureReport.estimatedEntityCount} fields=${structureReport.fieldsDiscovered?.length}`);
    return { ok: true, structureReport, plannerAnalysis: analysis };
};

/**
 * Synthesize a structure report by combining planner analysis text with
 * local heuristic detection from the content sample.
 *
 * All patterns are discovered dynamically from the actual content — nothing
 * is hardcoded for a specific domain.
 */
const synthesizeStructureReport = ({ analysis, contentSample, contentType, totalChars, goal }) => {
    const text = normalize(contentSample);

    // ── Entity separator detection ──────────────────────────────────────
    const candidates = detectEntitySeparator(text, totalChars);
    const { entitySeparator, estimatedEntityCount, blocks } = candidates;

    // ── Generic field discovery ─────────────────────────────────────────
    const firstBlock = blocks[0] || text.slice(0, 3000);
    const fieldsDiscovered = discoverFieldsFromBlock(firstBlock);

    return {
        entitySeparator,
        estimatedEntityCount,
        fieldsDiscovered,
        contentPattern: analysis.combined || `Content type: ${contentType}, ${totalChars} chars`
    };
};

/** Rank candidate separators and return the best one. */
const detectEntitySeparator = (text, totalChars) => {
    const ratio = (blocks) => {
        if (blocks.length === 0 || text.length === 0) return 0;
        return totalChars > 0 ? totalChars / text.length : 1;
    };

    // Candidate 1: double-newline before markdown link  [...]( http... )
    const linkBlocks = text.split(/\n{2,}(?=\[[^\]]+\]\(http)/).filter((b) => b.trim());

    // Candidate 2: ## headings (only if they look like top-level entities)
    const h2Matches = text.match(/^## .*/gm) || [];
    const h2Count = h2Matches.length;
    const uniqueH2Texts = new Set(h2Matches.map((h) => h.replace(/\s*\(\d+\)\s*$/, '').trim()));
    const h2sAreDiverse = uniqueH2Texts.size > h2Count * 0.5;

    // Candidate 3: blank-line-separated paragraphs (any double newline)
    const paraBlocks = text.split(/\n{2,}/).filter((b) => b.trim());

    // Candidate 4: horizontal rule / --- separator
    const hrBlocks = text.split(/\n---+\n/).filter((b) => b.trim());

    // Score each candidate.  A good entity separator produces blocks that:
    //   - contain multiple lines (blocks that are rich / multi-field)
    //   - are reasonably uniform in size
    //   - there are at least 3 of them
    // We measure "richness" as median line count — higher is better because
    // it means each block is a full record, not a single paragraph.
    const score = (blocks) => {
        if (blocks.length < 3) return -Infinity;
        const lineCounts = blocks.map((b) => b.split('\n').length).sort((a, b) => a - b);
        const medianLines = lineCounts[Math.floor(lineCounts.length / 2)];
        const lengths = blocks.map((b) => b.length);
        const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
        const stdDev = Math.sqrt(lengths.reduce((s, l) => s + (l - mean) ** 2, 0) / lengths.length);
        const cv = mean > 0 ? stdDev / mean : Infinity;
        const uniformity = 1 / (1 + cv);
        return medianLines * uniformity * Math.sqrt(blocks.length);
    };

    const options = [
        { sep: 'double newline before markdown link [Name](URL)', blocks: linkBlocks },
        ...(h2sAreDiverse ? [{ sep: '## headings', blocks: text.split(/^(?=## )/m).filter((b) => b.trim()) }] : []),
        { sep: 'horizontal rule ---', blocks: hrBlocks },
        { sep: 'double newline (paragraphs)', blocks: paraBlocks }
    ];

    let best = options[0];
    let bestScore = -Infinity;
    for (const opt of options) {
        const s = score(opt.blocks);
        if (s > bestScore) {
            bestScore = s;
            best = opt;
        }
    }

    return {
        entitySeparator: best.sep,
        estimatedEntityCount: Math.round(best.blocks.length * ratio(best.blocks)),
        blocks: best.blocks
    };
};

/**
 * Discover fields generically from a single entity block by scanning for
 * structural patterns — markdown links, key-value lines, headings, etc.
 */
const discoverFieldsFromBlock = (block) => {
    const fields = [];
    const seen = new Set();
    const add = (name, location, example) => {
        const key = name.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        fields.push({ name, location, example: normalize(example).slice(0, 120) });
    };

    // Pattern A: markdown links — [Text](URL)
    const linkRe = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g;
    let linkIdx = 0;
    let m;
    while ((m = linkRe.exec(block)) !== null) {
        linkIdx++;
        const linkText = m[1];
        const linkHref = m[2];
        if (linkIdx === 1) {
            add('Link Text 1', 'markdown link text #1', linkText);
            add('Link URL 1', 'markdown link href #1', linkHref);
        } else if (linkIdx === 2 && linkText.length > 20) {
            add('Link Text 2 (long)', 'markdown link text #2 (long, likely description)', linkText);
        }
    }

    // Pattern B: "Key: Value" lines  (e.g.  "Website URL: https://...")
    const kvRe = /^([A-Z][A-Za-z0-9 /&'-]{1,40}):\s*(.+)$/gm;
    while ((m = kvRe.exec(block)) !== null) {
        const key = normalize(m[1]);
        const val = normalize(m[2]);
        if (key && val) {
            add(key, `key-value line "${key}: ..."`, val);
        }
    }

    // Pattern C: heading followed by a value on the next line
    //   e.g.  "Stand\n2R11"  or  "## Status\nActive"
    const headingValueRe = /^(#{1,3}\s+)?([A-Z][A-Za-z0-9 /&'-]{0,30})\n([^\n#[!].{1,120})$/gm;
    while ((m = headingValueRe.exec(block)) !== null) {
        const heading = normalize(m[2]);
        const val = normalize(m[3]);
        if (heading && val && val.length < 120 && !val.startsWith('http')) {
            add(heading, `line after heading "${heading}"`, val);
        }
    }

    return fields;
};

// ─── Step 2: Design Extraction Rules ────────────────────────────────────────

const runStep2Design = async ({ wsRequest, userId, structureReport, goal, requiredFields, contentSample, contentType, plannerAnalysis, timeoutMs, workspaceDir, taskSessionId, onLog }) => {
    const prompt = buildDesignRulesPrompt({ structureReport, goal, requiredFields, contentSample, contentType });
    writeArtifact(workspaceDir, 'step2-prompt.txt', prompt);
    onLog(`${plannerTag('step2')} design rules via planner analysis`);

    const plannerResult = await requestRawPlannerViaWs({
        wsRequest, userId, commandText: prompt, timeoutMs
    });
    logPlannerConversation({ step: 'step2', attempt: 1, prompt, plannerResult, onLog });
    writeArtifact(workspaceDir, 'step2-raw-result.json', plannerResult);

    const analysis = extractPlannerAnalysis(plannerResult);

    const jsonParsed = parseJsonFromPlannerResult(plannerResult);
    if (jsonParsed.ok) {
        const validation = validateDesignOutput(jsonParsed.value);
        if (validation.valid) {
            onLog(`${plannerTag('step2')} ok (JSON) fieldRules=${jsonParsed.value.fieldRules?.length}`);
            writeArtifact(workspaceDir, 'step2-rules.json', jsonParsed.value);
            return { ok: true, extractionPlan: jsonParsed.value };
        }
    }

    // Synthesize an extraction plan from the structure report and planner analysis.
    onLog(`${plannerTag('step2')} synthesizing extraction plan from structure report`);
    const extractionPlan = synthesizeExtractionPlan({
        structureReport,
        analysis,
        plannerAnalysis,
        requiredFields,
        goal
    });
    writeArtifact(workspaceDir, 'step2-rules.json', extractionPlan);
    onLog(`${plannerTag('step2')} ok (synthesized) fieldRules=${extractionPlan.fieldRules?.length}`);
    return { ok: true, extractionPlan };
};

/**
 * Word-overlap similarity for fuzzy field name matching (handles typos).
 * Returns 0..1 where 1 = identical word sets.
 */
const wordOverlapScore = (a, b) => {
    const toWords = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
    const wa = toWords(a);
    const wb = toWords(b);
    if (wa.length === 0 || wb.length === 0) return 0;
    let matches = 0;
    for (const w of wa) {
        if (wb.some((x) => x === w || (w.length > 3 && x.length > 3 && w.slice(0, -2) === x.slice(0, -2)))) matches++;
    }
    return matches / Math.max(wa.length, wb.length);
};

/**
 * Synthesize an extraction plan from the structure report's discovered
 * fields and the planner's analysis.
 */
const synthesizeExtractionPlan = ({ structureReport, analysis, plannerAnalysis, requiredFields, goal }) => {
    const splitStrategy = normalize(structureReport.entitySeparator);

    const fieldRules = [];
    const discovered = structureReport.fieldsDiscovered || [];
    for (const f of discovered) {
        fieldRules.push({
            field: f.name,
            rule: f.location || 'extract from entity block'
        });
    }

    for (const rf of (requiredFields || [])) {
        const alreadyCovered = fieldRules.some((r) => wordOverlapScore(r.field, rf) >= 0.5);
        if (alreadyCovered) continue;
        const match = discovered.find((d) => d.name.toLowerCase().includes(rf.toLowerCase()));
        fieldRules.push({
            field: rf,
            rule: match ? match.location : 'infer from entity block content'
        });
    }

    const analysisText = [
        analysis?.combined || '',
        plannerAnalysis?.combined || ''
    ].filter(Boolean).join('\n');

    return {
        splitStrategy,
        fieldRules,
        edgeCases: ['Some entities may lack certain fields'],
        plannerInsight: analysisText.slice(0, 1000)
    };
};

// ─── Step 3: Write Initial Script ───────────────────────────────────────────

/**
 * Generate a deterministic extraction script from the structure report and
 * extraction plan.  Every regex is derived from the discovered field
 * `location` strings — nothing is keyed off column names.
 */
const generateDeterministicScript = ({ structureReport, extractionPlan, hasFilePath, requiredFields }) => {
    const discovered = structureReport.fieldsDiscovered || [];

    const readLine = hasFilePath
        ? "const text = require('fs').readFileSync(context.domLlmMarkdownFilePath, 'utf8');"
        : 'const text = context.domLlmMarkdownText || "";';

    // Split regex comes from detectEntitySeparator (stored in entitySeparator text)
    const splitRegex = entitySeparatorToRegex(normalize(structureReport.entitySeparator));

    // Build column list — discovered first, then any extra required fields
    const columnSet = new Map();
    const varNameSeen = new Set();
    const addColumn = (name, info) => {
        const vn = safeVarName(name);
        if (varNameSeen.has(vn)) return;
        varNameSeen.add(vn);
        columnSet.set(name, info);
    };
    for (const f of discovered) addColumn(f.name, f);
    for (const rf of (requiredFields || [])) {
        const covered = [...columnSet.keys()].some((k) => wordOverlapScore(k, rf) >= 0.5);
        if (covered) continue;
        const match = discovered.find((d) => wordOverlapScore(d.name, rf) >= 0.4);
        addColumn(rf, match || { name: rf, location: '' });
    }

    const columns = [...columnSet.keys()];

    // Generate one extractor line per column, driven by the `location` string
    const fieldExtractors = columns.map((col) => {
        const info = columnSet.get(col);
        const loc = normalize(info?.location);
        const vn = safeVarName(col);
        const code = locationToExtractorCode(loc, col, vn);
        return `    const ${vn} = ${code};`;
    });

    const varNames = columns.map(safeVarName);
    const guardExpr = varNames.slice(0, 2).join(' || ') || 'true';

    return [
        readLine,
        '',
        `const blocks = text.split(${splitRegex}).filter(b => b.trim());`,
        `const columns = ${JSON.stringify(columns)};`,
        'const rows = [];',
        '',
        'for (const block of blocks) {',
        fieldExtractors.join('\n'),
        '',
        `    if (${guardExpr}) {`,
        `      rows.push([${varNames.join(', ')}]);`,
        '    }',
        '}',
        '',
        'return { columns, rows };'
    ].join('\n');
};

/** Convert an entitySeparator description string back to a JS regex literal. */
const entitySeparatorToRegex = (sep) => {
    if (sep.includes('markdown link')) return '/\\n{2,}(?=\\[[^\\]]+\\]\\(http)/';
    if (sep.includes('## heading'))    return '/^(?=## )/m';
    if (sep.includes('---'))           return '/\\n---+\\n/';
    return '/\\n{2,}/';
};

/**
 * Translate a discovered field `location` description into a JS expression
 * that extracts the value from `block`.
 *
 * The location strings are produced by `discoverFieldsFromBlock` and follow
 * a small set of structural patterns — not domain names.
 */
const locationToExtractorCode = (location, columnName, _varName) => {
    const loc = (location || '').toLowerCase();

    // Markdown link text  (#1, #2, …)
    const linkTextMatch = loc.match(/markdown link text #(\d+)/);
    if (linkTextMatch) {
        const idx = Number(linkTextMatch[1]);
        if (idx === 1) return "(block.match(/\\[([^\\]]+)\\]\\(https?:\\/\\//) || [])[1] || ''";
        return `(() => { const ms = [...block.matchAll(/\\[([^\\]]+)\\]\\(https?:\\/\\//g)]; return ms[${idx - 1}] ? ms[${idx - 1}][1] : ''; })()`;
    }

    // Markdown link href  (#1, #2, …)
    const linkHrefMatch = loc.match(/markdown link href #(\d+)/);
    if (linkHrefMatch) {
        const idx = Number(linkHrefMatch[1]);
        if (idx === 1) return "(block.match(/\\[([^\\]]+)\\]\\((https?:\\/\\/[^)]+)\\)/) || [])[2] || ''";
        return `(() => { const ms = [...block.matchAll(/\\[([^\\]]+)\\]\\((https?:\\/\\/[^)]+)\\)/g)]; return ms[${idx - 1}] ? ms[${idx - 1}][2] : ''; })()`;
    }

    // Long link text (description-like)
    if (loc.includes('markdown link text') && loc.includes('long')) {
        return "(block.match(/\\n\\[([^\\]]{20,})\\]\\(https?:\\/\\//) || [])[1] || ''";
    }

    // Key-value line  — location looks like:  key-value line "SomeKey: ..."
    const kvMatch = location.match(/key-value line "([^"]+?):\s*\.{3}"/i);
    if (kvMatch) {
        const key = kvMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return `(block.match(/^${key}:\\s*(.+)$/im) || [])[1] || ''`;
    }

    // Heading-then-value  — location looks like:  line after heading "SomeHeading"
    const headingMatch = location.match(/line after heading "([^"]+)"/i);
    if (headingMatch) {
        const heading = headingMatch[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return `(block.match(/^(?:#{1,3}\\s+)?${heading}\\n(.+)/m) || [])[1] || ''`;
    }

    // Fallback: try to match "ColumnName: value" or "ColumnName\nvalue"
    const safeCol = columnName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return `(block.match(/(?:^|\\n)${safeCol}[:\\s]*(.+)/i) || [])[1] || ''`;
};

const safeVarName = (name) => {
    return 'f_' + name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toLowerCase();
};

const runStep3WriteScript = async ({
    wsRequest, userId, extractionPlan, structureReport, sampleBlocks,
    contentType, hasFilePath, goal, requiredFields,
    markdownText, markdownFilePath, structureMeta,
    timeoutMs, workspaceDir, taskSessionId, onLog
}) => {
    // First try: ask the AI to generate a script via the code planner
    const contextPayload = {
        source: 'browser_extension_extractor_script',
        step: 0,
        pageUrl: null,
        pageTitle: null,
        domLlmMarkdownFilePath: normalize(markdownFilePath) || null,
        domLlmMarkdownText: normalize(markdownText) || null,
        requiredFields
    };
    const prompt = buildExtractorPromptV2({
        goal,
        contextPayload,
        memoryHint: { structureReport, extractionPlan },
        contentType: normalize(contentType) || 'markdown',
        sampleContent: normalize(markdownText).slice(0, 40000),
        structureMeta
    });
    writeArtifact(workspaceDir, 'step3-prompt.txt', prompt);

    for (let attempt = 1; attempt <= STEP3_MAX_ATTEMPTS; attempt++) {
        onLog(`${plannerTag('step3')} write script attempt=${attempt}/${STEP3_MAX_ATTEMPTS} (ai)`);

        const plannerResult = await requestCodePlannerViaWs({
            wsRequest, userId, commandText: prompt, timeoutMs, workspaceDir, taskSessionId,
            suppressInteractionLog: true
        });
        logPlannerConversation({ step: 'step3', attempt, prompt, plannerResult, onLog });

        writeArtifact(workspaceDir, `step3-raw-result-${attempt}.json`, plannerResult);
        const script = normalize(extractScriptFromCodePlannerResult(plannerResult));
        if (script) {
            try {
                // eslint-disable-next-line no-new-func
                new Function('context', script);
                onLog(`${plannerTag('step3')} ok script=${script.length} chars (ai)`);
                writeArtifact(workspaceDir, 'step3-script.js', script);
                return { ok: true, script };
            } catch (err) {
                onLog(`${plannerTag('step3')} ai script parse failed: ${err.message}`);
            }
        } else {
            onLog(`${plannerTag('step3')} no script extracted from ai response`);
        }
    }

    // Fallback: generate a deterministic script from the structure report
    onLog(`${plannerTag('step3')} ai extraction failed, generating deterministic script`);
    const deterministicScript = generateDeterministicScript({
        structureReport,
        extractionPlan,
        hasFilePath,
        requiredFields
    });
    writeArtifact(workspaceDir, 'step3-script-deterministic.js', deterministicScript);

    try {
        // eslint-disable-next-line no-new-func
        new Function('context', deterministicScript);
        onLog(`${plannerTag('step3')} ok script=${deterministicScript.length} chars (deterministic)`);
        writeArtifact(workspaceDir, 'step3-script.js', deterministicScript);
        return { ok: true, script: deterministicScript };
    } catch (err) {
        onLog(`${plannerTag('step3')} deterministic script parse failed: ${err.message}`);
        return { ok: false, error: `step3_deterministic_parse_error:${err.message}`, script: deterministicScript };
    }
};

// ─── Step 4: Execute + Diagnose + Iterate ───────────────────────────────────

const runStep4ExecuteAndRepair = async ({
    wsRequest, userId, script: initialScript, extractionPlan,
    markdownText, markdownFilePath, goal, requiredFields,
    sampleBlocks, contentType, hasFilePath,
    estimatedEntityCount, maxRepairIterations,
    timeoutMs, workspaceDir, taskSessionId, onLog
}) => {
    let currentScript = initialScript;
    const maxIter = Math.max(1, maxRepairIterations);
    const executionLogs = [];

    for (let iteration = 1; iteration <= maxIter + 1; iteration++) {
        const isRepairIteration = iteration > 1;
        onLog(`${plannerTag('step4')} ${isRepairIteration ? `repair iteration=${iteration - 1}/${maxIter}` : 'initial execution'}`);

        let execResult;
        try {
            execResult = await runModelExtractorScriptInNode({
                extractorScript: currentScript,
                contextPayload: {
                    goal,
                    url: '',
                    title: '',
                    domLlmMarkdownText: markdownText,
                    requiredFields
                },
                domLlmMarkdownFilePath: markdownFilePath || undefined
            });
        } catch (err) {
            execResult = { ok: false, error: String(err?.message || err) };
        }

        let columns = [];
        let rows = [];
        let runtimeError = '';

        if (execResult.ok) {
            const normalized = normalizeModelExtractedTable(execResult.output || {});
            columns = normalized.columns;
            rows = normalized.rows;
        } else {
            runtimeError = String(execResult.error || 'unknown_runtime_error');
        }

        const diagnostic = buildDiagnosticReport({
            script: currentScript,
            runtimeError,
            columns,
            rows,
            estimatedEntityCount,
            sourceText: markdownText,
            requiredFields
        });

        writeArtifact(workspaceDir, `step4-diagnostic-${iteration}.json`, diagnostic);
        executionLogs.push({
            iteration,
            repairIteration: isRepairIteration ? iteration - 1 : 0,
            scriptChars: String(currentScript || '').length,
            runtimeError: runtimeError || '',
            rowCount: rows.length,
            columnCount: columns.length,
            spotCheckIssueCount: Array.isArray(diagnostic?.spotCheckIssues) ? diagnostic.spotCheckIssues.length : 0,
            ok: !runtimeError
        });
        onLog(
            `${plannerTag('step4')} execution iteration=${iteration} scriptChars=${String(currentScript || '').length} `
            + `ok=${!runtimeError} rows=${rows.length} cols=${columns.length} `
            + `error=${runtimeError || 'none'}`
        );

        const isGoodEnough = !runtimeError
            && rows.length > 0
            && (estimatedEntityCount <= 0 || rows.length >= estimatedEntityCount * 0.4)
            && Object.values(diagnostic.emptyCellDensity || {}).every((d) => d < 0.7)
            && diagnostic.spotCheckIssues.length <= 2;

        if (isGoodEnough) {
            onLog(`${plannerTag('step4')} acceptable result: ${rows.length} rows, ${columns.length} cols`);
            writeArtifact(workspaceDir, 'step4-final-script.js', currentScript);
            return {
                ok: true,
                columns,
                rows,
                script: currentScript,
                iterations: iteration,
                executionLogs,
                lastExecutionLog: executionLogs[executionLogs.length - 1] || null
            };
        }

        if (iteration > maxIter) {
            onLog(`${plannerTag('step4')} max repair iterations reached, returning best result`);
            if (rows.length > 0) {
                writeArtifact(workspaceDir, 'step4-final-script.js', currentScript);
                return {
                    ok: true,
                    columns,
                    rows,
                    script: currentScript,
                    iterations: iteration,
                    partial: true,
                    executionLogs,
                    lastExecutionLog: executionLogs[executionLogs.length - 1] || null
                };
            }
            return {
                ok: false,
                error: 'step4_repair_exhausted',
                columns, rows, script: currentScript,
                lastDiagnostic: diagnostic,
                executionLogs,
                lastExecutionLog: executionLogs[executionLogs.length - 1] || null
            };
        }

        onLog(`${plannerTag('step4')} needs repair: error=${runtimeError || 'none'} rows=${rows.length} expected=~${estimatedEntityCount}`);

        const diagnosticSummary = buildRepairPrompt({
            currentScript,
            diagnosticReport: diagnostic,
            extractionPlan,
            contentType,
            hasFilePath,
            sampleBlocks,
            iteration
        });
        writeArtifact(workspaceDir, `step4-repair-diagnostic-${iteration}.txt`, diagnosticSummary);

        // Build repair prompt using the proven V2 format, with diagnostic + current script as retry feedback
        const repairContextPayload = {
            source: 'browser_extension_extractor_script',
            step: 0,
            pageUrl: null,
            pageTitle: null,
            domLlmMarkdownFilePath: normalize(markdownFilePath) || null,
            domLlmMarkdownText: normalize(markdownText) || null,
            requiredFields,
            seedExtractorScript: currentScript
        };
        const repairPrompt = buildExtractorPromptV2({
            goal,
            contextPayload: repairContextPayload,
            memoryHint: { extractionPlan },
            contentType: normalize(contentType) || 'markdown',
            sampleContent: normalize(markdownText).slice(0, 40000),
            retryFeedback: diagnosticSummary
        });
        writeArtifact(workspaceDir, `step4-repair-prompt-${iteration}.txt`, repairPrompt);

        let repairResult;
        try {
            repairResult = await requestCodePlannerViaWs({
                wsRequest, userId, commandText: repairPrompt, timeoutMs, workspaceDir, taskSessionId,
                suppressInteractionLog: true
            });
            logPlannerConversation({
                step: 'step4-repair',
                attempt: iteration - 1,
                prompt: repairPrompt,
                plannerResult: repairResult,
                onLog
            });
        } catch (err) {
            onLog(`${plannerTag('step4')} repair WS call failed: ${err.message}`);
            if (rows.length > 0) {
                return {
                    ok: true,
                    columns,
                    rows,
                    script: currentScript,
                    iterations: iteration,
                    partial: true,
                    executionLogs,
                    lastExecutionLog: executionLogs[executionLogs.length - 1] || null
                };
            }
            return {
                ok: false,
                error: `step4_repair_ws_error:${err.message}`,
                executionLogs,
                lastExecutionLog: executionLogs[executionLogs.length - 1] || null
            };
        }

        const repairedScript = normalize(extractScriptFromCodePlannerResult(repairResult));
        if (!repairedScript) {
            onLog(`${plannerTag('step4')} no repaired script extracted`);
            if (rows.length > 0) {
                return {
                    ok: true,
                    columns,
                    rows,
                    script: currentScript,
                    iterations: iteration,
                    partial: true,
                    executionLogs,
                    lastExecutionLog: executionLogs[executionLogs.length - 1] || null
                };
            }
            continue;
        }

        try {
            // eslint-disable-next-line no-new-func
            new Function('context', repairedScript);
            currentScript = repairedScript;
            writeArtifact(workspaceDir, `step4-script-v${iteration}.js`, currentScript);
        } catch (err) {
            onLog(`${plannerTag('step4')} repaired script parse failed: ${err.message}`);
        }
    }

    return {
        ok: false,
        error: 'step4_loop_exhausted',
        executionLogs,
        lastExecutionLog: executionLogs[executionLogs.length - 1] || null
    };
};

// ─── Step 5: Validate Output ────────────────────────────────────────────────

const runStep5Validate = ({ columns, rows, markdownText, contentType, estimatedEntityCount, requiredFields, onLog }) => {
    onLog(`${plannerTag('step5')} validating ${rows.length} rows x ${columns.length} cols`);

    const qualityGate = validateExtractedTableQuality({
        columns,
        rows,
        requiredFields,
        minRows: 1,
        expectedItemCount: estimatedEntityCount,
        expectedCountMinRatio: 0.3
    });

    const verification = verifyExtractionResult({
        columns,
        rows,
        sourceText: markdownText,
        markdownText,
        contentType,
        spotCheckSampleSize: 5,
        expectedCountMinRatio: 0.3,
        spotCheckMinRatio: 0.5,
        maxEmptyCellDensity: 0.6
    });

    const spotCheck = spotCheckExtractedRows({
        columns,
        rows,
        sourceText: markdownText,
        sampleSize: 5
    });

    const result = {
        qualityGate,
        verification,
        spotCheck,
        valid: qualityGate.valid && verification.valid,
        errors: [
            ...(qualityGate.errors || []),
            ...(verification.errors || [])
        ]
    };

    onLog(`${plannerTag('step5')} valid=${result.valid} qualityGate=${qualityGate.valid} verification=${verification.valid}`);
    if (result.errors.length > 0) {
        onLog(`${plannerTag('step5')} errors: ${result.errors.join(', ')}`);
    }

    return result;
};

// ─── Main Pipeline ──────────────────────────────────────────────────────────

/**
 * Run the 5-step extractor planner pipeline.
 *
 * @param {{
 *   wsRequest: Function,
 *   userId: number,
 *   goal: string,
 *   markdownText: string,
 *   markdownFilePath: string,
 *   contentType: string,
 *   sampleBlocks: string[],
 *   structureMeta: object,
 *   timeoutMs?: number,
 *   workspaceDir?: string,
 *   taskSessionId?: string,
 *   maxRetries?: number,
 *   onLog?: Function
 * }} opts
 * @returns {Promise<{ ok: boolean, columns?: string[], rows?: any[][], strategy?: string, validation?: object, error?: string }>}
 */
export const runExtractorPlannerPipeline = async ({
    wsRequest,
    userId,
    goal = '',
    markdownText = '',
    markdownFilePath = '',
    contentType = 'markdown',
    sampleBlocks = [],
    structureMeta = null,
    timeoutMs = 120_000,
    workspaceDir = '',
    taskSessionId = '',
    maxRetries = DEFAULT_MAX_REPAIR_ITERATIONS,
    onLog = () => {}
} = {}) => {
    const requiredFields = parseRequiredFieldsFromGoal(goal);
    const hasFilePath = Boolean(normalize(markdownFilePath));
    const contentSample = normalize(markdownText).slice(0, 8000);

    const plannerDir = workspaceDir ? path.join(workspaceDir, 'planner') : '';
    if (plannerDir) {
        fs.mkdirSync(plannerDir, { recursive: true });
    }

    onLog(`${plannerTag('pipeline')} starting 5-step extractor planner pipeline`);
    onLog(`${plannerTag('pipeline')} goal="${normalize(goal).slice(0, 80)}" contentType=${contentType} hasFilePath=${hasFilePath}`);

    // ── Step 1: Explore Structure ──
    const step1 = await runStep1Explore({
        wsRequest, userId, contentSample, contentType,
        totalChars: normalize(markdownText).length,
        goal, timeoutMs, workspaceDir: plannerDir, taskSessionId, onLog
    });
    if (!step1.ok) {
        return { ok: false, error: `planner_step1_failed:${step1.error}`, strategy: 'planner_pipeline' };
    }
    const structureReport = step1.structureReport;
    const estimatedEntityCount = structureReport.estimatedEntityCount || structureMeta?.estimatedEntities || 0;

    // ── Step 2: Design Rules ──
    const step2 = await runStep2Design({
        wsRequest, userId, structureReport, goal, requiredFields,
        contentSample, contentType, plannerAnalysis: step1.plannerAnalysis,
        timeoutMs, workspaceDir: plannerDir, taskSessionId, onLog
    });
    if (!step2.ok) {
        return { ok: false, error: `planner_step2_failed:${step2.error}`, strategy: 'planner_pipeline' };
    }
    const extractionPlan = step2.extractionPlan;

    // ── Step 3: Write Script ──
    const effectiveSampleBlocks = sampleBlocks.length > 0
        ? sampleBlocks
        : (structureReport.fieldsDiscovered || []).map((f) => `${f.name}: ${f.example || '(no example)'}`);

    const step3 = await runStep3WriteScript({
        wsRequest, userId, extractionPlan, structureReport,
        sampleBlocks: effectiveSampleBlocks,
        contentType, hasFilePath, goal, requiredFields,
        markdownText, markdownFilePath, structureMeta,
        timeoutMs, workspaceDir: plannerDir, taskSessionId, onLog
    });
    if (!step3.ok) {
        return { ok: false, error: `planner_step3_failed:${step3.error}`, strategy: 'planner_pipeline' };
    }

    // ── Step 4: Execute + Diagnose + Iterate ──
    const step4 = await runStep4ExecuteAndRepair({
        wsRequest, userId, script: step3.script, extractionPlan,
        markdownText, markdownFilePath, goal, requiredFields,
        sampleBlocks: effectiveSampleBlocks, contentType, hasFilePath,
        estimatedEntityCount, maxRepairIterations: maxRetries,
        timeoutMs, workspaceDir: plannerDir, taskSessionId, onLog
    });
    if (!step4.ok) {
        return {
            ok: false,
            error: `planner_step4_failed:${step4.error}`,
            columns: step4.columns,
            rows: step4.rows,
            strategy: 'planner_pipeline',
            executionLogs: Array.isArray(step4.executionLogs) ? step4.executionLogs : [],
            lastExecutionLog: step4.lastExecutionLog || null
        };
    }

    // ── Step 5: Validate Output ──
    const validation = runStep5Validate({
        columns: step4.columns,
        rows: step4.rows,
        markdownText,
        contentType,
        estimatedEntityCount,
        requiredFields,
        onLog
    });
    writeArtifact(plannerDir, 'step5-validation.json', validation);

    return {
        ok: true,
        columns: step4.columns,
        rows: step4.rows,
        script: step4.script,
        strategy: 'planner_pipeline',
        validation: validation.qualityGate,
        structureReport,
        extractionPlan,
        iterations: step4.iterations,
        partial: step4.partial || false,
        executionLogs: Array.isArray(step4.executionLogs) ? step4.executionLogs : [],
        lastExecutionLog: step4.lastExecutionLog || null
    };
};

export const _testInternals = {
    detectEntitySeparator,
    discoverFieldsFromBlock,
    synthesizeStructureReport,
    synthesizeExtractionPlan,
    generateDeterministicScript,
    wordOverlapScore,
    locationToExtractorCode,
    entitySeparatorToRegex
};
