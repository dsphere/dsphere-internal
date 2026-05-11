import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import path from 'path';
import fsPromises from 'fs/promises';
import { getDeterministicFilesystemCandidate } from '../filesystemPlanner.js';
import { validateFilesystemPlanStep } from '../permissionValidator.js';
import { runFilesystemTask } from '../filesystemRuntime.js';
import { normalizeFilesystemPlanStep } from '../toolSchema.js';

jest.mock('../filesystemPlanner.js');
jest.mock('../permissionValidator.js');
jest.mock('../filesystemRuntime.js');
jest.mock('../toolSchema.js');

describe('filesystem.optimization', () => {
    const mkTempWorkspace = async () => {
    const base = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'dsphere-file-opt-'));
    return path.resolve(base);
};

test('deterministic candidate selects extension delete in Downloads', async () => {
    const workspace = await mkTempWorkspace();
    const candidate = getDeterministicFilesystemCandidate({
        goal: 'delete the .zip type files inside the user download folder',
        workspaceDir: workspace,
        history: []
    });
    assert.ok(candidate);
    assert.equal(candidate.tool, 'delete_files_by_extension');
    assert.equal(candidate.extension, '.zip');
});

test('validator blocks outside-workspace delete for unsupported extension', async () => {
    const workspace = await mkTempWorkspace();
    const externalPath = path.join(os.homedir(), 'Downloads');
    assert.throws(() => {
        validateFilesystemPlanStep({
            done: false,
            tool: 'delete_files_by_extension',
            path: externalPath,
            extension: '.csv'
        }, { workspaceDir: workspace });
    }, /filesystem_validation_invalid_extension|filesystem_validation_path_outside_workspace/);
});

test('runtime marks destructive blocked validation as failure', async () => {
    const workspace = await mkTempWorkspace();
    const previousCwd = process.cwd();
    try {
        process.chdir(workspace);
        const result = await runFilesystemTask({
            goal: 'delete outside workspace root',
            tool: 'delete_file',
            pathText: path.parse(workspace).root,
            maxSteps: 1
        });
        assert.equal(result.ok, false);
        assert.ok(String(result.summary || '').includes('file_blocked_scope') || String(result.summary || '').includes('blocked'));
    } finally {
        process.chdir(previousCwd);
    }
});

test('normalize step expands home shortcut path for mac/linux style input', async () => {
    const workspace = await mkTempWorkspace();
    const normalized = normalizeFilesystemPlanStep({
        done: false,
        tool: 'list_directory',
        path: '~/Downloads'
    }, { workspaceDir: workspace });
    assert.ok(String(normalized.targetPath || '').startsWith(os.homedir()));
});

test('deterministic candidate resolves home folder alias', async () => {
    const workspace = await mkTempWorkspace();
    const candidate = getDeterministicFilesystemCandidate({
        goal: 'list files in my folder',
        workspaceDir: workspace,
        history: []
    });
    assert.ok(candidate);
    assert.equal(candidate.tool, 'list_directory');
    assert.equal(path.resolve(candidate.targetPath), path.resolve(os.homedir()));
});

test('mac trash destructive operations are blocked by validator', async () => {
    if (process.platform !== 'darwin') return;
    const workspace = await mkTempWorkspace();
    const macTrash = path.join(os.homedir(), '.Trash');
    assert.throws(() => {
        validateFilesystemPlanStep({
            done: false,
            tool: 'delete_files_by_extension',
            path: macTrash,
            extension: '.zip'
        }, { workspaceDir: workspace });
    }, /filesystem_validation_trash_destructive_blocked/);
});
});
