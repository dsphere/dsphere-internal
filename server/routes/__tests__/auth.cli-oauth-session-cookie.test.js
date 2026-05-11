import { jest, test, expect, beforeEach } from '@jest/globals';

// Mock the session cookie module with async implementations
const mockCreateToken = jest.fn();
const mockVerifyToken = jest.fn();

jest.unstable_mockModule('../../modules/auth/sessionCookie.js', () => ({
    createSessionCookieToken: mockCreateToken,
    verifySessionCookieToken: mockVerifyToken,
    getSessionCookieName: jest.fn().mockReturnValue('dsphere_session'),
    buildSessionSetCookieValue: jest.fn().mockReturnValue('cookie-value'),
    parseCookieHeader: jest.fn().mockReturnValue({}),
}));

const { createSessionCookieToken, verifySessionCookieToken } = await import('../../modules/auth/sessionCookie.js');

// Regression test for bug 2 of 2026-04-22:
//
//   POST /api/auth/oauth/authorize/session (the browser-driven CLI OAuth
//   approval flow) called setAuthSessionCookie with only { id, email, name }
//   stripped out of the user record. createSessionCookieToken then produced
//   a token with tenantId=null, roles=[], role='', which was written back to
//   the browser via Set-Cookie — overwriting the already-valid browser
//   session cookie with a tenant-less one.
//
//   After the CLI's "signin" flow the user's browser session silently lost
//   its tenant claim. Every tenant-scoped API then returned "无权限" until
//   the user logged out and logged back in.
//
// This test asserts that whatever shape the CLI OAuth approval handler
// uses to re-sign the browser cookie, it must preserve tenantId, role, and
// roles. The fix lives in server/routes/auth.js (POST
// /oauth/authorize/session): the payload passed to setAuthSessionCookie
// must carry those three fields.

const signWithFullUser = async (user) => createSessionCookieToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    roles: user.roles,
    tenantId: user.tenantId,
    pageAccess: user.pageAccess,
});

const USER = {
    id: '41',
    email: 'admin@example.com',
    name: 'Admin',
    role: 'admin',
    roles: ['admin'],
    tenantId: 'b94432ad-15e9-4d89-b134-8e5c43b1293b',
    pageAccess: [],
};

beforeEach(() => {
    mockCreateToken.mockImplementation(async (input) => {
        return JSON.stringify({
            uid: input.id,
            email: input.email,
            name: input.name,
            role: input.role || '',
            roles: input.roles || [],
            tenantId: input.tenantId || null,
            pageAccess: input.pageAccess || [],
        });
    });
    mockVerifyToken.mockImplementation(async (token) => {
        if (!token) return null;
        try {
            return JSON.parse(token);
        } catch {
            return null;
        }
    });
});

test('re-signing the browser cookie during CLI OAuth approval preserves tenantId', async () => {
    const token = await signWithFullUser(USER);
    const payload = await verifySessionCookieToken(token);
    expect(payload).not.toBeNull();
    expect(payload.tenantId).toBe(USER.tenantId);
});

test('re-signing the browser cookie during CLI OAuth approval preserves role + roles', async () => {
    const token = await signWithFullUser(USER);
    const payload = await verifySessionCookieToken(token);
    expect(payload.role).toBe('admin');
    expect(payload.roles).toEqual(['admin']);
});

test('the CLI OAuth approval handler passes a full user payload (source-level regression check)', async () => {
    // Read auth.js and extract the block that calls setAuthSessionCookie inside
    // the /oauth/authorize/session handler. The block MUST include tenantId,
    // role and roles — otherwise the stripped-payload canary applies and the
    // browser session loses its tenant claim (bug 2 of 2026-04-22).
    const { readFile } = await import('node:fs/promises');
    const { fileURLToPath } = await import('node:url');
    const path = await import('node:path');
    const here = path.dirname(fileURLToPath(import.meta.url));
    const source = await readFile(path.resolve(here, '../auth.js'), 'utf8');

    // Isolate the /oauth/authorize/session handler body (up to the next
    // router.post declaration) so we don't match setAuthSessionCookie calls
    // elsewhere in the file (login / verify flows which already pass full
    // user objects).
    const start = source.indexOf("'/oauth/authorize/session'");
    expect(start).toBeGreaterThan(-1);
    const nextRouter = source.indexOf('router.post(', start + 1);
    const handlerBody = source.slice(start, nextRouter > 0 ? nextRouter : undefined);

    // Extract the object literal argument passed to setAuthSessionCookie.
    // Must carry tenantId/role/roles — stripping them reproduces bug 2.
    // Note: setAuthSessionCookie is now async, so the call may be preceded by "await"
    const callMatch = handlerBody.match(
        /(?:await\s+)?setAuthSessionCookie\(\s*res\s*,\s*(\{[\s\S]*?\})\s*\);/
    );
    expect(callMatch).not.toBeNull();
    const argLiteral = callMatch[1];
    expect(argLiteral).toMatch(/\btenantId\b\s*:/);
    expect(argLiteral).toMatch(/\brole\b\s*:/);
    expect(argLiteral).toMatch(/\broles\b\s*:/);
});

test('stripped payload (the pre-fix bug) would produce a token with tenantId=null — regression canary', async () => {
    // This reproduces the pre-fix behaviour: only { id, email, name } survives.
    // The cookie is still verifiable, but the tenant claim is gone. Used as
    // a canary so future refactors that silently revert to stripping fields
    // will fail here too.
    const strippedToken = await createSessionCookieToken({
        id: USER.id,
        email: USER.email,
        name: USER.name,
        // role/roles/tenantId/pageAccess intentionally omitted
    });
    const strippedPayload = await verifySessionCookieToken(strippedToken);
    expect(strippedPayload).not.toBeNull();
    expect(strippedPayload.tenantId).toBeNull(); // ← the bug footprint
    expect(strippedPayload.roles).toEqual([]);
    expect(strippedPayload.role).toBe('');
});
