import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildExtractorPromptV2,
    detectContentType,
    parseRequiredFieldsFromGoal
} from '../codingAgentInterruptPrompt.js';

jest.mock('../codingAgentInterruptPrompt.js');

describe('detectContentType', () => {
    it('detects HTML by extension', () => {
        assert.equal(detectContentType('page.html', ''), 'html');
        assert.equal(detectContentType('file.htm', ''), 'html');
    });

    it('detects markdown by extension', () => {
        assert.equal(detectContentType('readme.md', ''), 'markdown');
        assert.equal(detectContentType('doc.mdx', ''), 'markdown');
    });

    it('detects JSON by extension', () => {
        assert.equal(detectContentType('data.json', ''), 'json');
    });

    it('detects CSV by extension', () => {
        assert.equal(detectContentType('data.csv', ''), 'csv');
        assert.equal(detectContentType('data.tsv', ''), 'csv');
    });

    it('detects HTML by content sniffing', () => {
        assert.equal(detectContentType('file.txt', '<!DOCTYPE html><html>'), 'html');
        assert.equal(detectContentType('file.unknown', '<html lang="en">'), 'html');
    });

    it('detects JSON by content sniffing', () => {
        assert.equal(detectContentType('file.txt', '[{"a":1}]'), 'json');
    });

    it('detects markdown by content sniffing', () => {
        assert.equal(detectContentType('file.txt', '# Heading\nsome text'), 'markdown');
    });

    it('falls back to text for unknown content', () => {
        assert.equal(detectContentType('file.txt', 'Just some plain text.'), 'text');
    });
});

describe('buildExtractorPromptV2', () => {
    it('includes role section', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract names',
            contentType: 'markdown'
        });
        assert.ok(prompt.includes('data extraction engine'));
        assert.ok(prompt.includes('{ columns: string[], rows: any[][] }'));
    });

    it('includes format-specific instructions for HTML', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract data',
            contentType: 'html',
            contextPayload: { domHtmlFilePath: '/tmp/page.html' }
        });
        assert.ok(prompt.includes('INPUT FORMAT: Raw HTML'));
        assert.ok(prompt.includes('DO NOT use document'));
    });

    it('includes format-specific instructions for JSON', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract entries',
            contentType: 'json',
            sampleContent: '[{"name":"test"}]'
        });
        assert.ok(prompt.includes('INPUT FORMAT: JSON data'));
        assert.ok(prompt.includes('JSON.parse'));
    });

    it('includes code skeleton', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract names',
            contentType: 'markdown'
        });
        assert.ok(prompt.includes('CODE SKELETON'));
        assert.ok(prompt.includes('return { columns, rows }'));
    });

    it('includes content sample when sampleContent provided', () => {
        const md = '## Alpha\n- Phone: 111\n\n## Beta\n- Phone: 222\n\n## Gamma\n- Phone: 333';
        const prompt = buildExtractorPromptV2({
            goal: 'Extract company names',
            contentType: 'markdown',
            sampleContent: md
        });
        assert.ok(prompt.includes('CONTENT SAMPLE'));
        assert.ok(prompt.includes('Alpha'));
    });

    it('includes structure metadata when provided', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract data',
            contentType: 'markdown',
            structureMeta: {
                totalChars: 50000,
                estimatedEntities: 150,
                separator: '"## " headings',
                detectedFields: ['Name', 'Location']
            }
        });
        assert.ok(prompt.includes('50,000'));
        assert.ok(prompt.includes('~150'));
        assert.ok(prompt.includes('Name, Location'));
    });

    it('includes retry feedback when provided', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract data',
            contentType: 'markdown',
            retryFeedback: 'Script returned 3 rows but page has ~150 entities.'
        });
        assert.ok(prompt.includes('[retry_feedback]'));
        assert.ok(prompt.includes('Script returned 3 rows'));
    });

    it('includes goal and parsed required fields', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract data. columns: Name, Email, Phone',
            contentType: 'markdown'
        });
        assert.ok(prompt.includes('Name, Email, Phone'));
    });

    it('truncates large content when file path available', () => {
        const bigContent = 'x'.repeat(60000);
        const prompt = buildExtractorPromptV2({
            goal: 'Extract data',
            contentType: 'markdown',
            contextPayload: {
                domLlmMarkdownFilePath: '/tmp/big.md',
                domLlmMarkdownText: bigContent
            }
        });
        assert.ok(prompt.includes('chars omitted'));
        assert.ok(!prompt.includes(bigContent));
    });

    it('includes memory hint when provided', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract data',
            contentType: 'markdown',
            memoryHint: { lastColumns: ['Name'] }
        });
        assert.ok(prompt.includes('[extractor_memory_hint]'));
        assert.ok(prompt.includes('lastColumns'));
    });

    it('handles empty goal string without error', () => {
        const prompt = buildExtractorPromptV2({
            goal: '',
            contentType: 'text'
        });
        assert.ok(typeof prompt === 'string');
    });

    it('handles null content gracefully', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract data',
            contentType: 'markdown',
            sampleContent: null
        });
        assert.ok(typeof prompt === 'string');
    });
});
