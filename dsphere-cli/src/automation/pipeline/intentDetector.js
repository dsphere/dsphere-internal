/**
 * Intent detection module — determines what kind of task the user message represents.
 *
 * Consolidates intent heuristics from naturalLanguageCommand.js and
 * naturalLanguageCommand.helpers.js into a single structured output.
 */

import { buildAutomationProfile } from '../taskClassifier.js';
import {
    hasManualIntent,
    hasCrawlBrowserChainIntent,
    hasAdaptiveBrowserIntent,
    hasWebExtractionCrawlIntent,
    isMultiAgentWorkflowIntent,
    analyzeCodeGenerationIntent
} from '../../commands/modules/nlp/naturalLanguageCommand.helpers.js';
import { createIntentAnalysis } from './planSchema.js';

/**
 * Analyze a user message and produce a structured intent analysis.
 *
 * @param {string} messageText
 * @param {Object} [opts]
 * @param {Object} [opts.flags]         - CLI flags from the invocation
 * @returns {import('./planSchema.js').IntentAnalysis}
 */
export const detectIntent = (messageText, opts = {}) => {
    const text = String(messageText || '').trim();
    if (!text) return createIntentAnalysis({ messageText: text });

    const automationProfile = buildAutomationProfile({ goal: text, commandName: 'message' });
    const classification = automationProfile?.classification || {};

    const crawlBrowserChain = hasCrawlBrowserChainIntent(text);
    const multiAgent = crawlBrowserChain || isMultiAgentWorkflowIntent({ messageText: text, automationProfile });
    const codingAnalysis = analyzeCodeGenerationIntent(text);

    return createIntentAnalysis({
        messageText: text,
        isAutomationTask: Boolean(classification.isAutomationTask),
        primaryRoute: String(classification.primaryRoute || '').trim(),
        confidence: Number(classification.confidence || 0),
        isMultiAgent: multiAgent,
        isCrawlBrowserChain: crawlBrowserChain,
        isAdaptiveBrowser: hasAdaptiveBrowserIntent(text),
        isManualIntent: hasManualIntent(text),
        isCodingIntent: Boolean(codingAnalysis?.isLikely),
        automationProfile
    });
};
