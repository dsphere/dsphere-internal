import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    parseDomCleanerRegenerationResult,
    runDomCleanerDeterministic,
    compileDom
} from '../domcompilerAgent.js';

jest.mock('../domcompilerAgent.js');

describe('domCleanerAgent', () => {
    it('produces cleaned html and markdown deterministically', async () => {
        const rawHtml = `
            <html>
              <body>
                <h2>Vendors</h2>
                <p>Acme Labs</p>
                <a href="https://example.com/acme">Profile</a>
              </body>
            </html>
        `;
        const out = await runDomCleanerDeterministic({ rawHtml, profile: 'balanced' });
        assert.equal(out.source, 'deterministic_local');
        assert.ok(String(out.cleanedHtml).includes('Vendors'));
        assert.ok(String(out.llmMarkdownText).includes('Vendors'));
        assert.ok(out.json, 'should include json output');
        assert.ok(out.metadata, 'should include metadata');
    });

    it('normalizes regeneration response shape', () => {
        const parsed = parseDomCleanerRegenerationResult({
            markdown: '# Header\nBody',
            aiWorker: { provider: 'openai', modelName: 'gpt-4.1' },
            notes: 'regen'
        });
        assert.equal(parsed.markdown, '# Header\nBody');
        assert.equal(parsed.model.provider, 'openai');
        assert.equal(parsed.model.modelName, 'gpt-4.1');
        assert.equal(parsed.reason, 'regen');
    });
});

describe('compileDom pipeline', () => {
    const EXHIBITOR_HTML = `
        <html><body>
            <h1>Exhibitor Directory</h1>
            <div class="exhibitor-list">
                <div class="exhibitor-card">
                    <h3>Acme Corp</h3>
                    <p>Stand: A12</p>
                    <a href="https://acme.com">Website</a>
                    <a href="mailto:info@acme.com">Email</a>
                    <a href="tel:+1234567890">Phone</a>
                </div>
                <div class="exhibitor-card">
                    <h3>Beta Labs</h3>
                    <p>Stand: B34</p>
                    <a href="https://beta.com">Website</a>
                    <a href="mailto:hello@beta.com">Email</a>
                </div>
                <div class="exhibitor-card">
                    <h3>Gamma Inc</h3>
                    <p>Stand: C56</p>
                    <a href="https://gamma.com">Website</a>
                    <a href="mailto:contact@gamma.com">Email</a>
                </div>
                <div class="exhibitor-card">
                    <h3>Delta Co</h3>
                    <p>Stand: D78</p>
                    <a href="https://delta.com">Website</a>
                </div>
            </div>
        </body></html>
    `;

    it('returns markdown, json, blocks, and metadata', async () => {
        const result = await compileDom(EXHIBITOR_HTML);
        assert.ok(typeof result.markdown === 'string', 'markdown is string');
        assert.ok(result.json, 'json is present');
        assert.ok(Array.isArray(result.blocks), 'blocks is array');
        assert.ok(result.metadata, 'metadata is present');
        assert.ok(typeof result.metadata.blocksDetected === 'number');
        assert.ok(typeof result.metadata.profile === 'string');
    });

    it('builds a block tree from HTML', async () => {
        const result = await compileDom(EXHIBITOR_HTML);
        assert.ok(result.blocks.length > 0, 'should produce blocks');
        const headings = findBlocksByType(result.blocks, 'heading');
        assert.ok(headings.length > 0, 'should detect headings');
    });

    it('detects collections from repeated similar siblings', async () => {
        const result = await compileDom(EXHIBITOR_HTML);
        const collections = findBlocksByType(result.blocks, 'collection');
        assert.ok(collections.length > 0, 'should detect at least one collection');
        const first = collections[0];
        assert.ok(first.children.length >= 3, 'collection should have >=3 items');
        assert.ok(first.metadata?.itemCount >= 3, 'metadata should reflect item count');
    });

    it('scores blocks with confidence values', async () => {
        const result = await compileDom(EXHIBITOR_HTML);
        for (const block of result.blocks) {
            assert.ok(typeof block.confidence === 'number', 'block should have confidence');
        }
    });

    it('generates selectors for blocks', async () => {
        const result = await compileDom(EXHIBITOR_HTML);
        const withSelector = flattenBlocks(result.blocks).filter((b) => b.selector);
        assert.ok(withSelector.length > 0, 'some blocks should have selectors');
    });

    it('markdown output contains exhibitor names', async () => {
        const result = await compileDom(EXHIBITOR_HTML);
        assert.ok(result.markdown.includes('Acme Corp'), 'markdown should include Acme Corp');
        assert.ok(result.markdown.includes('Beta Labs'), 'markdown should include Beta Labs');
    });

    it('markdown output preserves contact info', async () => {
        const result = await compileDom(EXHIBITOR_HTML);
        assert.ok(
            result.markdown.includes('info@acme.com') || result.markdown.includes('Email'),
            'markdown should include email contact'
        );
    });

    it('json output has sections with blocks', async () => {
        const { json } = await compileDom(EXHIBITOR_HTML);
        assert.ok(typeof json.title === 'string', 'json should have title');
        assert.ok(Array.isArray(json.sections), 'json should have sections array');
        assert.ok(json.sections.length > 0, 'json should have non-empty sections');
        assert.ok(json.metadata.blocksDetected > 0, 'metadata should have blocksDetected > 0');
    });

    it('json sections should not contain element references', async () => {
        const { json } = await compileDom(EXHIBITOR_HTML);
        const str = JSON.stringify(json.sections);
        assert.ok(!str.includes('"element"'), 'json sections should be serializable without DOM refs');
    });

    it('handles empty HTML gracefully', async () => {
        const result = await compileDom('');
        assert.equal(result.markdown, '');
        assert.ok(Array.isArray(result.blocks));
        assert.equal(result.blocks.length, 0);
    });

    it('handles plain text with no body tag', async () => {
        const result = await compileDom('<p>Hello world</p>');
        assert.ok(result.markdown.includes('Hello world'));
        assert.ok(result.blocks.length > 0);
    });

    it('removes script and style noise', async () => {
        const html = `<html><body>
            <script>alert(1)</script>
            <style>.x{color:red}</style>
            <p>Real content</p>
        </body></html>`;
        const result = await compileDom(html);
        assert.ok(result.markdown.includes('Real content'));
        assert.ok(!result.markdown.includes('alert'));
        assert.ok(!result.cleanedHtml.includes('<script>'));
    });

    it('applies aggressive profile', async () => {
        const html = `<html><body>
            <nav>Menu links</nav>
            <main><p>Main content</p></main>
        </body></html>`;
        const result = await compileDom(html, { profile: 'aggressive' });
        assert.ok(result.markdown.includes('Main content'));
        assert.ok(!result.cleanedHtml.includes('<nav>'));
    });

    it('table blocks capture row data in metadata', async () => {
        const html = `<html><body>
            <table>
                <tr><th>Name</th><th>Price</th></tr>
                <tr><td>Item A</td><td>$10</td></tr>
                <tr><td>Item B</td><td>$20</td></tr>
            </table>
        </body></html>`;
        const result = await compileDom(html);
        const tables = findBlocksByType(result.blocks, 'table');
        assert.ok(tables.length > 0, 'should have a table block');
        const rows = tables[0].metadata?.rows;
        assert.ok(Array.isArray(rows) && rows.length === 3, 'table should have 3 rows');
    });
});

function findBlocksByType(blocks, type) {
    const found = [];
    for (const b of blocks) {
        if (b.type === type) found.push(b);
        if (Array.isArray(b.children)) found.push(...findBlocksByType(b.children, type));
    }
    return found;
}

function flattenBlocks(blocks) {
    const all = [];
    for (const b of blocks) {
        all.push(b);
        if (Array.isArray(b.children)) all.push(...flattenBlocks(b.children));
    }
    return all;
}
