/**
 * Remove empty wrapper elements from planner DOM trees (Cheerio or mirror in extension).
 *
 * Conservative allowlist: only generic flow/phrasing wrappers. Never touches table model,
 * form controls, document shell, or void elements. Whitespace-only text counts as empty.
 * `<a href="...">` with no text is kept (URL may matter for extraction).
 */

const VOID_HTML_TAGS = new Set([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr'
]);

/** Non-void elements that always count as content (even if empty). */
const ALWAYS_CONTENT_TAGS = new Set([
    'textarea',
    'select',
    'button',
    'iframe',
    'object',
    'embed',
    'video',
    'audio',
    'canvas',
    'svg',
    'math',
    'applet'
]);

const PRUNABLE_EMPTY_TAG_NAMES = new Set([
    'div',
    'span',
    'section',
    'article',
    'main',
    'aside',
    'nav',
    'header',
    'footer',
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'ul',
    'ol',
    'li',
    'dl',
    'dt',
    'dd',
    'blockquote',
    'figure',
    'figcaption',
    'address',
    'strong',
    'em',
    'b',
    'i',
    'u',
    's',
    'small',
    'sub',
    'sup',
    'mark',
    'abbr',
    'cite',
    'q',
    'kbd',
    'code',
    'samp',
    'var',
    'dfn',
    'data',
    'time',
    'bdi',
    'bdo',
    'ins',
    'del',
    'a',
    'label'
]);

const hasNonWhitespaceText = (s) => String(s ?? '').replace(/\s/g, '') !== '';

/** @param {{ type?: string, name?: string, attribs?: Record<string, string>, children?: unknown[], data?: string }} node */
function cheerioNodeIsSubstantive(node) {
    if (!node || node.type !== 'tag' || !node.name) return false;
    const tag = String(node.name).toLowerCase();
    if (VOID_HTML_TAGS.has(tag)) return true;
    if (ALWAYS_CONTENT_TAGS.has(tag)) return true;
    if (tag === 'a') {
        const att = node.attribs || {};
        if (att.href != null && String(att.href).trim() !== '') return true;
        if (att.id != null && String(att.id).trim() !== '') return true;
        if (att.name != null && String(att.name).trim() !== '') return true;
    }
    if (tag === 'label') {
        const forAttr = node.attribs?.for;
        if (forAttr != null && String(forAttr).trim() !== '') return true;
    }
    const children = Array.isArray(node.children) ? node.children : [];
    for (const ch of children) {
        if (!ch) continue;
        if (ch.type === 'text') {
            if (hasNonWhitespaceText(ch.data)) return true;
        } else if (ch.type === 'tag' && cheerioNodeIsSubstantive(ch)) return true;
    }
    return false;
}

/**
 * @param {*} $ Cheerio loaded instance (`$` from `cheerio.load`)
 * @param {{ maxPasses?: number }} [options]
 * @returns {number}
 */
export function pruneEmptyPlannerTagsCheerio($, options = {}) {
    const maxPasses = typeof options.maxPasses === 'number' && options.maxPasses > 0 ? options.maxPasses : 48;
    let total = 0;
    for (let pass = 0; pass < maxPasses; pass += 1) {
        let removed = 0;
        $('*').each((_, el) => {
            if (!el || el.type !== 'tag' || !el.name) return;
            const tag = String(el.name).toLowerCase();
            if (!PRUNABLE_EMPTY_TAG_NAMES.has(tag)) return;
            if (cheerioNodeIsSubstantive(el)) return;
            $(el).remove();
            removed += 1;
        });
        total += removed;
        if (removed === 0) break;
    }
    return total;
}
