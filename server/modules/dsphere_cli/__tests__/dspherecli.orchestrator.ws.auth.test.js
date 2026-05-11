/**
 * dspherecli.orchestrator.ws — auth hardening integration tests (Task 5 / FU-T5-03)
 *
 * These tests exercise the real WebSocketServer upgrade path that verifyClient
 * guards — something the unit suite in dspherecli.orchestrator.ws.test.js
 * cannot cover because it calls hub.handleConnection(ws) directly and bypasses
 * the upgrade.
 *
 * Covered:
 *   E1. attach with auth ENABLED — ws client connecting without a session
 *       cookie receives an HTTP 401 and never reaches the 'open' event.
 *   E2. attach with auth ENABLED — ws client with a valid session cookie
 *       opens successfully and is registered in hub.clients with
 *       client.auth === { userId, tenantId }.
 *   E3. attach with auth ENABLED — ws client with a tampered cookie token is
 *       rejected with HTTP 401.
 *   E4. attach with auth DISABLED (DSPHERE_WS_AUTH_DISABLED=1) — ws client
 *       without a cookie still opens; client.auth === null (dev escape
 *       hatch).
 *
 * Each test spins up its own http.Server bound to an ephemeral port, attaches
 * a fresh hub, runs the assertion, then tears everything down in afterEach.
 * The suite is in a separate file from the unit tests to keep the
 * EventEmitter-stub based mocks there from colliding with the real ws.WebSocket
 * instances used here.
 */

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import http from 'http';
import WebSocket from 'ws';

// Mock tenant signing key to avoid DB access
jest.unstable_mockModule('../../auth/tenantSigningKey.js', () => ({
    getTenantSessionSigningKey: jest.fn().mockResolvedValue(Buffer.alloc(32, 'test-signing-key')),
}));

const { DsphereWsHub } = await import('../orchestrator/dspherecli.orchestrator.ws.js');
const {
    createSessionCookieToken,
    getSessionCookieName,
} = await import('../../auth/sessionCookie.js');

// Start an http server on an ephemeral port, attach the hub, resolve with
// { server, hub, port }. Caller is responsible for closing server + hub.wss.
const startServer = () => new Promise((resolve, reject) => {
    const hub = new DsphereWsHub();
    const server = http.createServer((_req, res) => {
        res.writeHead(404);
        res.end();
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
        hub.attach(server);
        const { port } = server.address();
        resolve({ server, hub, port });
    });
});

// Wait for a terminal event on a ws client within the timeout, returning
// `{ kind: 'open' }`, `{ kind: 'error', err }`, or
// `{ kind: 'unexpectedResponse', statusCode, statusMessage }`.
//
// We keep a permanent no-op 'error' listener attached to the client for the
// whole test body so that a late error emitted by ws during teardown (eg.
// terminate() on an already-closed socket) is handled and does not surface
// as Jest's "Unhandled error" noise.
const awaitConnectOutcome = (client, timeoutMs = 2000) => {
    // Install a permanent swallow-errors listener BEFORE the resolvers.
    client.on('error', () => { /* swallow — test body asserts via outcome */ });
    return new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
            if (!settled) { settled = true; resolve({ kind: 'timeout' }); }
        }, timeoutMs);
        const done = (outcome) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(outcome);
        };
        client.once('open', () => done({ kind: 'open' }));
        // We do NOT use once('error') as the decider because the permanent
        // listener above is attached first — instead add a 2nd listener that
        // reads the first error.
        client.on('error', (err) => done({ kind: 'error', err }));
        // ws client emits 'unexpected-response' for non-101 HTTP responses
        // (like our 401). It surfaces the IncomingMessage directly.
        client.once('unexpected-response', (_req, res) => {
            done({ kind: 'unexpectedResponse', statusCode: res.statusCode, statusMessage: res.statusMessage });
        });
    });
};

// Safely close a client that may or may not still be open. Swallow any
// teardown errors and the post-close 'error' events the ws lib may emit.
const safeTerminate = (client) => {
    try { client.removeAllListeners('unexpected-response'); } catch { /* ignore */ }
    // Ensure there is at least one 'error' listener while terminate runs so
    // node does not crash on an unhandled error.
    client.on('error', () => { /* ignore */ });
    try { client.terminate(); } catch { /* ignore */ }
};

// Snapshot + restore the DSPHERE_WS_AUTH_DISABLED env var around each test
// so no test leaks its env onto the next.
let originalWsAuthDisabled;

describe('DsphereWsHub — /ws/dsphere auth upgrade (Task 5 FU-T5-03)', () => {
    let server = null;
    let hub = null;
    let port = null;

    beforeEach(() => {
        originalWsAuthDisabled = process.env.DSPHERE_WS_AUTH_DISABLED;
        // Default: auth ENABLED. Individual tests flip to disabled explicitly.
        delete process.env.DSPHERE_WS_AUTH_DISABLED;
        // Ensure env-based session secret is set for tests
        process.env.AUTH_SESSION_SECRET = 'test-session-secret-for-ws-auth';
    });

    afterEach(async () => {
        if (hub?.wss) {
            await new Promise((r) => hub.wss.close(() => r()));
        }
        if (server) {
            await new Promise((r) => server.close(() => r()));
        }
        server = null;
        hub = null;
        port = null;
        if (originalWsAuthDisabled === undefined) {
            delete process.env.DSPHERE_WS_AUTH_DISABLED;
        } else {
            process.env.DSPHERE_WS_AUTH_DISABLED = originalWsAuthDisabled;
        }
    });

    it('E1: auth enabled — ws client without cookie receives HTTP 401', async () => {
        ({ server, hub, port } = await startServer());
        const client = new WebSocket(`ws://127.0.0.1:${port}/ws/dsphere`);
        const outcome = await awaitConnectOutcome(client);
        // ws may surface the 401 as either 'unexpected-response' OR 'error'
        // depending on timing; accept both with statusCode assertion.
        if (outcome.kind === 'unexpectedResponse') {
            expect(outcome.statusCode).toBe(401);
        } else if (outcome.kind === 'error') {
            // error message typically contains 'Unexpected server response: 401'
            expect(String(outcome.err?.message || '')).toMatch(/401/);
        } else {
            throw new Error(`expected 401 rejection, got ${JSON.stringify(outcome)}`);
        }
        // Hub must NOT have registered the client.
        expect(hub.clients.size).toBe(0);
        safeTerminate(client);
    });

    it('E2: auth enabled — ws client with valid session cookie opens and client.auth is populated', async () => {
        ({ server, hub, port } = await startServer());
        // Build a valid session token matching the REST cookie contract.
        // createSessionCookieToken is now async
        const token = await createSessionCookieToken({
            userId: '42',
            email: 'tester@example.com',
            name: 'tester',
            tenantId: 'T-A',
        });
        const cookieHeader = `${getSessionCookieName()}=${encodeURIComponent(token)}`;
        const client = new WebSocket(`ws://127.0.0.1:${port}/ws/dsphere`, {
            headers: { Cookie: cookieHeader },
        });
        const outcome = await awaitConnectOutcome(client);
        expect(outcome.kind).toBe('open');
        // Let the connection event settle on the server side.
        await new Promise((r) => setTimeout(r, 50));
        expect(hub.clients.size).toBe(1);
        const [, rec] = [...hub.clients.entries()][0];
        expect(rec.auth).toBeTruthy();
        expect(rec.auth.tenantId).toBe('T-A');
        // uid survives the round-trip — the cookie payload stores it as a
        // trimmed string, so compare via String().
        expect(String(rec.auth.userId)).toBe('42');
        safeTerminate(client);
    });

    it('E3: auth enabled — tampered cookie token is rejected with HTTP 401', async () => {
        ({ server, hub, port } = await startServer());
        const goodToken = await createSessionCookieToken({ userId: '1', tenantId: 'T-A' });
        // Flip a signature byte to force verifySessionCookieToken to return null.
        // Note: v2 format is v2:{tenantId}:{payload}.{sig}
        const lastDotIdx = goodToken.lastIndexOf('.');
        const signature = goodToken.slice(lastDotIdx + 1);
        const prefix = goodToken.slice(0, lastDotIdx + 1);
        const badSig = signature.slice(0, -1) + (signature.endsWith('A') ? 'B' : 'A');
        const tamperedToken = `${prefix}${badSig}`;
        const cookieHeader = `${getSessionCookieName()}=${encodeURIComponent(tamperedToken)}`;
        const client = new WebSocket(`ws://127.0.0.1:${port}/ws/dsphere`, {
            headers: { Cookie: cookieHeader },
        });
        const outcome = await awaitConnectOutcome(client);
        if (outcome.kind === 'unexpectedResponse') {
            expect(outcome.statusCode).toBe(401);
        } else if (outcome.kind === 'error') {
            expect(String(outcome.err?.message || '')).toMatch(/401/);
        } else {
            throw new Error(`expected 401 rejection, got ${JSON.stringify(outcome)}`);
        }
        expect(hub.clients.size).toBe(0);
        safeTerminate(client);
    });

    it('E4: DSPHERE_WS_AUTH_DISABLED=1 — ws client without cookie connects; client.auth === null', async () => {
        process.env.DSPHERE_WS_AUTH_DISABLED = '1';
        ({ server, hub, port } = await startServer());
        const client = new WebSocket(`ws://127.0.0.1:${port}/ws/dsphere`);
        const outcome = await awaitConnectOutcome(client);
        expect(outcome.kind).toBe('open');
        await new Promise((r) => setTimeout(r, 50));
        expect(hub.clients.size).toBe(1);
        const [, rec] = [...hub.clients.entries()][0];
        expect(rec.auth).toBeNull();
        safeTerminate(client);
    });
});
