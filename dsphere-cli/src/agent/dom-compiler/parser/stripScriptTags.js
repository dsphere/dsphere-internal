/**
 * Remove HTML <script>...</script> elements from serialized markup (safety net).
 * Ends at the first `</script>` (case-insensitive), matching HTML/tokenizer behavior.
 *
 * Limitation: a literal `</script>` inside a JS string truncates like in browsers.
 *
 * @param {string} htmlStr
 * @returns {{ html: string, stripped: number }}
 */
export function stripHtmlScriptTagStrings(htmlStr) {
    const s = String(htmlStr ?? '');
    if (!s) return { html: '', stripped: 0 };
    const re = new RegExp('<script\\b[^>]*>[\\s\\S]*?<\\/script\\s*>', 'gi');
    let stripped = 0;
    const html = s.replace(re, () => {
        stripped += 1;
        return '';
    });
    return { html, stripped };
}
