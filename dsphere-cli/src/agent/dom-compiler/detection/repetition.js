/**
 * Phase 5 — Repetition Detection.
 * Detect repeated sibling blocks and promote to collection type.
 */

import { BLOCK_TYPE, createBlock } from '../segmentation/blockTypes.js';
import { hashBlockStructure } from './similarity.js';

const MIN_COLLECTION_SIZE = 3;
const SIMILARITY_THRESHOLD = 0.8;

/**
 * Group sibling blocks by structural hash.
 * Returns array of groups, each group being an array of { index, block }.
 */
function groupSiblingsByStructure(children) {
    const groups = new Map();
    for (let i = 0; i < children.length; i++) {
        const hash = hashBlockStructure(children[i]);
        if (!hash) continue;
        if (!groups.has(hash)) groups.set(hash, []);
        groups.get(hash).push({ index: i, block: children[i] });
    }
    return Array.from(groups.values());
}

/**
 * Walk the block tree and detect repetitions.
 * When >= MIN_COLLECTION_SIZE siblings share a structural hash,
 * they are promoted to a collection block.
 *
 * Mutates the tree in place and returns the top-level blocks.
 * @param {object[]} blocks
 * @returns {object[]}
 */
export function detectRepetitions(blocks) {
    return processChildren(blocks);
}

function processChildren(children) {
    for (const child of children) {
        if (Array.isArray(child.children) && child.children.length > 0) {
            child.children = processChildren(child.children);
        }
    }

    const groups = groupSiblingsByStructure(children);

    const collectionIndices = new Set();
    const replacements = [];

    for (const group of groups) {
        if (group.length < MIN_COLLECTION_SIZE) continue;

        const items = group.map((g) => g.block);
        const indices = group.map((g) => g.index);

        const collection = createBlock(BLOCK_TYPE.COLLECTION, {
            tag: 'collection',
            children: items,
            metadata: {
                itemCount: items.length,
                structureHash: hashBlockStructure(items[0])
            },
            depth: items[0]?.depth || 0
        });

        for (const idx of indices) collectionIndices.add(idx);
        replacements.push({ insertAt: indices[0], collection });
    }

    if (replacements.length === 0) return children;

    const result = [];
    const insertMap = new Map(replacements.map((r) => [r.insertAt, r.collection]));

    for (let i = 0; i < children.length; i++) {
        if (insertMap.has(i)) {
            result.push(insertMap.get(i));
        }
        if (!collectionIndices.has(i)) {
            result.push(children[i]);
        }
    }

    return result;
}
