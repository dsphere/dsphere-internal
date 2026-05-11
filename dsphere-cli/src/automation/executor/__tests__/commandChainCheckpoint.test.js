import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    CHAIN_CHECKPOINT_FILE,
    clearCommandChainCheckpoint,
    commandsMatchCheckpoint,
    readCommandChainCheckpoint,
    scanPendingCommandChainCheckpoints,
    writeCommandChainCheckpoint
} from '../commandChainCheckpoint.js';

jest.mock('../commandChainCheckpoint.js');

describe('commandChainCheckpoint', () => {
    it('round-trips write read clear', () => {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-ck-'));
        const taskId = 'relay-test-1';
        const commands = [{ commandName: 'browser', args: ['--goal', 'x'], source: 's' }];
        const executions = [{ code: 0, stdout: 'a' }];
        writeCommandChainCheckpoint({
            workspaceDir: tmp,
            taskId,
            automationSessionId: 'as',
            stepIndex: 0,
            executions,
            commands,
            flags: { json: true }
        });
        const dir = path.join(tmp, 'automation', taskId);
        assert.ok(fs.existsSync(path.join(dir, CHAIN_CHECKPOINT_FILE)));
        const ck = readCommandChainCheckpoint({ workspaceDir: tmp, taskId });
        assert.equal(ck.stepIndex, 0);
        assert.equal(ck.executions.length, 1);
        assert.ok(commandsMatchCheckpoint(commands, ck));
        const scanned = scanPendingCommandChainCheckpoints(tmp);
        assert.equal(scanned.length, 1);
        clearCommandChainCheckpoint({ workspaceDir: tmp, taskId });
        assert.equal(readCommandChainCheckpoint({ workspaceDir: tmp, taskId }), null);
    });

    it('commandsMatchCheckpoint is false when commands differ', () => {
        const ck = { commands: [{ commandName: 'a', args: [], source: '' }] };
        assert.equal(commandsMatchCheckpoint([{ commandName: 'b', args: [], source: '' }], ck), false);
    });
});
