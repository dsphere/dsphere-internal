import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildDeterministicExtractorStagePromptText,
    buildExtractorPromptV2,
    parseRequiredFieldsFromGoal,
    toExtractionOnlyGoal
} from '../codingAgentInterruptPrompt.js';

jest.mock('../codingAgentInterruptPrompt.js');

describe('codingAgentInterruptPrompt', () => {
    it('parseRequiredFieldsFromGoal prefers explicit CSV columns line', () => {
        const goal = 'Extract data. Export to a CSV file with columns: ExhibitorName,LogoURL,Description,Brands,Stand,Website,Email,Phone.';
        const fields = parseRequiredFieldsFromGoal(goal);
        assert.deepEqual(fields, [
            'ExhibitorName',
            'LogoURL',
            'Description',
            'Brands',
            'Stand',
            'Website',
            'Email',
            'Phone'
        ]);
        assert.ok(toExtractionOnlyGoal(goal).includes('ExhibitorName'));
    });

    it('parseRequiredFieldsFromGoal uses including clause when present', () => {
        const goal = 'Extract ALL exhibitor data from the page including: Name, logo, description, stand. Export CSV.';
        const fields = parseRequiredFieldsFromGoal(goal);
        assert.deepEqual(fields, ['Name', 'logo', 'description', 'stand']);
    });

    it('embeds seedExtractorScript in relay context and adds revision instructions', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract all names\n\n[User correction (rerun 1)]: wrong column',
            contextPayload: {
                source: 'browser_extension_extractor_script',
                step: 1,
                pageUrl: 'https://example.com',
                pageTitle: 'Ex',
                domLlmMarkdownFilePath: '/tmp/planner-dom-llm.md',
                requiredFields: ['names'],
                seedExtractorScript: 'return { columns: ["x"], rows: [] };'
            },
            memoryHint: null,
            contentType: 'markdown'
        });
        assert.ok(prompt.includes('seedExtractorScript'));
        assert.ok(prompt.includes('columns') && prompt.includes('rows'));
        assert.ok(prompt.includes('prior extractor script'));
        assert.ok(prompt.includes('domLlmMarkdownFilePath'));
    });

    it('V2 prompt instructs markdown-only extraction and forbids DOM APIs', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract all vendors from page',
            contextPayload: {
                source: 'browser_extension_extractor_script',
                step: 1,
                domLlmMarkdownText: '## Vendors\n- VendorA\n- VendorB',
                requiredFields: ['vendor']
            },
            memoryHint: null,
            contentType: 'markdown'
        });
        assert.ok(prompt.includes('markdown'));
        assert.ok(prompt.includes('domLlmMarkdownFilePath') || prompt.includes('domLlmMarkdownText'));
        assert.ok(!prompt.includes('"domHtml"'));
    });

    it('omits revision block when no seed script', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract all x from y',
            contextPayload: {
                source: 'browser_extension_extractor_script',
                step: 0,
                requiredFields: [],
                seedExtractorScript: null
            },
            memoryHint: null,
            contentType: 'markdown'
        });
        assert.ok(!prompt.includes('prior extractor script'));
    });

    it('builds deterministic infer_schema prompt with strict contract block', () => {
        const prompt = buildDeterministicExtractorStagePromptText({
            stage: 'infer_schema',
            goal: 'Extract all title and price from page',
            contextPayload: { domLlmMarkdownText: '## Products\n- Title: Widget\n- Price: $10' },
            memoryHint: { sampleColumns: ['title'] }
        });
        assert.ok(prompt.includes('[extractor_stage]'));
        assert.ok(prompt.includes('"stage":"infer_schema"'));
        assert.ok(prompt.includes('[extractor_stage_contract]'));
        assert.ok(prompt.includes('"const":"array"'));
    });

    it('adds retry feedback block for deterministic stage prompt', () => {
        const prompt = buildDeterministicExtractorStagePromptText({
            stage: 'generate_selectors',
            goal: 'Extract all title from page',
            contextPayload: { domLlmMarkdownText: '## Products' },
            schema: { type: 'array', items: { title: 'string' } },
            retryFeedback: 'Your output was invalid JSON. Return only JSON.'
        });
        assert.ok(prompt.includes('[retry_feedback]'));
        assert.ok(prompt.includes('invalid JSON'));
    });

    it('strips HTML and heavy fields from embedded relay context JSON', () => {
        const prompt = buildExtractorPromptV2({
            goal: 'Extract all vendors from page',
            contextPayload: {
                source: 'browser_extension_extractor_script',
                step: 1,
                requiredFields: ['vendor'],
                domLlmMarkdownText: '| Name |\n| ---- |\n| A |',
                domLlmStructuredText: '{"huge":true}',
                domLlmStructuredFilePath: '/tmp/planner-dom-structured.txt',
                domHtml: '<html><body>big</body></html>',
                domHtmlFilePath: '/tmp/dom.html',
                domHtmlSegments: ['<div>segment</div>'],
                domHtmlSample: '<div>sample</div>',
                domCompilerJson: {
                    title: 'Test Page',
                    sections: [{ heading: 'Vendors', blocks: [{ type: 'COLLECTION', selector: '.vendor-list' }] }],
                    metadata: { blocksDetected: 50 }
                }
            },
            memoryHint: null,
            contentType: 'markdown'
        });
        const ctx = prompt.split('[extractor_relay_context]')[1]?.trim() || '';
        assert.ok(ctx.includes('domLlmMarkdownText'));
        assert.ok(!ctx.includes('"huge"'));
        assert.ok(!ctx.includes('planner-dom-structured.txt'));
        assert.ok(!ctx.includes('COLLECTION'));
        assert.ok(!ctx.includes('domHtml'));
        assert.ok(!ctx.includes('dom.html'));
        assert.ok(!ctx.includes('domHtmlSample'));
        assert.ok(!ctx.includes('segment'));
    });

    it('includes markdown hint in infer_schema stage when domLlmMarkdownText is provided', () => {
        const prompt = buildDeterministicExtractorStagePromptText({
            stage: 'infer_schema',
            goal: 'Extract all title and price from page',
            contextPayload: {
                domLlmMarkdownText: '## Products\n| title | price |'
            },
            memoryHint: null
        });
        assert.ok(prompt.includes('markdown'));
        assert.ok(prompt.includes('headings'));
        assert.ok(prompt.includes('DO NOT reference any HTML'));
    });

    it('generate_selectors instructs regex-based markdown patterns (not CSS selectors)', () => {
        const prompt = buildDeterministicExtractorStagePromptText({
            stage: 'generate_selectors',
            goal: 'Extract all title from page',
            contextPayload: {
                domLlmMarkdownText: '## Products\n- Widget'
            },
            schema: { type: 'array', items: { title: 'string' } }
        });
        assert.ok(prompt.includes('list_separator'));
        assert.ok(prompt.includes('regex'));
        assert.ok(prompt.includes('MARKDOWN TEXT'));
        assert.ok(prompt.includes('DO NOT use CSS selectors'));
        assert.ok(!prompt.includes('domHtmlSample'));
        assert.ok(!prompt.includes('domHtmlFilePath'));
    });

    it('repair_selectors refers only to markdown patterns, no HTML', () => {
        const prompt = buildDeterministicExtractorStagePromptText({
            stage: 'repair_selectors',
            goal: 'Extract all name from page',
            contextPayload: {
                domLlmMarkdownText: '## Name\nTest'
            },
            schema: { type: 'array', items: { name: 'string' } },
            selectors: { list_separator: '\\n## ', fields: { name: '^(.+)$' } },
            validationFeedback: { errors: ['name empty'] }
        });
        assert.ok(prompt.includes('compiled MARKDOWN TEXT'));
        assert.ok(prompt.includes('capture group'));
        assert.ok(!prompt.includes('domHtmlSample'));
        assert.ok(!prompt.includes('CSS selector for'));
        assert.ok(prompt.includes('DO NOT reference'));  // global rules warn against HTML/CSS
    });
});
