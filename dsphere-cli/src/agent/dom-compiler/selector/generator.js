/**
 * Phase 7 — Selector Generation.
 * Generate multiple CSS selector candidates for each element and pick the best.
 */

import { extractSelectorFeatures, scoreSelectorCandidate } from './stability.js';

function cssEscape(value) {
    const s = String(value);
    return s.replace(/([^\w-])/g, '\\$1');
}

function tagOf(el) {
    return el && el.type === 'tag' ? String(el.name || '').toLowerCase() : '';
}

function fromId(el) {
    const id = el.attribs?.id;
    if (!id) return [];
    return [{ selector: `#${cssEscape(id)}`, strategy: 'id' }];
}

function fromAttributes(el) {
    const attribs = el.attribs || {};
    const tag = tagOf(el);
    const candidates = [];
    for (const [name, value] of Object.entries(attribs)) {
        if (name === 'class' || name === 'id' || name === 'style') continue;
        if (name.startsWith('on')) continue;
        if (name.startsWith('data-') && value) {
            candidates.push({
                selector: `${tag}[${name}="${value}"]`,
                strategy: 'attribute'
            });
        }
    }
    return candidates;
}

function fromClasses(el) {
    const classes = (el.attribs?.class || '').split(/\s+/).filter(Boolean);
    if (classes.length === 0) return [];
    const tag = tagOf(el);
    return [{
        selector: `${tag}.${classes.join('.')}`,
        strategy: 'class'
    }];
}

function fromStructure(el) {
    const path = [];
    let cur = el;
    while (cur && cur.type === 'tag' && path.length < 3) {
        const tag = tagOf(cur);
        const classes = (cur.attribs?.class || '').split(/\s+/).filter(Boolean);
        path.unshift(classes.length > 0 ? `${tag}.${classes[0]}` : tag);
        cur = cur.parent;
    }
    if (path.length < 2) return [];
    return [{
        selector: path.join(' > '),
        strategy: 'structural'
    }];
}

function fromNthChild(el, $) {
    if (!el.parent || el.parent.type !== 'tag') return [];
    const siblings = $(el.parent).children().toArray();
    const index = siblings.indexOf(el) + 1;
    if (index <= 0) return [];
    const tag = tagOf(el);
    return [{
        selector: `${tag}:nth-child(${index})`,
        strategy: 'nthChild'
    }];
}

/**
 * Generate scored selector candidates for a cheerio element node.
 * @param {object} el   Raw cheerio element
 * @param {import('cheerio').CheerioAPI} $
 * @returns {{ selector: string, score: number, features: object, strategy: string }[]}
 */
export function generateSelectors(el, $) {
    if (!el || el.type !== 'tag') return [];

    const raw = [
        ...fromId(el),
        ...fromAttributes(el),
        ...fromClasses(el),
        ...fromStructure(el),
        ...fromNthChild(el, $)
    ];

    return raw
        .map((c) => {
            const features = extractSelectorFeatures(el, c.selector, $);
            return {
                selector: c.selector,
                strategy: c.strategy,
                features,
                score: scoreSelectorCandidate(features)
            };
        })
        .sort((a, b) => b.score - a.score);
}

/**
 * Select the single best selector for a given element.
 */
export function selectBest(el, $) {
    const candidates = generateSelectors(el, $);
    return candidates.length > 0 ? candidates[0] : null;
}

/**
 * Walk the block tree and attach the best selector to each block that has an element ref.
 */
export function attachSelectors(blocks, $) {
    function walk(block) {
        if (block.element) {
            const best = selectBest(block.element, $);
            block.selector = best ? best.selector : null;
            block.selectorScore = best ? best.score : 0;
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
