/**
 * Rich CLI log printer for the browser-navigator PEV loop.
 *
 * Step lines follow crawl-agent style (printAdaptivePlannerStep):
 *     Step  1  →  [AI][model] 1.2s  click  → #nav-link
 *                  reason text from planner
 *
 * AI planner/verifier conversations use renderConversationBlock (extractor style).
 *
 * @typedef {{
 *   info: (line: string) => void,
 *   step: (data: object) => void,
 *   plan: (data: object) => void,
 *   verify: (data: object) => void,
 *   warn: (line: string) => void,
 *   success: (line: string) => void,
 *   error: (line: string) => void
 * }} NavigatorLogPrinter
 */
import {
    printInfo, printWarn, printError, printSuccess, printSection,
    renderConversationBlock,
    c, S, BOLD, DIM, WHITE, GRAY, BR_CYAN, BR_GREEN, BR_YELLOW, BR_RED
} from '../../commands/ui/console.js';
import { printNormalizedConsoleLines } from '../../core/cliLogger.js';

const clip = (text, maxLen = 300) => {
    const s = String(text || '').trim();
    return s.length > maxLen ? `${s.slice(0, maxLen)}…(${s.length} chars)` : s;
};

const clipForBlock = (text, maxChars = 4000) => {
    const s = String(text || '');
    if (s.length <= maxChars) return s;
    return `${s.slice(0, maxChars)}\n\n... truncated (${s.length} chars total)`;
};

const fmtJson = (obj) => {
    try { return JSON.stringify(obj, null, 2); } catch { return String(obj); }
};

const printNavigatorConsoleLine = (line = '') => printNormalizedConsoleLines(line);

/**
 * @param {{ json?: boolean }} [flags]
 * @returns {NavigatorLogPrinter}
 */
export const createNavigatorLogPrinter = (flags = {}) => {
    const silent = !!flags?.json;

    return {
        info(line) {
            if (!silent) printInfo(line);
        },

        warn(line) {
            if (!silent) printWarn(line);
        },

        error(line) {
            if (!silent) printError(line);
        },

        success(line) {
            if (!silent) printSuccess(line);
        },

        /**
         * Print a PEV step action line (crawl style).
         */
        step(data) {
            if (silent) return;
            const { stepNum, actionType, detail, expectedOutcome, reason, model, latencyMs } = data;
            const num = c(BR_YELLOW, `Step ${String(stepNum).padStart(2)}`);
            const modelTag = model ? c(DIM, ` [${model}]`) : '';
            const latencyTag = latencyMs > 0 ? c(DIM, ` ${(latencyMs / 1000).toFixed(1)}s`) : '';
            const prefix = c(GRAY, '[AI]');
            const typeLabel = c(BR_CYAN, actionType);
            const detailText = detail ? c(WHITE, ` ${detail}`) : '';
            printNavigatorConsoleLine(`    ${num}  ${c(DIM, S.arrow)}  ${prefix}${modelTag}${latencyTag} ${typeLabel}${detailText}`);
            if (reason) {
                printNavigatorConsoleLine(`             ${c(GRAY, reason)}`);
            }
            if (expectedOutcome) {
                printNavigatorConsoleLine(`             ${c(DIM, `expected: ${clip(expectedOutcome, 120)}`)}`);
            }
        },

        /**
         * Print AI planner (Thinker) request → response via renderConversationBlock.
         */
        plan(data) {
            if (silent) return;
            const { stepNum, model, latency, request, response } = data;
            const routeLabel = `nav.plan`;
            const stepLabel = `step ${stepNum}`;

            printSection('AI Navigator Planner');

            const reqLines = [
                `target:    ${request.target || ''}`,
                `url:       ${request.url || '?'}`,
                `dom:       ${request.domChars || 0} chars`,
                `history:   ${request.historyLength || 0} entries`,
                `screenshot: ${request.hasScreenshot ? 'yes' : 'no'}`,
                `candidates: ${request.actionCandidateCount || 0}`
            ];
            renderConversationBlock({
                speaker: 'Request',
                model: `${model || 'unknown'} | ${routeLabel} | ${stepLabel}${latency ? ` | ${latency}` : ''}`,
                labelColor: BR_CYAN,
                modelColor: GRAY,
                borderColor: GRAY,
                bodyColor: WHITE,
                text: clipForBlock(reqLines.join('\n'))
            });

            let resText;
            if (response.arrived) {
                resText = [
                    `arrived:    true`,
                    `confidence: ${response.confidence ?? '?'}`,
                    `reason:     ${clip(response.reason, 200)}`
                ].join('\n');
            } else if (response.nextAction) {
                const a = response.nextAction;
                const actionParts = [`type: ${a.type || '?'}`];
                if (a.candidateId) actionParts.push(`candidateId: ${a.candidateId}`);
                if (a.selector) actionParts.push(`selector: ${clip(a.selector, 80)}`);
                if (a.url) actionParts.push(`url: ${clip(a.url, 120)}`);
                if (a.key) actionParts.push(`key: ${a.key}`);
                if (a.text) actionParts.push(`text: ${clip(a.text, 80)}`);
                resText = [
                    `nextAction:`,
                    ...actionParts.map(l => `  ${l}`),
                    `reason:          ${clip(response.reason, 200)}`,
                    `expectedOutcome: ${clip(response.expectedOutcome, 200)}`
                ].join('\n');
            } else {
                resText = [
                    `arrived: false`,
                    `nextAction: (none)`,
                    `reason: ${clip(response.reason, 200)}`
                ].join('\n');
            }
            renderConversationBlock({
                speaker: 'Response',
                model: `${model || 'unknown'} | ${routeLabel} | ${stepLabel}`,
                labelColor: BR_GREEN,
                modelColor: GRAY,
                borderColor: BR_GREEN,
                bodyColor: WHITE,
                text: clipForBlock(resText)
            });
        },

        /**
         * Print AI verifier (Eyes) request → response via renderConversationBlock.
         */
        verify(data) {
            if (silent) return;
            const { stepNum, retry, model, latency, request, response } = data;
            const routeLabel = `nav.verify`;
            const stepLabel = `step ${stepNum}${retry > 0 ? ` retry ${retry}` : ''}`;

            const reqLines = [
                `action:      ${request.action || '?'}`,
                `expected:    ${clip(request.expectedOutcome, 150)}`,
                `screenshots: before=${request.hasBeforeScreenshot ? 'yes' : 'no'} after=${request.hasAfterScreenshot ? 'yes' : 'no'}`
            ];
            if (request.beforeUrl || request.afterUrl) {
                reqLines.push(`urls:        ${request.beforeUrl || '?'} → ${request.afterUrl || '?'}`);
            }
            renderConversationBlock({
                speaker: 'Request',
                model: `${model || 'unknown'} | ${routeLabel} | ${stepLabel}${latency ? ` | ${latency}` : ''}`,
                labelColor: BR_CYAN,
                modelColor: GRAY,
                borderColor: GRAY,
                bodyColor: WHITE,
                text: clipForBlock(reqLines.join('\n'))
            });

            const verifiedStr = response.verified ? '✓ VERIFIED' : '✗ FAILED';
            const resLines = [
                `verified: ${verifiedStr}`
            ];
            if (response.observation) resLines.push(`observation: ${clip(response.observation, 200)}`);
            if (!response.verified && response.failureReason) resLines.push(`reason: ${response.failureReason}`);

            renderConversationBlock({
                speaker: 'Response',
                model: `${model || 'unknown'} | ${routeLabel} | ${stepLabel}`,
                labelColor: response.verified ? BR_GREEN : BR_RED,
                modelColor: GRAY,
                borderColor: response.verified ? BR_GREEN : BR_RED,
                bodyColor: WHITE,
                text: clipForBlock(resLines.join('\n'))
            });
        }
    };
};
