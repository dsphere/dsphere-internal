import { stripHtmlStyleTagStrings } from './stripStyleTags.js';
import { stripHtmlScriptTagStrings } from './stripScriptTags.js';
import { stripHtmlCommentStrings } from './stripHtmlComments.js';
import { pruneEmptyPlannerTagsCheerio } from './pruneEmptyTags.js';
import {
    segmentHtmlToLlmMarkdownTextCheerio,
    segmentHtmlToLlmStructuredTextCheerio
} from './llmTextConverter.js';
import {
    PLANNER_DOM_LARGE_DATA_IMAGE_MIN_UTF8_BYTES_DEFAULT,
    isOversizedDataImageSrc,
    srcsetHasOversizedDataImage
} from './largeDataImage.js';

/**
 * @param {import('cheerio').CheerioAPI} $
 * @returns {string[]}
 */
const buildPlannerDomHeadingSegmentsCheerio = ($) => {
    const body = $('body');
    const root = body.length ? body.first() : $.root();
    const children = root.children().toArray();
    if (children.length === 0) {
        const h = root.html();
        return h && String(h).trim() ? [String(h).trim()] : [];
    }
    const segments = [];
    let chunk = [];
    const flush = () => {
        if (chunk.length === 0) return;
        const html = chunk.map((n) => $.html(n)).join('');
        if (html.trim()) segments.push(html.trim());
        chunk = [];
    };
    for (const node of children) {
        const name = node.type === 'tag' ? String(node.name || '').toLowerCase() : '';
        if (['h1', 'h2', 'h3', 'h4'].includes(name)) flush();
        chunk.push(node);
    }
    flush();
    if (segments.length > 0) return segments;
    const fallback = String(root.html() || '').trim();
    return fallback ? [fallback] : [];
};

/**
 * Planner DOM cleaner (Cheerio). Node/tests only. Mirror logic in
 * `agent/browser-extension/src/plannerDomCleanPage.js`.
 *
 * @param {string} html
 * @param {{ profile?: 'minimal'|'balanced'|'aggressive', largeDataImageMinUtf8Bytes?: number }} [options]
 * @returns {Promise<{ html: string, domHtmlSegments?: string[], domLlmStructuredText?: string, domLlmMarkdownText?: string, stats: { originalByteLength: number, cleanedByteLength: number, profile: string, removedApprox?: Record<string, number>, styleTagsStrippedFromSerializedHtml?: number, scriptTagsStrippedFromSerializedHtml?: number, htmlCommentsStrippedFromSerializedHtml?: number, emptyPlannerTagsRemoved?: number, largeDataImageImgsRemoved?: number } }>}
 */
export async function cleanPlannerDomHtmlCheerio(html, options = {}) {
    const profile = ['minimal', 'balanced', 'aggressive'].includes(String(options.profile))
        ? String(options.profile)
        : 'balanced';
    const largeMinRaw = options.largeDataImageMinUtf8Bytes;
    const largeDataMin =
        typeof largeMinRaw === 'number' && Number.isFinite(largeMinRaw) && largeMinRaw > 0
            ? largeMinRaw
            : PLANNER_DOM_LARGE_DATA_IMAGE_MIN_UTF8_BYTES_DEFAULT;
    const enc = new TextEncoder();
    const originalByteLength = enc.encode(String(html || '')).length;

    const cheerio = await import('cheerio');
    const $ = cheerio.load(String(html || ''), { decodeEntities: false });

    const removedApprox = {
        script: $('script').length,
        style: $('style').length,
        footers: $('footer').length,
        noiseLayout: 0
    };

    $('script, style, noscript, template, iframe, object, embed').remove();
    $('svg, path').remove();
    $('link[rel="stylesheet"], link[rel="preload"]').remove();
    $('meta, base').remove();
    $('footer').remove();
    const automationNoise = $('header, button, input[type="text"], input[type="checkbox"]');
    removedApprox.noiseLayout += automationNoise.length;
    automationNoise.remove();

    $('nav').remove();

    const cookieSelectors = [
        '[id*="onetrust"]', '[class*="onetrust"]',
        '[id*="cookie"]', '[class*="cookie-consent"]',
        '[class*="CookieConsent"]', '[class*="cookie-banner"]',
        '[id*="consent"]', '[class*="consent-manager"]',
        '[id*="gdpr"]', '[class*="gdpr"]'
    ].join(', ');
    const cookieEls = $(cookieSelectors);
    removedApprox.noiseLayout += cookieEls.length;
    cookieEls.remove();

    const footerBoilerplateSelectors = [
        '[class*="copyright"]', '[id*="copyright"]',
        '[class*="privacy-policy"]', '[id*="privacy-policy"]',
        '[class*="privacy_policy"]', '[id*="privacy_policy"]',
        '[class*="footer-links"]', '[id*="footer-links"]',
        '[class*="footer_links"]', '[id*="footer_links"]',
        '[class*="useful-links"]', '[id*="useful-links"]',
        '[class*="useful_links"]', '[id*="useful_links"]',
        '[class*="quick-links"]', '[id*="quick-links"]',
        '[class*="legal-notice"]', '[id*="legal-notice"]',
        '[class*="cookie-settings"]', '[id*="cookie-settings"]',
        '[class*="cookie-preferences"]', '[id*="cookie-preferences"]'
    ].join(', ');
    const footerBoilerplateByAttr = $(footerBoilerplateSelectors);
    removedApprox.noiseLayout += footerBoilerplateByAttr.length;
    footerBoilerplateByAttr.remove();

    const FOOTER_BOILERPLATE_RE = /^\s*(©|copyright|\(c\)|all\s+rights?\s+reserved|privacy\s+policy|privacy\s+notice|cookie\s+settings?|cookie\s+preferences?|manage\s+cookies?|terms\s+(of\s+)?(service|use|conditions)|useful\s+links?|quick\s+links?|helpful\s+links?|legal\s+notice|disclaimer|imprint|sitemap)\s*$/i;
    const FOOTER_BOILERPLATE_CONTAINS_RE = /©\s*\d{4}|copyright\s*©|all\s+rights?\s+reserved/i;
    $('*').each((_, el) => {
        if (el.type !== 'tag') return;
        const $el = $(el);
        const text = $el.text().trim();
        if (!text || text.length > 200) return;
        if (FOOTER_BOILERPLATE_RE.test(text) || FOOTER_BOILERPLATE_CONTAINS_RE.test(text)) {
            removedApprox.noiseLayout += 1;
            $el.remove();
        }
    });

    if (profile !== 'minimal') {
        $('[hidden]').remove();
        $('[aria-hidden="true"]').remove();
        $('[style*="display:none"], [style*="display: none"], [style*="visibility:hidden"], [style*="visibility: hidden"]').remove();
    }

    if (profile === 'aggressive') {
        const noise = $('nav, aside, [role="button"], [class*="modal"], [class*="Modal"]');
        removedApprox.noiseLayout += noise.length;
        noise.remove();
    }

    let largeDataImageImgsRemoved = 0;
    $('img').each((_, el) => {
        const $el = $(el);
        const src = String($el.attr('src') ?? '');
        const srcset = String($el.attr('srcset') ?? '');
        if (isOversizedDataImageSrc(src, largeDataMin) || srcsetHasOversizedDataImage(srcset, largeDataMin)) {
            largeDataImageImgsRemoved += 1;
            $el.remove();
        }
    });

    const keepAttrs = new Set(['href', 'src', 'alt', 'title', 'colspan', 'rowspan', 'scope', 'role', 'type', 'name', 'value', 'for', 'headers']);

    $('*').each((_, el) => {
        if (el.type !== 'tag' || !el.attribs) return;
        for (const name of Object.keys(el.attribs)) {
            const ln = name.toLowerCase();
            const val = String(el.attribs[name] ?? '');
            const $el = $(el);
            if (ln.startsWith('on')) {
                $el.removeAttr(name);
                continue;
            }
            if ((ln === 'href' || ln === 'src') && /^\s*javascript:/i.test(val)) {
                $el.attr(name, '');
                continue;
            }
            if (profile === 'minimal') {
                if (ln.startsWith('data-')) $el.removeAttr(name);
                continue;
            }
            if (!keepAttrs.has(ln) || ln.startsWith('data-')) {
                $el.removeAttr(name);
            }
        }
    });

    const emptyPlannerTagsRemoved = pruneEmptyPlannerTagsCheerio($);

    let domHtmlSegments = null;
    let domLlmStructuredText = '';
    let domLlmMarkdownText = '';
    try {
        const segs = buildPlannerDomHeadingSegmentsCheerio($);
        if (segs.length > 1) {
            domHtmlSegments = segs;
            domLlmStructuredText = segs
                .map((s) => segmentHtmlToLlmStructuredTextCheerio(cheerio, s))
                .filter(Boolean)
                .join('\n---\n');
            domLlmMarkdownText = segs
                .map((s) => segmentHtmlToLlmMarkdownTextCheerio(cheerio, s))
                .filter(Boolean)
                .join('\n\n---\n\n');
        } else if (segs.length === 1) {
            domLlmStructuredText = segmentHtmlToLlmStructuredTextCheerio(cheerio, segs[0]);
            domLlmMarkdownText = segmentHtmlToLlmMarkdownTextCheerio(cheerio, segs[0]);
        }
    } catch {
        domHtmlSegments = null;
        domLlmStructuredText = '';
        domLlmMarkdownText = '';
    }

    let out = $.root().html();
    if (out == null) out = '';
    const styleStrPass = stripHtmlStyleTagStrings(out);
    out = styleStrPass.html;
    const scriptStrPass = stripHtmlScriptTagStrings(out);
    out = scriptStrPass.html;
    const commentStrPass = stripHtmlCommentStrings(out);
    out = commentStrPass.html;
    out = String(out).replace(/\s+/g, ' ').trim();

    const cleanedByteLength = enc.encode(out).length;
    const result = {
        html: out,
        stats: {
            originalByteLength,
            cleanedByteLength,
            profile,
            removedApprox,
            styleTagsStrippedFromSerializedHtml: styleStrPass.stripped,
            scriptTagsStrippedFromSerializedHtml: scriptStrPass.stripped,
            htmlCommentsStrippedFromSerializedHtml: commentStrPass.stripped,
            emptyPlannerTagsRemoved,
            largeDataImageImgsRemoved
        }
    };
    if (domHtmlSegments && domHtmlSegments.length > 1) {
        result.domHtmlSegments = domHtmlSegments;
    }
    if (domLlmStructuredText) {
        result.domLlmStructuredText = domLlmStructuredText;
    }
    if (domLlmMarkdownText) {
        result.domLlmMarkdownText = domLlmMarkdownText;
    }
    return result;
}
