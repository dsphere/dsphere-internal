/**
 * `dsphere extractor` — standalone data extraction from a local file.
 *
 * Accepts any text-based file (HTML, markdown, JSON, CSV, plain text, etc.)
 * and a --goal describing what data to extract. Runs the same extraction
 * pipeline as the deferred bridge extractor but without the crawl/bridge
 * overhead, making it ideal for testing and rapid iteration.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, resolveCodePlannerWallTimeoutMs, resolveMinFieldCoverage } from '../../../config.js';
import { getSessionUserId } from '../../../sessionStore.js';
import { WsClient } from '../../../wsClient.js';
import { requestThroughDoorkeeperIfEnabled } from '../../../agentDoorkeeper/wsInvoke.js';
import { compileDomCached } from '../../../agent/dom-compiler/compileCache.js';
import { createShutdownGuard } from '../../ui/processCleanup.js';
import { runModelExtractorScriptInNode, runModelExtractorDslInNode } from '../../../agent/extractor/runModelExtractorScriptInNode.js';
import { validateExtractedTableQuality } from '../../../agent/extractor/extractionQualityGate.js';
import {
    relayExtractorScriptViaCodePlanner,
    relayDeterministicExtractionPlanViaCodePlanner,
    repairDeterministicSelectorsViaCodePlanner
} from '../../../automation/orchestration/codingAgentInterrupt.js';
import { parseRequiredFieldsFromGoal } from '../../../automation/prompt/codingAgentInterruptPrompt.js';
import { runExtractorPlannerPipeline } from '../../../agent/extractor/extractorPlannerPipeline.js';
import { normalizeModelExtractedTable } from '../../../agent/browser-extension/src/task-runner/taskRunnerPlannerModel.js';
import { rowsToCsv, rowsToTsv } from '../../../agent/browser-extension/src/task-runner/taskRunnerCsv.js';
import { resolveAutomationTaskDir } from '../../../automation/taskWorkspacePaths.js';
import { buildLocalFileFingerprint } from '../../../agent/extractor/pageFingerprint.js';
import {
    lookupCachedScript,
    writeCachedScript,
    recordScriptOutcome,
    computeCacheKey
} from '../../../agent/extractor/extractionScriptCache.js';
import { writeCodeAgentExtractorMemoryHint } from '../../../agent/extractor/codeAgentExtractorMemory.js';
import { recordSubInteraction } from '../../../memory/interactionRecorder.js';
import {
    printSection,
    printKv,
    printSuccess,
    printWarn,
    printError,
    printInfo,
    printHint,
    printJson,
    renderConversationBlock,
    GRAY,
    BR_CYAN,
    BR_GREEN,
    BR_RED,
    WHITE
} from '../../ui/console.js';

const normalize = (v) => String(v || '').trim();
const clipForConversation = (text, maxChars = 4000) => {
    const s = String(text || '');
    if (s.length <= maxChars) return s;
    return `${s.slice(0, maxChars)}\n\n... truncated (${s.length} chars total)`;
};

/**
 * Detect the content type of a file from its extension and first bytes.
 * @param {string} filePath
 * @param {string} content
 * @returns {'html'|'markdown'|'json'|'csv'|'text'}
 */
export const detectContentType = (filePath, content) => {
    const ext = path.extname(filePath).toLowerCase();
    if (['.html', '.htm', '.xhtml'].includes(ext)) return 'html';
    if (['.md', '.markdown', '.mdx'].includes(ext)) return 'markdown';
    if (ext === '.json') return 'json';
    if (['.csv', '.tsv'].includes(ext)) return 'csv';
    if (['.xml', '.svg'].includes(ext)) return 'html';

    const head = String(content || '').slice(0, 512).trimStart();
    if (/^<!DOCTYPE\b/i.test(head) || /^<html[\s>]/i.test(head)) return 'html';
    if (/^[\[{]/.test(head)) {
        try { JSON.parse(content); return 'json'; } catch { /* not json */ }
    }
    if (/^#\s/.test(head) || /^\*\*[^*]+\*\*/.test(head)) return 'markdown';
    return 'text';
};

/**
 * Extract first N entity-like blocks from content for prompt sample.
 */
export const extractSampleBlocks = (content, contentType, maxBlocks = 3) => {
    const text = normalize(content);
    if (!text) return { blocks: [], separator: '' };

    if (contentType === 'json') {
        try {
            const parsed = JSON.parse(text);
            const arr = Array.isArray(parsed)
                ? parsed
                : (parsed && typeof parsed === 'object'
                    ? Object.values(parsed).find(Array.isArray) || []
                    : []);
            const sample = arr.slice(0, maxBlocks);
            return {
                blocks: sample.map((item) => JSON.stringify(item, null, 2)),
                separator: 'JSON array items'
            };
        } catch { /* fall through */ }
    }

    if (contentType === 'markdown' || contentType === 'text') {
        const linkBlocks = text.split(/\n{2,}(?=\[[^\]]+\]\(http)/).filter((b) => b.trim());
        const h2Splits = text.split(/^(?=## )/m).filter((b) => b.trim());
        const uniqueH2s = new Set((text.match(/^## .*/gm) || []).map((h) => h.replace(/\s*\(\d+\)\s*$/, '').trim()));
        const h2sLookLikeSubsections = uniqueH2s.size > 0 && uniqueH2s.size < h2Splits.length * 0.5;

        if (linkBlocks.length >= 3 && (h2sLookLikeSubsections || linkBlocks.length > h2Splits.length * 2)) {
            return { blocks: linkBlocks.slice(0, maxBlocks), separator: 'markdown link blocks' };
        }
        if (h2Splits.length >= 3) {
            return { blocks: h2Splits.slice(0, maxBlocks), separator: '## headings' };
        }
        const h3Splits = text.split(/^(?=### )/m).filter((b) => b.trim());
        if (h3Splits.length >= 3) {
            return { blocks: h3Splits.slice(0, maxBlocks), separator: '### headings' };
        }
        const hrSplits = text.split(/\n---+\n/).filter((b) => b.trim());
        if (hrSplits.length >= 3) {
            return { blocks: hrSplits.slice(0, maxBlocks), separator: '--- horizontal rules' };
        }
        if (linkBlocks.length >= 2) {
            return { blocks: linkBlocks.slice(0, maxBlocks), separator: 'markdown link blocks' };
        }
        const lines = text.split(/\r?\n/);
        return { blocks: [lines.slice(0, 50).join('\n')], separator: 'first 50 lines' };
    }

    if (contentType === 'html') {
        const trBlocks = text.match(/<tr[\s>][\s\S]*?<\/tr>/gi);
        if (trBlocks && trBlocks.length >= 3) {
            return { blocks: trBlocks.slice(0, maxBlocks), separator: '<tr> rows' };
        }
        const liBlocks = text.match(/<li[\s>][\s\S]*?<\/li>/gi);
        if (liBlocks && liBlocks.length >= 3) {
            return { blocks: liBlocks.slice(0, maxBlocks), separator: '<li> items' };
        }
        const lines = text.split(/\r?\n/);
        return { blocks: [lines.slice(0, 50).join('\n')], separator: 'first 50 lines' };
    }

    if (contentType === 'csv') {
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        return { blocks: [lines.slice(0, Math.min(10, lines.length)).join('\n')], separator: 'CSV rows' };
    }

    return { blocks: [text.slice(0, 2000)], separator: 'raw content' };
};

/**
 * Summarize content structure for the LLM prompt.
 */
export const summarizeContentStructure = (content, contentType) => {
    const text = normalize(content);
    if (!text) return { totalChars: 0, estimatedEntities: 0, separator: 'unknown', detectedFields: [] };

    const totalChars = text.length;
    let estimatedEntities = 0;
    let separator = 'unknown';
    const detectedFields = [];

    if (contentType === 'markdown' || contentType === 'text') {
        const h2Count = (text.match(/^## /gm) || []).length;
        const h3Count = (text.match(/^### /gm) || []).length;

        const topLevelLinkBlocks = text.split(/\n{2,}(?=\[[^\]]+\]\(http)/).filter((b) => b.trim());
        const uniqueH2s = new Set((text.match(/^## .*/gm) || []).map((h) => h.replace(/\s*\(\d+\)\s*$/, '').trim()));

        const h2sLookLikeSubsections = uniqueH2s.size > 0 && uniqueH2s.size < h2Count * 0.5;

        if (topLevelLinkBlocks.length >= 3 && (h2sLookLikeSubsections || topLevelLinkBlocks.length > h2Count * 2)) {
            estimatedEntities = topLevelLinkBlocks.length;
            separator = 'markdown link blocks';
        } else if (h2Count >= 3) {
            estimatedEntities = h2Count;
            separator = '"## " headings';
        } else if (h3Count >= 3) {
            estimatedEntities = h3Count;
            separator = '"### " headings';
        } else {
            const hrCount = (text.match(/\n---+\n/g) || []).length;
            if (hrCount >= 2) {
                estimatedEntities = hrCount + 1;
                separator = '--- horizontal rules';
            } else if (topLevelLinkBlocks.length >= 2) {
                estimatedEntities = topLevelLinkBlocks.length;
                separator = 'markdown link blocks';
            }
        }
        const bulletLabels = [...text.matchAll(/^- \*\*([^*]+)\*\*:/gm), ...text.matchAll(/^- ([A-Z][a-z]+(?:\s[A-Z][a-z]+)*):/gm)];
        const labelNames = new Set(bulletLabels.map((m) => m[1].trim()));
        detectedFields.push(...[...labelNames].slice(0, 12));
    } else if (contentType === 'json') {
        try {
            const parsed = JSON.parse(text);
            const arr = Array.isArray(parsed)
                ? parsed
                : (parsed && typeof parsed === 'object'
                    ? Object.values(parsed).find(Array.isArray) || []
                    : []);
            estimatedEntities = arr.length;
            separator = 'JSON array';
            if (arr.length > 0 && arr[0] && typeof arr[0] === 'object') {
                detectedFields.push(...Object.keys(arr[0]).slice(0, 12));
            }
        } catch { /* */ }
    } else if (contentType === 'html') {
        const trCount = (text.match(/<tr[\s>]/gi) || []).length;
        const liCount = (text.match(/<li[\s>]/gi) || []).length;
        if (trCount >= 3) {
            estimatedEntities = Math.max(0, trCount - 1);
            separator = '<tr> table rows';
        } else if (liCount >= 3) {
            estimatedEntities = liCount;
            separator = '<li> list items';
        }
    } else if (contentType === 'csv') {
        const lineCount = (text.match(/\r?\n/g) || []).length;
        estimatedEntities = Math.max(0, lineCount);
        separator = 'CSV rows';
        const headerLine = text.split(/\r?\n/)[0] || '';
        detectedFields.push(...headerLine.split(',').map((h) => h.trim().replace(/^["']|["']$/g, '')).filter(Boolean).slice(0, 12));
    }

    return { totalChars, estimatedEntities, separator, detectedFields };
};

const resolveUserId = () => {
    const uid = Number.parseInt(String(getSessionUserId() || '').trim(), 10);
    return Number.isFinite(uid) && uid > 0 ? uid : null;
};

const generateSessionId = () => `extractor-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
const normalizeLogLine = (msg) => String(msg || '').trim();

const runDeterministicPipeline = async ({
    ws, uid, goal, pageUrl, markdownText, markdownFilePath, htmlFilePath,
    memoryHint, timeoutMs, workspaceDir, taskSessionId, minFieldCoverage, maxRepairs, onLog
}) => {
    const plan = await relayDeterministicExtractionPlanViaCodePlanner({
        wsRequest: (action, payload, timeout) => requestThroughDoorkeeperIfEnabled(ws, action, payload, timeout),
        userId: uid,
        goal,
        step: 1,
        pageUrl,
        pageTitle: '',
        domLlmMarkdownFilePath: markdownFilePath,
        domLlmMarkdownText: markdownText,
        memoryHint,
        timeoutMs,
        workspaceDir,
        taskSessionId,
        onLog
    });

    if (!plan?.ok) return { ok: false, error: String(plan?.error || 'deterministic_plan_failed'), plan };

    let selectors = plan.selectors;
    let extractionDsl = plan.extractionDsl;
    const schema = plan.schema;
    const requiredFields = schema?.items && typeof schema.items === 'object' ? Object.keys(schema.items) : [];

    for (let attempt = 1; attempt <= Math.max(1, maxRepairs); attempt++) {
        const run = runModelExtractorDslInNode({
            extractionDsl,
            contextPayload: { goal, url: pageUrl, title: '', domLlmMarkdownText: markdownText },
            domLlmMarkdownFilePath: markdownFilePath || undefined,
            domHtmlFilePath: htmlFilePath || undefined
        });
        if (!run.ok) return { ok: false, error: String(run.error || 'dsl_execution_failed') };

        const { columns, rows } = normalizeModelExtractedTable(run.output || {});
        const validation = validateExtractedTableQuality({ columns, rows, requiredFields, minRows: 1, minFieldCoverage });

        if (validation.valid) {
            return { ok: true, columns, rows, validation, schema, selectors, extractionDsl, strategy: 'deterministic_markdown_dsl' };
        }
        if (attempt >= maxRepairs) {
            return { ok: false, error: 'deterministic_validation_failed_after_repair', columns, rows, validation };
        }
        const repair = await repairDeterministicSelectorsViaCodePlanner({
            wsRequest: (action, payload, timeout) => requestThroughDoorkeeperIfEnabled(ws, action, payload, timeout),
            userId: uid,
            goal, step: attempt + 1, pageUrl, pageTitle: '',
            domLlmMarkdownFilePath: markdownFilePath, domLlmMarkdownText: markdownText,
            memoryHint, schema, selectors, validationFeedback: validation,
            timeoutMs, workspaceDir, taskSessionId, onLog
        });
        if (!repair?.ok) return { ok: false, error: String(repair?.error || 'repair_failed') };
        selectors = repair.selectors;
        extractionDsl = repair.extractionDsl;
    }
    return { ok: false, error: 'deterministic_pipeline_exhausted' };
};

const runRelayPipeline = async ({
    ws, uid, goal, pageUrl, markdownText, markdownFilePath,
    memoryHint, timeoutMs, workspaceDir, taskSessionId, minFieldCoverage, maxRetries, onLog,
    contentType, sampleContent, structureMeta
}) => {
    const requiredFields = parseRequiredFieldsFromGoal(goal);

    for (let attempt = 1; attempt <= Math.max(1, maxRetries); attempt++) {
        onLog(`[relay] attempt=${attempt}/${maxRetries}`);
        const relay = await relayExtractorScriptViaCodePlanner({
            wsRequest: (action, payload, timeout) => requestThroughDoorkeeperIfEnabled(ws, action, payload, timeout),
            userId: uid,
            goal, step: attempt, pageUrl, pageTitle: '',
            domLlmMarkdownFilePath: markdownFilePath,
            domLlmMarkdownText: markdownText,
            memoryHint,
            contentType,
            sampleContent,
            structureMeta,
            timeoutMs, workspaceDir, taskSessionId
        });

        if (!relay?.ok || !normalize(relay.script)) {
            onLog(`[relay] attempt=${attempt} script_generation_failed: ${relay?.error || 'no_script'}`);
            continue;
        }

        const exec = await runModelExtractorScriptInNode({
            extractorScript: relay.script,
            contextPayload: {
                goal, url: pageUrl, title: '',
                domLlmMarkdownText: markdownText,
                requiredFields
            },
            domLlmMarkdownFilePath: markdownFilePath || undefined
        });

        if (!exec.ok) {
            onLog(`[relay] attempt=${attempt} execution_failed: ${exec.error}`);
            continue;
        }

        const { columns, rows } = normalizeModelExtractedTable(exec.output || {});
        const validation = validateExtractedTableQuality({ columns, rows, requiredFields, minRows: 1, minFieldCoverage });

        if (validation.valid) {
            return { ok: true, columns, rows, validation, script: relay.script, strategy: 'relay_markdown_js' };
        }
        onLog(`[relay] attempt=${attempt} validation_failed: ${validation.errors.join(', ')}`);
    }
    return { ok: false, error: 'relay_pipeline_exhausted' };
};

export const cmdExtractor = async ({ flags = {}, positional = [] } = {}) => {
    const inputArg = normalize(flags?.input || flags?.file || positional?.[0]);
    if (!inputArg) {
        printError('Missing input file path.');
        printHint('Usage: dsphere extractor <file> --goal "Extract ..."');
        printHint('  dsphere extractor ./page.html --goal "Extract company names, websites"');
        printHint('  dsphere extractor ./data.json --goal "Extract product entries"');
        return;
    }
    const inputPath = path.resolve(inputArg);
    if (!fs.existsSync(inputPath)) {
        printError(`File not found: ${inputPath}`);
        return;
    }

    const goal = normalize(flags?.goal || flags?.task || flags?.prompt || (positional.length > 1 ? positional.slice(1).join(' ') : ''));
    if (!goal) {
        printError('Missing --goal. Describe what data to extract.');
        printHint('  --goal "Extract all exhibitor names, websites, and booth numbers"');
        return;
    }

    const format = normalize(flags?.format).toLowerCase() === 'tsv' ? 'tsv' : 'csv';
    const strategy = (() => {
        const s = normalize(flags?.strategy).toLowerCase();
        if (['deterministic', 'det', 'dsl', 'legacy-relay', 'legacy', 'relay', 'js', 'planner', 'auto'].includes(s)) {
            return 'planner';
        }
        return 'planner';
    })();
    const maxRetries = Math.max(1, Math.min(10, Number.parseInt(String(flags?.['max-retries'] || flags?.maxRetries || '3'), 10) || 3));
    const verbose = flags?.verbose === true || flags?.v === true;
    const dryRun = flags?.['dry-run'] === true || flags?.dryRun === true;
    const noCache = flags?.['no-cache'] === true || flags?.noCache === true;
    const cacheDir = normalize(flags?.['cache-dir'] || flags?.cacheDir);

    const taskSessionId = generateSessionId();
    const runnerWsRoot = normalize(flags?.workspace)
        || normalize(config.workspaceDir)
        || path.join(process.cwd(), '.runner-workspace');
    const { absPath: taskDir } = resolveAutomationTaskDir({
        workspaceDir: runnerWsRoot,
        taskSessionId
    });
    const rawOutputPath = normalize(flags?.output || flags?.o);
    const outputPath = rawOutputPath
        ? (path.isAbsolute(rawOutputPath) ? rawOutputPath : path.resolve(runnerWsRoot, rawOutputPath))
        : path.join(taskDir, `extracted-data.${format}`);

    const content = fs.readFileSync(inputPath, 'utf8');
    const contentType = detectContentType(inputPath, content);
    const t0 = Date.now();

    printSection('DSphere Extractor');
    printKv('Input', inputPath);
    printKv('Content Type', contentType);
    printKv('Goal', goal);
    printKv('Strategy', strategy);
    printKv('Output', outputPath);
    printKv('Format', format.toUpperCase());
    printKv('Workspace', taskDir);

    const structure = summarizeContentStructure(content, contentType);
    printKv('Content Size', `${structure.totalChars.toLocaleString()} chars`);
    printKv('Estimated Entities', String(structure.estimatedEntities || 'unknown'));
    printKv('Entity Separator', structure.separator);
    if (structure.detectedFields.length > 0) {
        printKv('Detected Fields', structure.detectedFields.join(', '));
    }

    const requiredFields = parseRequiredFieldsFromGoal(goal);
    if (requiredFields.length > 0) {
        printKv('Required Fields', requiredFields.join(', '));
    }

    const sample = extractSampleBlocks(content, contentType, 2);
    if (verbose && sample.blocks.length > 0) {
        printInfo(`Sample (${sample.separator}):`);
        for (const block of sample.blocks) {
            console.log(block.slice(0, 500));
            console.log('---');
        }
    }

    if (dryRun) {
        printSuccess('Dry run complete. No AI calls made.');
        return;
    }

    const uid = resolveUserId();
    if (!uid) {
        printError('No user ID found. Run `dsphere login` first or set DSPHERE_CLI_USER_ID.');
        return;
    }

    let markdownText = '';
    let markdownFilePath = '';
    let htmlFilePath = '';
    let compiledResult = null;

    fs.mkdirSync(taskDir, { recursive: true });
    const sourceFileCopy = path.join(taskDir, `source${path.extname(inputPath)}`);
    fs.copyFileSync(inputPath, sourceFileCopy);

    if (contentType === 'html' && strategy !== 'relay') {
        printInfo('Compiling HTML to markdown...');
        try {
            compiledResult = await compileDomCached(content, { profile: 'balanced' });
            markdownText = compiledResult.markdown || '';
            const mdPath = path.join(taskDir, 'compiled.md');
            fs.writeFileSync(mdPath, markdownText, 'utf8');
            markdownFilePath = mdPath;
            htmlFilePath = sourceFileCopy;
            printKv('Markdown Size', `${markdownText.length.toLocaleString()} chars`);
        } catch (err) {
            printWarn(`DOM compile failed: ${err.message}. Falling back to relay strategy.`);
        }
    }

    if (!markdownFilePath && contentType !== 'html') {
        markdownText = content;
        markdownFilePath = sourceFileCopy;
    }
    if (!markdownFilePath && contentType === 'html') {
        markdownText = content;
        htmlFilePath = sourceFileCopy;
    }

    const cacheDirResolved = cacheDir || runnerWsRoot;
    const fingerprint = buildLocalFileFingerprint(inputPath, content, contentType, compiledResult, goal);
    const cacheKey = computeCacheKey(fingerprint);

    const stepLogs = [];
    const aiConversationState = {
        sectionPrinted: false,
        pendingRequestMetaByStep: new Map(),
        pendingResponseMetaByStep: new Map()
    };
    const tryRenderAiConversationLog = (line) => {
        const reqMetaMatch = line.match(/^\[(runner\.cli\.code\.plan)\]\[([^\]]+)\]\s+──\s+AI Request attempt=(\d+)\s+model=([^\s]+)\s+chars=(\d+)/);
        if (reqMetaMatch) {
            const [, route, step, attempt, model, chars] = reqMetaMatch;
            aiConversationState.pendingRequestMetaByStep.set(`${route}:${step}`, {
                route,
                step,
                attempt: Number.parseInt(attempt, 10) || 0,
                model,
                chars: Number.parseInt(chars, 10) || 0
            });
            return true;
        }
        const resMetaMatch = line.match(/^\[(runner\.cli\.code\.plan)\]\[([^\]]+)\]\s+──\s+AI Response attempt=(\d+)\s+model=([^\s]+)\s+chars=(\d+)/);
        if (resMetaMatch) {
            const [, route, step, attempt, model, chars] = resMetaMatch;
            aiConversationState.pendingResponseMetaByStep.set(`${route}:${step}`, {
                route,
                step,
                attempt: Number.parseInt(attempt, 10) || 0,
                model,
                chars: Number.parseInt(chars, 10) || 0
            });
            return true;
        }
        const reqBodyMatch = line.match(/^\[(runner\.cli\.code\.plan)\]\[([^\]]+)\]\s+request:\s*([\s\S]*)$/);
        if (reqBodyMatch) {
            const [, route, step, body] = reqBodyMatch;
            const meta = aiConversationState.pendingRequestMetaByStep.get(`${route}:${step}`) || {};
            const stepName = String(step || '').trim() || 'pipeline';
            if (!aiConversationState.sectionPrinted) {
                printSection('AI Extractor Planner');
                aiConversationState.sectionPrinted = true;
            }
            renderConversationBlock({
                speaker: 'Request',
                model: `${meta.model || 'unknown-model'} | ${route} | ${stepName} | attempt ${meta.attempt || 1}`,
                labelColor: BR_CYAN,
                modelColor: GRAY,
                borderColor: GRAY,
                bodyColor: WHITE,
                text: clipForConversation(body)
            });
            aiConversationState.pendingRequestMetaByStep.delete(`${route}:${step}`);
            return true;
        }
        const resBodyMatch = line.match(/^\[(runner\.cli\.code\.plan)\]\[([^\]]+)\]\s+response:\s*([\s\S]*)$/);
        if (resBodyMatch) {
            const [, route, step, body] = resBodyMatch;
            const meta = aiConversationState.pendingResponseMetaByStep.get(`${route}:${step}`) || {};
            const stepName = String(step || '').trim() || 'pipeline';
            if (!aiConversationState.sectionPrinted) {
                printSection('AI Extractor Planner');
                aiConversationState.sectionPrinted = true;
            }
            renderConversationBlock({
                speaker: 'Response',
                model: `${meta.model || 'unknown-model'} | ${route} | ${stepName} | attempt ${meta.attempt || 1}`,
                labelColor: BR_GREEN,
                modelColor: GRAY,
                borderColor: BR_GREEN,
                bodyColor: WHITE,
                text: clipForConversation(body)
            });
            aiConversationState.pendingResponseMetaByStep.delete(`${route}:${step}`);
            return true;
        }
        if (/^\[(runner\.cli\.code\.plan)\]\[([^\]]+)\]\s+planner_pipeline error:/.test(line)) {
            if (!aiConversationState.sectionPrinted) {
                printSection('AI Extractor Planner');
                aiConversationState.sectionPrinted = true;
            }
            const errText = line.replace(/^\[(runner\.cli\.code\.plan)\]\[([^\]]+)\]\s+/, '');
            renderConversationBlock({
                speaker: 'Error',
                model: 'runner.cli.code.plan',
                labelColor: BR_RED,
                modelColor: GRAY,
                borderColor: BR_RED,
                bodyColor: WHITE,
                text: errText
            });
            return true;
        }
        return false;
    };
    const onLog = (msg) => {
        const line = normalizeLogLine(msg);
        if (!line) return;
        stepLogs.push(line);
        if (tryRenderAiConversationLog(line)) return;
        if (line.startsWith('[runner.cli.code.plan]') || line.startsWith('[relay]') || line.startsWith('[deterministic]')) {
            printInfo(`  ${line}`);
            return;
        }
        printInfo(line);
    };

    const minFieldCoverage = resolveMinFieldCoverage();
    const timeoutMs = resolveCodePlannerWallTimeoutMs();
    let cacheHit = false;
    let cacheHitKind = '';
    let usedCacheKey = cacheKey;

    if (!noCache && cacheDirResolved) {
        const cached = lookupCachedScript(fingerprint, cacheDirResolved);
        if (cached?.script) {
            cacheHitKind = cached.fromFuzzy ? 'fuzzy' : 'exact';
            printInfo(`Script cache: HIT (${cacheHitKind})`);
            const exec = await runModelExtractorScriptInNode({
                extractorScript: cached.script,
                contextPayload: {
                    goal,
                    url: `file:///${inputPath.replace(/\\/g, '/')}`,
                    title: '',
                    domLlmMarkdownText: markdownText || content,
                    requiredFields
                },
                domLlmMarkdownFilePath: markdownFilePath || sourceFileCopy
            });

            if (exec.ok) {
                const { columns: cachedCols, rows: cachedRows } = normalizeModelExtractedTable(exec.output || {});
                const vQuick = validateExtractedTableQuality({
                    columns: cachedCols,
                    rows: cachedRows,
                    requiredFields,
                    minRows: 1,
                    minFieldCoverage
                });
                if (vQuick.valid && cachedCols.length > 0 && cachedRows.length > 0) {
                    recordScriptOutcome(cached.cacheKey, true, cacheDirResolved);
                    cacheHit = true;
                    usedCacheKey = cached.cacheKey;
                    const elapsed = Date.now() - t0;
                    printSuccess(`Extraction succeeded (cached_script, ${cacheHitKind})`);
                    void recordSubInteraction({
                        sessionId: taskSessionId, commandName: 'extractor',
                        category: 'automation_execution', status: 'succeeded', goalKey: goal,
                        payload: { summary: `Extraction succeeded (cached_script, ${cacheHitKind}): ${cachedCols.length} cols, ${cachedRows.length} rows`, event: { type: 'ai_interaction', stage: 'cached_script_succeeded', columns: cachedCols.length, rows: cachedRows.length, cacheKey: cached.cacheKey } }
                    }).catch(() => null);
                    printKv('Columns', cachedCols.join(', '));
                    printKv('Rows', String(cachedRows.length));
                    printKv('Elapsed', `${(elapsed / 1000).toFixed(1)}s`);
                    printKv('Cache Key', cached.cacheKey);

                    if (structure.estimatedEntities > 0) {
                        const ratio = cachedRows.length / structure.estimatedEntities;
                        const pct = (ratio * 100).toFixed(0);
                        printKv('Coverage', `${cachedRows.length}/${structure.estimatedEntities} (${pct}%)`);
                        if (ratio < 0.5) {
                            printWarn(`Low coverage: extracted only ${pct}% of estimated entities.`);
                        }
                    }

                    const body = format === 'tsv' ? rowsToTsv({ columns: cachedCols, rows: cachedRows }) : rowsToCsv({ columns: cachedCols, rows: cachedRows });
                    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
                    fs.writeFileSync(outputPath, body, 'utf8');
                    printSuccess(`Output written to ${outputPath}`);

                    if (cachedRows.length > 0) {
                        printInfo('Sample rows:');
                        const preview = cachedRows.slice(0, 5);
                        for (let i = 0; i < preview.length; i++) {
                            const row = preview[i];
                            const pairs = cachedCols.map((col, ci) => `${col}: ${String(row[ci] || '').slice(0, 60)}`);
                            console.log(`  [${i + 1}] ${pairs.join(' | ')}`);
                        }
                        if (cachedRows.length > 5) {
                            printHint(`... and ${cachedRows.length - 5} more rows`);
                        }
                    }

                    if (flags?.json) {
                        printJson({
                            ok: true,
                            strategy: 'cached_script',
                            columns: cachedCols,
                            rowCount: cachedRows.length,
                            estimatedEntities: structure.estimatedEntities,
                            elapsedMs: elapsed,
                            outputPath,
                            validation: vQuick,
                            cacheHit: true,
                            cacheHitKind,
                            cacheKey: cached.cacheKey
                        });
                    }
                    return;
                }
                printInfo(`Cached script quality check failed (${vQuick.errors?.join(', ') || 'unknown'}), running full planner pipeline`);
                recordScriptOutcome(cached.cacheKey, false, cacheDirResolved);
            } else {
                printInfo(`Cached script execution failed (${exec.error || 'unknown'}), running full planner pipeline`);
                recordScriptOutcome(cached.cacheKey, false, cacheDirResolved);
            }
        } else {
            printInfo('Script cache: MISS');
        }
    } else if (noCache) {
        printInfo('Script cache: DISABLED (--no-cache)');
    }

    const ws = new WsClient();
    const guard = createShutdownGuard({ label: 'Stopping extractor', silent: flags?.json });
    guard.register(() => { try { ws.socket?.terminate(); } catch { /* ignore */ } });
    let result = null;

    try {
        printInfo('Running extractor agent pipeline...');
        void recordSubInteraction({
            sessionId: taskSessionId, commandName: 'extractor',
            category: 'automation_execution', status: 'running', goalKey: goal,
            payload: { summary: `Extractor pipeline started: ${goal}`, event: { type: 'ai_interaction', stage: 'pipeline_start' } }
        }).catch(() => null);
        result = await runExtractorPlannerPipeline({
            wsRequest: (action, payload, timeout) => requestThroughDoorkeeperIfEnabled(ws, action, payload, timeout),
            userId: uid,
            goal,
            markdownText: markdownText || content,
            markdownFilePath: markdownFilePath || sourceFileCopy,
            contentType,
            sampleBlocks: sample.blocks,
            structureMeta: structure,
            timeoutMs,
            workspaceDir: taskDir,
            taskSessionId,
            maxRetries,
            onLog
        });
    } finally {
        guard.dispose();
        try { ws.socket?.close(1000, 'extractor-command-done'); } catch { /* */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }

    const elapsed = Date.now() - t0;
    const lastExecutionLog = result?.lastExecutionLog && typeof result.lastExecutionLog === 'object'
        ? result.lastExecutionLog
        : null;

    if (!result?.ok) {
        printError(`Extraction failed: ${result?.error || 'unknown_error'}`);
        void recordSubInteraction({
            sessionId: taskSessionId, commandName: 'extractor',
            category: 'automation_execution', status: 'failed', goalKey: goal,
            payload: { summary: `Extraction failed: ${result?.error || 'unknown'}`, event: { type: 'ai_interaction', stage: 'pipeline_failed' } }
        }).catch(() => null);
        if (result?.validation) {
            printKv('Validation Errors', result.validation.errors?.join(', ') || 'none');
        }
        if (result?.columns && result?.rows) {
            printKv('Partial Result', `${result.rows.length} rows x ${result.columns.length} columns`);
        }
        printKv('Elapsed', `${(elapsed / 1000).toFixed(1)}s`);
        if (lastExecutionLog) {
            printSection('Last Extraction Script Execution');
            printKv('Iteration', String(lastExecutionLog.iteration || 0));
            printKv('Repair Iteration', String(lastExecutionLog.repairIteration || 0));
            printKv('Script Chars', String(lastExecutionLog.scriptChars || 0));
            printKv('Rows', String(lastExecutionLog.rowCount || 0));
            printKv('Columns', String(lastExecutionLog.columnCount || 0));
            printKv('Runtime Error', String(lastExecutionLog.runtimeError || 'none'));
        }
        printHint('Try --verbose to see per-attempt diagnostics.');
        printHint('Extractor agent pipeline is the only supported structured extraction path.');
        return;
    }

    const { columns, rows, strategy: usedStrategy } = result;

    const validationPassed = result.validation?.valid !== false;
    if (!noCache && cacheDirResolved && result.script && validationPassed) {
        try {
            const writeResult = writeCachedScript({
                fingerprint,
                script: result.script,
                columns,
                validationStats: result.validation && typeof result.validation === 'object'
                    ? { valid: true, errors: result.validation.errors || [], fieldCoverage: result.validation.fieldCoverage || {} }
                    : null
            }, cacheDirResolved);
            if (writeResult?.cacheKey) {
                usedCacheKey = writeResult.cacheKey;
                printInfo(`Script cache: WRITTEN (${writeResult.cacheKey})`);
            }
        } catch { /* non-fatal */ }
    } else if (!noCache && cacheDirResolved && result.script && !validationPassed) {
        printInfo('Script cache: SKIPPED (validation failed, not caching)');
    }

    try {
        writeCodeAgentExtractorMemoryHint({
            workspaceDir: runnerWsRoot,
            pageUrl: `file:///${inputPath.replace(/\\/g, '/')}`,
            goal,
            columns,
            rowCount: rows.length,
            script: String(result.script || ''),
            schema: result.structureReport || null,
            selectors: null,
            extractionDsl: result.extractionPlan || null,
            lastValidation: result.validation || null
        });
    } catch { /* non-fatal */ }

    printSuccess(`Extraction succeeded (${usedStrategy || 'unknown'})`);
    void recordSubInteraction({
        sessionId: taskSessionId, commandName: 'extractor',
        category: 'automation_execution', status: 'succeeded', goalKey: goal,
        payload: { summary: `Extraction succeeded: ${columns.length} cols, ${rows.length} rows (${usedStrategy || 'unknown'})`, event: { type: 'ai_interaction', stage: 'pipeline_succeeded', columns: columns.length, rows: rows.length } }
    }).catch(() => null);
    printKv('Columns', columns.join(', '));
    printKv('Rows', String(rows.length));
    printKv('Elapsed', `${(elapsed / 1000).toFixed(1)}s`);
    if (lastExecutionLog) {
        printSection('Last Extraction Script Execution');
        printKv('Iteration', String(lastExecutionLog.iteration || 0));
        printKv('Repair Iteration', String(lastExecutionLog.repairIteration || 0));
        printKv('Script Chars', String(lastExecutionLog.scriptChars || 0));
        printKv('Rows', String(lastExecutionLog.rowCount || 0));
        printKv('Columns', String(lastExecutionLog.columnCount || 0));
        printKv('Runtime Error', String(lastExecutionLog.runtimeError || 'none'));
    }

    if (structure.estimatedEntities > 0) {
        const ratio = rows.length / structure.estimatedEntities;
        const pct = (ratio * 100).toFixed(0);
        printKv('Coverage', `${rows.length}/${structure.estimatedEntities} (${pct}%)`);
        if (ratio < 0.5) {
            printWarn(`Low coverage: extracted only ${pct}% of estimated entities.`);
        }
    }

    const body = format === 'tsv' ? rowsToTsv({ columns, rows }) : rowsToCsv({ columns, rows });
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, body, 'utf8');
    printSuccess(`Output written to ${outputPath}`);

    if (rows.length > 0) {
        printInfo('Sample rows:');
        const preview = rows.slice(0, 5);
        for (let i = 0; i < preview.length; i++) {
            const row = preview[i];
            const pairs = columns.map((col, ci) => `${col}: ${String(row[ci] || '').slice(0, 60)}`);
            console.log(`  [${i + 1}] ${pairs.join(' | ')}`);
        }
        if (rows.length > 5) {
            printHint(`... and ${rows.length - 5} more rows`);
        }
    }

    if (flags?.json) {
        printJson({
            ok: true,
            strategy: usedStrategy,
            columns,
            rowCount: rows.length,
            estimatedEntities: structure.estimatedEntities,
            elapsedMs: elapsed,
            outputPath,
            validation: result.validation,
            cacheHit: false,
            cacheKey: usedCacheKey
        });
    }
};
