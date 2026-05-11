/**
 * Navigator DOM Pruner — semantic pruning for LLM planner input.
 *
 * Replaces byte-based truncation with structure-aware pruning that keeps
 * interactive elements and landmarks while stripping noise.
 * Target output: 10–50KB (vs raw 400KB cap).
 */
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';

const INTERACTIVE_SELECTORS = [
    'a[href]', 'button', 'input', 'select', 'textarea', 'label',
    '[role="button"]', '[role="link"]', '[role="tab"]', '[role="menuitem"]',
    '[role="search"]', '[role="combobox"]', '[role="listbox"]',
    '[role="option"]', '[role="checkbox"]', '[role="radio"]',
    'form', 'details', 'summary'
].join(',');

const LANDMARK_SELECTORS = 'header,nav,footer,main,aside,[role="navigation"],[role="banner"],[role="main"],[role="contentinfo"]';

const STRIP_TAGS = new Set(['script', 'style', 'noscript', 'svg', 'canvas', 'video', 'audio', 'iframe', 'object', 'embed']);

const HIDDEN_ATTRS = [
    '[style*="display:none"]', '[style*="display: none"]',
    '[style*="visibility:hidden"]', '[style*="visibility: hidden"]',
    '[aria-hidden="true"]', '[hidden]'
].join(',');

const MAX_TEXT_PER_BLOCK = 200;
const MAX_LIST_ITEMS = 3;
const MAX_OUTPUT_BYTES = 80_000;

/**
 * Prune HTML for navigator planner consumption.
 * Keeps interactive elements, landmarks, and compact visible text.
 * Strips scripts, styles, SVGs, hidden elements, data-* attributes, and duplicate list items.
 *
 * @param {string} html - Raw HTML to prune
 * @returns {{ pruned: string, stats: { inputBytes: number, outputBytes: number, elementsKept: number, elementsStripped: number } }}
 */
export const pruneForNavigator = (html) => {
    const raw = String(html || '');
    if (!raw) return { pruned: '', stats: { inputBytes: 0, outputBytes: 0, elementsKept: 0, elementsStripped: 0 } };

    const inputBytes = Buffer.byteLength(raw, 'utf8');
    const $ = cheerio.load(raw, { decodeEntities: false });

    let elementsStripped = 0;

    // Strip unwanted tags entirely
    for (const tag of STRIP_TAGS) {
        const removed = $(tag).length;
        $(tag).remove();
        elementsStripped += removed;
    }

    // Strip hidden elements
    const hiddenCount = $(HIDDEN_ATTRS).length;
    $(HIDDEN_ATTRS).remove();
    elementsStripped += hiddenCount;

    // Strip data-* and style attributes from all elements
    $('*').each(function () {
        const el = $(this);
        const attribs = this.attribs || {};
        for (const attr of Object.keys(attribs)) {
            if (attr.startsWith('data-') || attr === 'style' || attr.startsWith('on')) {
                el.removeAttr(attr);
            }
        }
    });

    // Collapse duplicate list items (keep first MAX_LIST_ITEMS, add count comment)
    $('ul, ol, [role="list"]').each(function () {
        const items = $(this).children('li, [role="listitem"]');
        if (items.length > MAX_LIST_ITEMS) {
            const extra = items.length - MAX_LIST_ITEMS;
            items.slice(MAX_LIST_ITEMS).remove();
            $(this).append(`<!-- ${extra} more items -->`);
            elementsStripped += extra;
        }
    });

    // Collapse table rows (keep first MAX_LIST_ITEMS data rows)
    $('tbody').each(function () {
        const rows = $(this).children('tr');
        if (rows.length > MAX_LIST_ITEMS) {
            const extra = rows.length - MAX_LIST_ITEMS;
            rows.slice(MAX_LIST_ITEMS).remove();
            $(this).append(`<tr><td colspan="99"><!-- ${extra} more rows --></td></tr>`);
            elementsStripped += extra;
        }
    });

    // Truncate long text blocks (non-interactive elements)
    $('p, div, span, td, th, li, dd, dt, blockquote').each(function () {
        const el = $(this);
        if (el.find(INTERACTIVE_SELECTORS).length > 0) return;
        const text = el.text().trim();
        if (text.length > MAX_TEXT_PER_BLOCK) {
            el.text(text.slice(0, MAX_TEXT_PER_BLOCK) + '…');
        }
    });

    const pruned = $.html();
    const outputBytes = Buffer.byteLength(pruned, 'utf8');

    const interactiveCount = $(INTERACTIVE_SELECTORS).length;
    const landmarkCount = $(LANDMARK_SELECTORS).length;

    return {
        pruned: outputBytes > MAX_OUTPUT_BYTES ? pruned.slice(0, MAX_OUTPUT_BYTES) : pruned,
        stats: {
            inputBytes,
            outputBytes: Math.min(outputBytes, MAX_OUTPUT_BYTES),
            elementsKept: interactiveCount + landmarkCount,
            elementsStripped
        }
    };
};

/**
 * Compute a structural fingerprint of pruned HTML.
 * Reusable by plan cache and DOM diff.
 */
export const computeStructureFingerprint = (html) => {
    const { pruned } = pruneForNavigator(html);
    const skeleton = pruned.replace(/>([^<]*)</g, '><');
    return crypto.createHash('sha256').update(skeleton, 'utf8').digest('hex').slice(0, 32);
};
