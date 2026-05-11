import test from 'node:test';
import assert from 'node:assert/strict';
import {
    getExtractorScriptFromAction,
    normalizeModelExtractedTable,
    normalizeExtractorScriptBodyForNewFunction,
    recoverExtractorScriptFromPlannerResponse
} from './taskRunnerPlannerModel.js';

jest.mock('./taskRunnerPlannerModel.js');

describe('taskRunnerPlannerModel', () => {
    test('getExtractorScriptFromAction reads extractorScript and trims value', () => {
        const out = getExtractorScriptFromAction({
            extractorScript: '  return { columns: ["A"], rows: [["1"]] };  '
        });
        assert.ok(out.startsWith('return { columns'));
    });

    test('recoverExtractorScriptFromPlannerResponse parses aiResponse JSON payload', () => {
        const plannerResponse = {
            aiResponse: JSON.stringify({
                done: true,
                nextAction: {
                    type: 'extractor_script',
                    extractorScript: 'return { columns: ["Name"], rows: [["Acme"]] };'
                }
            })
        };
        const out = recoverExtractorScriptFromPlannerResponse(plannerResponse, {});
        assert.ok(out.includes('Acme'));
    });

    test('normalizeExtractorScriptBodyForNewFunction unwraps function (context) { ... }', () => {
        const wrapped = `function(context) {
  return { columns: ['A'], rows: [['1']] };
}`;
        const out = normalizeExtractorScriptBodyForNewFunction(wrapped);
        assert.match(out, /return\s*\{\s*columns/);
        assert.ok(!/^\s*function\s*\(/.test(out));
    });

    test('normalizeExtractorScriptBodyForNewFunction unwraps named function and fenced markdown', () => {
        const wrapped = '```js\nfunction extract(ctx) {\n  return { columns: [], rows: [] };\n}\n```';
        const out = normalizeExtractorScriptBodyForNewFunction(wrapped);
        assert.ok(out.includes('return { columns:'));
        assert.ok(!out.includes('function extract'));
    });

    test('normalizeExtractorScriptBodyForNewFunction leaves bare body unchanged', () => {
        const body = 'return { columns: ["X"], rows: [["y"]] };';
        assert.equal(normalizeExtractorScriptBodyForNewFunction(body), body);
    });

    test('normalizeExtractorScriptBodyForNewFunction unwraps IIFE (function(){ ... })();', () => {
        const wrapped = `(function() {
  const x = 1;
  return { columns: ['A'], rows: [['1']] };
})();`;
        const out = normalizeExtractorScriptBodyForNewFunction(wrapped);
        assert.match(out, /return\s*\{\s*columns/);
        assert.ok(!out.trim().startsWith('('));
        assert.ok(!/\}\)\(\)\s*;?\s*$/.test(out.trim()));
    });

    test('normalizeModelExtractedTable accepts object rows from extractor output', () => {
        const out = normalizeModelExtractedTable({
            columns: ['Name', 'Email'],
            rows: [
                { Name: 'Acme', Email: 'a@example.com' },
                { Name: 'Beta', Email: 'b@example.com' }
            ]
        });
        assert.deepEqual(out.columns, ['Name', 'Email']);
        assert.deepEqual(out.rows, [
            ['Acme', 'a@example.com'],
            ['Beta', 'b@example.com']
        ]);
    });

    test('handles null/undefined extractorScript gracefully', () => {
        const out = getExtractorScriptFromAction({});
        assert.equal(out, '');
    });
});
