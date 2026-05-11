/**
 * Phase 6 — Content Scoring.
 * Rank and filter useful content blocks with a weighted formula.
 */

import { BLOCK_TYPE } from '../segmentation/blockTypes.js';

const DEFAULT_WEIGHTS = {
    textLength:       0.4,
    linkDensity:      0.2,
    headingProximity: 0.2,
    repetitionScore:  0.3,
    noisePenalty:     0.5
};

const NOISE_TYPES = new Set([BLOCK_TYPE.UNKNOWN]);

function countTextLength(block) {
    let len = (block.content || '').length;
    if (Array.isArray(block.children)) {
        for (const child of block.children) {
            len += countTextLength(child);
        }
    }
    return len;
}

function countLinks(block) {
    let count = (block.links || []).length;
    if (Array.isArray(block.children)) {
        for (const child of block.children) {
            count += countLinks(child);
        }
    }
    return count;
}

function linkDensity(block) {
    const textLen = countTextLength(block);
    const linkCount = countLinks(block);
    if (textLen === 0) return 0;
    return Math.min(1, linkCount * 30 / textLen);
}

function headingProximity(block) {
    if (block.type === BLOCK_TYPE.HEADING) return 1;
    if (block.title) return 0.7;
    if (Array.isArray(block.children)) {
        for (const child of block.children) {
            if (child.type === BLOCK_TYPE.HEADING) return 0.9;
        }
    }
    return 0;
}

function repetitionScore(block) {
    if (block.type === BLOCK_TYPE.COLLECTION) return 1;
    if (Array.isArray(block.children)) {
        for (const child of block.children) {
            if (child.type === BLOCK_TYPE.COLLECTION) return 0.6;
        }
    }
    return 0;
}

function noisePenalty(block) {
    if (NOISE_TYPES.has(block.type)) return 1;
    const textLen = countTextLength(block);
    if (textLen < 10) return 0.8;
    return 0;
}

function computeScore(block, weights) {
    const textLen = Math.min(1, countTextLength(block) / 500);
    const score =
        weights.textLength * textLen +
        weights.linkDensity * (1 - linkDensity(block)) +
        weights.headingProximity * headingProximity(block) +
        weights.repetitionScore * repetitionScore(block) -
        weights.noisePenalty * noisePenalty(block);
    return Math.round(score * 1000) / 1000;
}

/**
 * Score all blocks in the tree.
 * Mutates blocks in place: sets `confidence` on each block.
 * @param {object[]} blocks
 * @param {{ weights?: object, threshold?: number }} [options]
 * @returns {object[]}
 */
export function scoreBlocks(blocks, options = {}) {
    const weights = { ...DEFAULT_WEIGHTS, ...options.weights };
    const threshold = typeof options.threshold === 'number' ? options.threshold : -Infinity;

    function walk(block) {
        block.confidence = computeScore(block, weights);
        if (block.confidence < threshold) {
            block.lowConfidence = true;
        }
        if (Array.isArray(block.children)) {
            for (const child of block.children) {
                walk(child);
            }
        }
    }

    for (const block of blocks) {
        walk(block);
    }
    return blocks;
}
