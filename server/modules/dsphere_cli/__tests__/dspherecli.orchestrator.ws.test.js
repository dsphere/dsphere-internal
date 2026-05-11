/**
 * dspherecli.orchestrator.ws — DsphereWsHub unit tests (Task 5)
 *
 * Pure-JS unit tests against the DsphereWsHub class. No real WebSocket server
 * is started; we simulate ws connections by passing in stubbed EventEmitter
 * instances that expose the parts of the ws.WebSocket surface the hub uses
 * (`on`, `send`, `readyState`).
 *
 * Targets the contract documented at the top of dspherecli.orchestrator.ws.js
 * and described in plan task 5 (lines 1571–1742).
 *
 * Mandatory cases covered (numbered to match the tester brief):
 *   1.  Construction
 *   2.  attach is idempotent
 *   3.  handleConnection registers a client with a UUID id
 *   4.  subscribe adds taskId
 *   5.  subscribe ignores missing taskId
 *   6.  unsubscribe removes taskId
 *   7.  subscribe_all adds '*' and binds tenantId
 *   8.  subscribe_all without tenantId leaves tenant unbound
 *   9.  malformed JSON ignored
 *   10. close removes client
 *   11. broadcast to specific subscriber sends payload (JSON-shaped)
 *   12. broadcast skips non-subscribers
 *   13. subscribe_all delivers when event has no tenant
 *   14. fail-closed: subscribe_all without bound tenant + tenant-scoped event → drop
 *   15. subscribe_all bound tenant matches event tenant → deliver
 *   16. subscribe_all bound tenant differs from event tenant → drop
 *   17. specific-task subscriber bypasses tenant scoping
 *   18. broadcast skips ws with readyState !== OPEN (CLOSING / CLOSED)
 *   19. broadcast removes the client when send throws
 *   20. broadcastStatusChange shape (type/payload.status)
 *   21. broadcastAgentMessage shape (type/payload === message arg)
 *   22. broadcastPreparingProgress shape (type/payload.step)
 *   23. timestamp is an ISO string in every broadcasted payload
 */

import { describe, it, test, expect, beforeEach, jest } from '@jest/globals';
import { EventEmitter } from 'events';
import { WebSocket } from 'ws';
import { DsphereWsHub } from '../orchestrator/dspherecli.orchestrator.ws.js';

// Build a fake ws that behaves enough like a real ws.WebSocket for the hub:
// - extends EventEmitter so `ws.on('message', ...)` etc. work
// - exposes a writable `readyState` (default OPEN)
// - exposes `send` as a jest mock (overridable to throw)
const makeFakeWs = ({ readyState = WebSocket.OPEN, sendImpl } = {}) => {
    const ws = new EventEmitter();
    ws.readyState = readyState;
    ws.send = jest.fn(sendImpl || (() => undefined));
    return ws;
};

// Connect a fake ws to a hub by invoking handleConnection directly. Returns
// the clientId the hub registered the connection under (taken from the only
// new key of the clients Map). Multiple calls work because we snapshot keys.
const connect = (hub, ws) => {
    const before = new Set(hub.clients.keys());
    hub.handleConnection(ws);
    const newKeys = [...hub.clients.keys()].filter((k) => !before.has(k));
    if (newKeys.length !== 1) {
        throw new Error(`expected exactly 1 new client, got ${newKeys.length}`);
    }
    return newKeys[0];
};

// Helper: emit a JSON-serializable client message into a ws.
const sendClientMessage = (ws, obj) => {
    ws.emit('message', Buffer.from(JSON.stringify(obj)));
};

// Helper: extract the parsed JSON of the (only) ws.send call.
const parsedSendArg = (ws, callIndex = 0) => {
    expect(ws.send).toHaveBeenCalled();
    const raw = ws.send.mock.calls[callIndex][0];
    return JSON.parse(raw);
};

describe('DsphereWsHub', () => {
    let hub;
    beforeEach(() => {
        hub = new DsphereWsHub();
    });

    // ---------------- Construction ----------------
    it('case 1: constructor leaves clients empty and wss null', () => {
        expect(hub.clients).toBeInstanceOf(Map);
        expect(hub.clients.size).toBe(0);
        expect(hub.wss).toBeNull();
    });

    // ---------------- attach idempotency ----------------
    it('case 2: attach is idempotent — second call does not re-create wss', () => {
        // Use a stub http server with the minimum surface WebSocketServer needs
        // when constructed with `{ server }`. WebSocketServer registers an
        // `upgrade` listener; an EventEmitter is enough.
        const httpServer = new EventEmitter();
        hub.attach(httpServer);
        const firstWss = hub.wss;
        expect(firstWss).not.toBeNull();
        hub.attach(httpServer);
        expect(hub.wss).toBe(firstWss); // same instance
        // also: only one 'upgrade' listener was added by ws (the first attach)
        expect(httpServer.listenerCount('upgrade')).toBe(1);
        // cleanup so jest does not hold the server open
        firstWss.close();
    });

    // ---------------- handleConnection ----------------
    it('case 3: handleConnection registers a client with a UUIDv4-shaped id', () => {
        const ws = makeFakeWs();
        const id = connect(hub, ws);
        expect(hub.clients.size).toBe(1);
        // crypto.randomUUID() emits an RFC 4122 v4 UUID
        expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        const rec = hub.clients.get(id);
        expect(rec.ws).toBe(ws);
        expect(rec.subscriptions).toBeInstanceOf(Set);
        expect(rec.subscriptions.size).toBe(0);
        expect(rec.subscriptionTenantId).toBeNull();
    });

    // ---------------- subscribe / unsubscribe ----------------
    it('case 4: subscribe adds taskId to client subscriptions', () => {
        const ws = makeFakeWs();
        const id = connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
        expect(hub.clients.get(id).subscriptions.has('t1')).toBe(true);
    });

    it('case 5: subscribe with no taskId leaves subscriptions unchanged', () => {
        const ws = makeFakeWs();
        const id = connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe' });
        expect(hub.clients.get(id).subscriptions.size).toBe(0);
        // also defensively reject empty string
        sendClientMessage(ws, { type: 'subscribe', taskId: '' });
        expect(hub.clients.get(id).subscriptions.size).toBe(0);
    });

    it('case 6: unsubscribe removes a previously subscribed taskId', () => {
        const ws = makeFakeWs();
        const id = connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
        expect(hub.clients.get(id).subscriptions.has('t1')).toBe(true);
        sendClientMessage(ws, { type: 'unsubscribe', taskId: 't1' });
        expect(hub.clients.get(id).subscriptions.has('t1')).toBe(false);
    });

    it('case 7: subscribe_all adds "*" and binds tenantId on the client record', () => {
        const ws = makeFakeWs();
        const id = connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe_all', tenantId: 'T-A' });
        const rec = hub.clients.get(id);
        expect(rec.subscriptions.has('*')).toBe(true);
        expect(rec.subscriptionTenantId).toBe('T-A');
    });

    it('case 8: subscribe_all without tenantId leaves subscriptionTenantId null', () => {
        const ws = makeFakeWs();
        const id = connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe_all' });
        const rec = hub.clients.get(id);
        expect(rec.subscriptions.has('*')).toBe(true);
        expect(rec.subscriptionTenantId).toBeNull();
    });

    it('case 9: malformed JSON is silently ignored — no throw, no state change', () => {
        const ws = makeFakeWs();
        const id = connect(hub, ws);
        // emit raw non-JSON bytes
        expect(() => ws.emit('message', Buffer.from('this is not json'))).not.toThrow();
        // also: a JSON value that is not a recognised message shape (e.g. array)
        expect(() => ws.emit('message', Buffer.from('[]'))).not.toThrow();
        // a JSON object missing `type` field
        expect(() => ws.emit('message', Buffer.from('{"foo":"bar"}'))).not.toThrow();
        // a known type field with non-string value
        expect(() => ws.emit('message', Buffer.from('{"type":42}'))).not.toThrow();
        const rec = hub.clients.get(id);
        expect(rec.subscriptions.size).toBe(0);
        expect(rec.subscriptionTenantId).toBeNull();
    });

    // ---------------- close ----------------
    it('case 10: close handler removes the client from the map', () => {
        const ws = makeFakeWs();
        const id = connect(hub, ws);
        expect(hub.clients.size).toBe(1);
        ws.emit('close');
        expect(hub.clients.has(id)).toBe(false);
        expect(hub.clients.size).toBe(0);
    });

    // ---------------- broadcast: subscriber match ----------------
    it('case 11: broadcast to specific subscriber sends a JSON payload with taskId/type/payload/timestamp', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
        hub.broadcast('t1', { type: 'task.demo', payload: { foo: 1 } });
        expect(ws.send).toHaveBeenCalledTimes(1);
        const sent = parsedSendArg(ws);
        expect(sent.taskId).toBe('t1');
        expect(sent.type).toBe('task.demo');
        expect(sent.payload).toEqual({ foo: 1 });
        expect(typeof sent.timestamp).toBe('string');
    });

    it('case 12: broadcast skips clients that did not subscribe to the taskId', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
        hub.broadcast('t2', { type: 'task.demo', payload: {} });
        expect(ws.send).not.toHaveBeenCalled();
    });

    // ---------------- broadcast: tenant scoping for subscribe_all ----------------
    it('case 13: subscribe_all client with no bound tenant receives event when event tenantId is null', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe_all' });
        hub.broadcast('t1', { type: 'task.demo', payload: {} }, null);
        expect(ws.send).toHaveBeenCalledTimes(1);
    });

    it('case 14: fail-closed — subscribe_all WITHOUT bound tenant + event HAS tenant → not delivered', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe_all' }); // no tenantId
        hub.broadcast('t1', { type: 'task.demo', payload: {} }, 'T-A');
        expect(ws.send).not.toHaveBeenCalled();
    });

    it('case 15: subscribe_all WITH bound tenant matching event tenant → delivered', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe_all', tenantId: 'T-A' });
        hub.broadcast('t1', { type: 'task.demo', payload: {} }, 'T-A');
        expect(ws.send).toHaveBeenCalledTimes(1);
    });

    it('case 16: subscribe_all WITH bound tenant NOT matching event tenant → not delivered', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe_all', tenantId: 'T-A' });
        hub.broadcast('t1', { type: 'task.demo', payload: {} }, 'T-B');
        expect(ws.send).not.toHaveBeenCalled();
    });

    it('case 17: specific-task subscriber bypasses tenant scoping (UUID is unguessable)', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        // bind to a specific taskId AND set a different tenant via subscribe_all.
        // Because the client also has a specific subscription for t1 the hub
        // must trust the specific subscription regardless of the tenant value.
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
        sendClientMessage(ws, { type: 'subscribe_all', tenantId: 'T-A' });
        hub.broadcast('t1', { type: 'task.demo', payload: {} }, 'T-B');
        expect(ws.send).toHaveBeenCalledTimes(1);
    });

    // ---------------- broadcast: readyState gating ----------------
    test.each([
        ['CLOSING', WebSocket.CLOSING],
        ['CLOSED', WebSocket.CLOSED],
        ['CONNECTING', WebSocket.CONNECTING],
    ])('case 18: broadcast skips ws with readyState=%s', (_label, state) => {
        const ws = makeFakeWs({ readyState: state });
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
        hub.broadcast('t1', { type: 'task.demo', payload: {} });
        expect(ws.send).not.toHaveBeenCalled();
    });

    // ---------------- broadcast: send-throws cleanup ----------------
    it('case 19: broadcast removes the client when ws.send throws', () => {
        const ws = makeFakeWs({
            sendImpl: () => { throw new Error('socket gone'); },
        });
        const id = connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
        expect(hub.clients.has(id)).toBe(true);
        hub.broadcast('t1', { type: 'task.demo', payload: {} });
        expect(ws.send).toHaveBeenCalledTimes(1);
        expect(hub.clients.has(id)).toBe(false);
    });

    // ---------------- broadcast convenience wrappers ----------------
    it('case 20: broadcastStatusChange wraps as task.status_changed with payload.status', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
        hub.broadcastStatusChange('t1', 'preparing');
        const sent = parsedSendArg(ws);
        expect(sent.type).toBe('task.status_changed');
        expect(sent.payload.status).toBe('preparing');
        expect(sent.taskId).toBe('t1');
    });

    it('case 21: broadcastAgentMessage wraps as task.agent.message with payload === message', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
        const message = { seq: 7, msgType: 'system', contentJson: { hello: 'world' } };
        hub.broadcastAgentMessage('t1', message);
        const sent = parsedSendArg(ws);
        expect(sent.type).toBe('task.agent.message');
        expect(sent.payload).toEqual(message);
    });

    it('case 22: broadcastPreparingProgress wraps as task.preparing.progress with payload.step', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
        hub.broadcastPreparingProgress('t1', 'cloning-repo');
        const sent = parsedSendArg(ws);
        expect(sent.type).toBe('task.preparing.progress');
        expect(sent.payload.step).toBe('cloning-repo');
    });

    // ---------------- payload shape: timestamp ----------------
    it('case 23: every broadcasted payload carries an ISO-8601 timestamp', () => {
        const ws = makeFakeWs();
        connect(hub, ws);
        sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });

        const before = Date.now();
        hub.broadcastStatusChange('t1', 'preparing');
        hub.broadcastAgentMessage('t1', { seq: 1, msgType: 'system', contentJson: {} });
        hub.broadcastPreparingProgress('t1', 'step');
        const after = Date.now();

        expect(ws.send).toHaveBeenCalledTimes(3);
        for (let i = 0; i < 3; i += 1) {
            const sent = parsedSendArg(ws, i);
            expect(typeof sent.timestamp).toBe('string');
            // Re-parse and bracket against the test's wall clock window
            // (allow 5s slack for CI scheduler hiccups).
            const ts = Date.parse(sent.timestamp);
            expect(Number.isFinite(ts)).toBe(true);
            expect(ts).toBeGreaterThanOrEqual(before - 5000);
            expect(ts).toBeLessThanOrEqual(after + 5000);
            // Quick ISO-8601 sanity check
            expect(sent.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
        }
    });

    // =====================================================================
    // Task 5 hardening (FU-T5-03 / FU-T5-07 / FU-T5-08) — added by tester
    // =====================================================================

    // ---------------- Part A: handleConnection + auth plumbing ----------------
    describe('Part A — handleConnection auth plumbing', () => {
        it('A1: handleConnection without req → client.auth is null (back-compat)', () => {
            const ws = makeFakeWs();
            const id = connect(hub, ws);
            const rec = hub.clients.get(id);
            expect(rec.auth).toBeNull();
        });

        it('A2: handleConnection with req.dsphereAuth → client.auth mirrors it', () => {
            const ws = makeFakeWs();
            const req = { dsphereAuth: { userId: 7, tenantId: 'T-A' } };
            // Call handleConnection directly with the 2-arg form.
            hub.handleConnection(ws, req);
            const entries = [...hub.clients.entries()];
            expect(entries).toHaveLength(1);
            const [, rec] = entries[0];
            expect(rec.auth).toEqual({ userId: 7, tenantId: 'T-A' });
        });

        it('A3: subscribe_all forces subscriptionTenantId to auth.tenantId even when msg.tenantId is different (anti-spoof)', () => {
            const ws = makeFakeWs();
            const req = { dsphereAuth: { userId: 7, tenantId: 'T-AUTH' } };
            hub.handleConnection(ws, req);
            const [id] = [...hub.clients.keys()];
            // Client tries to spoof tenantId=T-FAKE
            sendClientMessage(ws, { type: 'subscribe_all', tenantId: 'T-FAKE' });
            const rec = hub.clients.get(id);
            expect(rec.subscriptions.has('*')).toBe(true);
            expect(rec.subscriptionTenantId).toBe('T-AUTH');
        });

        it('A4: subscribe_all with client.auth === null keeps the legacy "trust msg" behaviour', () => {
            const ws = makeFakeWs();
            const id = connect(hub, ws); // no req, auth defaults to null
            sendClientMessage(ws, { type: 'subscribe_all', tenantId: 'T-FROM-MSG' });
            const rec = hub.clients.get(id);
            expect(rec.auth).toBeNull();
            expect(rec.subscriptionTenantId).toBe('T-FROM-MSG');
        });
    });

    // ---------------- Part B: subscription cap ----------------
    describe('Part B — subscription cap (MAX_SUBSCRIPTIONS_PER_CLIENT = 64)', () => {
        it('B1: 65th distinct subscribe rejected with error frame; connection stays OPEN; size=64', () => {
            const ws = makeFakeWs();
            const id = connect(hub, ws);
            for (let i = 1; i <= 64; i += 1) {
                sendClientMessage(ws, { type: 'subscribe', taskId: `task-${i}` });
            }
            expect(hub.clients.get(id).subscriptions.size).toBe(64);
            // ws.send has not been called yet (subscribes are silent on success).
            expect(ws.send).not.toHaveBeenCalled();

            // 65th subscribe — a new taskId — must be rejected.
            sendClientMessage(ws, { type: 'subscribe', taskId: 'task-65' });
            expect(hub.clients.get(id).subscriptions.size).toBe(64);
            expect(hub.clients.get(id).subscriptions.has('task-65')).toBe(false);
            // Connection must remain OPEN (the hub does NOT disconnect).
            expect(ws.readyState).toBe(WebSocket.OPEN);
            expect(hub.clients.has(id)).toBe(true);
            // Single error frame sent.
            expect(ws.send).toHaveBeenCalledTimes(1);
            const err = JSON.parse(ws.send.mock.calls[0][0]);
            expect(err).toEqual({ type: 'error', code: 'subscription_cap_exceeded' });
        });

        it('B2: re-subscribing to an already-owned taskId at cap is a no-op (no error, no size grow)', () => {
            const ws = makeFakeWs();
            const id = connect(hub, ws);
            for (let i = 1; i <= 64; i += 1) {
                sendClientMessage(ws, { type: 'subscribe', taskId: `task-${i}` });
            }
            expect(hub.clients.get(id).subscriptions.size).toBe(64);
            // Re-subscribe to the 1st taskId — already owned, must not trigger cap error.
            sendClientMessage(ws, { type: 'subscribe', taskId: 'task-1' });
            expect(hub.clients.get(id).subscriptions.size).toBe(64);
            expect(ws.send).not.toHaveBeenCalled();
            // Re-subscribe to the 64th (also already owned) — same story.
            sendClientMessage(ws, { type: 'subscribe', taskId: 'task-64' });
            expect(hub.clients.get(id).subscriptions.size).toBe(64);
            expect(ws.send).not.toHaveBeenCalled();
        });

        it('B3: subscribe_all rejected when cap already reached with 64 specific subs (and "*" not among them)', () => {
            const ws = makeFakeWs();
            const id = connect(hub, ws);
            for (let i = 1; i <= 64; i += 1) {
                sendClientMessage(ws, { type: 'subscribe', taskId: `task-${i}` });
            }
            expect(hub.clients.get(id).subscriptions.size).toBe(64);
            expect(hub.clients.get(id).subscriptions.has('*')).toBe(false);

            sendClientMessage(ws, { type: 'subscribe_all', tenantId: 'T-A' });
            // Must NOT grow past 64, must NOT add '*'.
            expect(hub.clients.get(id).subscriptions.size).toBe(64);
            expect(hub.clients.get(id).subscriptions.has('*')).toBe(false);
            // Must NOT bind tenantId (subscribe_all was rejected before that step).
            expect(hub.clients.get(id).subscriptionTenantId).toBeNull();
            // Single error frame.
            expect(ws.send).toHaveBeenCalledTimes(1);
            const err = JSON.parse(ws.send.mock.calls[0][0]);
            expect(err).toEqual({ type: 'error', code: 'subscription_cap_exceeded' });
        });

        it('B4: error frame only carries {type, code} — no other fields leaked', () => {
            const ws = makeFakeWs();
            const id = connect(hub, ws);
            for (let i = 1; i <= 64; i += 1) {
                sendClientMessage(ws, { type: 'subscribe', taskId: `task-${i}` });
            }
            sendClientMessage(ws, { type: 'subscribe', taskId: 'over-the-line' });
            expect(ws.send).toHaveBeenCalledTimes(1);
            const err = JSON.parse(ws.send.mock.calls[0][0]);
            expect(err.type).toBe('error');
            expect(err.code).toBe('subscription_cap_exceeded');
            // Exactly those two keys.
            expect(Object.keys(err).sort()).toEqual(['code', 'type']);
            // Fields that would leak internals must not be present.
            expect(err.taskId).toBeUndefined();
            expect(err.clientId).toBeUndefined();
            expect(err.limit).toBeUndefined();
            expect(err.subscriptions).toBeUndefined();
            void id;
        });
    });

    // ---------------- Part C: liveness sweep ----------------
    describe('Part C — liveness sweep (_sweepLiveness / ping / pong / terminate)', () => {
        // Helper to build a ws that records ping/terminate invocations.
        const makeLivenessWs = ({ readyState = WebSocket.OPEN } = {}) => {
            const ws = new EventEmitter();
            ws.readyState = readyState;
            ws.send = jest.fn();
            ws.ping = jest.fn();
            ws.terminate = jest.fn();
            return ws;
        };

        it('C1: first sweep pings every OPEN client and flips isAlive → false', () => {
            const ws = makeLivenessWs();
            const id = connect(hub, ws);
            // Default after handleConnection: isAlive === true
            expect(hub.clients.get(id).isAlive).toBe(true);
            hub._sweepLiveness();
            expect(ws.ping).toHaveBeenCalledTimes(1);
            expect(ws.terminate).not.toHaveBeenCalled();
            // isAlive cleared — pong must arrive before the next sweep to survive.
            expect(hub.clients.get(id).isAlive).toBe(false);
            // Client must still be in the map.
            expect(hub.clients.has(id)).toBe(true);
        });

        it('C2: a client that never pongs is terminated on the second sweep and removed from map', () => {
            const ws = makeLivenessWs();
            const id = connect(hub, ws);
            hub._sweepLiveness(); // sweep 1: ping, isAlive -> false
            expect(ws.terminate).not.toHaveBeenCalled();
            expect(hub.clients.has(id)).toBe(true);

            hub._sweepLiveness(); // sweep 2: isAlive still false -> terminate
            expect(ws.terminate).toHaveBeenCalledTimes(1);
            expect(hub.clients.has(id)).toBe(false);
            // Must NOT ping a terminated client.
            expect(ws.ping).toHaveBeenCalledTimes(1);
        });

        it('C3: pong event resets isAlive → true; next sweep does not terminate', () => {
            const ws = makeLivenessWs();
            const id = connect(hub, ws);
            hub._sweepLiveness(); // isAlive -> false
            expect(hub.clients.get(id).isAlive).toBe(false);
            ws.emit('pong');
            expect(hub.clients.get(id).isAlive).toBe(true);
            hub._sweepLiveness(); // second sweep: must ping, must NOT terminate
            expect(ws.terminate).not.toHaveBeenCalled();
            expect(ws.ping).toHaveBeenCalledTimes(2);
            expect(hub.clients.has(id)).toBe(true);
        });

        test.each([
            ['CLOSING', WebSocket.CLOSING],
            ['CLOSED', WebSocket.CLOSED],
            ['CONNECTING', WebSocket.CONNECTING],
        ])('C4: sweep skips ws with readyState=%s (no ping, no terminate)', (_label, state) => {
            const ws = makeLivenessWs({ readyState: state });
            const id = connect(hub, ws);
            // Force isAlive to false to show even a "dead" client is not touched
            // when its ws isn't OPEN (the close handler owns removal in that case).
            hub.clients.get(id).isAlive = false;
            hub._sweepLiveness();
            expect(ws.ping).not.toHaveBeenCalled();
            expect(ws.terminate).not.toHaveBeenCalled();
            expect(hub.clients.has(id)).toBe(true);
        });
    });

    // ---------------- Part D: backpressure ----------------
    describe('Part D — backpressure (BACKPRESSURE_CLOSE_THRESHOLD = 1 MiB)', () => {
        const makeBackpressureWs = ({ bufferedAmount, readyState = WebSocket.OPEN } = {}) => {
            const ws = new EventEmitter();
            ws.readyState = readyState;
            ws.send = jest.fn();
            ws.terminate = jest.fn();
            if (bufferedAmount !== undefined) {
                ws.bufferedAmount = bufferedAmount;
            }
            return ws;
        };

        it('D1: broadcast with bufferedAmount > 1 MiB → terminate called, client removed, send NOT called', () => {
            const ws = makeBackpressureWs({ bufferedAmount: 2 * 1024 * 1024 });
            const id = connect(hub, ws);
            sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
            // Silence the console.warn from the backpressure branch.
            const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
            try {
                hub.broadcast('t1', { type: 'task.demo', payload: {} });
                expect(ws.send).not.toHaveBeenCalled();
                expect(ws.terminate).toHaveBeenCalledTimes(1);
                expect(hub.clients.has(id)).toBe(false);
                expect(warnSpy).toHaveBeenCalled();
            } finally {
                warnSpy.mockRestore();
            }
        });

        it('D2: broadcast with bufferedAmount below threshold (512 KiB) → normal send, no terminate', () => {
            const ws = makeBackpressureWs({ bufferedAmount: 512 * 1024 });
            const id = connect(hub, ws);
            sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
            hub.broadcast('t1', { type: 'task.demo', payload: {} });
            expect(ws.send).toHaveBeenCalledTimes(1);
            expect(ws.terminate).not.toHaveBeenCalled();
            expect(hub.clients.has(id)).toBe(true);
        });

        it('D3: broadcast when bufferedAmount is undefined (EventEmitter stub) → no crash, normal send', () => {
            const ws = makeBackpressureWs({}); // no bufferedAmount
            expect(ws.bufferedAmount).toBeUndefined();
            const id = connect(hub, ws);
            sendClientMessage(ws, { type: 'subscribe', taskId: 't1' });
            expect(() => hub.broadcast('t1', { type: 'task.demo', payload: {} })).not.toThrow();
            expect(ws.send).toHaveBeenCalledTimes(1);
            expect(ws.terminate).not.toHaveBeenCalled();
            expect(hub.clients.has(id)).toBe(true);
        });
    });
});
