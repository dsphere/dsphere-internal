import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
    validateExtractedTableQuality,
    validateExtractedRecordQuality,
    validateListingProbeAcceptance,
    summarizeCrawlCoverage,
    shouldDeferToCliExtraction,
    EXTRACTION_STRATEGY
} from '../extractionQualityGate.js';

jest.mock('../extractionQualityGate.js');

describe('extractionQualityGate', () => {
    test('validateExtractedTableQuality fails on empty columns', () => {
        const v = validateExtractedTableQuality({
            columns: [],
            rows: [['a']],
            requiredFields: [],
            minRows: 1,
            minFieldCoverage: 0.15
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.includes('columns_empty'));
    });

    test('validateExtractedTableQuality fails when rows below minRows', () => {
        const v = validateExtractedTableQuality({
            columns: ['A'],
            rows: [],
            requiredFields: [],
            minRows: 1,
            minFieldCoverage: 0.15
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.some((e) => e.startsWith('item_count_below_threshold')));
    });

    test('validateExtractedTableQuality fails on missing required field column', () => {
        const v = validateExtractedTableQuality({
            columns: ['X'],
            rows: [['1']],
            requiredFields: ['Name'],
            minRows: 1,
            minFieldCoverage: 0.15
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.some((e) => e.startsWith('required_field_missing')));
    });

    test('validateExtractedTableQuality fails on low field coverage', () => {
        const v = validateExtractedTableQuality({
            columns: ['Name'],
            rows: [[''], [''], ['x']],
            requiredFields: ['Name'],
            minRows: 1,
            minFieldCoverage: 0.5
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.some((e) => e.startsWith('required_field_low_coverage')));
    });

    test('validateExtractedTableQuality passes for good table', () => {
        const v = validateExtractedTableQuality({
            columns: ['Name'],
            rows: [['a'], ['b']],
            requiredFields: ['Name'],
            minRows: 1,
            minFieldCoverage: 0.15
        });
        assert.equal(v.valid, true);
        assert.equal(v.metrics.item_count, 2);
    });

    test('shouldDeferToCliExtraction defers when required fields specified', () => {
        const d = shouldDeferToCliExtraction({
            columns: ['A', 'B'],
            rows: [[1, 2]],
            requiredFields: ['Email']
        });
        assert.equal(d.defer, true);
        assert.equal(d.reason, 'goal_specifies_required_fields');
    });

    test('shouldDeferToCliExtraction defers when many columns', () => {
        const d = shouldDeferToCliExtraction({
            columns: ['a', 'b', 'c', 'd', 'e', 'f'],
            rows: [[1, 2, 3, 4, 5, 6]],
            requiredFields: []
        });
        assert.equal(d.defer, true);
        assert.equal(d.reason, 'table_wider_than_extension_threshold');
    });

    test('shouldDeferToCliExtraction allows narrow schema-free tables', () => {
        const d = shouldDeferToCliExtraction({
            columns: ['a', 'b'],
            rows: [[1, 2]],
            requiredFields: []
        });
        assert.equal(d.defer, false);
        assert.equal(d.reason, 'extension_emit_allowed');
    });

    test('validateExtractedTableQuality fuzzy-matches column with typo in required field', () => {
        const v = validateExtractedTableQuality({
            columns: ['Exhibitor Name', 'Website'],
            rows: [['ACME', 'https://acme.test'], ['Beta', 'https://beta.test']],
            requiredFields: ['exhibotor name'],
            minRows: 1,
            minFieldCoverage: 0.5
        });
        assert.equal(v.valid, true);
        const coverageKeys = Object.keys(v.metrics.required_field_coverage);
        assert.ok(coverageKeys.some((k) => k.includes('exhibotor name')));
        const coverageVal = Object.values(v.metrics.required_field_coverage)[0];
        assert.equal(coverageVal, 1);
    });

    test('validateExtractedTableQuality fuzzy-matches column with typo in column name', () => {
        const v = validateExtractedTableQuality({
            columns: ['Exhibotor Name', 'Website URL'],
            rows: [['ACME', 'https://acme.test']],
            requiredFields: ['exhibitor name'],
            minRows: 1,
            minFieldCoverage: 0.5
        });
        assert.equal(v.valid, true);
    });

    test('validateExtractedTableQuality fuzzy-matches "detail page adress" to "detail page address"', () => {
        const v = validateExtractedTableQuality({
            columns: ['Name', 'Detail Page Address'],
            rows: [['ACME', 'https://acme.test/detail']],
            requiredFields: ['detail page adress'],
            minRows: 1,
            minFieldCoverage: 0.5
        });
        assert.equal(v.valid, true);
    });

    test('validateExtractedTableQuality does not fuzzy-match completely unrelated fields', () => {
        const v = validateExtractedTableQuality({
            columns: ['Revenue', 'Country'],
            rows: [['1M', 'US']],
            requiredFields: ['exhibitor name'],
            minRows: 1,
            minFieldCoverage: 0.5
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.some((e) => e.startsWith('required_field_missing:exhibitor name')));
    });

    test('validateExtractedTableQuality exact match takes priority over fuzzy', () => {
        const v = validateExtractedTableQuality({
            columns: ['Name', 'Exhibitor Name'],
            rows: [['alias', 'ACME']],
            requiredFields: ['exhibitor name'],
            minRows: 1,
            minFieldCoverage: 0.5
        });
        assert.equal(v.valid, true);
        const keys = Object.keys(v.metrics.required_field_coverage);
        assert.ok(keys.includes('exhibitor name'));
        assert.equal(v.metrics.required_field_coverage['exhibitor name'], 1);
    });

    test('EXTRACTION_STRATEGY values are stable strings', () => {
        assert.equal(EXTRACTION_STRATEGY.EXTENSION_EMIT_EXTRACTED_DATA, 'extension_emit_extracted_data');
        assert.equal(EXTRACTION_STRATEGY.PLANNER_BYPASSED_MARKDOWN_FIRST, 'planner_bypassed_markdown_first');
        assert.equal(EXTRACTION_STRATEGY.MULTI_PAGE_URL_DISCOVERY, 'multi_page_url_discovery');
    });

    test('validateExtractedRecordQuality requires SourceURL', () => {
        const v = validateExtractedRecordQuality({
            record: { Name: 'x' },
            extractionSchema: { fields: [{ name: 'Name' }] },
            minNonEmptyFields: 1
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.includes('missing_source_url'));
    });

    test('validateExtractedRecordQuality rejects SourceURL-only rows', () => {
        const v = validateExtractedRecordQuality({
            record: { SourceURL: 'https://a.test/x' },
            extractionSchema: { fields: [{ name: 'Name' }] },
            minNonEmptyFields: 0,
            minUsefulFieldRatio: null
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.includes('non_sourceurl_field_required'));
    });

    test('validateExtractedRecordQuality applies minUsefulFieldRatio', () => {
        const v = validateExtractedRecordQuality({
            record: {
                SourceURL: 'https://a.test/x',
                A: '1',
                B: '',
                C: ''
            },
            extractionSchema: { fields: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] },
            minNonEmptyFields: 1,
            minUsefulFieldRatio: 0.5
        });
        assert.equal(v.valid, false);
        assert.ok(v.errors.some((e) => e.startsWith('useful_field_ratio_below')));
    });

    test('summarizeCrawlCoverage computes fill rates', () => {
        const s = summarizeCrawlCoverage({
            processedCount: 2,
            successCount: 2,
            failedCount: 0,
            records: [{ A: '1', B: '' }, { A: '', B: '2' }],
            extractionSchema: { fields: [{ name: 'A' }, { name: 'B' }] },
            retryCount: 1,
            browserFallbackCount: 0
        });
        assert.equal(s.perFieldFillRate.A, 0.5);
        assert.equal(s.perFieldFillRate.B, 0.5);
        assert.equal(s.retryCount, 1);
    });

    test('validateListingProbeAcceptance rejects sparse fill on 8-field schema', () => {
        const fields = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'].map((name) => ({ name }));
        const schema = { fields };
        const record = {
            SourceURL: 'https://a.test/list',
            F1: 'a',
            F2: 'b'
        };
        const r = validateListingProbeAcceptance(record, schema, {});
        assert.equal(r.accepted, false);
        assert.equal(r.overrideReason, 'listing_probe_many_fields');
        assert.ok(r.validationResult.errors.some((e) => e.startsWith('useful_field_ratio_below')));
    });

    test('validateListingProbeAcceptance accepts 3-field schema with two non-URL fields filled', () => {
        const schema = {
            fields: [{ name: 'Name' }, { name: 'Email' }, { name: 'Phone' }]
        };
        const record = {
            SourceURL: 'https://a.test/list',
            Name: 'Acme',
            Email: 'a@b.co'
        };
        const r = validateListingProbeAcceptance(record, schema, {});
        assert.equal(r.accepted, true);
        assert.equal(r.overrideReason, 'listing_probe_default');
    });

    test('validateListingProbeAcceptance rejects when required detail-like fields empty', () => {
        const schema = {
            fields: [
                { name: 'ExhibitorName', required: true },
                { name: 'Email', required: true },
                { name: 'Company Activity', required: true }
            ],
            requiredFields: ['Email', 'Company Activity']
        };
        const record = {
            SourceURL: 'https://a.test/x',
            ExhibitorName: 'Solo'
        };
        const r = validateListingProbeAcceptance(record, schema, {});
        assert.equal(r.accepted, false);
        assert.ok(r.validationResult.errors.some((e) => e.startsWith('required_field_empty')));
    });
});
