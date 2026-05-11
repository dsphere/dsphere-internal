/**
 * DOM Compiler Pipeline Orchestrator.
 * Chains all stages: normalize → clean → segment → enrich → detect → score → select → output.
 */

import { normalizeHtml } from './parser/normalize.js';
import { removeNoise } from './parser/clean.js';
import { buildBlocks } from './segmentation/blockBuilder.js';
import { enrichBlocks } from './semantics/enrich.js';
import { detectRepetitions } from './detection/repetition.js';
import { scoreBlocks } from './scoring/scorer.js';
import { attachSelectors } from './selector/generator.js';
import { toMarkdown } from './output/markdown.js';
import { toJson } from './output/json.js';

/**
 * Run the full HTML → LLM-optimized compilation pipeline.
 *
 * @param {string} html  Raw HTML string.
 * @param {{ profile?: 'minimal'|'balanced'|'aggressive', scoreThreshold?: number }} [options]
 * @returns {Promise<{
 *   markdown: string,
 *   json: { title: string, sections: object[], metadata: object },
 *   blocks: object[],
 *   metadata: { originalByteLength: number, cleanedByteLength: number, blocksDetected: number, collectionsDetected: number, tokensSaved: number, profile: string }
 * }>}
 */
export async function compileDom(html, options = {}) {
    const profile = ['minimal', 'balanced', 'aggressive', 'navigate'].includes(String(options.profile))
        ? String(options.profile)
        : 'balanced';

    const { $, stats: parseStats } = await normalizeHtml(html);

    const { $: cleaned$, removedApprox } = removeNoise($, profile);

    const blocks = buildBlocks(cleaned$);

    enrichBlocks(blocks);

    const withCollections = detectRepetitions(blocks);

    scoreBlocks(withCollections, { threshold: options.scoreThreshold });

    attachSelectors(withCollections, cleaned$);

    const markdown = toMarkdown(withCollections, { profile });

    const enc = new TextEncoder();
    const cleanedHtml = String(cleaned$.root().html() || '').replace(/\s+/g, ' ').trim();
    const cleanedByteLength = enc.encode(cleanedHtml).length;

    const markdownByteLength = enc.encode(markdown).length;

    const json = toJson(withCollections, {
        originalByteLength: parseStats.originalByteLength,
        cleanedByteLength,
        markdownByteLength
    });

    return {
        markdown,
        cleanedHtml,
        json,
        blocks: withCollections,
        metadata: {
            originalByteLength: parseStats.originalByteLength,
            cleanedByteLength,
            blocksDetected: json.metadata.blocksDetected,
            collectionsDetected: json.metadata.collectionsDetected,
            tokensSaved: json.metadata.tokensSaved,
            profile,
            removedApprox
        }
    };
}
