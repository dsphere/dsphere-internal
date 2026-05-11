/**
 * Replay captured HTTP as fetch (plan §3.6 — axios-free for zero new deps).
 */

const norm = (s) => String(s || '').trim();

/**
 * Build minimal API definition from a capture entry.
 * @param {object} entry
 */
export const entryToApiDef = (entry) => {
    const url = norm(entry?.url);
    const method = norm(entry?.method).toUpperCase() || 'GET';
    let searchParams = {};
    try {
        const u = new URL(url);
        u.searchParams.forEach((value, key) => {
            searchParams[key] = value;
        });
    } catch {
        searchParams = {};
    }
    return {
        url,
        method,
        searchParams,
        /** Headers safe to forward (caller may add Cookie from storageState) */
        headerWhitelist: ['accept', 'accept-language', 'content-type', 'x-requested-with', 'x-csrf-token', 'referer']
    };
};

/**
 * @param {object} apiDef — from entryToApiDef + optional extraHeaders
 * @param {{ cookieHeader?: string, extraHeaders?: Record<string, string>, signal?: AbortSignal }} [opts]
 */
export async function replayApi(apiDef, opts = {}) {
    const url = norm(apiDef?.url);
    if (!url) throw new Error('replayApi: missing url');
    const method = norm(apiDef?.method).toUpperCase() || 'GET';
    const headers = new Headers();
    const extra = opts.extraHeaders && typeof opts.extraHeaders === 'object' ? opts.extraHeaders : {};
    for (const [k, v] of Object.entries(extra)) {
        if (v != null && String(v).trim()) headers.set(k, String(v));
    }
    if (opts.cookieHeader) headers.set('cookie', opts.cookieHeader);

    const init = {
        method,
        headers,
        redirect: 'follow',
        signal: opts.signal
    };

    const res = await fetch(url, init);
    const text = await res.text();
    let json = null;
    try {
        json = JSON.parse(text);
    } catch {
        json = null;
    }
    return {
        ok: res.ok,
        status: res.status,
        json,
        text,
        headers: Object.fromEntries(res.headers.entries())
    };
}
