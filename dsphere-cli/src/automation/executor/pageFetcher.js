/**
 * Browser-extension-only page capture (CLI uses bridge tab for HTML).
 * Coarse HTML quality classification remains available for quality gates.
 */

const stripTagsForTextEstimate = (html) => String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * @param {string} html
 * @returns {'sufficient'|'sparse'|'empty'|'client_rendered_hint'}
 */
export const classifyHtmlForPageExtraction = (html) => {
    const s = String(html || '');
    if (s.length < 200) return 'empty';
    const low = s.slice(0, 8000).toLowerCase();
    if (
        low.includes('please enable javascript')
        || low.includes('enable javascript')
        || (low.includes('<noscript') && stripTagsForTextEstimate(s).length < 120)
    ) {
        return 'client_rendered_hint';
    }
    const textLen = stripTagsForTextEstimate(s).length;
    if (textLen < 180) return 'sparse';
    return 'sufficient';
};

/**
 * Fetch page HTML via browser extension only (`browserFallbackCapture`).
 *
 * @param {{
 *   url: string,
 *   crawlSpecDetail?: Record<string, unknown>,
 *   browserFallbackCapture?: (url: string) => Promise<{ html?: string, finalUrl?: string } | null>
 * }} opts
 * @returns {Promise<{ ok: boolean, html?: string, finalUrl?: string, fetchStrategy?: string, classification?: string, error?: string }>}
 */
export const fetchPage = async ({
    url,
    browserFallbackCapture = null
} = {}) => {
    const sourceUrl = String(url || '').trim();
    if (!sourceUrl) return { ok: false, error: 'missing_url' };
    if (typeof browserFallbackCapture !== 'function') {
        return {
            ok: false,
            sourceUrl,
            error: 'no_browser_capture_available',
            fetchStrategy: 'none'
        };
    }
    try {
        const fb = await browserFallbackCapture(sourceUrl);
        const html = String(fb?.html || '').trim();
        if (!html) {
            return {
                ok: false,
                sourceUrl,
                error: 'empty_capture',
                fetchStrategy: 'browser'
            };
        }
        return {
            ok: true,
            html,
            finalUrl: String(fb?.finalUrl || sourceUrl),
            sourceUrl,
            classification: classifyHtmlForPageExtraction(html),
            fetchStrategy: 'browser'
        };
    } catch (err) {
        return {
            ok: false,
            sourceUrl,
            error: String(err?.message || err || 'capture_failed').slice(0, 400),
            fetchStrategy: 'browser'
        };
    }
};
