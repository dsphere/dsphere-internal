import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildFileTransportPrompt,
    buildRelayCommandText,
    extractScriptFromCodePlannerResult,
    isProseStyleCodeAgentAnswer,
    parseStrictJsonObjectFromPlannerResult
} from '../codePlannerRelay.js';

jest.mock('../codePlannerRelay.js');

describe('codePlannerRelay', () => {
    it('builds relay command text with structured context', () => {
        const out = buildRelayCommandText({
            goal: 'generate extractor',
            relayContext: { step: 3, source: 'bridge' }
        });
        assert.ok(out.includes('generate extractor'));
        assert.ok(out.includes('[relay_context]'));
        assert.ok(out.includes('"step":3'));
    });

    it('extracts fenced JavaScript code block first', () => {
        const result = {
            answer: 'Use this:\n```js\nreturn { columns: ["A"], rows: [["1"]] };\n```',
            reasoning: 'x',
            planningConversation: 'y'
        };
        const script = extractScriptFromCodePlannerResult(result);
        assert.ok(script.includes('columns'));
        assert.ok(!script.includes('```'));
    });

    it('builds file transport prompt with embedded absolute path', () => {
        const prompt = buildFileTransportPrompt('C:\\temp\\relay prompt.txt');
        assert.ok(prompt.includes('"C:\\temp\\relay prompt.txt"'));
        assert.ok(!prompt.includes('\n'));
    });

    it('detects prose-style code-agent answers', () => {
        const answer = [
            'Here is a DSphere CLI-compatible extractor:',
            '',
            '### Contract',
            '- return `{ columns, rows }`',
            '',
            '```javascript',
            'return { columns: ["A"], rows: [["1"]] };',
            '```'
        ].join('\n');
        assert.equal(isProseStyleCodeAgentAnswer(answer), true);
    });

    it('blocks script extraction for prose-style wrapper answers', () => {
        const result = {
            answer: [
                'Here is a DSphere CLI-compatible extractor:',
                '',
                '### Example',
                '```js',
                'return { columns: ["A"], rows: [["1"]] };',
                '```'
            ].join('\n')
        };
        const script = extractScriptFromCodePlannerResult(result);
        assert.equal(script, '');
    });

    it('parses strict JSON object from planner answer', () => {
        const parsed = parseStrictJsonObjectFromPlannerResult({
            answer: '{"list_selector":".x","fields":{"title":"h2"}}'
        });
        assert.equal(parsed.ok, true);
        assert.equal(parsed.value.list_selector, '.x');
    });

    it('rejects strict parser when answer is fenced', () => {
        const parsed = parseStrictJsonObjectFromPlannerResult({
            answer: '```json\n{"a":1}\n```'
        });
        assert.equal(parsed.ok, false);
        assert.match(String(parsed.error || ''), /code_fence/i);
    });
});
