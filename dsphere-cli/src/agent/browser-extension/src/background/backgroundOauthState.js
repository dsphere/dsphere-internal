const OAUTH_PENDING_EXCHANGE_TTL_MS = 5 * 60 * 1000;

const toBase64Url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

const randomPkceVerifier = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return toBase64Url(bytes);
};

const sha256 = async (input) => {
    const encoded = new TextEncoder().encode(String(input || ''));
    return crypto.subtle.digest('SHA-256', encoded);
};

export const createPkcePair = async () => {
    const codeVerifier = randomPkceVerifier();
    const digest = await sha256(codeVerifier);
    const codeChallenge = toBase64Url(digest);
    return { codeVerifier, codeChallenge };
};

let pendingOauthExchange = null;

export const clearPendingOauthExchange = () => {
    pendingOauthExchange = null;
};

export const setPendingOauthExchange = ({ serverUrl, state, callbackCode, codeVerifier }) => {
    pendingOauthExchange = {
        serverUrl: String(serverUrl || '').trim(),
        state: String(state || '').trim(),
        callbackCode: String(callbackCode || '').trim(),
        codeVerifier: String(codeVerifier || '').trim(),
        createdAt: Date.now()
    };
};

export const consumeValidPendingOauthExchange = (serverUrl) => {
    if (!pendingOauthExchange) return null;
    const now = Date.now();
    const sameServer = String(pendingOauthExchange.serverUrl || '') === String(serverUrl || '').trim();
    if (!sameServer || !pendingOauthExchange.createdAt || (now - pendingOauthExchange.createdAt) > OAUTH_PENDING_EXCHANGE_TTL_MS) {
        clearPendingOauthExchange();
        return null;
    }
    return pendingOauthExchange;
};
