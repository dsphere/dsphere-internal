/**
 * DOM payload sizing for the planner: UTF-8-safe string truncation and segment-wise capping so
 * `pageContext` stays under `plannerDomMaxBytes` without splitting multibyte code points.
 *
 * `truncateUtf8Bytes` — truncate a JS string so its UTF-8 byte length is at most `maxBytes`.
 */
export const truncateUtf8Bytes = (str, maxBytes) => {
    const s = String(str || '');
    const cap = Math.max(0, Math.floor(Number(maxBytes) || 0));
    if (!cap) return '';
    const enc = new TextEncoder();
    const full = enc.encode(s);
    if (full.length <= cap) return s;
    let low = 0;
    let high = s.length;
    while (low < high) {
        const mid = Math.floor((low + high + 1) / 2);
        const slice = s.slice(0, mid);
        if (enc.encode(slice).length <= cap) low = mid;
        else high = mid - 1;
    }
    return s.slice(0, low);
};

/**
 * UTF-8 byte budget across ordered DOM segments (forward fill only).
 * @param {string[]} segments
 * @param {number} maxBytes
 * @returns {{ segments: string[], joined: string, truncated: boolean }}
 */
export const capPlannerDomHtmlSegments = (segments, maxBytes) => {
    const enc = new TextEncoder();
    const arr = Array.isArray(segments) ? segments.map((x) => String(x || '')) : [];
    const cap = Math.max(0, Math.floor(Number(maxBytes) || 0));
    if (!cap || arr.length === 0) {
        const joined = arr.join('\n\n');
        return { segments: arr, joined, truncated: false };
    }
    const sep = '\n\n';
    const out = [];
    let used = 0;
    let truncated = false;
    for (let i = 0; i < arr.length; i += 1) {
        const chunk = arr[i];
        const needSep = out.length > 0;
        const sepB = needSep ? enc.encode(sep).length : 0;
        const chunkB = enc.encode(chunk).length;
        if (used + sepB + chunkB <= cap) {
            used += sepB + chunkB;
            out.push(chunk);
            continue;
        }
        const room = cap - used - sepB;
        if (room > 64) {
            if (needSep) used += enc.encode(sep).length;
            out.push(truncateUtf8Bytes(chunk, Math.max(0, room)));
            truncated = true;
        } else {
            truncated = true;
        }
        break;
    }
    return { segments: out, joined: out.join(sep), truncated };
};
