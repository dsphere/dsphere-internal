/**
 * Phase 1 — DOM Normalization.
 * Parse raw HTML into a consistent, traversable cheerio DOM.
 */

export async function normalizeHtml(html) {
    const raw = String(html || '');
    const cheerio = await import('cheerio');
    const $ = cheerio.load(raw, { decodeEntities: false });

    if (!$('body').length) {
        const content = $.root().html() || '';
        $.root().empty();
        $.root().append(`<html><body>${content}</body></html>`);
    }

    $('*').each((_, el) => {
        if (el.type === 'tag' && el.attribs) {
            const dupes = new Set();
            for (const name of Object.keys(el.attribs)) {
                const lower = name.toLowerCase();
                if (dupes.has(lower)) {
                    $(el).removeAttr(name);
                } else {
                    dupes.add(lower);
                }
            }
        }
    });

    const enc = new TextEncoder();
    return {
        $,
        cheerio,
        stats: {
            originalByteLength: enc.encode(raw).length
        }
    };
}
