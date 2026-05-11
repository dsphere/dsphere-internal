import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { runModelExtractorDslInNode, runModelExtractorScriptInNode } from '../runModelExtractorScriptInNode.js';
import { config } from '../../../config.js';

jest.mock('../runModelExtractorScriptInNode.js');

describe('runModelExtractorScriptInNode', () => {
    test('runModelExtractorScriptInNode runs sync return value', async () => {
    const r = await runModelExtractorScriptInNode({
        extractorScript: 'return { columns: ["A"], rows: [["1"]] };',
        contextPayload: {
            domLlmMarkdownText: '## Test\n- Item 1',
            url: 'https://example.test/page'
        }
    });
    assert.equal(r.ok, true);
    assert.deepEqual(
        JSON.parse(JSON.stringify(r.output)),
        { columns: ['A'], rows: [['1']] }
    );
});

test('runModelExtractorScriptInNode reads markdown from domLlmMarkdownFilePath', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-extract-'));
    const mdPath = path.join(dir, 'page.md');
    fs.writeFileSync(mdPath, '## Product A\nPrice: $10\n\n## Product B\nPrice: $20', 'utf8');
    const r = await runModelExtractorScriptInNode({
        extractorScript: `
            const md = context.markdownText || context.domLlmMarkdownText;
            const blocks = md.split(/\\n## /).filter(b => b.trim());
            const rows = blocks.map(b => {
                const name = b.replace(/^## /, '').split('\\n')[0].trim();
                const priceMatch = b.match(/Price:\\s*(.+)/);
                return [name, priceMatch ? priceMatch[1].trim() : ''];
            });
            return { columns: ['name', 'price'], rows };
        `,
        contextPayload: { url: 'https://example.test/p', goal: 'g' },
        domLlmMarkdownFilePath: mdPath
    });
    assert.equal(r.ok, true);
    const out = JSON.parse(JSON.stringify(r.output));
    assert.deepEqual(out.columns, ['name', 'price']);
    assert.ok(out.rows.length >= 2);
    assert.equal(out.rows[0][0], 'Product A');
    assert.equal(out.rows[0][1], '$10');
});

test('runModelExtractorScriptInNode allows require("fs") for reading markdown file', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-extract-'));
    const mdPath = path.join(dir, 'data.md');
    fs.writeFileSync(mdPath, '# Items\n- Alpha\n- Beta', 'utf8');
    const r = await runModelExtractorScriptInNode({
        extractorScript: `
            const fs = require('fs');
            const text = fs.readFileSync(context.domLlmMarkdownFilePath, 'utf8');
            const items = text.match(/^- (.+)$/gm) || [];
            const rows = items.map(i => [i.replace(/^- /, '')]);
            return { columns: ['item'], rows };
        `,
        contextPayload: { url: 'https://example.test/' },
        domLlmMarkdownFilePath: mdPath
    });
    assert.equal(r.ok, true);
    const out = JSON.parse(JSON.stringify(r.output));
    assert.deepEqual(out.columns, ['item']);
    assert.deepEqual(out.rows, [['Alpha'], ['Beta']]);
});

test('runModelExtractorScriptInNode supports require("context")', async () => {
    const r = await runModelExtractorScriptInNode({
        extractorScript: `
          const { markdownText } = require('context');
          return { columns: ['A'], rows: [[String(markdownText.length > 0)]] };
        `,
        contextPayload: { domLlmMarkdownText: '# Test', url: 'https://example.test/' }
    });
    assert.equal(r.ok, true);
    assert.deepEqual(JSON.parse(JSON.stringify(r.output)), { columns: ['A'], rows: [['true']] });
});

test('runModelExtractorScriptInNode rejects unsupported require', async () => {
    const r = await runModelExtractorScriptInNode({
        extractorScript: "require('child_process'); return { columns: [], rows: [] };",
        contextPayload: { domLlmMarkdownText: '', url: 'https://example.test/' }
    });
    assert.equal(r.ok, false);
    assert.match(String(r.error || ''), /require\('child_process'\)/i);
});

test('runModelExtractorScriptInNode rejects async extractor', async () => {
    const r = await runModelExtractorScriptInNode({
        extractorScript: 'return Promise.resolve({ columns: [], rows: [] });',
        contextPayload: { domLlmMarkdownText: '', url: 'https://example.test/' }
    });
    assert.equal(r.ok, false);
    assert.match(String(r.error || ''), /sync/i);
});

test('runModelExtractorScriptInNode isolated worker yields same result', async () => {
    const prev = config.isolatedExtractorEnabled;
    config.isolatedExtractorEnabled = true;
    try {
        const r = await runModelExtractorScriptInNode({
            extractorScript: 'return { columns: ["A"], rows: [["iso"]] };',
            contextPayload: {
                domLlmMarkdownText: '## Test\n',
                url: 'https://example.test/'
            }
        });
        assert.equal(r.ok, true);
        assert.deepEqual(
            JSON.parse(JSON.stringify(r.output)),
            { columns: ['A'], rows: [['iso']] }
        );
    } finally {
        config.isolatedExtractorEnabled = prev;
    }
});

test('isolated mode denies fs read outside allowlist', async () => {
    const prev = config.isolatedExtractorEnabled;
    config.isolatedExtractorEnabled = true;
    try {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-iso-fs-'));
        const mdPath = path.join(dir, 'ok.md');
        const secretPath = path.join(dir, 'secret.txt');
        fs.writeFileSync(mdPath, 'md', 'utf8');
        fs.writeFileSync(secretPath, 'secret', 'utf8');
        const r = await runModelExtractorScriptInNode({
            extractorScript: `
                const fs = require('fs');
                try {
                  fs.readFileSync(${JSON.stringify(secretPath)}, 'utf8');
                  return { columns: ['bad'], rows: [['read-ok']] };
                } catch (e) {
                  return { columns: ['err'], rows: [[String(e.message || e)]] };
                }
            `,
            contextPayload: { url: 'u' },
            domLlmMarkdownFilePath: mdPath
        });
        assert.equal(r.ok, true);
        assert.match(String(r.output.rows[0][0] || ''), /denied|allowlist/i);
    } finally {
        config.isolatedExtractorEnabled = prev;
    }
});

test('runModelExtractorDslInNode extracts rows from markdown using regex patterns', () => {
    const markdown = [
        'Product A',
        'Price: $10',
        'Rating: 4.5',
        '',
        'Product B',
        'Price: $20',
        'Rating: 3.8'
    ].join('\n');
    const r = runModelExtractorDslInNode({
        extractionDsl: {
            list: '\\n\\n',
            fields: {
                title: '^(.+?)\\n',
                price: 'Price:\\s*(.+)',
                rating: 'Rating:\\s*(.+)'
            }
        },
        contextPayload: {
            domLlmMarkdownText: markdown
        }
    });
    assert.equal(r.ok, true);
    const out = JSON.parse(JSON.stringify(r.output));
    assert.deepEqual(out.columns, ['title', 'price', 'rating']);
    assert.ok(out.rows.length >= 2);
    assert.equal(out.rows[0][0], 'Product A');
    assert.equal(out.rows[0][1], '$10');
    assert.equal(out.rows[0][2], '4.5');
    assert.equal(out.rows[1][0], 'Product B');
    assert.equal(out.rows[1][1], '$20');
});

test('runModelExtractorDslInNode reads markdown from file path', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-dsl-'));
    const mdPath = path.join(dir, 'content.md');
    fs.writeFileSync(mdPath, 'Name: Alice\nAge: 30\n\nName: Bob\nAge: 25', 'utf8');
    const r = runModelExtractorDslInNode({
        extractionDsl: {
            list: '\\n\\n',
            fields: {
                name: 'Name:\\s*(.+)',
                age: 'Age:\\s*(\\d+)'
            }
        },
        contextPayload: {},
        domLlmMarkdownFilePath: mdPath
    });
    assert.equal(r.ok, true);
    const out = JSON.parse(JSON.stringify(r.output));
    assert.deepEqual(out.columns, ['name', 'age']);
    assert.ok(out.rows.length >= 2);
    assert.equal(out.rows[0][0], 'Alice');
    assert.equal(out.rows[0][1], '30');
});

test('runModelExtractorDslInNode returns error for empty markdown', () => {
    const r = runModelExtractorDslInNode({
        extractionDsl: {
            list: '\\n## ',
            fields: { title: '^(.+)' }
        },
        contextPayload: { domLlmMarkdownText: '' }
    });
    assert.equal(r.ok, false);
    assert.ok(String(r.error || '').includes('markdown_text_empty'));
});

test('runModelExtractorDslInNode returns error for missing list pattern', () => {
    const r = runModelExtractorDslInNode({
        extractionDsl: {
            list: '',
            fields: { title: '^(.+)' }
        },
        contextPayload: { domLlmMarkdownText: '# Test' }
    });
    assert.equal(r.ok, false);
    assert.ok(String(r.error || '').includes('extraction_dsl_list_missing'));
});

test('runModelExtractorDslInNode returns error for invalid regex', () => {
    const r = runModelExtractorDslInNode({
        extractionDsl: {
            list: '[invalid',
            fields: { title: '^(.+)' }
        },
        contextPayload: { domLlmMarkdownText: '# Test' }
    });
    assert.equal(r.ok, false);
    assert.ok(String(r.error || '').includes('invalid_list_regex'));
});
});
