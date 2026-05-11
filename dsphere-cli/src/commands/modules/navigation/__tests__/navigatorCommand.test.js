import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    parseReplayAssertionsFromFlags,
    parseReplayBaseUrlOverrideFromFlags,
    parseReplayStepOverridesFromFlags
} from '../navigatorCommand.parsers.js';

jest.mock('../navigatorCommand.parsers.js');

describe('navigatorCommand assertion flag parser', () => {
    it('parses assertions from base64 payload', () => {
        const encoded = Buffer.from(
            JSON.stringify({
                assertionsVersion: 1,
                assertions: [{ id: 'url-target', type: 'url', operator: 'includes', expected: '/customers' }]
            }),
            'utf8'
        ).toString('base64');
        const parsed = parseReplayAssertionsFromFlags({ 'assertions-b64': encoded });
        assert.equal(parsed?.assertionsVersion, 1);
        assert.equal(parsed?.assertions?.length, 1);
        assert.equal(parsed?.assertions?.[0]?.id, 'url-target');
    });

    it('parses assertions from inline json payload', () => {
        const parsed = parseReplayAssertionsFromFlags({
            assertions: JSON.stringify({
                assertionsVersion: 1,
                assertions: [{ id: 'title-target', type: 'title', operator: 'equals', expected: 'Dashboard' }]
            })
        });
        assert.equal(parsed?.assertions?.[0]?.type, 'title');
    });

    it('throws for malformed assertions payload', () => {
        assert.throws(
            () => parseReplayAssertionsFromFlags({ 'assertions-b64': '%%%invalid%%%' }),
            /Invalid --assertions payload/
        );
        assert.throws(
            () => parseReplayAssertionsFromFlags({ assertions: '[]' }),
            /Invalid --assertions payload/
        );
    });
});

describe('navigatorCommand replay-step-overrides parser', () => {
    it('parses replay step overrides from base64 payload', () => {
        const encoded = Buffer.from(
            JSON.stringify([
                { stepOrder: 2, description: 'Type customer name' },
                { stepOrder: 4, deleted: true }
            ]),
            'utf8'
        ).toString('base64');
        const parsed = parseReplayStepOverridesFromFlags({ 'replay-step-overrides-b64': encoded });
        assert.equal(parsed.length, 2);
        assert.equal(parsed[0]?.stepOrder, 2);
        assert.equal(parsed[1]?.deleted, true);
    });

    it('throws for malformed replay step overrides payload', () => {
        assert.throws(
            () => parseReplayStepOverridesFromFlags({ 'replay-step-overrides-b64': '%%%invalid%%%' }),
            /Invalid --replay-step-overrides payload/
        );
        assert.throws(
            () => parseReplayStepOverridesFromFlags({ 'replay-step-overrides': '{}' }),
            /Invalid --replay-step-overrides payload/
        );
    });
});

describe('navigatorCommand base-url-override parser', () => {
    it('normalizes override domain and keeps protocol', () => {
        assert.equal(
            parseReplayBaseUrlOverrideFromFlags({ 'base-url-override': 'staging.example.test:8443' }),
            'https://staging.example.test:8443'
        );
        assert.equal(
            parseReplayBaseUrlOverrideFromFlags({ 'base-url-override': 'http://internal.example.test' }),
            'http://internal.example.test'
        );
    });

    it('throws when override includes path/query/hash', () => {
        assert.throws(
            () => parseReplayBaseUrlOverrideFromFlags({ 'base-url-override': 'https://example.test/path' }),
            /Invalid --base-url-override value/
        );
        assert.throws(
            () => parseReplayBaseUrlOverrideFromFlags({ 'base-url-override': 'https://example.test?x=1' }),
            /Invalid --base-url-override value/
        );
    });
});
