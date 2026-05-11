export const parseJsonArray = (value) => {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    try {
        const parsed = typeof value === 'string' ? JSON.parse(value) : value;
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

export const parseJsonSafe = (value) => {
    if (!value) return null;
    if (typeof value === 'object') return value;
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
};

/** Slice one JSON object from `startIdx` using brace depth (strings respected). */
const sliceBalancedJsonObject = (text, startIdx) => {
    if (startIdx < 0 || startIdx >= text.length || text[startIdx] !== '{') return null;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = startIdx; i < text.length; i += 1) {
        const c = text[i];
        if (inStr) {
            if (esc) {
                esc = false;
                continue;
            }
            if (c === '\\') {
                esc = true;
                continue;
            }
            if (c === '"') inStr = false;
            continue;
        }
        if (c === '"') {
            inStr = true;
            continue;
        }
        if (c === '{') depth += 1;
        else if (c === '}') {
            depth -= 1;
            if (depth === 0) return text.slice(startIdx, i + 1);
        }
    }
    return null;
};

const parsePlannerJsonWithBalancedBraces = (text, tryParse) => {
    const needles = ['{"done"', '{"nextAction"'];
    for (const needle of needles) {
        let searchEnd = text.length;
        while (searchEnd > 0) {
            const idx = text.lastIndexOf(needle, searchEnd - 1);
            if (idx < 0) break;
            const slice = sliceBalancedJsonObject(text, idx);
            if (slice) {
                const o = tryParse(slice);
                if (o && typeof o === 'object' && ('nextAction' in o || 'done' in o || 'suggestedCommands' in o)) {
                    return o;
                }
            }
            searchEnd = idx;
        }
    }
    return null;
};

/**
 * Extract a single JSON object from model text (strict JSON, optional preamble, think fences).
 * Used by CLI planners when models wrap output in prose or `</think>` blocks.
 */
export const parseJsonObjectFromText = (value) => {
    const text = String(value || '').trim();
    if (!text) return null;
    const tryParse = (t) => {
        try {
            const o = JSON.parse(String(t || '').trim());
            return o && typeof o === 'object' ? o : null;
        } catch {
            return null;
        }
    };
    let p = tryParse(text);
    if (p) return p;
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
        p = tryParse(text.slice(start, end + 1));
        if (p) return p;
    }
    const parseAfterThinkClose = (closeTag) => {
        const idx = text.lastIndexOf(closeTag);
        if (idx < 0) return null;
        const after = text.slice(idx + closeTag.length).trim();
        let out = tryParse(after);
        if (out) return out;
        const a0 = after.indexOf('{');
        const a1 = after.lastIndexOf('}');
        if (a0 >= 0 && a1 > a0) {
            out = tryParse(after.slice(a0, a1 + 1));
            if (out) return out;
        }
        return null;
    };
    p = parseAfterThinkClose('`</think>`');
    if (p) return p;
    p = parseAfterThinkClose('</think>');
    if (p) return p;
    for (let i = text.lastIndexOf('{'); i >= 0; i = text.lastIndexOf('{', i - 1)) {
        const slice = text.slice(i);
        const e = slice.lastIndexOf('}');
        if (e <= 0) continue;
        p = tryParse(slice.slice(0, e + 1));
        if (p && ('nextAction' in p || 'done' in p || 'suggestedCommands' in p)) return p;
    }
    p = parsePlannerJsonWithBalancedBraces(text, tryParse);
    if (p) return p;
    return null;
};

export const toNullableInt = (value) => {
    if (value == null || value === '') return null;
    const parsed = parseInt(String(value), 10);
    return Number.isNaN(parsed) ? null : parsed;
};
