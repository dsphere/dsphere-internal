import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
    TASK_PROGRESS_FILE,
    writeTaskProgress,
    readTaskProgress,
    clearTaskProgress,
    scanPendingTaskProgress
} from '../taskProgressStore.js';

jest.mock('../taskProgressStore.js');

describe('taskProgressStore', () => {
    let savedEnv;

    before(() => {
        savedEnv = process.env.DSPHERE_TASK_PROGRESS_PERSIST_ENABLED;
        process.env.DSPHERE_TASK_PROGRESS_PERSIST_ENABLED = '1';
    });

    after(() => {
        if (savedEnv === undefined) delete process.env.DSPHERE_TASK_PROGRESS_PERSIST_ENABLED;
        else process.env.DSPHERE_TASK_PROGRESS_PERSIST_ENABLED = savedEnv;
    });

    it('round-trips write, read, clear', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-tp-'));
        const taskId = 'tp-test-1';
        const ok = writeTaskProgress({
            workspaceDir: tmp,
            taskId,
            kind: 'message',
            stage: 'command_chain',
            stepIndex: 2,
            totalSteps: 5,
            retryCount: 1,
            resumeContext: { commandName: 'terminal' }
        });
        assert.equal(ok, true);

        const progress = readTaskProgress({ workspaceDir: tmp, taskId });
        assert.ok(progress);
        assert.equal(progress.taskId, taskId);
        assert.equal(progress.stage, 'command_chain');
        assert.equal(progress.stepIndex, 2);
        assert.equal(progress.totalSteps, 5);
        assert.equal(progress.retryCount, 1);
        assert.deepEqual(progress.resumeContext, { commandName: 'terminal' });
        assert.equal(progress.failureSnapshot, null);
        assert.ok(progress.updatedAt);

        clearTaskProgress({ workspaceDir: tmp, taskId });
        assert.equal(readTaskProgress({ workspaceDir: tmp, taskId }), null);
    });

    it('stores failure snapshot', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-tp-'));
        const taskId = 'tp-fail-1';
        writeTaskProgress({
            workspaceDir: tmp,
            taskId,
            stage: 'bridge_wait',
            failureSnapshot: { failureClass: 'timeout', code: 1, stderrTail: 'timed out' }
        });
        const progress = readTaskProgress({ workspaceDir: tmp, taskId });
        assert.ok(progress);
        assert.equal(progress.failureSnapshot.failureClass, 'timeout');
        assert.equal(progress.failureSnapshot.stderrTail, 'timed out');
    });

    it('scanPendingTaskProgress finds entries', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-tp-'));
        writeTaskProgress({
            workspaceDir: tmp,
            taskId: 'scan-a',
            stage: 'command_chain',
            stepIndex: 0,
            totalSteps: 3
        });
        writeTaskProgress({
            workspaceDir: tmp,
            taskId: 'scan-b',
            stage: 'deferred_extractor'
        });
        const pending = scanPendingTaskProgress(tmp);
        assert.equal(pending.length, 2);
        const segments = pending.map((p) => p.taskSegment).sort();
        assert.deepEqual(segments, ['scan-a', 'scan-b']);
    });

    it('scanPendingTaskProgress returns empty for missing directory', () => {
        const result = scanPendingTaskProgress('/nonexistent/path/xyz');
        assert.deepEqual(result, []);
    });

    it('returns false when feature flag is disabled', () => {
        const oldVal = process.env.DSPHERE_TASK_PROGRESS_PERSIST_ENABLED;
        process.env.DSPHERE_TASK_PROGRESS_PERSIST_ENABLED = '0';
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-tp-'));
        const ok = writeTaskProgress({
            workspaceDir: tmp,
            taskId: 'tp-disabled',
            stage: 'command_chain'
        });
        assert.equal(ok, false);
        assert.equal(readTaskProgress({ workspaceDir: tmp, taskId: 'tp-disabled' }), null);
        process.env.DSPHERE_TASK_PROGRESS_PERSIST_ENABLED = oldVal;
    });

    it('returns false for missing workspaceDir', () => {
        const ok = writeTaskProgress({ workspaceDir: '', taskId: 'x', stage: 'command_chain' });
        assert.equal(ok, false);
    });

    it('readTaskProgress returns null for unknown task', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-tp-'));
        assert.equal(readTaskProgress({ workspaceDir: tmp, taskId: 'nope' }), null);
    });

    it('clearTaskProgress is safe on missing files', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-tp-'));
        assert.doesNotThrow(() => clearTaskProgress({ workspaceDir: tmp, taskId: 'ghost' }));
    });

    it('overwrites existing progress on second write', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-tp-'));
        const taskId = 'tp-overwrite';
        writeTaskProgress({ workspaceDir: tmp, taskId, stage: 'command_chain', stepIndex: 0 });
        writeTaskProgress({ workspaceDir: tmp, taskId, stage: 'deferred_extractor', stepIndex: 1 });
        const progress = readTaskProgress({ workspaceDir: tmp, taskId });
        assert.equal(progress.stage, 'deferred_extractor');
        assert.equal(progress.stepIndex, 1);
    });
});
