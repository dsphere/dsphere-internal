/**
 * Shared bridge client utilities — extracted from the working browserExtensionCommand.js
 * so that all CLI commands that create/poll bridge tasks use identical helper logic.
 */
import { getSessionTenantId, getSessionTenantSlug, readSession } from '../../../sessionStore.js';

export const resolveSessionUserId = (session) => {
    if (!session || typeof session !== 'object') return '';
    const raw = session.userId ?? session.id ?? session?.user?.id ?? session?.user?.userId;
    return String(raw ?? '').trim();
};

export const ensureSignedInSession = () => {
    const session = readSession();
    if (!resolveSessionUserId(session)) {
        throw new Error('Not signed in. Run `dsphere signin` first.');
    }
    return session;
};

export const normalizeServerUrl = (value) => String(value || '').trim().replace(/\/+$/, '');
export const buildBridgeUrl = (serverUrl, suffix) => `${normalizeServerUrl(serverUrl)}${suffix}`;

export const withBridgeUserIdQuery = (url, session) => {
    const userId = resolveSessionUserId(session);
    if (!userId) return url;
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}userId=${encodeURIComponent(userId)}`;
};

export const bridgeActorBodyFields = (session) => {
    const userId = resolveSessionUserId(session);
    const tenantId = String(session?.tenantId || getSessionTenantId() || '').trim();
    if (!userId) return {};
    return tenantId ? { userId, tenantId } : { userId };
};

export const buildAuthHeaders = (session) => {
    const headers = {
        'Content-Type': 'application/json',
        'x-user-id': resolveSessionUserId(session)
    };
    const tenantId = String(session?.tenantId || getSessionTenantId() || '').trim();
    if (tenantId) headers['x-tenant-id'] = tenantId;
    const slug = String(session?.tenantSlug || getSessionTenantSlug() || '').trim();
    if (slug) headers['x-tenant-slug'] = slug;
    if (session.name) headers['x-user-name'] = encodeURIComponent(String(session.name));
    if (session.email) headers['x-user-email'] = String(session.email);
    if (session.role) headers['x-user-role'] = encodeURIComponent(String(session.role));
    if (Array.isArray(session.roles) && session.roles.length > 0) {
        headers['x-user-roles'] = encodeURIComponent(JSON.stringify(session.roles.map((role) => String(role || '').toLowerCase())));
    }
    return headers;
};

const localhostToIPv4Url = (urlString) => {
    try {
        const u = new URL(urlString);
        const h = String(u.hostname || '').toLowerCase();
        if (h === 'localhost' || h === '::1') {
            u.hostname = '127.0.0.1';
            return u.toString();
        }
    } catch {
        // ignore
    }
    return urlString;
};

const isLikelyConnectFailure = (err) => {
    const code = String(err?.cause?.code || err?.code || '').trim();
    if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'EAI_AGAIN') return true;
    const msg = String(err?.message || err || '').toLowerCase();
    return msg.includes('fetch failed') || msg.includes('network') || msg.includes('econnrefused');
};

export const requestJson = async ({ url, method = 'GET', headers = {}, body }) => {
    const doFetch = async (targetUrl) => {
        const response = await fetch(targetUrl, {
            method,
            headers,
            body: body == null ? undefined : JSON.stringify(body)
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
            const message = String(payload?.error || payload?.message || `Request failed (${response.status})`);
            const error = new Error(message);
            error.code = String(payload?.errorCode || '').trim() || `http_${response.status}`;
            error.status = response.status;
            throw error;
        }
        return payload;
    };

    try {
        return await doFetch(url);
    } catch (err) {
        const alt = localhostToIPv4Url(url);
        if (alt !== url && isLikelyConnectFailure(err)) {
            try {
                return await doFetch(alt);
            } catch (err2) {
                err = err2;
            }
        }
        const causeCode = err?.cause?.code || err?.cause?.errno;
        const causeMsg = err?.cause?.message ? String(err.cause.message) : '';
        const bits = [
            `${method} ${url} failed`,
            String(err?.message || err),
            causeCode ? `(cause: ${causeCode})` : '',
            causeMsg && causeMsg !== String(err?.message) ? causeMsg : ''
        ].filter(Boolean);
        const wrapped = new Error(bits.join(' '));
        wrapped.cause = err;
        throw wrapped;
    }
};

export const TERMINAL_BRIDGE_STATES = new Set(['completed', 'failed', 'expired']);

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));
