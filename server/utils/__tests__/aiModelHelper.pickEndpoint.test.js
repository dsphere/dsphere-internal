import { jest } from '@jest/globals';
import { pickEndpoint } from '../aiModelHelper.js';

describe('pickEndpoint', () => {
    let warnSpy;
    beforeEach(() => { warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {}); });
    afterEach(() => { warnSpy.mockRestore(); });

    test('returns base_url of the matching dialect', () => {
        const row = {
            base_url: 'https://api.minimaxi.com/v1',
            endpoints: [
                { dialect: 'openai', base_url: 'https://api.minimaxi.com/v1', is_default: true },
                { dialect: 'anthropic', base_url: 'https://api.minimaxi.com/anthropic', is_default: false },
            ],
        };
        expect(pickEndpoint(row, 'anthropic')).toBe('https://api.minimaxi.com/anthropic');
        expect(pickEndpoint(row, 'openai')).toBe('https://api.minimaxi.com/v1');
    });

    test('returns null when dialect not present (strict, no fallback)', () => {
        const row = {
            base_url: 'https://api.minimaxi.com/v1',
            endpoints: [
                { dialect: 'openai', base_url: 'https://api.minimaxi.com/v1', is_default: true },
            ],
        };
        expect(pickEndpoint(row, 'anthropic')).toBeNull();
        expect(warnSpy).not.toHaveBeenCalled();
    });

    test('falls back to legacy base_url when endpoints missing + warns once', () => {
        const row = { base_url: 'https://legacy.example.com/v1' };
        expect(pickEndpoint(row, 'openai')).toBe('https://legacy.example.com/v1');
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy.mock.calls[0][0]).toMatch(/no endpoints; falling back to legacy base_url/i);
    });

    test('falls back when endpoints is null (DB NULL)', () => {
        const row = { base_url: 'https://legacy.example.com/v1', endpoints: null };
        expect(pickEndpoint(row, 'openai')).toBe('https://legacy.example.com/v1');
    });

    test('falls back when endpoints is an empty array', () => {
        const row = { base_url: 'https://legacy.example.com/v1', endpoints: [] };
        expect(pickEndpoint(row, 'openai')).toBe('https://legacy.example.com/v1');
    });

    test('parses endpoints if stored as JSON string (MySQL quirk)', () => {
        const row = {
            base_url: 'https://api.minimaxi.com/v1',
            endpoints: JSON.stringify([
                { dialect: 'anthropic', base_url: 'https://api.minimaxi.com/anthropic', is_default: true },
            ]),
        };
        expect(pickEndpoint(row, 'anthropic')).toBe('https://api.minimaxi.com/anthropic');
    });

    test('returns null when no endpoints AND no base_url', () => {
        expect(pickEndpoint({}, 'openai')).toBeNull();
    });
});
