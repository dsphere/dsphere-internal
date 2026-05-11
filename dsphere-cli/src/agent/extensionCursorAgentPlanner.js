/**
 * Local extension web-task planner via Cursor CLI print mode (`cursor-agent agent -p`).
 *
 * Does **not** capture or clean the page: `planPayload.pageContext.domHtml` / `domHtmlSegments` must
 * already be filled by the **browser extension** (`captureAndMergePlannerDomIntoPageContext` in
 * `extensionWebTaskRunner.js`) and delivered on the bridge as `cliPlannerPending.planPayload`.
 * This module only persists that HTML to disk and runs cursor-agent to produce planner JSON /
 * `extractor_script` instead of calling the server cloud `planStep` path.
 */
import fs from 'fs';
import path from 'path';
import { config } from '../config.js';
import { runCursorAgentPrint } from '../integration/cursorOperations.js';
import { resolveAutomationTaskDir } from '../automation/taskWorkspacePaths.js';
import {
    buildExtensionCursorPlannerInstructions,
    buildExtensionCursorPlannerShortPrompt
} from '../automation/prompt/extensionCursorAgentPlannerPrompt.js';
import {
    parseExtensionPlannerJsonFromText,
    enrichPlannerResponseFromAiResponse
} from './browser-extension/src/task-runner/taskRunnerPlannerModel.js';

const MAX_HISTORY_JSON_CHARS = 12_000;
const resolvePlannerWorkspaceDir = (workspaceDir = '') =>
    String(workspaceDir || config.workspaceDir || '').trim() || path.join(process.cwd(), '.runner-workspace');

const resolveDomText = (pageContext) => {
    const pc = pageContext && typeof pageContext === 'object' ? pageContext : {};
    const single = String(pc.domHtml || '').trim();
    if (single) return single;
    const segs = Array.isArray(pc.domHtmlSegments) ? pc.domHtmlSegments : [];
    const joined = segs.map((s) => String(s ?? '')).join('\n<!-- segment -->\n').trim();
    return joined;
};

/**
 * @param {object} planPayload - Same shape as server extension.planStep body
 * @param {{ workspaceDir: string, taskSessionId: string, timeoutMs?: number, forcedCursorAgentPath?: string, onLog?: (s: string) => void, runCursorAgentPrint?: (opts: object) => Promise<{ ok: boolean, stdout?: string, stderr?: string, error?: string }> }} options
 * @returns {Promise<object>} Planner-shaped response compatible with extensionWebTaskRunner
 */
export const runExtensionPlanStepWithCursorAgent = async (planPayload, options = {}) => {
    const workspaceDir = resolvePlannerWorkspaceDir(options.workspaceDir);
    const taskSessionId = String(options.taskSessionId || 'unknown').replace(/[^a-zA-Z0-9-_]/g, '_').slice(0, 80);
    const timeoutMs = Number(options.timeoutMs) >= 30_000 ? Number(options.timeoutMs) : 300_000;
    const forcedCursorAgentPath = String(options.forcedCursorAgentPath || '').trim();
    const log = typeof options.onLog === 'function' ? options.onLog : () => {};

    const goal = String(planPayload?.goal || '').trim();
    const pageContext = planPayload?.pageContext && typeof planPayload.pageContext === 'object'
        ? planPayload.pageContext
        : {};
    const pageUrl = String(planPayload?.pageUrl || pageContext?.url || '').trim();
    const pageTitle = String(pageContext?.title || '').trim();
    const domText = resolveDomText(pageContext);
    if (!domText) {
        throw new Error('cursor_agent_planner_missing_dom');
    }

    const base = resolveAutomationTaskDir({
        workspaceDir,
        taskSessionId,
        subdir: path.join('cursor-planner', String(Date.now()))
    });
    const dir = base.absPath;
    fs.mkdirSync(dir, { recursive: true });
    const pagePath = path.join(dir, 'page.html');
    const instructionsPath = path.join(dir, 'planner-instructions.txt');
    fs.writeFileSync(pagePath, domText, 'utf8');

    const history = Array.isArray(planPayload?.history) ? planPayload.history : [];
    let historyJson = JSON.stringify(history);
    if (historyJson.length > MAX_HISTORY_JSON_CHARS) {
        historyJson = `${historyJson.slice(0, MAX_HISTORY_JSON_CHARS)}\n…(truncated)`;
    }

    const instructions = buildExtensionCursorPlannerInstructions({
        goal,
        pageUrl,
        pageTitle,
        domFileRel: 'page.html',
        historyJson,
        domDatasetReady: planPayload?.domDatasetReady === true,
        deterministicExtraction: planPayload?.deterministicExtraction === true
    });
    fs.writeFileSync(instructionsPath, instructions, 'utf8');

    const absInstructions = path.resolve(instructionsPath);
    const shortPrompt = buildExtensionCursorPlannerShortPrompt({ absInstructions });

    log(`[planner-cursor-agent] print-mode; instructions=${absInstructions}`);

    const runPrint = typeof options.runCursorAgentPrint === 'function'
        ? options.runCursorAgentPrint
        : runCursorAgentPrint;
    const printed = await runPrint({
        prompt: shortPrompt,
        cwd: workspaceDir,
        forcedCursorAgentPath,
        timeoutMs,
        outputFormat: 'text',
        onLog: log
    });
    if (!printed.ok || !String(printed.stdout || '').trim()) {
        throw new Error(
            printed.error
                || String(printed.stderr || '').trim()
                || 'cursor_agent_print_empty'
        );
    }

    const parsed = parseExtensionPlannerJsonFromText(printed.stdout);
    if (!parsed || typeof parsed !== 'object') {
        throw new Error('cursor_agent_planner_parse_failed');
    }

    const plannerResponse = {
        aiWorker: { provider: 'cursor-agent', modelName: 'cli-print' },
        route: 'runner.cli.extension.planStep',
        planningMode: 'text',
        clientPrompt: '[local cursor-agent planner]',
        aiResponse: String(printed.stdout || '').trim(),
        done: Boolean(parsed.done),
        reason: String(parsed.reason || '').trim(),
        expectedResult: String(parsed.expectedResult || '').trim(),
        nextAction: parsed.nextAction && typeof parsed.nextAction === 'object'
            ? parsed.nextAction
            : { type: 'wait', seconds: 1, selector: '', text: '', key: '' }
    };
    enrichPlannerResponseFromAiResponse(plannerResponse);
    return plannerResponse;
};
