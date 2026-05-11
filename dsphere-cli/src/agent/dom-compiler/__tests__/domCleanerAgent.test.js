import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    runDomCleanerDeterministic,
    parseDomCleanerRegenerationResult
} from '../domcompilerAgent.js';

jest.mock('../domcompilerAgent.js');

describe('domCleanerAgent', () => {
    it('produces cleaned html and markdown from raw input', async () => {
        const rawHtml = '<html><body><p>Test Content</p></body></html>';
        const out = await runDomCleanerDeterministic({ rawHtml, profile: 'balanced' });
        assert.ok(out.cleanedHtml);
        assert.ok(out.llmMarkdownText);
    });

    it('handles null rawHtml without throwing', async () => {
        const out = await runDomCleanerDeterministic({ rawHtml: null, profile: 'balanced' });
        assert.ok(out);
    });

    it('handles empty string rawHtml', async () => {
        const out = await runDomCleanerDeterministic({ rawHtml: '', profile: 'balanced' });
        assert.ok(out);
    });

    it('parseDomCleanerRegenerationResult handles null input', () => {
        const parsed = parseDomCleanerRegenerationResult(null);
        assert.equal(parsed.markdown, '');
    });
});
