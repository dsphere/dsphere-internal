import { jest, describe, test, expect } from '@jest/globals';
import {
    segmentBlocksFromStructuredText,
    inferExtractionColumns
} from '../../../modules/dsphere_cli/extension/dspherecli.extensionDeterministicExtract.js';

jest.mock('../../../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

describe('extensionDeterministicExtract helpers', () => {
    test('segmentBlocksFromStructuredText splits on newline-separated dash rules', () => {
        const text = 'block one\n---\nblock two\n----\nblock three';
        const blocks = segmentBlocksFromStructuredText(text);
        expect(blocks).toEqual(['block one', 'block two', 'block three']);
    });

    test('segmentBlocksFromStructuredText splits on bracket headings when no --- delimiter', () => {
        const text = '[Item A]\nline one\n[Beta inc]\nline two';
        const blocks = segmentBlocksFromStructuredText(text);
        expect(blocks).toEqual(['[Item A]\nline one', '[Beta inc]\nline two']);
    });

    test('segmentBlocksFromStructuredText returns single block when no separator', () => {
        expect(segmentBlocksFromStructuredText('only one')).toEqual(['only one']);
        expect(segmentBlocksFromStructuredText('   ')).toEqual([]);
    });

    test('inferExtractionColumns prefers extractionSchema.columns', () => {
        const cols = inferExtractionColumns(
            { extractionSchema: { columns: ['a', 'b'] } },
            'any goal'
        );
        expect(cols).toEqual(['a', 'b']);
    });

    test('inferExtractionColumns uses wide exhibitor schema for directory export goals', () => {
        const cols = inferExtractionColumns(
            {},
            'export exhibitors from directory to csv'
        );
        expect(cols[0]).toBe('name');
        expect(cols).toContain('logo_url');
        expect(cols).toContain('email');
    });

    test('handles empty goal string', () => {
        const cols = inferExtractionColumns({}, '');
        expect(Array.isArray(cols)).toBe(true);
    });

    test('handles null extractionSchema', () => {
        const cols = inferExtractionColumns(null, 'export to csv');
        expect(Array.isArray(cols)).toBe(true);
    });

    test('handles empty text in segmentBlocksFromStructuredText', () => {
        expect(segmentBlocksFromStructuredText('')).toEqual([]);
    });
});
