/**
 * Command planner module — builds a structured execution plan from an intent analysis.
 *
 * Handles: pre-planner fast paths (computer, filesystem), extension-bridge dry-run,
 * AI planner invocation, and fallback command construction.
 */

import { createCommandPlan } from './planSchema.js';
import {
    buildFallbackRunnableCommands,
    buildExtensionBridgeFallbackRunnableCommands,
    buildComputerFallbackRunnableCommands,
    buildTerminalFallbackRunnableCommands,
    buildFilesystemFallbackRunnableCommands,
    buildCodingAgentRunnableCommand,
    buildMultiAgentFallbackRunnableCommands,
    buildCrawlRunnableCommand,
    buildNavigatorRunnableCommand,
    FILE_FAST_ROUTE_CONFIDENCE
} from '../../commands/modules/nlp/naturalLanguageCommand.helpers.js';

/**
 * Build a plan for a pre-planner fast path (computer or filesystem) without AI.
 *
 * @param {import('./planSchema.js').IntentAnalysis} intent
 * @returns {import('./planSchema.js').CommandPlan|null} null when fast path does not apply
 */
export const tryPrePlannerFastPath = (intent) => {
    const { messageText, primaryRoute, confidence, isMultiAgent, isManualIntent, automationProfile } = intent;
    if (isMultiAgent || isManualIntent) return null;

    if (primaryRoute === 'computer' && confidence >= 0.8) {
        const commands = buildComputerFallbackRunnableCommands(messageText);
        if (commands.length > 0) {
            return createCommandPlan({
                commands,
                routedBy: 'deterministic',
                fallbackReason: 'task_classification_computer_preplanner_fast_path',
                aiWorker: null
            });
        }
    }

    if ((primaryRoute === 'file' || primaryRoute === 'filesystem') && confidence >= FILE_FAST_ROUTE_CONFIDENCE) {
        const commands = buildFilesystemFallbackRunnableCommands(messageText);
        if (commands.length > 0) {
            return createCommandPlan({
                commands,
                routedBy: 'deterministic',
                fallbackReason: 'task_classification_file_preplanner_fast_path',
                aiWorker: null
            });
        }
    }

    return null;
};

/**
 * Build a plan from extension-bridge heuristics (typically for dry-run preview).
 *
 * @param {string} messageText
 * @returns {import('./planSchema.js').CommandPlan|null}
 */
export const tryExtensionBridgePlan = (messageText) => {
    const commands = buildExtensionBridgeFallbackRunnableCommands(messageText);
    if (commands.length === 0) return null;
    return createCommandPlan({
        commands,
        routedBy: 'classification',
        fallbackReason: 'web_extraction_crawl_route',
        aiWorker: null
    });
};

/**
 * Assemble fallback runnable commands when the AI planner fails or returns nothing useful.
 *
 * @param {import('./planSchema.js').IntentAnalysis} intent
 * @returns {import('./planSchema.js').RunnableCommand[]}
 */
export const buildFallbackPlan = (intent) => {
    const { messageText, isMultiAgent, automationProfile } = intent;

    if (isMultiAgent) {
        return buildMultiAgentFallbackRunnableCommands(messageText, { automationProfile });
    }

    const browserFallback = buildFallbackRunnableCommands(messageText);
    if (browserFallback.length > 0) return browserFallback;

    const extensionFallback = buildExtensionBridgeFallbackRunnableCommands(messageText);
    if (extensionFallback.length > 0) return extensionFallback;

    const computerFallback = buildComputerFallbackRunnableCommands(messageText);
    if (computerFallback.length > 0) return computerFallback;

    const terminalFallback = buildTerminalFallbackRunnableCommands(messageText);
    if (terminalFallback.length > 0) return terminalFallback;

    const fsFallback = buildFilesystemFallbackRunnableCommands(messageText);
    if (fsFallback.length > 0) return fsFallback;

    const codingCmd = buildCodingAgentRunnableCommand(messageText);
    if (codingCmd) return [codingCmd];

    return [];
};
