/**
 * Selector feature extraction and stability scoring.
 */

import { getDepth } from '../parser/domUtils.js';

const UNSTABLE_ATTR_PATTERNS = [
    /\d{4,}/,
    /uuid|hash|token/i,
    /random|nonce/i
];

/**
 * Extract scoring features for a selector candidate.
 * @param {object} el   Cheerio element (raw node)
 * @param {string} selector  CSS selector string
 * @param {import('cheerio').CheerioAPI} $
 */
export function extractSelectorFeatures(el, selector, $) {
    const attribs = el.attribs || {};
    const id = attribs.id || '';
    const classes = (attribs.class || '').split(/\s+/).filter(Boolean);

    let matchCount = 0;
    try {
        matchCount = $(selector).length;
    } catch {
        matchCount = 999;
    }

    const attrNames = Object.keys(attribs).filter((n) => n !== 'class' && n !== 'id');
    let stableAttrs = 0;
    for (const name of attrNames) {
        const val = attribs[name] || '';
        const isUnstable = UNSTABLE_ATTR_PATTERNS.some((re) => re.test(val));
        if (!isUnstable) stableAttrs += 1;
    }

    return {
        hasId: Boolean(id),
        idUniqueness: id && matchCount === 1 ? 1 : 0,
        classCount: classes.length,
        classUniqueness: matchCount > 0 ? 1 / matchCount : 0,
        attributeCount: attrNames.length,
        attributeStability: attrNames.length > 0 ? stableAttrs / attrNames.length : 1,
        depth: getDepth(el),
        usesNthChild: selector.includes('nth-child'),
        matchCount,
        ancestorStability: computeAncestorStability(el, $)
    };
}

function computeAncestorStability(el, $) {
    let score = 0;
    let count = 0;
    let cur = el.parent;
    while (cur && cur.type === 'tag' && count < 3) {
        const id = cur.attribs?.id || '';
        const classes = (cur.attribs?.class || '').split(/\s+/).filter(Boolean);
        if (id) score += 1;
        if (classes.length > 0) score += 0.5;
        count += 1;
        cur = cur.parent;
    }
    return count > 0 ? Math.min(1, score / count) : 0;
}

/**
 * Compute a weighted stability score for a selector candidate.
 * Higher = more stable/reliable.
 */
export function scoreSelectorCandidate(features) {
    return (
        5.0 * Number(features.hasId) +
        3.0 * features.idUniqueness +
        2.0 * features.classUniqueness +
        1.5 * features.attributeStability +
        1.0 * (1 / (features.matchCount || 1)) +
        1.5 * features.ancestorStability -
        2.5 * Number(features.usesNthChild) -
        0.15 * Math.min(features.depth, 10)
    );
}
