import { compileDom } from './pipeline.js';

export { compileDom };

const normalize = (value) => String(value || '').trim();

/**
 * Deterministic local DOM cleaning + conversion via the full pipeline.
 * Backward-compatible shape: { source, profile, rawHtml, cleanedHtml, llmMarkdownText, llmStructuredText, ... }
 * Extended with new pipeline outputs: { json, blocks, metadata }.
 * @param {{ rawHtml: string, profile?: 'minimal'|'balanced'|'aggressive' }} input
 */
export const runDomCleanerDeterministic = async (input = {}) => {
    const rawHtml = String(input?.rawHtml || '');
    const profileRaw = normalize(input?.profile || 'balanced').toLowerCase();
    const profile = ['minimal', 'balanced', 'aggressive'].includes(profileRaw) ? profileRaw : 'balanced';

    const result = await compileDom(rawHtml, { profile });

    return {
        source: 'deterministic_local',
        profile,
        rawHtml,
        cleanedHtml: normalize(result.cleanedHtml),
        llmMarkdownText: normalize(result.markdown),
        llmStructuredText: '',
        domHtmlSegments: [],
        cleanStats: result.metadata,
        json: result.json,
        blocks: result.blocks,
        metadata: result.metadata
    };
};

/**
 * Accept server model response and normalize markdown result.
 * @param {any} response
 */
export const parseDomCleanerRegenerationResult = (response) => {
    const markdown = normalize(response?.markdown || response?.llmMarkdownText || '');
    const structuredText = normalize(
        response?.structuredText
        || response?.llmStructuredText
        || response?.structured
        || ''
    );
    return {
        markdown,
        structuredText,
        model: response?.aiWorker && typeof response.aiWorker === 'object'
            ? {
                provider: normalize(response.aiWorker.provider) || null,
                modelName: normalize(response.aiWorker.modelName) || null
            }
            : null,
        reason: normalize(response?.reason || response?.notes || ''),
        raw: response && typeof response === 'object' ? response : null
    };
};
