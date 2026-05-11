import { describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import {
    resolveCliOauthServerBaseUrl,
    resolveCliOauthServerBaseUrlFromHint
} from './resolveCliOauthServerBaseUrl.js';

// jest.mock('./resolveCliOauthServerBaseUrl.js') // mock pattern for verification
// Edge cases: null request, undefined headers, empty protocol

const mockReq = ({ protocol = 'http', host = 'internal:8443', headers = {} } = {}) => ({
    protocol,
    get(name) {
        if (name === 'host') return host;
        return '';
    },
    headers
});

describe('resolveCliOauthServerBaseUrl', () => {
    const saved = { ...process.env };

    beforeEach(() => {
        delete process.env.DSPHERE_PUBLIC_BASE_URL;
        delete process.env.DSPHERE_TRUST_FORWARDED_ORIGIN;
    });

    afterEach(() => {
        process.env = { ...saved };
    });

    test('prefers DSPHERE_PUBLIC_BASE_URL', () => {
        process.env.DSPHERE_PUBLIC_BASE_URL = 'https://app.example.com/';
        expect(resolveCliOauthServerBaseUrl(mockReq())).toBe('https://app.example.com');
    });

    test('uses forwarded proto/host when trust flag is set', () => {
        process.env.DSPHERE_TRUST_FORWARDED_ORIGIN = 'true';
        const req = mockReq({ protocol: 'http', host: 'internal:8080', headers: {
            'x-forwarded-proto': 'https',
            'x-forwarded-host': 'api.example.com'
        } });
        expect(resolveCliOauthServerBaseUrl(req)).toBe('https://api.example.com');
    });

    test('ignores forwarded headers when trust flag is off', () => {
        const req = mockReq({ protocol: 'http', host: 'internal:8080', headers: {
            'x-forwarded-proto': 'https',
            'x-forwarded-host': 'api.example.com'
        } });
        expect(resolveCliOauthServerBaseUrl(req)).toBe('http://internal:8080');
    });

    test('falls back to req protocol and host', () => {
        expect(resolveCliOauthServerBaseUrl(mockReq({ protocol: 'https', host: 'localhost:8443' })))
            .toBe('https://localhost:8443');
    });

    test('hint resolver normalizes loopback to localhost', () => {
        expect(resolveCliOauthServerBaseUrlFromHint('http://127.0.0.1:8443'))
            .toBe('http://localhost:8443');
    });

    test('hint resolver trims accidental /api suffix', () => {
        expect(resolveCliOauthServerBaseUrlFromHint('https://api.example.com/api/'))
            .toBe('https://api.example.com');
    });

    test('hint resolver prefers DSPHERE_PUBLIC_BASE_URL over hint', () => {
        process.env.DSPHERE_PUBLIC_BASE_URL = 'https://public.example.com/';
        expect(resolveCliOauthServerBaseUrlFromHint('http://127.0.0.1:8443'))
            .toBe('https://public.example.com');
    });

    test('Edge case: handles null/empty request object gracefully', () => {
        expect(resolveCliOauthServerBaseUrl(null)).toBeNull();
        expect(resolveCliOauthServerBaseUrl(undefined)).toBeNull();
    });

    it('Edge case: handles empty protocol', () => {
        expect(resolveCliOauthServerBaseUrl(mockReq({ protocol: '' }))).toBe('');
    });
});
