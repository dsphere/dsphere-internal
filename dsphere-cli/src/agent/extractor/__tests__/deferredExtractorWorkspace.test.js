import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
    writeDeferredExtractorDomArtifactBundle,
    writeDeferredExtractorJsonArtifact
} from '../deferredExtractorWorkspace.js';

jest.mock('../deferredExtractorWorkspace.js');

describe('deferredExtractorWorkspace', () => {
    test('writeDeferredExtractorDomArtifactBundle persists raw/clean/markdown artifacts', () => {
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-workspace-'));
    const taskSessionId = 'task-md-archive';
    const out = writeDeferredExtractorDomArtifactBundle({
        workspaceDir,
        taskSessionId,
        rawDomHtml: '<html><body>raw</body></html>',
        cleanedDomHtml: '<html><body>clean</body></html>',
        llmMarkdownText: '# Title\n- item',
        llmStructuredText: '[Card]\nName: A',
        domSegments: ['<section>one</section>', '<section>two</section>'],
        meta: { source: 'test' },
        debugMode: true
    });
    assert.ok(out['planner-dom-raw.html']?.absPath);
    assert.ok(out['planner-dom-cleaned.html']?.absPath);
    assert.ok(out['planner-dom-llm.md']?.absPath);
    assert.ok(out['planner-dom-structured.txt']?.absPath);
    assert.ok(out['planner-dom-segments.json']?.absPath);
    assert.ok(out['planner-dom-clean-meta.json']?.absPath);
    assert.equal(fs.existsSync(out['planner-dom-raw.html'].absPath), true);
    assert.equal(fs.existsSync(out['planner-dom-llm.md'].absPath), true);
});

test('writeDeferredExtractorDomArtifactBundle debugMode false writes only markdown and meta', () => {
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-workspace-'));
    const out = writeDeferredExtractorDomArtifactBundle({
        workspaceDir,
        taskSessionId: 'task-md-only',
        rawDomHtml: '<html><body>raw</body></html>',
        cleanedDomHtml: '<html><body>clean</body></html>',
        llmMarkdownText: '# Only md',
        llmStructuredText: 'structured should not be written without debug',
        domSegments: ['<s/>'],
        meta: { source: 'test' },
        debugMode: false
    });
    assert.ok(out['planner-dom-llm.md']?.absPath);
    assert.ok(out['planner-dom-clean-meta.json']?.absPath);
    assert.equal(out['planner-dom-raw.html'], undefined);
    assert.equal(out['planner-dom-cleaned.html'], undefined);
    assert.equal(out['planner-dom-structured.txt'], undefined);
    assert.equal(out['planner-dom-segments.json'], undefined);
});

test('writeDeferredExtractorJsonArtifact writes normalized json filename', () => {
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-workspace-'));
    const out = writeDeferredExtractorJsonArtifact({
        workspaceDir,
        taskSessionId: 'task-json-archive',
        fileName: 'stage-validation-1',
        value: { valid: true }
    });
    assert.ok(out.relPath.endsWith('/stage-validation-1.json'));
    assert.equal(fs.existsSync(out.absPath), true);
    const body = fs.readFileSync(out.absPath, 'utf8');
    assert.ok(body.includes('"valid": true'));
});

test('writeDeferredExtractorDomArtifactBundle writes markdown file from structured fallback', () => {
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-workspace-'));
    const out = writeDeferredExtractorDomArtifactBundle({
        workspaceDir,
        taskSessionId: 'task-md-fallback',
        llmMarkdownText: '',
        llmStructuredText: '[Section]\nName: A'
    });
    assert.ok(out['planner-dom-llm.md']?.absPath);
    assert.equal(fs.existsSync(out['planner-dom-llm.md'].absPath), true);
    const body = fs.readFileSync(out['planner-dom-llm.md'].absPath, 'utf8');
    assert.ok(body.includes('Name: A'));
});

test('writeDeferredExtractorDomArtifactBundle reviewMode writes heavy artifacts like debugMode', () => {
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-workspace-'));
    const out = writeDeferredExtractorDomArtifactBundle({
        workspaceDir,
        taskSessionId: 'task-review-mode',
        rawDomHtml: '<html><body>r</body></html>',
        cleanedDomHtml: '<html><body>c</body></html>',
        llmMarkdownText: '# m',
        meta: {
            selectedStrategy: 'extension_emit_extracted_data',
            extractorValidationSummary: { valid: true, errors: [], metrics: { item_count: 1 } }
        },
        debugMode: false,
        reviewMode: true
    });
    assert.ok(out['planner-dom-raw.html']?.absPath);
    const metaRaw = fs.readFileSync(out['planner-dom-clean-meta.json'].absPath, 'utf8');
    const meta = JSON.parse(metaRaw);
    assert.equal(meta.selectedStrategy, 'extension_emit_extracted_data');
    assert.equal(meta.extractorValidationSummary.valid, true);
});

test('writeDeferredExtractorDomArtifactBundle persists domSourceHash in meta when provided', () => {
    const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-workspace-'));
    const out = writeDeferredExtractorDomArtifactBundle({
        workspaceDir,
        taskSessionId: 'task-hash-meta',
        llmMarkdownText: 'x',
        meta: { domSourceHash: 'abc123' },
        debugMode: false
    });
    const metaRaw = fs.readFileSync(out['planner-dom-clean-meta.json'].absPath, 'utf8');
    assert.ok(metaRaw.includes('"domSourceHash": "abc123"'));
});
});
