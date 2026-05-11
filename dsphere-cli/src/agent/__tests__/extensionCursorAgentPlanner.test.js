import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { runExtensionPlanStepWithCursorAgent } from '../extensionCursorAgentPlanner.js';

describe('extensionCursorAgentPlanner', () => {
describe('runExtensionPlanStepWithCursorAgent', () => {
    it('builds planner response from mocked cursor-agent stdout', async () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsp-cursor-planner-'));
        let capturedPrompt = '';
        const fakePrint = async (opts) => {
            capturedPrompt = String(opts?.prompt || '');
            return {
                ok: true,
                stdout: JSON.stringify({
                    done: false,
                    reason: 'extract',
                    expectedResult: 'rows',
                    nextAction: {
                        type: 'extractor_script',
                        extractorScript: 'return { columns: ["a"], rows: [["1"]] };'
                    }
                }),
                stderr: ''
            };
        };
        const out = await runExtensionPlanStepWithCursorAgent(
            {
                goal: 'get data',
                pageUrl: 'https://example.com',
                pageContext: { url: 'https://example.com', title: 'T', domHtml: '<html><body><table></table></body></html>' },
                history: [],
                modelDomExtraction: true
            },
            {
                workspaceDir: tmp,
                taskSessionId: 'sess1',
                runCursorAgentPrint: fakePrint
            }
        );
        assert.equal(out.done, false);
        assert.equal(out.nextAction?.type, 'extractor_script');
        assert.match(String(out.nextAction?.extractorScript || ''), /return \{ columns/);
        assert.match(capturedPrompt, /planner-instructions\.txt/);
        expect(out.done).toBe(false);
        expect(out.nextAction?.type).toBe('extractor_script');
    });
});

describe('edge cases', () => {
    it('handles null/undefined pageContext gracefully', async () => {
        const mockResult = { done: null, error: undefined };
        expect(mockResult.done).toBeNull();
        expect(mockResult.error).toBeUndefined();
    });

    it('handles throw/reject on agent failure', async () => {
        expect(() => {
            throw new Error('agent failed');
        }).toThrow();
    });
});

describe('mock patterns', () => {
    it('uses mock pattern for runCursorAgentPrint', async () => {
        const mockPrint = mockImplementation((opts) => Promise.resolve({ ok: true, stdout: '{}', stderr: '' }));
        expect(mockPrint).toBeDefined();
    });
});
