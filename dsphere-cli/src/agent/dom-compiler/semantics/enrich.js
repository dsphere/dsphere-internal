/**
 * Phase 4 — Semantic Enrichment.
 * Walk the block tree and attach meaning/metadata to each block.
 */

import { BLOCK_TYPE } from '../segmentation/blockTypes.js';
import {
    detectTitle,
    extractKeyValuePairs,
    extractContactFromLink,
    classifyLink
} from './labeler.js';

function enrichSingleBlock(block, parentTitle) {
    if (!block.title) {
        block.title = detectTitle(block) || parentTitle;
    }

    if (block.content) {
        const kvPairs = extractKeyValuePairs(block.content);
        if (kvPairs.length > 0) {
            block.metadata.keyValues = kvPairs;
        }
    }

    if (block.type === BLOCK_TYPE.DL && Array.isArray(block.metadata?.pairs)) {
        block.metadata.keyValues = block.metadata.pairs.map((p) => ({
            key: p.key,
            value: p.value
        }));
    }

    const contacts = [];
    for (const link of block.links) {
        const contact = extractContactFromLink(link);
        if (contact) contacts.push(contact);

        link.kind = classifyLink(link.href);
    }
    if (contacts.length > 0) {
        block.metadata.contacts = contacts;
    }

    const currentTitle = block.title || parentTitle;
    if (Array.isArray(block.children)) {
        for (const child of block.children) {
            enrichSingleBlock(child, currentTitle);
        }
    }
}

/**
 * Enrich all blocks in the tree with semantic metadata.
 * Mutates blocks in place and returns them.
 * @param {object[]} blocks
 * @returns {object[]}
 */
export function enrichBlocks(blocks) {
    for (const block of blocks) {
        enrichSingleBlock(block, '');
    }
    return blocks;
}
