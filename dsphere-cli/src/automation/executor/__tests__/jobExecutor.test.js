import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { JobExecutor } from '../jobExecutor.js';
import { writeCommandChainCheckpoint } from '../commandChainCheckpoint.js';

jest.mock('../jobExecutor.js');
jest.mock('../commandChainCheckpoint.js');

describe('jobExecutor', () => {
    it('executes command chain with a single successful command', async () => {
        let count = 0;
        const executor = new JobExecutor({
            runCommand: async () => {
                count += 1;
                return { code: 0, stdout: 'ok', stderr: '' };
            }
        });
        const result = await executor.executeCommandChain({
            taskSpec: { taskId: 't1', kind: 'message' },
            commands: [{ source: 'terminal --goal x', commandName: 'terminal', args: ['--goal', 'x'] }]
        });
        assert.equal(result.ok, true);
        assert.equal(result.executedCount, 1);
        assert.equal(count, 1);
    });

    it('wraps queued task execution result', async () => {
        const lines = [];
        const executor = new JobExecutor({
            runCommand: async () => ({ code: 0 }),
            logger: (line) => lines.push(String(line))
        });
        const result = await executor.executeQueuedTask({
            taskSpec: { taskId: 'q1', kind: 'web_cli_relay' },
            execute: async () => ({ code: 0, stdout: 'ok\nline2', stderr: 'warn-line' })
        });
        assert.equal(result.ok, true);
        assert.equal(result.executedCount, 1);
        assert.ok(lines.some((line) => line.includes('relay_stdout ok')));
        assert.ok(lines.some((line) => line.includes('relay_stdout line2')));
        assert.ok(lines.some((line) => line.includes('relay_stderr warn-line')));
    });

    it('fails deferred CLI extractor when extractor agent pipeline is unavailable', async () => {
        const executor = new JobExecutor({ runCommand: async () => ({}) });
        const bridgeTask = {
            status: 'completed',
            taskSessionId: 'sess-test',
            result: {
                output: {
                    format: 'csv',
                    metadata: { cliExtractorPending: true },
                    columns: [],
                    rows: []
                },
                planner: {
                    pendingCliExtractor: {
                        extractorScript: 'return { columns: ["A"], rows: [["1"]] };',
                        context: { domHtml: '<html><body></body></html>', url: 'https://example.test/' }
                    }
                }
            }
        };
        const wrapped = await executor.executeBridgeTask({
            taskSpec: { taskId: 'b1', kind: 'browser_extension' },
            execute: async () => bridgeTask
        });
        assert.equal(wrapped.ok, false);
        assert.match(String(wrapped.cliExtractor?.error || ''), /extractor_script_not_executable_after_planner_pipeline|extractor_agent_pipeline_failed/);
        assert.equal(typeof wrapped.replayDomContext?.domHtml, 'string');
        assert.ok(wrapped.bridgeTask.result.planner.pendingCliExtractor);
    });

    it('does not apply deferred extractor when only legacy seed script is present', async () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-bridge-ws-'));
        const executor = new JobExecutor({
            runCommand: async () => ({}),
            workspaceDir: tmp
        });
        const html = '<html><body><p id="x">hi</p></body></html>';
        const bridgeTask = {
            status: 'completed',
            taskSessionId: 'sess-ws-file',
            result: {
                output: {
                    format: 'csv',
                    metadata: { cliExtractorPending: true },
                    columns: [],
                    rows: []
                },
                planner: {
                    pendingCliExtractor: {
                        extractorScript:
                            'return { columns: ["T"], rows: [[String(context.domLlmMarkdownText||"").includes("hi")?"hi":"x"]] };',
                        context: { domHtml: html, url: 'https://example.test/', title: 't', goal: 'g' }
                    }
                }
            }
        };
        const wrapped = await executor.executeBridgeTask({
            taskSpec: { taskId: 'b2', kind: 'browser_extension' },
            execute: async () => bridgeTask
        });
        assert.equal(wrapped.ok, false);
        assert.match(String(wrapped.cliExtractor?.error || ''), /extractor_script_not_executable_after_planner_pipeline|extractor_agent_pipeline_failed/);
    });

    it('skips deferred CLI extractor for bridge.generic.web_task without action-executor metadata', async () => {
        const executor = new JobExecutor({ runCommand: async () => ({}) });
        const bridgeTask = {
            taskType: 'bridge.generic.web_task',
            status: 'completed',
            taskSessionId: 'sess-web-task-type',
            result: {
                output: {
                    format: 'json',
                    metadata: { cliExtractorPending: true },
                    columns: [],
                    rows: []
                },
                planner: {
                    pendingCliExtractor: {
                        extractorScript: 'return { columns: ["A"], rows: [["should-not-run"]] };',
                        context: { domHtml: '<html><body></body></html>', url: 'https://example.test/' }
                    }
                }
            }
        };
        const wrapped = await executor.executeBridgeTask({
            taskSpec: { taskId: 'b-web-task', kind: 'browser_extension' },
            execute: async () => bridgeTask
        });
        assert.equal(wrapped.ok, true);
        assert.equal(wrapped.cliExtractor?.skipped, true);
        assert.deepEqual(wrapped.bridgeTask.result.output.rows, []);
        assert.ok(wrapped.bridgeTask.result.planner.pendingCliExtractor);
    });

    it('skips deferred CLI extractor when bridge task is action-executor output', async () => {
        const executor = new JobExecutor({ runCommand: async () => ({}) });
        const bridgeTask = {
            status: 'completed',
            taskSessionId: 'sess-action-exec',
            result: {
                output: {
                    format: 'json',
                    metadata: {
                        bridgeActionExecutor: true,
                        cliExtractorPending: true
                    },
                    columns: [],
                    rows: []
                },
                planner: {
                    pendingCliExtractor: {
                        extractorScript: 'return { columns: ["A"], rows: [["should-not-run"]] };',
                        context: { domHtml: '<html><body></body></html>', url: 'https://example.test/' }
                    }
                }
            }
        };
        const wrapped = await executor.executeBridgeTask({
            taskSpec: { taskId: 'b-action', kind: 'browser_extension' },
            execute: async () => bridgeTask
        });
        assert.equal(wrapped.ok, true);
        assert.equal(wrapped.cliExtractor?.skipped, true);
        assert.deepEqual(wrapped.bridgeTask.result.output.rows, []);
    });

    it('skips CLI extractor when bridge completed on extension with tabular data only', async () => {
        const executor = new JobExecutor({ runCommand: async () => ({}) });
        const bridgeTask = {
            status: 'completed',
            taskSessionId: 'sess-direct',
            result: {
                output: {
                    format: 'csv',
                    metadata: {
                        cliExtractorPending: false,
                        selectedStrategy: 'extension_emit_extracted_data',
                        attemptedStrategies: ['extension_emit_extracted_data'],
                        extractorValidationSummary: {
                            valid: true,
                            metrics: { item_count: 1, required_field_coverage: {} },
                            errors: []
                        }
                    },
                    columns: ['A'],
                    rows: [['ok']]
                },
                planner: { conversation: [] }
            }
        };
        const wrapped = await executor.executeBridgeTask({
            taskSpec: { taskId: 'b3', kind: 'browser_extension' },
            execute: async () => bridgeTask
        });
        assert.equal(wrapped.ok, true);
        assert.equal(wrapped.cliExtractor?.skipped, true);
        assert.equal(
            wrapped.bridgeTask.result.output.metadata?.selectedStrategy,
            'extension_emit_extracted_data'
        );
        assert.equal(wrapped.bridgeTask.result.output.metadata?.extractorValidationSummary?.valid, true);
    });

    it('preserves extension defer metadata keys when deferred CLI apply fails', async () => {
        const executor = new JobExecutor({ runCommand: async () => ({}) });
        const bridgeTask = {
            status: 'completed',
            taskSessionId: 'sess-defer-meta',
            result: {
                output: {
                    format: 'csv',
                    metadata: {
                        cliExtractorPending: true,
                        extensionEmitDeferredToCli: true,
                        attemptedStrategies: ['extension_emit_extracted_data'],
                        fallbackReason: 'extension_emit_validation_failed'
                    },
                    columns: [],
                    rows: []
                },
                planner: {
                    pendingCliExtractor: {
                        extractorScript: 'return { columns: ["A"], rows: [["1"]] };',
                        context: { domHtml: '<html><body></body></html>', url: 'https://example.test/' }
                    }
                }
            }
        };
        const wrapped = await executor.executeBridgeTask({
            taskSpec: { taskId: 'b4', kind: 'browser_extension' },
            execute: async () => bridgeTask
        });
        assert.equal(wrapped.ok, false);
        assert.equal(
            String(wrapped.bridgeTask.result.output.metadata?.fallbackReason || ''),
            'extension_emit_validation_failed'
        );
        assert.ok(Array.isArray(wrapped.bridgeTask.result.output.metadata?.attemptedStrategies));
        assert.ok(
            wrapped.bridgeTask.result.output.metadata.attemptedStrategies.includes(
                'extension_emit_extracted_data'
            )
        );
    });

    it('resumes command chain from checkpoint (second step only)', async () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-exec-ck-'));
        const taskId = 'resume-chain-1';
        const commands = [
            { commandName: 'terminal', args: ['--goal', 'a'], source: 's1' },
            { commandName: 'terminal', args: ['--goal', 'b'], source: 's2' }
        ];
        writeCommandChainCheckpoint({
            workspaceDir: tmp,
            taskId,
            stepIndex: 0,
            executions: [{ code: 0, stdout: 'first' }],
            commands,
            flags: {}
        });
        let calls = 0;
        const executor = new JobExecutor({
            workspaceDir: tmp,
            runCommand: async ({ args }) => {
                calls += 1;
                assert.ok(args.includes('b'));
                return { code: 0, stdout: 'second' };
            }
        });
        const result = await executor.executeCommandChain({
            taskSpec: { taskId, kind: 'message' },
            commands,
            flags: {},
            resumeFromCheckpoint: true,
            enableCommandChainCheckpoint: true
        });
        assert.equal(result.ok, true);
        assert.equal(calls, 1);
        assert.equal(result.executions.length, 2);
    });
});

