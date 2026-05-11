/**
 * Shared DOM/Cheerio utility helpers used across pipeline stages.
 */

export const getInlineText = ($el) =>
    String($el.text() || '').replace(/\s+/g, ' ').trim();

export const getDirectText = ($el) => {
    if (!$el || typeof $el.contents !== 'function') return '';
    const chunks = [];
    $el.contents().each((_, node) => {
        if (node && node.type === 'text') {
            const t = String(node.data || '').replace(/\s+/g, ' ').trim();
            if (t) chunks.push(t);
        }
    });
    return chunks.join(' ').trim();
};

export const getDepth = (el) => {
    let d = 0;
    let cur = el;
    while (cur && cur.parent) {
        d += 1;
        cur = cur.parent;
    }
    return d;
};

export const getParentPath = (el) => {
    const path = [];
    let cur = el;
    while (cur && cur.parent && path.length < 5) {
        if (cur.type === 'tag') path.unshift(String(cur.name || '').toLowerCase());
        cur = cur.parent;
    }
    return path;
};

export const textDensity = ($el) => {
    const text = getInlineText($el);
    const tagCount = $el.find('*').length || 1;
    return text.length / tagCount;
};

export const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

export const BLOCK_TAGS = new Set([
    'div', 'section', 'article', 'main', 'aside',
    'p', 'ul', 'ol', 'li', 'table', 'dl',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'blockquote', 'figure', 'figcaption', 'details', 'summary', 'nav', 'form'
]);

export const INLINE_TAGS = new Set([
    'span', 'strong', 'b', 'em', 'i', 'u', 'small',
    'label', 'a', 'abbr', 'code', 'mark', 'sub', 'sup', 'time'
]);

export const tagName = (el) =>
    el && el.type === 'tag' ? String(el.name || '').toLowerCase() : '';
