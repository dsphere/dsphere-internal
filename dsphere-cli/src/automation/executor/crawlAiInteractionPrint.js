/**
 * Styled CLI output for crawl AI WebSocket interactions (human-readable, not JSON mode).
 */
import {
    printSection,
    renderConversationBlock,
    c,
    GRAY,
    BR_CYAN,
    BR_GREEN,
    BR_YELLOW,
    BR_RED,
    WHITE,
    DIM
} from '../../commands/commandHandlers.js';

const previewText = (value, maxLen = Number.POSITIVE_INFINITY) => {
    const s = String(value ?? '');
    if (!Number.isFinite(maxLen) || maxLen <= 0 || s.length <= maxLen) return s;
    return `${s.slice(0, maxLen)}\n\n… truncated (${s.length} chars total)`;
};

const prettyJson = (obj) => {
    try {
        return JSON.stringify(obj, null, 2);
    } catch {
        return String(obj);
    }
};

/**
 * @param {{
 *   kind?: string,
 *   phase: 'request'|'response'|'error',
 *   route?: string,
 *   payload?: object,
 *   response?: object,
 *   error?: string
 * }} evt
 */
export const printStyledCrawlAiStrategyInteraction = (evt) => {
    const route = String(evt?.route || 'runner.cli.crawl.strategy');
    const phase = String(evt?.phase || '');

    if (phase === 'request') {
        printSection('AI Crawl Strategy');
        const body = evt.payload && typeof evt.payload === 'object' ? { ...evt.payload } : {};
        if (typeof body.listingMarkdown === 'string' && body.listingMarkdown.length > 0) {
            body.listingMarkdown = previewText(body.listingMarkdown);
        }
        renderConversationBlock({
            speaker: 'Request',
            model: route,
            labelColor: BR_CYAN,
            modelColor: GRAY,
            borderColor: GRAY,
            bodyColor: WHITE,
            text: prettyJson(body)
        });
        return;
    }
    if (phase === 'response') {
        renderConversationBlock({
            speaker: 'Response',
            model: route,
            labelColor: BR_GREEN,
            modelColor: GRAY,
            borderColor: BR_GREEN,
            bodyColor: WHITE,
            text: prettyJson(evt.response ?? {})
        });
        return;
    }
    if (phase === 'error') {
        renderConversationBlock({
            speaker: 'Error',
            model: route,
            labelColor: BR_RED,
            modelColor: GRAY,
            borderColor: BR_RED,
            bodyColor: BR_YELLOW,
            text: String(evt.error || 'unknown_error')
        });
        return;
    }
    renderConversationBlock({
        speaker: 'Interaction',
        model: route,
        labelColor: BR_YELLOW,
        modelColor: GRAY,
        borderColor: BR_YELLOW,
        bodyColor: WHITE,
        text: prettyJson(evt)
    });
};
