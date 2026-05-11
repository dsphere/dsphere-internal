import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { extractRecordFromHtml, extractDeterministicRecordFromCompiledMarkdown } from '../pageRecordExtractor.js';

jest.mock('../pageRecordExtractor.js');

describe('pageRecordExtractor', () => {
    test('extractRecordFromHtml returns user columns without SourceURL and record has SourceURL internally', async () => {
    const html = `<!DOCTYPE html><html><body>
<main><h1>Page</h1><p>SKU: ABC-99</p><p>Price: 12</p></main>
</body></html>`;
    const out = await extractRecordFromHtml({
        html,
        url: 'https://shop.example/item',
        extractionSchema: {
            fields: [{ name: 'SKU' }, { name: 'Price' }]
        },
        seedRow: null,
        taskPayload: {}
    });
    assert.equal(out.ok, true);
    assert.ok(!out.columns.includes('SourceURL'), 'columns should not include SourceURL');
    assert.deepStrictEqual(out.columns, ['SKU', 'Price']);
    assert.ok(String(out.record?.SourceURL || '').includes('shop.example'), 'record still has SourceURL internally');
});

test('extractRecordFromHtml invokes relayExtractor when first pass fails quality ratio', async () => {
    const html = `<!DOCTYPE html><html><body>
<main><h1>Page</h1><p>SKU: ABC-99</p></main>
</body></html>`;
    let relayCalls = 0;
    const out = await extractRecordFromHtml({
        html,
        url: 'https://shop.example/item',
        extractionSchema: {
            fields: [{ name: 'SKU' }, { name: 'Price' }, { name: 'Note' }]
        },
        relayMinUsefulFieldRatio: 0.9,
        relayExtractor: async ({ firstPassRecord }) => {
            relayCalls += 1;
            return {
                record: {
                    ...firstPassRecord,
                    Price: '9.99',
                    Note: 'ok'
                },
                strategy: 'relay_test'
            };
        }
    });
    assert.equal(relayCalls, 1);
    assert.equal(String(out.record?.Price || ''), '9.99');
    assert.equal(out.strategy, 'relay_test');
});

test('extractDeterministicRecordFromCompiledMarkdown is usable without relay wrapper', async () => {
    const html = '<html><body><p>X: 1</p></body></html>';
    const r = await extractDeterministicRecordFromCompiledMarkdown({
        html,
        sourceUrl: 'https://a.test/x',
        extractionSchema: { fields: [{ name: 'X' }] },
        seedRow: null,
        taskPayload: {}
    });
    assert.ok(r.record);
    assert.ok(String(r.record.X || '').includes('1'));
});
});
