/**
 * Lightweight in-extension HTML pre-cleaner used before bridge payload budgeting.
 * The CLI domCleaner remains the primary conversion pipeline.
 */

const stripTagBlocks = (html, tagName) => {
    const re = new RegExp(`<${tagName}\\b[^>]*>[\\s\\S]*?<\\/${tagName}>`, 'gi');
    return String(html || '').replace(re, '');
};

const stripHtmlComments = (html) => String(html || '').replace(/<!--[\s\S]*?-->/g, '');

const stripInlineEventHandlers = (html) =>
    String(html || '').replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

const FOOTER_BOILERPLATE_BLOCK_RE = /<(?:div|section|p|span|li|a|small|aside)\b[^>]*>(?:\s|&nbsp;)*(?:©|copyright|\(c\)|all\s+rights?\s+reserved|privacy\s+policy|privacy\s+notice|cookie\s+settings?|cookie\s+preferences?|manage\s+cookies?|terms\s+(?:of\s+)?(?:service|use|conditions)|useful\s+links?|quick\s+links?|helpful\s+links?|legal\s+notice|disclaimer|imprint|sitemap)(?:\s|&nbsp;)*<\/(?:div|section|p|span|li|a|small|aside)>/gi;

const stripFooterBoilerplateBlocks = (html) =>
    String(html || '').replace(FOOTER_BOILERPLATE_BLOCK_RE, '');

const collapseWhitespace = (html) =>
    String(html || '')
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();

/**
 * Strip content-heavy elements but preserve interactive chrome.
 * Used to produce the navigation-optimized HTML artifact.
 */
const LONG_TEXT_CONTENT_RE = /<(p|article|section|div)\b[^>]*>([^<]{200,})<\/\1>/gi;
const LARGE_TABLE_RE = /<table\b[^>]*>[\s\S]*?(?:<tr\b[\s\S]*?){4,}[\s\S]*?<\/table>/gi;

const stripLongContentBlocks = (html) =>
    String(html || '').replace(LONG_TEXT_CONTENT_RE, '').replace(LARGE_TABLE_RE, '');

export const runPlannerDomCleanFromHtml = (htmlStr, profile = 'balanced') => {
    const startedAt = Date.now();
    const input = String(htmlStr || '');
    if (!input) {
        return {
            html: '',
            stats: {
                profile: String(profile || 'balanced'),
                inputChars: 0,
                outputChars: 0,
                changed: false,
                durationMs: 0
            }
        };
    }

    let out = input;
    out = stripHtmlComments(out);
    out = stripTagBlocks(out, 'script');
    out = stripTagBlocks(out, 'style');
    out = stripTagBlocks(out, 'noscript');
    out = stripTagBlocks(out, 'svg');
    out = stripTagBlocks(out, 'path');
    out = stripTagBlocks(out, 'header');
    out = stripTagBlocks(out, 'footer');
    out = stripTagBlocks(out, 'nav');
    out = stripFooterBoilerplateBlocks(out);
    out = stripInlineEventHandlers(out);
    out = collapseWhitespace(out);

    const stats = {
        profile: String(profile || 'balanced'),
        inputChars: input.length,
        outputChars: out.length,
        changed: out !== input,
        durationMs: Math.max(0, Date.now() - startedAt)
    };

    return { html: out, stats };
};

/**
 * Navigation-optimized pre-clean: strips content/data but preserves all
 * interactive elements (header, nav, footer, buttons, inputs, forms, links).
 */
export const runNavigateCleanFromHtml = (htmlStr) => {
    const startedAt = Date.now();
    const input = String(htmlStr || '');
    if (!input) {
        return {
            html: '',
            stats: { profile: 'navigate', inputChars: 0, outputChars: 0, changed: false, durationMs: 0 }
        };
    }

    let out = input;
    out = stripHtmlComments(out);
    out = stripTagBlocks(out, 'script');
    out = stripTagBlocks(out, 'style');
    out = stripTagBlocks(out, 'noscript');
    out = stripTagBlocks(out, 'svg');
    out = stripTagBlocks(out, 'path');
    out = stripLongContentBlocks(out);
    out = stripInlineEventHandlers(out);
    out = collapseWhitespace(out);

    const stats = {
        profile: 'navigate',
        inputChars: input.length,
        outputChars: out.length,
        changed: out !== input,
        durationMs: Math.max(0, Date.now() - startedAt)
    };

    return { html: out, stats };
};
