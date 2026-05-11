import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
    detectContentType,
    extractSampleBlocks,
    summarizeContentStructure
} from '../extractorCommand.js';

jest.mock('../extractorCommand.js');

describe('extractorCommand helpers', () => {
    describe('detectContentType', () => {
        test('html by extension', () => {
            assert.equal(detectContentType('page.html', ''), 'html');
            assert.equal(detectContentType('file.xhtml', ''), 'html');
        });

        test('json by extension', () => {
            assert.equal(detectContentType('data.json', ''), 'json');
        });

        test('csv by extension', () => {
            assert.equal(detectContentType('data.csv', ''), 'csv');
        });

        test('markdown by extension', () => {
            assert.equal(detectContentType('notes.md', ''), 'markdown');
        });

        test('html by content sniff', () => {
            assert.equal(detectContentType('unknown.txt', '<!DOCTYPE html>'), 'html');
        });

        test('json by content sniff', () => {
            assert.equal(detectContentType('unknown.txt', '[{"a":1}]'), 'json');
        });

        test('fallback to text', () => {
            assert.equal(detectContentType('unknown.foo', 'random text'), 'text');
        });

        test('handles null filename', () => {
            assert.equal(detectContentType(null, ''), 'text');
        });

        test('handles empty filename', () => {
            assert.equal(detectContentType('', ''), 'text');
        });
    });

    describe('extractSampleBlocks', () => {
        test('splits markdown by h2 headings', () => {
            const md = '## A\nline1\n## B\nline2\n## C\nline3';
            const { blocks, separator } = extractSampleBlocks(md, 'markdown', 2);
            assert.equal(blocks.length, 2);
            assert.equal(separator, '## headings');
        });

        test('handles JSON arrays', () => {
            const json = JSON.stringify([{ x: 1 }, { x: 2 }, { x: 3 }]);
            const { blocks, separator } = extractSampleBlocks(json, 'json', 2);
            assert.equal(blocks.length, 2);
            assert.equal(separator, 'JSON array items');
        });

        test('handles HTML table rows', () => {
            const html = '<table><tr><td>a</td></tr><tr><td>b</td></tr><tr><td>c</td></tr></table>';
            const { blocks, separator } = extractSampleBlocks(html, 'html', 2);
            assert.equal(blocks.length, 2);
            assert.equal(separator, '<tr> rows');
        });

        test('returns first lines for plain text', () => {
            const { blocks } = extractSampleBlocks('line1\nline2', 'text');
            assert.equal(blocks.length, 1);
        });
    });

    describe('summarizeContentStructure', () => {
        test('detects h2 headings in markdown', () => {
            const md = '## A\n## B\n## C\n## D';
            const s = summarizeContentStructure(md, 'markdown');
            assert.equal(s.estimatedEntities, 4);
            assert.ok(s.separator.includes('##'));
        });

        test('parses JSON array', () => {
            const json = JSON.stringify([{ name: 'a' }, { name: 'b' }]);
            const s = summarizeContentStructure(json, 'json');
            assert.equal(s.estimatedEntities, 2);
            assert.equal(s.separator, 'JSON array');
            assert.ok(s.detectedFields.includes('name'));
        });

        test('detects CSV header fields', () => {
            const csv = 'Name,Email,Phone\nAlice,a@b.co,111\nBob,b@c.co,222';
            const s = summarizeContentStructure(csv, 'csv');
            assert.ok(s.detectedFields.includes('Name'));
            assert.ok(s.detectedFields.includes('Email'));
        });

        test('detects HTML table rows', () => {
            const html = '<tr><td>1</td></tr>\n<tr><td>2</td></tr>\n<tr><td>3</td></tr>\n<tr><td>4</td></tr>';
            const s = summarizeContentStructure(html, 'html');
            assert.ok(s.estimatedEntities >= 3);
        });
    });
});
