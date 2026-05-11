import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createCrawlWorkspace, parseCsvLine } from '../crawlWorkspace.js';

jest.mock('../crawlWorkspace.js');

describe('crawlWorkspace', () => {
    test('parseCsvLine handles quoted commas', () => {
    assert.deepEqual(parseCsvLine('a,"b,c",d'), ['a', 'b,c', 'd']);
});

test('appendCsvRecord skips duplicate SourceURL', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'cw-'));
    try {
        const ws = createCrawlWorkspace({ workspaceDir: root, taskSessionId: 't1' });
        const cols = ['Name', 'SourceURL'];
        ws.appendCsvRecord({
            columns: cols,
            record: { Name: 'A', SourceURL: 'https://u.test/1' }
        });
        const second = ws.appendCsvRecord({
            columns: cols,
            record: { Name: 'B', SourceURL: 'https://u.test/1' }
        });
        assert.equal(second.appended, false);
        const raw = fs.readFileSync(ws.paths.recordsCsv, 'utf8');
        const lines = raw.trim().split('\n');
        assert.equal(lines.length, 2);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test('writeDiscoveredBulk dedupes URLs', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'cw-'));
    try {
        const ws = createCrawlWorkspace({ workspaceDir: root, taskSessionId: 't2' });
        ws.writeDiscoveredBulk(['https://a', 'https://b'], { seedRows: [] });
        ws.writeDiscoveredBulk(['https://a', 'https://c'], { seedRows: [] });
        const raw = fs.readFileSync(ws.paths.discoveredUrls, 'utf8');
        const lines = raw.trim().split('\n').filter(Boolean);
        assert.equal(lines.length, 3);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});

test('handles null/undefined URL gracefully', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'cw-null-'));
    try {
        const ws = createCrawlWorkspace({ workspaceDir: root, taskSessionId: 't3' });
        ws.writeDiscoveredBulk([null, undefined], { seedRows: [] });
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
});
});
