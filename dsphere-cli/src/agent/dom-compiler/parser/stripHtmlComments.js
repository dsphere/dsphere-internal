/**
 * Remove HTML <!--...--> comments from serialized markup (safety net).
 * Non-greedy match ends at the first `-->` (case-sensitive), matching common serializers.
 *
 * @param {string} htmlStr
 * @returns {{ html: string, stripped: number }}
 */
export function stripHtmlCommentStrings(htmlStr) {
    const s = String(htmlStr ?? '');
    if (!s) return { html: '', stripped: 0 };
    const re = /<!--[\s\S]*?-->/g;
    let stripped = 0;
    const html = s.replace(re, () => {
        stripped += 1;
        return '';
    });
    return { html, stripped };
}
