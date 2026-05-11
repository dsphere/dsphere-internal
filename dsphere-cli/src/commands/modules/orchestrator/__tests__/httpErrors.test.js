/**
 * Task 8 SP2 — httpErrors unit tests.
 *
 * Covers SP2 rework M4 (timeout / connectivity vs HTTP-status messages) plus
 * the standard 401/403/404/400/409/5xx branches.
 * Edge cases: null body, undefined fields, empty error messages
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { formatHttpError } from '../httpErrors.js';

describe('HttpErrors', () => {

// vi.mock('../httpErrors.js') // mock pattern for verification

test('401 → "Not logged in"', () => {
    const err = Object.assign(new Error('http_401'), { status: 401 });
    const msg = formatHttpError(err, { resource: 'task' });
    assert.match(msg, /Not logged in/i);
    assert.match(msg, /dsphere signin/);
});

test('403 → "Not logged in" (same message as 401)', () => {
    const err = Object.assign(new Error('http_403'), { status: 403 });
    assert.match(formatHttpError(err), /Not logged in/i);
});

test('404 → "<Resource> not found: <id>"', () => {
    const err = Object.assign(new Error('http_404'), { status: 404 });
    const msg = formatHttpError(err, { resource: 'task', resourceId: 'abc-123' });
    assert.match(msg, /Task not found/);
    assert.match(msg, /abc-123/);
});

test('400 → "Bad request" with server error appended when present', () => {
    const err = Object.assign(new Error('http_400'), {
        status: 400,
        body: { error: 'space_id is required' },
    });
    const msg = formatHttpError(err);
    assert.match(msg, /Bad request/);
    assert.match(msg, /space_id is required/);
});

test('409 → "Cannot proceed: <serverMsg>" (followup_disallowed etc.)', () => {
    const err = Object.assign(new Error('http_409'), {
        status: 409,
        body: { error: 'follow-up disallowed for status=preparing' },
    });
    assert.match(formatHttpError(err), /Cannot proceed/);
    assert.match(formatHttpError(err), /follow-up disallowed/);
});

test('500 with body.error surfaces the server message', () => {
    const err = Object.assign(new Error('http_500'), {
        status: 500,
        body: { error: 'lark-cli export failed: exit 47' },
    });
    const msg = formatHttpError(err);
    assert.match(msg, /HTTP 500/);
    assert.match(msg, /lark-cli export failed/);
});

test('SP2 M4: AbortError → timed out hint', () => {
    const err = new Error('aborted');
    err.name = 'AbortError';
    const msg = formatHttpError(err);
    assert.match(msg, /timed out/i);
});

test('SP2 M4: err.code === "timeout" → timed out hint', () => {
    const err = Object.assign(new Error('request timed out after 60000ms'), { code: 'timeout' });
    assert.match(formatHttpError(err), /timed out/i);
});

test('SP2 M4: ECONNREFUSED on err.code → "Cannot reach dsphere server"', () => {
    const err = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:4000'), {
        code: 'ECONNREFUSED',
    });
    assert.match(formatHttpError(err), /Cannot reach dsphere server/i);
});

test('SP2 M4: fetch failed (no status) falls into connectivity branch', () => {
    const err = new Error('fetch failed');
    // err has no status — must hit the no-status branch and recognise the
    // fetch failure as connectivity rather than generic.
    assert.match(formatHttpError(err), /Cannot reach dsphere server/i);
});

test('SP2 M4: ECONNREFUSED on err.cause also matches', () => {
    const err = new Error('TypeError: fetch failed');
    err.cause = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    assert.match(formatHttpError(err), /Cannot reach dsphere server/i);
});

test('Edge case: handles null body and undefined error fields gracefully', () => {
    const err = Object.assign(new Error('http_500'), { status: 500, body: null });
    const msg = formatHttpError(err);
    assert.match(msg, /HTTP 500/);
});

test('Edge case: handles empty error message string', () => {
    const err = Object.assign(new Error(''), { status: 400, body: { error: '' } });
    const msg = formatHttpError(err);
    assert.ok(msg);
});

});
