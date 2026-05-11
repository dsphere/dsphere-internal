import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
    estimateExpectedItemCount,
    validateExtractedTableQuality
} from '../extractionQualityGate.js';
import {
    spotCheckExtractedRows,
    verifyExtractionResult
} from '../deferredBridgeExtractor.js';

jest.mock('../extractionQualityGate.js');
jest.mock('../deferredBridgeExtractor.js');

describe('estimateExpectedItemCount', () => {
    test('returns explicit count when provided', () => {
        const result = estimateExpectedItemCount({ explicitCount: 42 });
        assert.equal(result.count, 42);
        assert.equal(result.confidence, 'high');
        assert.equal(result.source, 'explicit');
    });

    test('counts h2 headings in markdown', () => {
        const md = '## A\nstuff\n## B\nstuff\n## C\nstuff\n## D\nstuff';
        const result = estimateExpectedItemCount({ markdownText: md });
        assert.equal(result.count, 4);
        assert.equal(result.confidence, 'medium');
        assert.equal(result.source, 'h2_headings');
    });

    test('counts h3 headings when h2 insufficient', () => {
        const md = '### X\n### Y\n### Z';
        const result = estimateExpectedItemCount({ markdownText: md });
        assert.equal(result.count, 3);
        assert.equal(result.source, 'h3_headings');
    });

    test('counts horizontal rules', () => {
        const md = 'block1\n---\nblock2\n---\nblock3';
        const result = estimateExpectedItemCount({ markdownText: md });
        assert.equal(result.count, 3);
        assert.equal(result.source, 'horizontal_rules');
    });

    test('parses JSON array length', () => {
        const json = JSON.stringify([{ a: 1 }, { a: 2 }, { a: 3 }, { a: 4 }]);
        const result = estimateExpectedItemCount({ markdownText: json, contentType: 'json' });
        assert.equal(result.count, 4);
        assert.equal(result.confidence, 'high');
        assert.equal(result.source, 'json_array_length');
    });

    test('returns zero for empty input', () => {
        const result = estimateExpectedItemCount({});
        assert.equal(result.count, 0);
        assert.equal(result.confidence, 'none');
    });

    test('uses dom compiler collection data when available', () => {
        const result = estimateExpectedItemCount({
            domCompilerJson: {
                metadata: { collectionsDetected: 1 },
                sections: [{ type: 'collection', children: [1, 2, 3, 4, 5] }]
            }
        });
        assert.equal(result.count, 5);
        assert.equal(result.confidence, 'high');
        assert.equal(result.source, 'dom_compiler_collection');
    });
});

describe('validateExtractedTableQuality with expectedItemCount', () => {
    test('passes when extracted count meets expected ratio', () => {
        const v = validateExtractedTableQuality({
            columns: ['Name'],
            rows: [['a'], ['b'], ['c'], ['d'], ['e']],
            requiredFields: [],
            minRows: 1,
            expectedItemCount: 10,
            expectedCountMinRatio: 0.4
        });
        assert.equal(v.valid, true);
        assert.equal(v.metrics.expected_count_ratio, 0.5);
    });

    test('fails when extracted count below expected ratio', () => {
        const v = validateExtractedTableQuality({
            columns: ['Name'],
            rows: [['a'], ['b']],
            requiredFields: [],
            minRows: 1,
            expectedItemCount: 100,
            expectedCountMinRatio: 0.4
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.some((e) => e.startsWith('item_count_below_expected')));
    });

    test('skips expected count check when expectedItemCount is zero', () => {
        const v = validateExtractedTableQuality({
            columns: ['Name'],
            rows: [['a']],
            requiredFields: [],
            minRows: 1,
            expectedItemCount: 0
        });
        assert.equal(v.valid, true);
        assert.equal(v.metrics.expected_count_ratio, undefined);
    });
});

describe('spotCheckExtractedRows', () => {
    test('passes when values found in source', () => {
        const result = spotCheckExtractedRows({
            columns: ['Name', 'City'],
            rows: [
                ['Acme Corp', 'New York'],
                ['Beta Inc', 'San Francisco']
            ],
            sourceText: 'Acme Corp is based in New York. Beta Inc operates from San Francisco.',
            sampleSize: 2
        });
        assert.equal(result.checked, 4);
        assert.equal(result.passed, 4);
        assert.equal(result.failed, 0);
        assert.equal(result.ratio, 1);
    });

    test('flags values not found in source', () => {
        const result = spotCheckExtractedRows({
            columns: ['Name', 'City'],
            rows: [['Acme Corp', 'Hallucinated City']],
            sourceText: 'Acme Corp is in New York.',
            sampleSize: 1
        });
        assert.equal(result.failed, 1);
        assert.ok(result.issues.some((i) => i.column === 'City'));
    });

    test('skips empty/short cells', () => {
        const result = spotCheckExtractedRows({
            columns: ['Name', 'Note'],
            rows: [['Acme Corp', '']],
            sourceText: 'Acme Corp',
            sampleSize: 1
        });
        assert.equal(result.checked, 1);
        assert.equal(result.passed, 1);
    });

    test('returns perfect ratio for empty input', () => {
        const result = spotCheckExtractedRows({ columns: [], rows: [], sourceText: '' });
        assert.equal(result.ratio, 1);
    });
});

describe('verifyExtractionResult', () => {
    test('passes with good data', () => {
        const md = '## Acme Corp\n- City: New York\n\n## Beta Inc\n- City: SF\n\n## Gamma LLC\n- City: LA';
        const v = verifyExtractionResult({
            columns: ['Name', 'City'],
            rows: [['Acme Corp', 'New York'], ['Beta Inc', 'SF'], ['Gamma LLC', 'LA']],
            sourceText: md,
            markdownText: md,
            contentType: 'markdown'
        });
        assert.equal(v.valid, true);
        assert.equal(v.errors.length, 0);
    });

    test('fails on row count below expected', () => {
        const md = '## A\n\n## B\n\n## C\n\n## D\n\n## E\n\n## F\n\n## G\n\n## H\n\n## I\n\n## J';
        const v = verifyExtractionResult({
            columns: ['Name'],
            rows: [['A'], ['B']],
            sourceText: md,
            markdownText: md,
            contentType: 'markdown',
            expectedCountMinRatio: 0.4
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.some((e) => e.startsWith('row_count_below_expected')));
        assert.equal(v.countEstimate.count, 10);
    });

    test('detects high empty cell density', () => {
        const v = verifyExtractionResult({
            columns: ['A', 'B', 'C', 'D'],
            rows: [['x', '', '', ''], ['y', '', '', '']],
            sourceText: 'x y',
            maxEmptyCellDensity: 0.5
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.some((e) => e.startsWith('high_empty_cell_density')));
    });
});
