/**
 * Phase 3 — Structural Segmentation.
 * Convert cleaned DOM into a typed block tree.
 */

import { BLOCK_TYPE, createBlock, resetBlockIdSequence } from './blockTypes.js';
import { getInlineText, getDirectText, getDepth, tagName, HEADING_TAGS } from '../parser/domUtils.js';

const LIST_TAGS = new Set(['ul', 'ol']);
const CONTAINER_TAGS = new Set(['div', 'section', 'article', 'main', 'aside', 'form', 'details']);

function collectLinks($el, $$, directOnly = false) {
    const links = [];
    const anchors = directOnly
        ? $el.children('a[href]')
        : $el.find('a[href]');
    anchors.each((_, a) => {
        const href = String($$(a).attr('href') || '').trim();
        const text = getInlineText($$(a));
        if (href && !/^\s*javascript:/i.test(href)) {
            links.push({ href, text });
        }
    });
    return links;
}

function buildBlockFromElement(el, $$, depth) {
    if (!el || el.type !== 'tag') return null;
    const tag = tagName(el);
    const $el = $$(el);

    if (HEADING_TAGS.has(tag)) {
        const level = Math.min(6, Math.max(1, Number(tag.slice(1)) || 1));
        return createBlock(BLOCK_TYPE.HEADING, {
            tag,
            content: getInlineText($el),
            depth,
            metadata: { level },
            element: el
        });
    }

    if (tag === 'p') {
        return createBlock(BLOCK_TYPE.PARAGRAPH, {
            tag,
            content: getInlineText($el),
            links: collectLinks($el, $$),
            depth,
            element: el
        });
    }

    if (tag === 'li') {
        const children = [];
        $el.children().toArray().forEach((child) => {
            const b = buildBlockFromElement(child, $$, depth + 1);
            if (b) children.push(b);
        });
        const content = children.length > 0
            ? getDirectText($el)
            : getInlineText($el);
        return createBlock(BLOCK_TYPE.LIST_ITEM, {
            tag,
            content,
            links: collectLinks($el, $$, true),
            children,
            depth,
            element: el
        });
    }

    if (LIST_TAGS.has(tag)) {
        const children = [];
        $el.children().toArray().forEach((child) => {
            const b = buildBlockFromElement(child, $$, depth + 1);
            if (b) children.push(b);
        });
        return createBlock(BLOCK_TYPE.LIST, {
            tag,
            children,
            depth,
            element: el
        });
    }

    if (tag === 'table') {
        const rows = [];
        $el.find('tr').each((_, tr) => {
            const cells = [];
            $$(tr).find('th,td').each((__, cell) => {
                cells.push(getInlineText($$(cell)));
            });
            if (cells.length > 0) rows.push(cells);
        });
        return createBlock(BLOCK_TYPE.TABLE, {
            tag,
            metadata: { rows },
            links: collectLinks($el, $$),
            depth,
            element: el
        });
    }

    if (tag === 'dl') {
        const pairs = [];
        let pendingKey = '';
        $el.children().each((_, child) => {
            const cTag = tagName(child);
            const cText = getInlineText($$(child));
            if (!cText) return;
            if (cTag === 'dt') {
                pendingKey = cText.replace(/:\s*$/, '');
            } else if (cTag === 'dd') {
                pairs.push({ key: pendingKey || '', value: cText });
                pendingKey = '';
            }
        });
        return createBlock(BLOCK_TYPE.DL, {
            tag,
            metadata: { pairs },
            depth,
            element: el
        });
    }

    if (tag === 'a') {
        const href = String($el.attr('href') || '').trim();
        const text = getInlineText($el);
        if (href && !/^\s*javascript:/i.test(href)) {
            return createBlock(BLOCK_TYPE.LINK, {
                tag,
                content: text,
                links: [{ href, text }],
                depth,
                element: el
            });
        }
    }

    if (tag === 'img') {
        const src = String($el.attr('src') || '').trim();
        const alt = String($el.attr('alt') || '').trim();
        if (src) {
            return createBlock(BLOCK_TYPE.IMAGE, {
                tag,
                content: alt,
                metadata: { src, alt },
                depth,
                element: el
            });
        }
    }

    if (CONTAINER_TAGS.has(tag)) {
        const children = [];
        $el.children().toArray().forEach((child) => {
            const b = buildBlockFromElement(child, $$, depth + 1);
            if (b) children.push(b);
        });
        if (children.length === 0) {
            const text = getInlineText($el);
            if (!text) return null;
            return createBlock(BLOCK_TYPE.PARAGRAPH, {
                tag,
                content: text,
                links: collectLinks($el, $$),
                depth,
                element: el
            });
        }
        return createBlock(BLOCK_TYPE.SECTION, {
            tag,
            children,
            links: collectLinks($el, $$, true),
            depth,
            element: el
        });
    }

    const text = getInlineText($el);
    if (!text) return null;
    return createBlock(BLOCK_TYPE.PARAGRAPH, {
        tag,
        content: text,
        links: collectLinks($el, $$),
        depth,
        element: el
    });
}

/**
 * Build a block tree from a cheerio DOM.
 * @param {import('cheerio').CheerioAPI} $
 * @returns {{ blocks: import('./blockTypes.js').Block[] }}
 */
export function buildBlocks($) {
    resetBlockIdSequence();
    const body = $('body');
    const root = body.length ? body.first() : $.root();
    const blocks = [];

    root.children().toArray().forEach((child) => {
        const block = buildBlockFromElement(child, $, 0);
        if (block) blocks.push(block);
    });

    return blocks;
}
