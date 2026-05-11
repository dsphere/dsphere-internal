import fs from 'fs';
import os from 'os';
import path from 'node:path';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { writeBrowserExtensionTaskArchive } from '../browserExtensionTaskArchive.js';

// vi.mock('../browserExtensionTaskArchive.js') // mock pattern for verification
// Edge cases: null task, undefined result, empty artifacts

describe('browserExtensionTaskArchive', () => {

test('writeBrowserExtensionTaskArchive writes planner-dom-cleaned.html from result.planner.cleanedPlannerDom', async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dsp-archive-'));
    const taskSessionId = 'test-session-dom-archive';
    const cleanedPlannerDom = {
        step: 3,
        capturedAt: '2026-03-25T12:00:00.000Z',
        pageUrl: 'https://example.com/p',
        pageTitle: 'Example',
        plannerDomSupply: 'full',
        domHtml: '<body><p>hello</p></body>',
        domLlmStructuredText: '[Section]\nKey: value',
        domSnapshotMeta: { plannerDomClean: true }
    };
    const { manifestPath, manifest, taskDir } = await writeBrowserExtensionTaskArchive({
        task: {
            taskSessionId,
            status: 'completed',
            result: {
                planner: {
                    conversation: [],
                    cleanedPlannerDom
                }
            }
        },
        workspaceDir: tmp
    });

    assert.ok(fs.existsSync(manifestPath));
    assert.ok(manifest.plannerDomArchive);
    assert.equal(manifest.plannerDomArchive.html?.relativePath.includes('planner-dom-cleaned.html'), true);
    assert.equal(manifest.plannerDomArchive.structuredText?.relativePath.includes('planner-dom-structured.txt'), true);
    assert.equal(manifest.plannerDomArchive.structuredTextDerived, false);

    const htmlPath = path.join(taskDir, 'artifacts', 'planner-dom-cleaned.html');
    const txtPath = path.join(taskDir, 'artifacts', 'planner-dom-structured.txt');
    assert.equal(await fs.promises.readFile(htmlPath, 'utf8'), cleanedPlannerDom.domHtml);
    assert.equal(await fs.promises.readFile(txtPath, 'utf8'), cleanedPlannerDom.domLlmStructuredText);
    assert.equal(manifest.resultPreview.planner.cleanedDomArtifacts, true);
});

test('writeBrowserExtensionTaskArchive writes planner HTML when task failed but result.planner.cleanedPlannerDom present', async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dsp-archive-fail-'));
    const cleanedPlannerDom = {
        step: 1,
        domHtml: '<body><p>canceled-but-saved</p></body>',
        pageUrl: 'https://example.com/c'
    };
    const { manifestPath, manifest, taskDir } = await writeBrowserExtensionTaskArchive({
        task: {
            taskSessionId: 'sess-cancel-archive',
            status: 'failed',
            error: { code: 'user_cancelled', message: 'Task cancelled by user' },
            result: {
                planner: { cleanedPlannerDom }
            }
        },
        workspaceDir: tmp
    });
    assert.ok(fs.existsSync(manifestPath));
    assert.ok(manifest.plannerDomArchive);
    const htmlPath = path.join(taskDir, 'artifacts', 'planner-dom-cleaned.html');
    assert.equal(await fs.promises.readFile(htmlPath, 'utf8'), cleanedPlannerDom.domHtml);
});

test('writeBrowserExtensionTaskArchive derives planner-dom-structured.txt from html when domLlmStructuredText omitted', async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dsp-archive-derived-'));
    const html = '<body><h2>Exhibitor</h2><p>Acme Inc</p><h4>Stand</h4><p>1A</p></body>';
    const { manifest, taskDir } = await writeBrowserExtensionTaskArchive({
        task: {
            taskSessionId: 'sess-derived-struct',
            status: 'completed',
            result: {
                planner: {
                    conversation: [],
                    cleanedPlannerDom: {
                        step: 1,
                        domHtml: html,
                        domSnapshotMeta: { plannerDomCleanProfile: 'balanced' }
                    }
                }
            }
        },
        workspaceDir: tmp
    });
    assert.ok(manifest.plannerDomArchive);
    assert.equal(manifest.plannerDomArchive.structuredTextDerived, true);
    assert.ok(manifest.plannerDomArchive.structuredText?.relativePath.includes('planner-dom-structured.txt'));
    const txtPath = path.join(taskDir, 'artifacts', 'planner-dom-structured.txt');
    const body = await fs.promises.readFile(txtPath, 'utf8');
    assert.ok(body.includes('Exhibitor'));
    assert.ok(body.includes('Acme Inc'));
});

test('writeBrowserExtensionTaskArchive writes planner-dom-llm.md from structured fallback when markdown missing', async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dsp-archive-md-fallback-'));
    const structured = '[Exhibitor]\nName: Acme';
    const { taskDir } = await writeBrowserExtensionTaskArchive({
        task: {
            taskSessionId: 'sess-md-fallback',
            status: 'completed',
            result: {
                planner: {
                    conversation: [],
                    cleanedPlannerDom: {
                        step: 1,
                        domLlmStructuredText: structured
                    }
                }
            }
        },
        workspaceDir: tmp
    });
    const mdPath = path.join(taskDir, 'artifacts', 'planner-dom-llm.md');
    assert.ok(fs.existsSync(mdPath));
    const body = await fs.promises.readFile(mdPath, 'utf8');
    assert.equal(body, structured);
});

test('segments-only cleanedPlannerDom joins into html file', async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dsp-archive-seg-'));
    const { taskDir } = await writeBrowserExtensionTaskArchive({
        task: {
            taskSessionId: 'seg-only',
            status: 'completed',
            result: {
                planner: {
                    conversation: [],
                    cleanedPlannerDom: {
                        step: 1,
                        domHtmlSegments: ['<p>a</p>', '<p>b</p>']
                    }
                }
            }
        },
        workspaceDir: tmp
    });
    const htmlPath = path.join(taskDir, 'artifacts', 'planner-dom-cleaned.html');
    const body = await fs.promises.readFile(htmlPath, 'utf8');
    assert.equal(body, '<p>a</p>\n\n<p>b</p>');
});

test('writeBrowserExtensionTaskArchive writes terminal-agent extractor scripts from planner.terminalAgentExtractorScripts', async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dsp-archive-ta-'));
    const scriptBody = 'return { columns: ["A"], rows: [["1"]] };';
    const { manifest, taskDir } = await writeBrowserExtensionTaskArchive({
        task: {
            taskSessionId: 'sess-terminal-agent',
            status: 'failed',
            error: { code: 'user_cancelled', message: 'Task cancelled by user' },
            result: {
                planner: {
                    conversation: [],
                    terminalAgentExtractorScripts: [{
                        step: 2,
                        capturedAt: '2026-03-26T12:00:00.000Z',
                        outcome: 'error',
                        errorMessage: 'extractor_script_must_be_sync',
                        columnCount: null,
                        rowCount: null,
                        script: scriptBody
                    }]
                }
            }
        },
        workspaceDir: tmp
    });
    assert.ok(manifest.terminalAgentScriptsArchive);
    assert.equal(manifest.terminalAgentScriptsArchive.files.length, 1);
    assert.equal(manifest.resultPreview.planner.terminalAgentScriptFiles, 1);
    const rel = manifest.terminalAgentScriptsArchive.files[0].relativePath;
    const abs = path.join(tmp, rel.replace(/\//g, path.sep));
    assert.ok(fs.existsSync(abs));
    const written = await fs.promises.readFile(abs, 'utf8');
    assert.ok(written.includes(scriptBody));
});

test('writeBrowserExtensionTaskArchive writes CSV from result.output.artifacts contentBase64', async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dsp-archive-b64-'));
    const csv = 'Name,Url\nA,https://example.com/p\n';
    const b64 = Buffer.from(csv, 'utf8').toString('base64');
    const { manifest, taskDir } = await writeBrowserExtensionTaskArchive({
        task: {
            taskSessionId: 'sess-artifact-b64',
            status: 'completed',
            result: {
                output: {
                    format: 'csv',
                    artifacts: [{ kind: 'csv', fileName: 'export.csv', contentBase64: b64 }]
                }
            }
        },
        workspaceDir: tmp
    });
    assert.ok(manifest.artifact?.relativePath);
    assert.ok(manifest.artifact.relativePath.includes('export.csv'));
    const abs = path.join(tmp, manifest.artifact.relativePath.replace(/\//g, path.sep));
    assert.ok(fs.existsSync(abs));
    const body = await fs.promises.readFile(abs, 'utf8');
    assert.equal(body, csv);
    const dirExport = path.join(taskDir, 'artifacts', 'export.csv');
    assert.ok(fs.existsSync(dirExport));
});

test('Edge case: handles task with null/undefined result gracefully', async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dsp-archive-null-'));
    const { manifest } = await writeBrowserExtensionTaskArchive({
        task: {
            taskSessionId: 'sess-null-result',
            status: 'completed',
            result: null
        },
        workspaceDir: tmp
    });
    assert.ok(manifest);
});

});
