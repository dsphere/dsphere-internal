import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyHtmlForPageExtraction } from '../pageFetcher.js';

jest.mock('../pageFetcher.js');

describe('pageFetcher', () => {
    test('classifyHtmlForPageExtraction returns empty for tiny HTML', () => {
    assert.equal(classifyHtmlForPageExtraction('<html></html>'), 'empty');
});

test('classifyHtmlForPageExtraction detects client-rendered hint', () => {
    const html = '<html><body>Please enable JavaScript</body></html>'.padEnd(250, ' ');
    assert.equal(classifyHtmlForPageExtraction(html), 'client_rendered_hint');
});

test('classifyHtmlForPageExtraction returns sufficient for rich static HTML', () => {
    const body = '<p>' + 'word '.repeat(80) + '</p>';
    const html = `<html><head><title>t</title></head><body>${body}</body></html>`;
    assert.equal(classifyHtmlForPageExtraction(html), 'sufficient');
});

test('handles null input gracefully', () => {
    assert.equal(classifyHtmlForPageExtraction(null), 'empty');
});
});
