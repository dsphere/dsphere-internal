import { describe, test, expect, jest } from '@jest/globals';
import { extractPrimaryPageUrl, suggestWebExtractCommands } from './webCliPlannerHeuristics.js';

jest.mock('../../../config/index.js');

describe('webCliPlannerHeuristics', () => {
    test('extractPrimaryPageUrl handles https and hash routes', () => {
        const u = 'https://www.in-cosmetics.com/global/en-gb/exhibitor-directory.html#/';
        const text = `page:${u}`;
        expect(extractPrimaryPageUrl(text)).toBe(u);
    });

    test('suggestWebExtractCommands matches exhibitor CSV export style prompts', () => {
        const text =
            'extract all Exhibitor data into a csv file in web page:https://www.in-cosmetics.com/global/en-gb/exhibitor-directory.html#/';
        const cmds = suggestWebExtractCommands(text, { now: 17 });
        expect(cmds).toHaveLength(1);
        expect(cmds[0]).toContain('dsphere web-extract');
        expect(cmds[0]).toContain('https://www.in-cosmetics.com/global/en-gb/exhibitor-directory.html#/');
        expect(cmds[0]).toContain('exports/web-extract-17.csv');
    });

    test('suggestWebExtractCommands returns empty without csv keyword', () => {
        expect(suggestWebExtractCommands('open https://example.com')).toEqual([]);
    });

    test('suggestWebExtractCommands returns empty without URL', () => {
        expect(suggestWebExtractCommands('extract all rows to csv from the current page')).toEqual([]);
    });
});
