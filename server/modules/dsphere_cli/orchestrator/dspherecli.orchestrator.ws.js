/**
 * dspherecli.orchestrator.ws
 *
 * V3 Agent Orchestrator realtime WebSocket hub. Web UI clients connect to
 * `/ws/dsphere` and subscribe to per-task event streams (or to '*' for the
 * task list page).
 *
 * Wired by:
 *   - server/index.js attaches the singleton to the http.Server
 *   - server/modules/dsphere_cli/orchestrator/dspherecli.orchestrator.service.js calls
 *     broadcastStatusChange / broadcastAgentMessage from the write paths
 *
 * Authentication (Task 5 hardening — FU-T5-03):
 *   - Upgrade requests MUST carry the same session cookie used by the REST
 *     stack (see server/modules/auth/sessionCookie.js). verifyClient parses
 *     the Cookie header, validates the HMAC-signed session token, and
 *     rejects the upgrade with 401 Unauthorized when invalid/missing.
 *   - On success, the resolved { userId, tenantId } is stashed on
 *     `req.dsphereAuth` and copied onto the per-client record as
 *     `client.auth`. The hub then forces subscribe_all fan-out to the
 *     authenticated tenantId, so a compromised/hostile client cannot
 *     impersonate another tenant via the `tenantId` field of the
 *     subscribe_all message.
 *   - Dev-only escape hatch: set `DSPHERE_WS_AUTH_DISABLED=1` (exact string
 *     "1"; any other value — including "", "0", "false" — keeps auth ON) to
 *     bypass auth. Intended for local dev and integration tests that spin
 *     up the real ws server without a session cookie. A one-time warning is
 *     logged at attach time so this cannot silently be left on in prod.
 *
 * Liveness + resource caps (FU-T5-07):
 *   - Every 30s the hub pings each connected client. A client that did not
 *     pong since the previous sweep is `terminate()`d. The ws close handler
 *     then removes it from the clients map. The sweep interval is cleared
 *     on `wss.close()` so test harnesses can attach/close repeatedly.
 *   - Each client's subscriptions Set is capped at
 *     MAX_SUBSCRIPTIONS_PER_CLIENT. A client hitting the cap does NOT get
 *     disconnected — instead the hub replies with
 *     `{ type: 'error', code: 'subscription_cap_exceeded' }` and drops the
 *     subscribe frame. This prevents runaway memory growth without
 *     penalising well-behaved clients that already owned the subscription.
 *
 * Backpressure (FU-T5-08):
 *   - `broadcast()` checks `ws.bufferedAmount` before each send. A client
 *     whose send buffer exceeds BACKPRESSURE_CLOSE_THRESHOLD is treated as
 *     irrecoverably slow: the hub `terminate()`s the socket and drops the
 *     client from the map. Consumers are expected to reconnect and refetch
 *     state (the broadcast contract is already best-effort).
 *
 * Tenant isolation (V3.1 multi-tenant addendum, beyond the original plan):
 *   - subscribe / unsubscribe on a specific taskId are trusted: ao_tasks ids
 *     are opaque UUIDs that an attacker cannot enumerate.
 *   - subscribe_all is dangerous because it would otherwise fan out every
 *     tenant's events to every connected client. When the upgrade was
 *     authenticated, the hub FORCES `client.subscriptionTenantId` to
 *     `client.auth.tenantId` regardless of what the client message said —
 *     clients cannot fake a cross-tenant subscription. When auth is
 *     disabled (dev mode) the original trust-the-message behaviour is
 *     preserved so legacy integration tests keep working. Clients that
 *     subscribe_all without any tenantId (and have none from auth either)
 *     receive no fan-out from tenant-scoped events (fail-closed).
 *
 * Best-effort delivery contract:
 *   - Broadcasts after a successful DB commit, never inside an open
 *     transaction. If the socket is closed mid-send the client is evicted
 *     from the map; consumers are expected to refetch on reconnect.
 *
 * Ref: Multica server/internal/realtime/hub.go
 */

import { WebSocketServer, WebSocket } from 'ws';
import crypto from 'crypto';
import {
    parseCookieHeader,
    getSessionCookieName,
    verifySessionCookieToken,
} from '../../auth/sessionCookie.js';

/**
 * Maximum number of distinct subscriptions a single client may hold. The Web
 * UI task-list page subscribes to `*`, and the task-detail page subscribes to
 * exactly one taskId, so 64 is far above any legitimate use and only kicks in
 * against abusive/buggy clients.
 */
const MAX_SUBSCRIPTIONS_PER_CLIENT = 64;
const LIVENESS_INTERVAL_MS = 30_000;
/**
 * Per-client send buffer ceiling. 1 MiB is roughly 1000 medium-sized agent
 * messages queued up; past that we assume the client is gone and we're just
 * leaking memory.
 */
const BACKPRESSURE_CLOSE_THRESHOLD = 1024 * 1024; // 1 MiB

const isWsAuthDisabled = () => process.env.DSPHERE_WS_AUTH_DISABLED === '1';

/**
 * Validate the upgrade request and extract the session identity. Returns:
 *   - null               when auth is disabled via env (dev only)
 *   - { userId, tenantId } on success
 * Throws on missing / invalid session cookie, which verifyClient translates
 * into a 401 upgrade rejection.
 *
 * This function is async because token verification requires per-tenant
 * key derivation from the database.
 */
const authenticateUpgrade = async (req) => {
    if (isWsAuthDisabled()) return null;
    const cookies = parseCookieHeader(req?.headers?.cookie || '');
    const token = cookies[getSessionCookieName()];
    if (!token) {
        const err = new Error('ws_auth_missing_session_cookie');
        err.code = 'missing_session_cookie';
        throw err;
    }
    const session = await verifySessionCookieToken(token);
    if (!session) {
        const err = new Error('ws_auth_invalid_session_cookie');
        err.code = 'invalid_session_cookie';
        throw err;
    }
    return {
        userId: session.uid ?? session.userId ?? session.user_id ?? null,
        tenantId: session.tenantId ?? session.tenant_id ?? null,
    };
};

class DsphereWsHub {
    constructor() {
        /**
         * @type {Map<string, {
         *   ws: WebSocket,
         *   subscriptions: Set<string>,
         *   subscriptionTenantId: string|null,
         *   auth: ({ userId: string|null, tenantId: string|null }|null),
         *   isAlive: boolean,
         * }>}
         */
        this.clients = new Map();
        /** @type {WebSocketServer|null} */
        this.wss = null;
        /** @type {NodeJS.Timeout|null} */
        this.livenessInterval = null;
    }

    /**
     * Attach the hub to a Node http.Server. Idempotent so test harnesses can
     * call it multiple times without binding extra listeners.
     */
    attach(_httpServer) {
        if (this.wss) return;
        if (isWsAuthDisabled()) {
             
            console.warn('[wsHub] DSPHERE_WS_AUTH_DISABLED=1 — accepting unauthenticated /ws/dsphere connections (dev-only)');
        }
        // FU-T5H-05: noServer mode + central upgrade dispatcher in
        // server/index.js. See dspherecli.ws.js for the full root-cause
        // explanation (two `{ server, path }` wss on one httpServer both
        // listen for upgrade and the path mismatch one writes 400 onto the
        // socket the matching wss already responded 101 on).
        //
        // Auth that previously ran inside `verifyClient` now runs in the
        // central upgrade dispatcher BEFORE handleUpgrade is called; the
        // dispatcher attaches `req.dsphereAuth` (or rejects with 401) so the
        // 'connection' handler still sees the same field.
        this.wss = new WebSocketServer({ noServer: true });
        this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
        this.livenessInterval = setInterval(() => this._sweepLiveness(), LIVENESS_INTERVAL_MS);
        // Keep the node process from being held open by this timer alone.
        if (this.livenessInterval && typeof this.livenessInterval.unref === 'function') {
            this.livenessInterval.unref();
        }
        this.wss.on('close', () => {
            if (this.livenessInterval) clearInterval(this.livenessInterval);
            this.livenessInterval = null;
        });
         
        console.log('[wsHub] Attached to /ws/dsphere');
    }

    _sweepLiveness() {
        for (const [clientId, client] of this.clients) {
            if (!client.ws || client.ws.readyState !== WebSocket.OPEN) continue;
            if (client.isAlive === false) {
                try { client.ws.terminate(); } catch { /* ignore */ }
                this.clients.delete(clientId);
                continue;
            }
            client.isAlive = false;
            try { client.ws.ping(); } catch { /* close handler will clean up */ }
        }
    }

    handleConnection(ws, req) {
        const clientId = crypto.randomUUID();
        // `req` is absent in unit tests that call handleConnection directly
        // with a fake ws. Treat missing req as "no auth info", equivalent to
        // the dev-disabled path.
        const auth = req?.dsphereAuth ?? null;
        this.clients.set(clientId, {
            ws,
            subscriptions: new Set(),
            subscriptionTenantId: null,
            auth,
            isAlive: true,
        });

        // Liveness: ws.on('pong') fires whenever the peer replies to our ping.
        // Fake ws objects in unit tests don't emit pong so this handler is
        // simply never invoked — harmless.
        ws.on('pong', () => {
            const c = this.clients.get(clientId);
            if (c) c.isAlive = true;
        });

        ws.on('message', (data) => {
            let msg;
            try {
                msg = JSON.parse(String(data));
            } catch {
                return;
            }
            this.handleClientMessage(clientId, msg);
        });

        ws.on('close', () => {
            this.clients.delete(clientId);
        });

        ws.on('error', () => {
            // Swallow; the close handler will run and clean the client up.
        });
    }

    handleClientMessage(clientId, msg) {
        const client = this.clients.get(clientId);
        if (!client || !msg || typeof msg.type !== 'string') return;

        const sendError = (code) => {
            try { client.ws.send(JSON.stringify({ type: 'error', code })); } catch { /* ignore */ }
        };

        if (msg.type === 'subscribe' && typeof msg.taskId === 'string' && msg.taskId.length > 0) {
            if (
                client.subscriptions.size >= MAX_SUBSCRIPTIONS_PER_CLIENT
                && !client.subscriptions.has(msg.taskId)
            ) {
                sendError('subscription_cap_exceeded');
                return;
            }
            client.subscriptions.add(msg.taskId);
            return;
        }
        if (msg.type === 'unsubscribe' && typeof msg.taskId === 'string' && msg.taskId.length > 0) {
            client.subscriptions.delete(msg.taskId);
            return;
        }
        if (msg.type === 'subscribe_all') {
            if (
                client.subscriptions.size >= MAX_SUBSCRIPTIONS_PER_CLIENT
                && !client.subscriptions.has('*')
            ) {
                sendError('subscription_cap_exceeded');
                return;
            }
            client.subscriptions.add('*');
            // Tenant scoping for fan-out subscribers.
            //
            // When the upgrade was authenticated, the tenantId is forced to
            // the authenticated session's tenantId — clients cannot fake a
            // cross-tenant subscription. When auth is disabled (dev /
            // integration tests without cookies) we fall back to trusting the
            // message, which preserves the pre-hardening contract used by
            // existing tests. ARCH-22 enforcement at the service-layer read
            // path remains the actual authorisation boundary.
            if (client.auth?.tenantId) {
                client.subscriptionTenantId = client.auth.tenantId;
            } else if (typeof msg.tenantId === 'string' && msg.tenantId.length > 0) {
                client.subscriptionTenantId = msg.tenantId;
            }
            return;
        }
    }

    /**
     * Send an event to subscribers of a given task. tenantId is the source
     * tenant of the event (read from ao_tasks). When provided, fan-out
     * (subscribe_all) clients only receive the event if their bound
     * subscriptionTenantId matches.
     *
     * @param {string} taskId
     * @param {{ type: string, payload: object }} event
     * @param {string|null} [tenantId=null]
     */
    broadcast(taskId, event, tenantId = null) {
        const payload = JSON.stringify({
            taskId,
            ...event,
            timestamp: new Date().toISOString(),
        });
        for (const [clientId, client] of this.clients) {
            if (!client.ws || client.ws.readyState !== WebSocket.OPEN) continue;

            const subscribedSpecific = client.subscriptions.has(taskId);
            const subscribedAll = client.subscriptions.has('*');
            if (!subscribedSpecific && !subscribedAll) continue;

            // Tenant scoping applies only to fan-out (subscribe_all) consumers.
            // Specific-taskId subscriptions are already trusted because UUIDs
            // are unguessable and the Web UI only learns about taskIds via
            // tenant-scoped HTTP reads.
            if (!subscribedSpecific && subscribedAll) {
                if (tenantId && client.subscriptionTenantId && client.subscriptionTenantId !== tenantId) {
                    continue;
                }
                if (tenantId && !client.subscriptionTenantId) {
                    // Fail-closed: tenant-scoped event, fan-out client did not
                    // bind a tenantId. Skip rather than leak across tenants.
                    continue;
                }
            }

            // Backpressure guard: an over-buffered client is assumed gone.
            // `bufferedAmount` is only defined on real ws.WebSocket instances,
            // not on the EventEmitter stubs used in unit tests — the typeof
            // check keeps those tests green.
            if (
                typeof client.ws.bufferedAmount === 'number'
                && client.ws.bufferedAmount > BACKPRESSURE_CLOSE_THRESHOLD
            ) {
                 
                console.warn('[wsHub] client backpressure exceeded — terminating', {
                    clientId,
                    bufferedAmount: client.ws.bufferedAmount,
                });
                try { client.ws.terminate(); } catch { /* ignore */ }
                this.clients.delete(clientId);
                continue;
            }

            try {
                client.ws.send(payload);
            } catch {
                this.clients.delete(clientId);
            }
        }
    }

    /**
     * @param {string} taskId
     * @param {string} status
     * @param {string|null} [tenantId=null]
     */
    broadcastStatusChange(taskId, status, tenantId = null) {
        this.broadcast(taskId, {
            type: 'task.status_changed',
            payload: { status },
        }, tenantId);
    }

    /**
     * @param {string} taskId
     * @param {{ seq: number, msgType: string, contentJson: object }} message
     * @param {string|null} [tenantId=null]
     */
    broadcastAgentMessage(taskId, message, tenantId = null) {
        this.broadcast(taskId, {
            type: 'task.agent.message',
            payload: message,
        }, tenantId);
    }

    /**
     * @param {string} taskId
     * @param {string} step
     * @param {string|null} [tenantId=null]
     */
    broadcastPreparingProgress(taskId, step, tenantId = null) {
        this.broadcast(taskId, {
            type: 'task.preparing.progress',
            payload: { step },
        }, tenantId);
    }
}

// Singleton — server/index.js attaches it; service layer broadcasts through it.
export const wsHub = new DsphereWsHub();
export { DsphereWsHub, authenticateUpgrade };
