/**
 * Heuristic: does the captured page likely already contain an extractable listing/tabular dataset?
 * Shared by the browser extension (per plan step) so `domDatasetReady` does not require CLI flags.
 *
 * @param {object} [input]
 * @param {string} [input.goal]
 * @param {string} [input.domHtml]
 * @param {string} [input.domLlmStructuredText]
 * @param {string[]|null} [input.domHtmlSegments]
 * @param {string} [input.automationMode]
 * @param {boolean} [input.plannerMinimalContext]
 * @param {'full'|'reuse_server'} [input.plannerDomSupply]
 * @param {number} [input.tableCount]
 * @param {string[]|null} [input.headerSample]
 * @param {string} [input.bodyTextSample]
 * @returns {{ domDatasetLikelyReady: boolean, score: number, modeBoost: number, effectiveScore: number, threshold: number, reasons: string[], wantsExtract: boolean, bracketBlocks: number, plannerDomSupply: string }}
 */
export function computeDomDatasetReadiness({
    goal = '',
    domHtml = '',
    domLlmStructuredText = '',
    domHtmlSegments = null,
    automationMode = 'auto',
    plannerMinimalContext = false,
    plannerDomSupply = 'full',
    tableCount = 0,
    headerSample = null,
    bodyTextSample = ''
} = {}) {
    const reasons = [];
    if (plannerMinimalContext) {
        return {
            domDatasetLikelyReady: false,
            score: 0,
            modeBoost: 0,
            effectiveScore: 0,
            threshold: 2,
            reasons: ['planner_minimal_context'],
            wantsExtract: false,
            bracketBlocks: 0,
            plannerDomSupply
        };
    }

    const g = String(goal || '');
    const wantsExtract =
        /\b(csv|tsv|export|extract|tabular|table|rows|listing|directory|exhibitor|vendor)\b/i.test(g)
        || (/\b(find|list|collect|gather|get)\b/i.test(g) && /\b(csv|tsv|export)\b/i.test(g));

    if (!wantsExtract) {
        return {
            domDatasetLikelyReady: false,
            score: 0,
            modeBoost: 0,
            effectiveScore: 0,
            threshold: 2,
            reasons: ['goal_not_extract_focused'],
            wantsExtract: false,
            bracketBlocks: 0,
            plannerDomSupply
        };
    }

    const html = String(domHtml || '');
    const text = String(domLlmStructuredText || '').trim();
    const bodySam = String(bodyTextSample || '').trim();

    if (plannerDomSupply === 'reuse_server' && !html && !text) {
        return {
            domDatasetLikelyReady: false,
            score: 0,
            modeBoost: 0,
            effectiveScore: 0,
            threshold: 2,
            reasons: ['reuse_server_skipped_local_dom'],
            wantsExtract: true,
            bracketBlocks: 0,
            plannerDomSupply
        };
    }

    let score = 0;

    if (text.length >= 320) {
        score += 1;
        reasons.push('structured_text_substantial');
    }
    const bracketBlocks = text
        ? text.split(/\n(?=\[)/).filter((s) => s.trim().length >= 12).length
        : 0;
    if (bracketBlocks >= 2) {
        score += 2;
        reasons.push('multi_bracket_blocks');
    }
    if (text.includes('\n---\n')) {
        score += 1;
        reasons.push('section_dividers');
    }

    if (Array.isArray(domHtmlSegments) && domHtmlSegments.length >= 2) {
        score += 2;
        reasons.push('multi_dom_segments');
    }

    const liCount = (html.match(/<li\b/gi) || []).length;
    if (liCount >= 8) {
        score += 1;
        reasons.push('many_li');
    }
    const trCount = (html.match(/<tr\b/gi) || []).length;
    if (trCount >= 5) {
        score += 1;
        reasons.push('many_tr');
    }

    if (
        /ais-Hits|ais-InfiniteHits|exhibitor|hit-item|search-result|refinementList|directory-card|ais-Highlight|hits-list/i.test(
            html
        )
    ) {
        score += 2;
        reasons.push('listing_ui_marker');
    }

    const tc = Number(tableCount) || 0;
    const headers = Array.isArray(headerSample) ? headerSample.length : 0;
    if (tc >= 1 && headers >= 2) {
        score += 2;
        reasons.push('table_with_headers');
    }

    if (bodySam.length >= 900) {
        score += 1;
        reasons.push('body_text_substantial');
    }

    const modeBoost = automationMode === 'dom_ready_extraction' ? 1 : 0;
    const effectiveScore = score + modeBoost;
    const threshold = 2;
    const domDatasetLikelyReady = effectiveScore >= threshold;

    return {
        domDatasetLikelyReady,
        score,
        modeBoost,
        effectiveScore,
        threshold,
        reasons,
        wantsExtract: true,
        bracketBlocks,
        plannerDomSupply
    };
}
