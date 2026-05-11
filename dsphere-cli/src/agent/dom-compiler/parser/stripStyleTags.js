/**
 * Remove HTML <style>...</style> elements from serialized markup (safety net).
 * Matches HTML parsing: the first closing </style> ends the element (case-insensitive).
 * Does not alter non-CSS HTML; leaves attributes and text nodes intact.
 *
 * Limitation: if a stylesheet contains a literal `</style>` inside a string (rare),
 * truncation matches browser behavior.
 *
 * @param {string} htmlStr
 * @returns {{ html: string, stripped: number }}
 */
export function stripHtmlStyleTagStrings(htmlStr) {
    const s = String(htmlStr ?? '');
    if (!s) return { html: '', stripped: 0 };
    const re = new RegExp('<style\\b[^>]*>[\\s\\S]*?<\\/style\\s*>', 'gi');
    let stripped = 0;
    const html = s.replace(re, () => {
        stripped += 1;
        return '';
    });
    return { html, stripped };
}
