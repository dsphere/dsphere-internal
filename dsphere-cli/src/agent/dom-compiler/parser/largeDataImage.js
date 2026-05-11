/**
 * Detect `<img>` targets whose `src` / `srcset` carry very large `data:image/...` payloads
 * so they can be removed from planner DOM without stripping normal images.
 */

export const PLANNER_DOM_LARGE_DATA_IMAGE_MIN_UTF8_BYTES_DEFAULT = 8192;

/** @param {string} s */
export function utf8ByteLength(s) {
    return new TextEncoder().encode(String(s ?? '')).length;
}

/**
 * @param {string} src
 * @param {number} [minUtf8Bytes]
 */
export function isOversizedDataImageSrc(src, minUtf8Bytes = PLANNER_DOM_LARGE_DATA_IMAGE_MIN_UTF8_BYTES_DEFAULT) {
    const t = String(src || '').trim();
    if (!t || !/^\s*data:image\//i.test(t)) return false;
    return utf8ByteLength(t) >= minUtf8Bytes;
}

/**
 * `srcset` is comma-separated candidate URLs, but `data:image/...;base64,...` contains commas.
 * Scan for `data:image` and end each URL before the width/density descriptor (` 640w`, ` 2x`).
 *
 * @param {string} srcset
 * @param {number} [minUtf8Bytes]
 */
export function srcsetHasOversizedDataImage(srcset, minUtf8Bytes = PLANNER_DOM_LARGE_DATA_IMAGE_MIN_UTF8_BYTES_DEFAULT) {
    const raw = String(srcset || '').trim();
    if (!raw || !/data:image/i.test(raw)) return false;
    const lower = raw.toLowerCase();
    let pos = 0;
    while (pos < raw.length) {
        const idx = lower.indexOf('data:image', pos);
        if (idx < 0) break;
        const tail = raw.slice(idx);
        const m = /\s+(\d+)w\b|\s+(\d+(?:\.\d+)?)x\b/.exec(tail);
        const url = m ? tail.slice(0, m.index) : tail;
        if (isOversizedDataImageSrc(url, minUtf8Bytes)) return true;
        pos = m ? idx + m.index + m[0].length : idx + url.length;
    }
    return false;
}
