/**
 * Phase 2 — Noise Removal.
 * Remove irrelevant DOM nodes before structural analysis.
 */

import { pruneEmptyPlannerTagsCheerio } from './pruneEmptyTags.js';
import {
    PLANNER_DOM_LARGE_DATA_IMAGE_MIN_UTF8_BYTES_DEFAULT,
    isOversizedDataImageSrc,
    srcsetHasOversizedDataImage
} from './largeDataImage.js';
import { textDensity } from './domUtils.js';

const NOISE_KEYWORDS = [
    'nav', 'footer', 'header', 'sidebar', 'ads', 'banner',
    'popup', 'modal', 'cookie', 'newsletter', 'social-share',
    'onetrust', 'cookie-consent', 'cookieconsent', 'cookie-banner',
    'gdpr', 'consent-manager',
    'copyright', 'privacy-policy', 'useful-links', 'footer-links'
];

const FOOTER_BOILERPLATE_RE = /^\s*(©|copyright|\(c\)|all\s+rights?\s+reserved|privacy\s+policy|privacy\s+notice|cookie\s+settings?|cookie\s+preferences?|manage\s+cookies?|terms\s+(of\s+)?(service|use|conditions)|useful\s+links?|quick\s+links?|helpful\s+links?|legal\s+notice|disclaimer|imprint|sitemap)\s*$/i;

const FOOTER_BOILERPLATE_CONTAINS_RE = /©\s*\d{4}|copyright\s*©|all\s+rights?\s+reserved/i;

const NOISE_KEYWORD_RE = new RegExp(NOISE_KEYWORDS.join('|'), 'i');

const KEEP_ATTRS = new Set([
    'href', 'src', 'alt', 'title', 'colspan', 'rowspan',
    'scope', 'role', 'type', 'name', 'value', 'for', 'headers',
    'srcset', 'class', 'id'
]);

const NAV_KEEP_ATTRS = new Set([
    ...KEEP_ATTRS,
    'placeholder', 'aria-label', 'action', 'method',
    'disabled', 'checked', 'selected', 'tabindex'
]);

function isHiddenByStyle(el) {
    const style = String(el.attribs?.style || '');
    return /display\s*:\s*none/i.test(style) || /visibility\s*:\s*hidden/i.test(style);
}

export function removeNoise($, profile = 'balanced') {
    const isNavigate = profile === 'navigate';
    const removedApprox = {
        script: $('script').length,
        style: $('style').length,
        footers: $('footer').length,
        noiseLayout: 0,
        lowDensity: 0,
        largeDataImages: 0,
        emptyTags: 0
    };

    $('script, style, noscript, template, iframe, object, embed').remove();
    $('svg, path').remove();
    $('link[rel="stylesheet"], link[rel="preload"]').remove();
    $('meta, base').remove();

    if (!isNavigate) {
        $('footer').remove();
    }

    if (!isNavigate) {
        $('select').each((_, el) => {
            const $el = $(el);
            const selectValue = String($el.attr('value') || '').trim();
            const selectedOpt = $el.find('option[selected]');
            let displayText = '';
            if (selectedOpt.length) {
                displayText = selectedOpt.first().text().trim();
            } else if (selectValue) {
                const match = $el.find(`option[value="${selectValue}"]`);
                displayText = match.length ? match.first().text().trim() : selectValue;
            }
            if (!displayText) {
                displayText = $el.find('option').first().text().trim();
            }
            if (displayText) {
                $el.replaceWith(`<span>${displayText}</span>`);
            } else {
                $el.remove();
            }
        });

        const automationNoise = $('header, button, input[type="text"], input[type="checkbox"]');
        removedApprox.noiseLayout += automationNoise.length;
        automationNoise.remove();

        $('nav').remove();
    }

    if (isNavigate) {
        const CONTENT_TEXT_THRESHOLD = 200;
        $('p, article').each((_, el) => {
            const $el = $(el);
            const text = $el.text().trim();
            if (text.length > CONTENT_TEXT_THRESHOLD) {
                removedApprox.noiseLayout += 1;
                $el.remove();
            }
        });
        $('table').each((_, el) => {
            const $el = $(el);
            if ($el.find('tr').length > 3) {
                removedApprox.noiseLayout += 1;
                $el.remove();
            }
        });
    }

    $('.skip-link, a[href="#main"]').remove();
    $('.sr-only, .sr-only-focusable').remove();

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

    if (!isNavigate) {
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
    }

    if (profile !== 'minimal' && !isNavigate) {
        $('[hidden]').remove();
        $('[aria-hidden="true"]').remove();
        $('[style*="display:none"], [style*="display: none"], [style*="visibility:hidden"], [style*="visibility: hidden"]').remove();

        $('*').each((_, el) => {
            if (el.type !== 'tag') return;
            if (isHiddenByStyle(el)) {
                removedApprox.noiseLayout += 1;
                $(el).remove();
            }
        });
    }

    if (profile === 'aggressive') {
        const noise = $('nav, aside, [role="button"], [class*="modal"], [class*="Modal"]');
        removedApprox.noiseLayout += noise.length;
        noise.remove();

        $('*').each((_, el) => {
            if (el.type !== 'tag') return;
            const cls = String(el.attribs?.class || '');
            const id = String(el.attribs?.id || '');
            if (NOISE_KEYWORD_RE.test(cls) || NOISE_KEYWORD_RE.test(id)) {
                const density = textDensity($(el));
                if (density < 5) {
                    removedApprox.lowDensity += 1;
                    $(el).remove();
                }
            }
        });
    }

    const largeDataMin = PLANNER_DOM_LARGE_DATA_IMAGE_MIN_UTF8_BYTES_DEFAULT;
    $('img').each((_, el) => {
        const $el = $(el);
        const src = String($el.attr('src') ?? '');
        const srcset = String($el.attr('srcset') ?? '');
        if (isOversizedDataImageSrc(src, largeDataMin) || srcsetHasOversizedDataImage(srcset, largeDataMin)) {
            removedApprox.largeDataImages += 1;
            $el.remove();
        }
    });

    const keepAttrs = isNavigate ? NAV_KEEP_ATTRS : KEEP_ATTRS;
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
            if (!keepAttrs.has(ln) && !ln.startsWith('aria-') && !(isNavigate && ln.startsWith('data-'))) {
                $el.removeAttr(name);
            }
        }
    });

    removedApprox.emptyTags = pruneEmptyPlannerTagsCheerio($);

    return { $, removedApprox };
}
