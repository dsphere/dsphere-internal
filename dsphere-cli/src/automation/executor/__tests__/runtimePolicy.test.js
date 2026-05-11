import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    defaultNoRetryPolicy,
    browserRetryPolicy,
    computerRetryPolicy,
    terminalRetryPolicy,
    resolveRuntimePolicy
} from '../runtimePolicy.js';

jest.mock('../runtimePolicy.js');

describe('runtimePolicy', () => {
    describe('defaultNoRetryPolicy', () => {
        it('never retries', () => {
            const entry = { commandName: 'terminal', args: [], source: 't' };
            assert.equal(defaultNoRetryPolicy.shouldRetry(entry, { code: 1 }), false);
            assert.equal(defaultNoRetryPolicy.maxRetries, 0);
        });

        it('classifyFailure returns unknown', () => {
            assert.equal(defaultNoRetryPolicy.classifyFailure({ code: 1 }), 'unknown');
        });

        it('backoffMs returns 0', () => {
            assert.equal(defaultNoRetryPolicy.backoffMs(1), 0);
        });

        it('checkpointHints returns null', () => {
            assert.equal(defaultNoRetryPolicy.checkpointHints({}, {}), null);
        });
    });

    describe('browserRetryPolicy', () => {
        const entry = { commandName: 'browser', args: [], source: 'b' };

        it('retries on transient connection reset', () => {
            const exec = { code: 1, stderr: 'ECONNRESET' };
            assert.equal(browserRetryPolicy.shouldRetry(entry, exec), true);
            assert.equal(browserRetryPolicy.classifyFailure(exec), 'transient');
        });

        it('retries on browser closed unexpectedly', () => {
            const exec = { code: 1, stderr: 'browser closed unexpectedly' };
            assert.equal(browserRetryPolicy.shouldRetry(entry, exec), true);
            assert.equal(browserRetryPolicy.classifyFailure(exec), 'transient');
        });

        it('does not retry on timeout', () => {
            const exec = { code: 1, stderr: 'navigation timeout after 30s' };
            assert.equal(browserRetryPolicy.shouldRetry(entry, exec), false);
            assert.equal(browserRetryPolicy.classifyFailure(exec), 'timeout');
        });

        it('does not retry on unknown failure', () => {
            const exec = { code: 1, stderr: 'random error' };
            assert.equal(browserRetryPolicy.shouldRetry(entry, exec), false);
            assert.equal(browserRetryPolicy.classifyFailure(exec), 'unknown');
        });

        it('prepareRetry returns entry unchanged', () => {
            const prepared = browserRetryPolicy.prepareRetry(entry);
            assert.deepEqual(prepared, entry);
        });

        it('uses exponential backoff capped at 5000ms', () => {
            assert.equal(browserRetryPolicy.backoffMs(1), 1000);
            assert.equal(browserRetryPolicy.backoffMs(2), 2000);
            assert.equal(browserRetryPolicy.backoffMs(3), 4000);
            assert.equal(browserRetryPolicy.backoffMs(4), 5000);
        });

        it('classifies resource exhaustion', () => {
            const exec = { code: 1, stderr: 'ENOSPC: no space left on device' };
            assert.equal(browserRetryPolicy.classifyFailure(exec), 'resource');
        });

        it('returns checkpoint hints', () => {
            const exec = { code: 1, stderr: 'target closed during operation' };
            const hints = browserRetryPolicy.checkpointHints(entry, exec);
            assert.equal(hints.failureClass, 'transient');
            assert.equal(hints.retryable, true);
        });

        it('maxRetries is 1', () => {
            assert.equal(browserRetryPolicy.maxRetries, 1);
        });
    });

    describe('computerRetryPolicy', () => {
        const entry = { commandName: 'computer', args: ['--goal', 'click'], source: 'c' };

        it('retries on transient window not found', () => {
            const exec = { code: 1, stderr: 'window not found' };
            assert.equal(computerRetryPolicy.shouldRetry(entry, exec), true);
            assert.equal(computerRetryPolicy.classifyFailure(exec), 'transient');
        });

        it('retries on timeout', () => {
            const exec = { code: 1, stderr: 'operation timeout exceeded' };
            assert.equal(computerRetryPolicy.shouldRetry(entry, exec), true);
            assert.equal(computerRetryPolicy.classifyFailure(exec), 'timeout');
        });

        it('does not retry on configuration error', () => {
            const exec = { code: 1, stderr: 'permission denied for display' };
            assert.equal(computerRetryPolicy.shouldRetry(entry, exec), false);
            assert.equal(computerRetryPolicy.classifyFailure(exec), 'configuration');
        });

        it('does not retry on unknown error', () => {
            const exec = { code: 1, stderr: 'some random crash' };
            assert.equal(computerRetryPolicy.shouldRetry(entry, exec), false);
        });

        it('prepareRetry returns entry unchanged', () => {
            const prepared = computerRetryPolicy.prepareRetry(entry);
            assert.deepEqual(prepared, entry);
        });

        it('uses exponential backoff capped at 8000ms', () => {
            assert.equal(computerRetryPolicy.backoffMs(1), 2000);
            assert.equal(computerRetryPolicy.backoffMs(2), 4000);
            assert.equal(computerRetryPolicy.backoffMs(3), 8000);
            assert.equal(computerRetryPolicy.backoffMs(4), 8000);
        });

        it('maxRetries is 2', () => {
            assert.equal(computerRetryPolicy.maxRetries, 2);
        });
    });

    describe('terminalRetryPolicy', () => {
        const entry = { commandName: 'terminal', args: ['--goal', 'npm test'], source: 't' };

        it('retries on EBUSY', () => {
            const exec = { code: 1, stderr: 'EBUSY: resource busy or locked' };
            assert.equal(terminalRetryPolicy.shouldRetry(entry, exec), true);
            assert.equal(terminalRetryPolicy.classifyFailure(exec), 'transient');
        });

        it('does not retry on command not found', () => {
            const exec = { code: 127, stderr: 'command not found' };
            assert.equal(terminalRetryPolicy.shouldRetry(entry, exec), false);
            assert.equal(terminalRetryPolicy.classifyFailure(exec), 'configuration');
        });

        it('does not retry on timeout', () => {
            const exec = { code: 1, stderr: 'timeout exceeded' };
            assert.equal(terminalRetryPolicy.shouldRetry(entry, exec), false);
            assert.equal(terminalRetryPolicy.classifyFailure(exec), 'timeout');
        });

        it('prepareRetry returns entry unchanged', () => {
            const prepared = terminalRetryPolicy.prepareRetry(entry);
            assert.deepEqual(prepared, entry);
        });

        it('uses exponential backoff capped at 4000ms', () => {
            assert.equal(terminalRetryPolicy.backoffMs(1), 1000);
            assert.equal(terminalRetryPolicy.backoffMs(2), 2000);
            assert.equal(terminalRetryPolicy.backoffMs(3), 4000);
            assert.equal(terminalRetryPolicy.backoffMs(4), 4000);
        });

        it('maxRetries is 1', () => {
            assert.equal(terminalRetryPolicy.maxRetries, 1);
        });
    });

    describe('resolveRuntimePolicy', () => {
        it('maps browser to browserRetryPolicy', () => {
            assert.equal(resolveRuntimePolicy('browser').target, 'browser');
        });

        it('maps browser-extension to browserRetryPolicy', () => {
            assert.equal(resolveRuntimePolicy('browser-extension').target, 'browser');
        });

        it('maps computer to computerRetryPolicy', () => {
            assert.equal(resolveRuntimePolicy('computer').target, 'computer');
        });

        it('maps terminal to terminalRetryPolicy', () => {
            assert.equal(resolveRuntimePolicy('terminal').target, 'terminal');
        });

        it('defaults unknown commands to defaultNoRetryPolicy', () => {
            assert.equal(resolveRuntimePolicy('crawl').target, 'default');
            assert.equal(resolveRuntimePolicy('').target, 'default');
            assert.equal(resolveRuntimePolicy(null).target, 'default');
        });
    });
});
