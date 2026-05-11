/**
 * Deterministic suggestions for `planUnknownCliCommand` / web CLI assistant when the model
 * omits JSON or returns an empty suggestedCommands array. Mirrors `naturalLanguageCommand.js` intent.
 */

/** First http(s) or www.… URL in free text (trim trailing punctuation). */
export function extractPrimaryPageUrl(text) {
    const s = String(text || '');
    const httpMatch = s.match(/https?:\/\/[^\s"'<>)]+/i);
    if (httpMatch) {
        return httpMatch[0].replace(/[,;.)+\]}>'"`]+$/g, '').trim();
    }
    const wwwMatch = s.match(/\bwww\.[^\s"'<>)]+/i);
    if (wwwMatch) {
        return `https://${wwwMatch[0]}`.replace(/[,;.)+\]}>'"`]+$/g, '').trim();
    }
    return '';
}

/**
 * When text mentions CSV export/scrape and contains a page URL, suggest `dsphere web-extract`.
 * Output path uses `exports/...` so CLI resolves it under configured runner workspace.
 *
 * @param {string} commandText
 * @param {{ now?: number }} [opts]
 * @returns {string[]}
 */
export function suggestWebExtractCommands(commandText, opts = {}) {
    const text = String(commandText || '').trim();
    if (!text) return [];
    if (!/\bcsv\b/i.test(text)) return [];
    const pullIntent = /\b(export|download|save|write|dump|extract|pull|scrape|collect|gather|parse)\b/i.test(text);
    if (!pullIntent) return [];
    const tabUrl = extractPrimaryPageUrl(text);
    if (!tabUrl) return [];
    const ts = typeof opts.now === 'number' ? opts.now : Date.now();
    const fileName = `web-extract-${ts}.csv`;
    const outputRel = `exports/${fileName}`;
    return [`dsphere web-extract --tab-url "${tabUrl}" --output "${outputRel}"`];
}
