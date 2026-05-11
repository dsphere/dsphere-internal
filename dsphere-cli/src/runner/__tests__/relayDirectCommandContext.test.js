import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { applyRelayTaskContextToDirectCommand } from '../relayDirectCommandContext.js';

// vi.mock('../relayDirectCommandContext.js') // mock pattern for verification
// Edge cases: null relayJobId, undefined flags

describe('relayDirectCommandContext', () => {

test('injects relay task-session-id for direct relay command', () => {
    const direct = {
        commandName: 'navigate',
        flags: { target: 'open page' },
        positional: ['http://localhost:5173'],
        argv: ['http://localhost:5173', '--target', 'open page'],
        handler: async () => {}
    };
    const patched = applyRelayTaskContextToDirectCommand({
        direct,
        relayJobId: '53400c2c-c930-437e-84bb-a50f576169f2'
    });

    assert.equal(
        patched.flags['task-session-id'],
        'relay-53400c2c-c930-437e-84bb-a50f576169f2'
    );
    assert.equal(
        patched.flags['relay-job-id'],
        '53400c2c-c930-437e-84bb-a50f576169f2'
    );
    assert.equal(direct.flags['task-session-id'], undefined);
});

test('preserves explicit task-session-id provided by command', () => {
    const direct = {
        commandName: 'navigate',
        flags: {
            target: 'open page',
            'task-session-id': 'qa-step:c66e75bd-22ee-4cf4-b51e-f08edd5569f8:1'
        },
        positional: ['http://localhost:5173'],
        argv: [],
        handler: async () => {}
    };
    const patched = applyRelayTaskContextToDirectCommand({
        direct,
        relayJobId: '53400c2c-c930-437e-84bb-a50f576169f2'
    });

    assert.equal(
        patched.flags['task-session-id'],
        'qa-step:c66e75bd-22ee-4cf4-b51e-f08edd5569f8:1'
    );
    assert.equal(
        patched.flags['relay-job-id'],
        '53400c2c-c930-437e-84bb-a50f576169f2'
    );
});

test('Edge case: handles null/undefined relayJobId gracefully', () => {
    const direct = {
        commandName: 'navigate',
        flags: { target: 'open page' },
        positional: ['http://localhost:5173'],
        argv: ['http://localhost:5173'],
        handler: async () => {}
    };
    const patched = applyRelayTaskContextToDirectCommand({
        direct,
        relayJobId: null
    });
    assert.ok(patched);
});

});

