/**
 * Build the absolute API origin used in OAuth authorize links (CLI + browser extension).
 * Node often sees `req.protocol === 'http'` behind a TLS-terminating proxy; links must use the public HTTPS URL.
 *
 * The returned URL is opened **in the user's browser**, so loopback addresses (`127.0.0.1`)
 * are normalized to `localhost`. This ensures that the session cookie set by the frontend
 * (hosted on `localhost:<port>`) is included in the request — browsers treat `127.0.0.1`
 * and `localhost` as different hosts with separate cookie jars.
 */

const trimBase = (value) => String(value || '').trim().replace(/\/+$/, '');

/**
 * Rewrite IPv4/IPv6 loopback to `localhost` so browser cookie domain matches the frontend.
 * Only applied to loopback addresses; public hostnames/IPs are left untouched.
 */
const normalizeLoopbackToLocalhost = (url) => {
    const raw = String(url || '').trim();
    if (!raw) return raw;
    return raw.replace(
        /^(https?:\/\/)(127\.0\.0\.1|\[::1\]|::1)(:\d+)?/i,
        (_, proto, _host, port) => `${proto}localhost${port || ''}`
    );
};

const stripApiSuffixPathname = (pathname) => {
    const normalized = String(pathname || '').trim();
    if (!normalized) return '';
    if (normalized === '/api' || normalized === '/api/') return '';
    return normalized;
};

const normalizeCliOauthBaseUrl = (value) => {
    const raw = trimBase(value);
    if (!raw) return '';
    try {
        const parsed = new URL(raw);
        parsed.pathname = stripApiSuffixPathname(parsed.pathname);
        parsed.search = '';
        parsed.hash = '';
        return normalizeLoopbackToLocalhost(trimBase(parsed.toString()));
    } catch {
        return normalizeLoopbackToLocalhost(raw);
    }
};

const trustForwardedOrigin = () => {
    const v = String(process.env.DSPHERE_TRUST_FORWARDED_ORIGIN || '').trim().toLowerCase();
    return v === '1' || v === 'true' || v === 'yes';
};

/**
 * @param {import('express').Request} req
 * @returns {string}
 */
export const resolveCliOauthServerBaseUrl = (req) => {
    const fromEnv = normalizeCliOauthBaseUrl(process.env.DSPHERE_PUBLIC_BASE_URL);
    if (fromEnv) return fromEnv;

    if (trustForwardedOrigin() && req && typeof req.get === 'function') {
        const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
        const host = String(
            req.headers['x-forwarded-host']
            || req.headers['x-forwarded-server']
            || req.get('host')
            || ''
        ).split(',')[0].trim();
        if (host && (proto === 'https' || proto === 'http')) {
            return normalizeCliOauthBaseUrl(`${proto}://${host}`);
        }
    }

    if (!req || typeof req.get !== 'function') {
        throw new Error('Request object is required to resolve OAuth server base URL');
    }
    const host = req.get('host') || '';
    const proto = req.protocol || 'http';
    return normalizeCliOauthBaseUrl(`${proto}://${host}`);
};

/**
 * Resolve canonical OAuth base URL for non-HTTP contexts (for example WebSocket handlers).
 * Priority: DSPHERE_PUBLIC_BASE_URL -> caller-provided hint.
 *
 * @param {string} hintedBaseUrl
 * @returns {string}
 */
export const resolveCliOauthServerBaseUrlFromHint = (hintedBaseUrl) => {
    const fromEnv = normalizeCliOauthBaseUrl(process.env.DSPHERE_PUBLIC_BASE_URL);
    if (fromEnv) return fromEnv;
    return normalizeCliOauthBaseUrl(hintedBaseUrl);
};
