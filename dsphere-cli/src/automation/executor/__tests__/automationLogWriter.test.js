import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AutomationLogWriter, createAutomationLogWriter } from '../automationLogWriter.js';

jest.mock('../automationLogWriter.js');

describe('automationLogWriter', () => {
    const tmpRoot = () => path.join(os.tmpdir(), `dsphere-log-test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

const cleanup = (dir) => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ }
};

test('AutomationLogWriter creates log file on first write', () => {
    const ws = tmpRoot();
    try {
        const w = new AutomationLogWriter({ workspaceDir: ws, taskId: 'task-1' });
        assert.equal(w.logPath, null);
        w.write('hello');
        assert.ok(w.logPath);
        assert.ok(fs.existsSync(w.logPath));
        const content = fs.readFileSync(w.logPath, 'utf8');
        assert.ok(content.includes('hello'));
        assert.ok(content.includes('taskId=task-1'));
        w.close();
        const final = fs.readFileSync(w.logPath, 'utf8');
        assert.ok(final.includes('automation log end'));
    } finally {
        cleanup(ws);
    }
});

test('AutomationLogWriter appends multiple lines with timestamps', () => {
    const ws = tmpRoot();
    try {
        const w = new AutomationLogWriter({ workspaceDir: ws, taskId: 'multi-line' });
        w.write('line1');
        w.write('line2');
        w.write('line3');
        w.close();
        const lines = fs.readFileSync(w.logPath, 'utf8').split('\n').filter(Boolean);
        assert.ok(lines.length >= 5);
        assert.ok(lines.some((l) => l.includes('line1')));
        assert.ok(lines.some((l) => l.includes('line2')));
        assert.ok(lines.some((l) => l.includes('line3')));
        const dataLines = lines.filter((l) => !l.startsWith('#'));
        for (const dl of dataLines) {
            assert.match(dl, /^\d{4}-\d{2}-\d{2}T/);
            assert.match(dl, /[+-]\d{2}:\d{2}\s{2}/, 'timestamps should include local timezone offset');
        }
    } finally {
        cleanup(ws);
    }
});

test('AutomationLogWriter.close() is idempotent', () => {
    const ws = tmpRoot();
    try {
        const w = new AutomationLogWriter({ workspaceDir: ws, taskId: 'idempotent' });
        w.write('x');
        w.close();
        w.close();
        w.close();
        const content = fs.readFileSync(w.logPath, 'utf8');
        const endMarkers = content.match(/automation log end/g) || [];
        assert.equal(endMarkers.length, 1, 'footer written only once');
    } finally {
        cleanup(ws);
    }
});

test('write after close is a no-op', () => {
    const ws = tmpRoot();
    try {
        const w = new AutomationLogWriter({ workspaceDir: ws, taskId: 'after-close' });
        w.write('before');
        w.close();
        const sizeBefore = fs.statSync(w.logPath).size;
        w.write('after');
        const sizeAfter = fs.statSync(w.logPath).size;
        assert.equal(sizeBefore, sizeAfter);
    } finally {
        cleanup(ws);
    }
});

test('createAutomationLogWriter returns null when workspaceDir missing', () => {
    assert.equal(createAutomationLogWriter({ workspaceDir: '', taskId: 'x' }), null);
    assert.equal(createAutomationLogWriter({ workspaceDir: '/tmp', taskId: '' }), null);
    assert.equal(createAutomationLogWriter({}), null);
});

test('log file is placed under automation/<taskId>/', () => {
    const ws = tmpRoot();
    try {
        const w = new AutomationLogWriter({ workspaceDir: ws, taskId: 'deep-path' });
        w.write('check path');
        w.close();
        const rel = path.relative(ws, w.logPath);
        const parts = rel.split(path.sep);
        assert.equal(parts[0], 'automation');
        assert.equal(parts[1], 'deep-path');
        assert.equal(parts[2], 'automation.log');
    } finally {
        cleanup(ws);
    }
});
});
