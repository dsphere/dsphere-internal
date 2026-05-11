import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { processHtmlPage } from '../processHtmlPage.js';

jest.mock('../processHtmlPage.js');

describe('processHtmlPage', () => {
    test('processHtmlPage extracts from preloaded HTML', async () => {
    const html = `<html><body>
<h1>Title Here</h1>
<p>CompanyName: Widget Inc</p>
<p>Email: info@widget.example</p>
</body></html>`;
    const res = await processHtmlPage({
        html,
        url: 'https://ex.example/p',
        finalUrl: 'https://ex.example/p',
        extractionSchema: {
            fields: [
                { name: 'CompanyName', required: true },
                { name: 'Email', required: true }
            ],
            requiredFields: ['CompanyName']
        },
        qualityOptions: {
            minNonEmptyFields: 1,
            minUsefulFieldRatio: null
        },
        maxRetries: 0,
        attemptsBeforeExtract: 0
    });
    assert.equal(res.fetchFailed, false);
    assert.equal(res.success, true);
    assert.ok(String(res.record?.CompanyName || '').includes('Widget'));
    assert.ok(String(res.record?.SourceURL || '').includes('ex.example'));
});

test('processHtmlPage fails validation when only SourceURL is filled', async () => {
    const html = '<html><body><p>no structured fields</p></body></html>'.padEnd(400, ' ');
    const res = await processHtmlPage({
        html,
        url: 'https://ex.example/p2',
        extractionSchema: {
            fields: [{ name: 'ExhibitorName', required: true }],
            requiredFields: ['ExhibitorName']
        },
        qualityOptions: { minNonEmptyFields: 0, minUsefulFieldRatio: null },
        maxRetries: 0,
        attemptsBeforeExtract: 0
    });
    assert.equal(res.fetchFailed, false);
    assert.equal(res.success, false);
});

test('processHtmlPage resumes validated extraction when configHash matches', async () => {
    const store = new Map();
    const key = (url, file) => `${url}::${file}`;
    const workspace = {
        readUrlArtifact: (url, file) => store.get(key(url, file)) ?? null,
        writeUrlArtifact: (url, file, content) => {
            store.set(key(url, file), content);
        }
    };
    const html = `<html><body><p>CompanyName: Resume Co</p><p>Email: r@example.com</p></body></html>`;
    const extractionSchema = {
        fields: [
            { name: 'CompanyName', required: true },
            { name: 'Email', required: true }
        ],
        requiredFields: ['CompanyName']
    };
    const baseOpts = {
        url: 'https://ex.example/resume',
        finalUrl: 'https://ex.example/resume',
        extractionSchema,
        qualityOptions: { minNonEmptyFields: 1, minUsefulFieldRatio: null },
        maxRetries: 0,
        attemptsBeforeExtract: 0,
        workspace
    };
    const r1 = await processHtmlPage({ ...baseOpts, html });
    assert.equal(r1.success, true);
    assert.ok(!r1.resumedFromArtifact);
    const r2 = await processHtmlPage({
        ...baseOpts,
        html: '<html><body>different preload</body></html>'
    });
    assert.equal(r2.resumedFromArtifact, true);
    assert.equal(r2.success, true);
    assert.ok(String(r2.record?.CompanyName || '').includes('Resume'));
});

test('processHtmlPage falls back to top planner direct parse when code planner returns no script', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-process-page-'));
    const artifacts = new Map();
    const key = (url, file) => `${url}::${file}`;
    const pageDirFor = (url) => {
        const slug = encodeURIComponent(String(url || ''));
        const dir = path.join(tmpRoot, slug);
        fs.mkdirSync(dir, { recursive: true });
        return dir;
    };
    const workspace = {
        readUrlArtifact: (url, file) => artifacts.get(key(url, file)) ?? null,
        writeUrlArtifact: (url, file, content) => {
            artifacts.set(key(url, file), content);
            const abs = path.join(pageDirFor(url), file);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, String(content || ''), 'utf8');
        },
        resolvePageArtifactAbsPath: (url, file) => {
            const abs = path.join(pageDirFor(url), file);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            return abs;
        }
    };

    let plannerCalls = 0;
    const ws = {
        request: async (action) => {
            assert.equal(action, 'runner.cli.code.plan');
            plannerCalls += 1;
            if (plannerCalls === 1) {
                // Simulate code planner reply without extractor_script.
                return { answer: '{"done":false,"nextAction":{"type":"wait","seconds":1}}' };
            }
            // Fallback planner returns parsed data directly.
            return {
                answer: JSON.stringify({
                    columns: ['CompanyName', 'Email'],
                    rows: [['Fallback Co', 'fallback@example.com']]
                })
            };
        }
    };

    const res = await processHtmlPage({
        html: '<html><body><h1>Fallback Co</h1><p>Email fallback@example.com</p></body></html>',
        url: 'https://ex.example/fallback',
        finalUrl: 'https://ex.example/fallback',
        extractionSchema: {
            fields: [
                { name: 'CompanyName', required: true },
                { name: 'Email', required: false }
            ],
            requiredFields: ['CompanyName']
        },
        taskPayload: {
            extractionScriptCacheEnabled: false
        },
        fetchOptions: {
            crawlSpecDetail: {
                crawlCodePlanner: {
                    ws,
                    userId: 1,
                    workspaceDir: tmpRoot,
                    taskSessionId: 'test-fallback',
                    timeoutMs: 60_000
                }
            }
        },
        qualityOptions: { minNonEmptyFields: 1, minUsefulFieldRatio: null },
        workspace,
        maxRetries: 0,
        attemptsBeforeExtract: 0
    });

    assert.equal(plannerCalls, 4);
    assert.equal(res.success, true);
    assert.equal(String(res.extractResult?.strategy || ''), 'crawl_top_ai_planner_data');
    assert.equal(String(res.record?.CompanyName || ''), 'Fallback Co');
    assert.equal(String(res.record?.Email || ''), 'fallback@example.com');
});

test('processHtmlPage retries top planner direct parse after prose-only answer', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-process-page-retry-'));
    const artifacts = new Map();
    const key = (url, file) => `${url}::${file}`;
    const pageDirFor = (url) => {
        const slug = encodeURIComponent(String(url || ''));
        const dir = path.join(tmpRoot, slug);
        fs.mkdirSync(dir, { recursive: true });
        return dir;
    };
    const workspace = {
        readUrlArtifact: (url, file) => artifacts.get(key(url, file)) ?? null,
        writeUrlArtifact: (url, file, content) => {
            artifacts.set(key(url, file), content);
            const abs = path.join(pageDirFor(url), file);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, String(content || ''), 'utf8');
        },
        resolvePageArtifactAbsPath: (url, file) => {
            const abs = path.join(pageDirFor(url), file);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            return abs;
        }
    };

    let plannerCalls = 0;
    const ws = {
        request: async (action) => {
            assert.equal(action, 'runner.cli.code.plan');
            plannerCalls += 1;
            if (plannerCalls === 1) {
                // First call: no script, triggers direct-parse fallback.
                return { answer: '{"done":false,"nextAction":{"type":"wait","seconds":1}}' };
            }
            if (plannerCalls === 2) {
                // First direct-parse attempt: prose-only response.
                return { answer: 'Extracted exhibitor data from markdown.' };
            }
            // Second direct-parse attempt: strict JSON.
            return {
                answer: JSON.stringify({
                    columns: ['CompanyName', 'Email'],
                    rows: [['Retry Co', 'retry@example.com']]
                })
            };
        }
    };

    const res = await processHtmlPage({
        html: '<html><body><h1>Retry Co</h1><p>Email retry@example.com</p></body></html>',
        url: 'https://ex.example/retry-fallback',
        finalUrl: 'https://ex.example/retry-fallback',
        extractionSchema: {
            fields: [
                { name: 'CompanyName', required: true },
                { name: 'Email', required: false }
            ],
            requiredFields: ['CompanyName']
        },
        taskPayload: {
            extractionScriptCacheEnabled: false
        },
        fetchOptions: {
            crawlSpecDetail: {
                crawlCodePlanner: {
                    ws,
                    userId: 1,
                    workspaceDir: tmpRoot,
                    taskSessionId: 'test-retry-fallback',
                    timeoutMs: 60_000
                }
            }
        },
        qualityOptions: { minNonEmptyFields: 1, minUsefulFieldRatio: null },
        workspace,
        maxRetries: 0,
        attemptsBeforeExtract: 0
    });

    assert.equal(plannerCalls, 4);
    assert.equal(res.success, true);
    assert.equal(String(res.extractResult?.strategy || ''), 'crawl_top_ai_planner_data');
    assert.equal(String(res.record?.CompanyName || ''), 'Retry Co');
    assert.equal(String(res.record?.Email || ''), 'retry@example.com');
});

test('processHtmlPage self-heals invalid extractor script via planner correction', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-process-page-self-heal-'));
    const artifacts = new Map();
    const key = (url, file) => `${url}::${file}`;
    const pageDirFor = (url) => {
        const slug = encodeURIComponent(String(url || ''));
        const dir = path.join(tmpRoot, slug);
        fs.mkdirSync(dir, { recursive: true });
        return dir;
    };
    const workspace = {
        readUrlArtifact: (url, file) => artifacts.get(key(url, file)) ?? null,
        writeUrlArtifact: (url, file, content) => {
            artifacts.set(key(url, file), content);
            const abs = path.join(pageDirFor(url), file);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, String(content || ''), 'utf8');
        },
        resolvePageArtifactAbsPath: (url, file) => {
            const abs = path.join(pageDirFor(url), file);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            return abs;
        }
    };

    let plannerCalls = 0;
    const ws = {
        request: async (action) => {
            assert.equal(action, 'runner.cli.code.plan');
            plannerCalls += 1;
            if (plannerCalls === 1) {
                return {
                    answer: 'throw new Error("self_heal_boom");'
                };
            }
            return {
                answer: 'return { columns: ["CompanyName","Email"], rows: [["Heal Co","heal@example.com"]] };'
            };
        }
    };

    const res = await processHtmlPage({
        html: '<html><body><h1>Heal Co</h1><p>Email heal@example.com</p></body></html>',
        url: 'https://ex.example/self-heal',
        finalUrl: 'https://ex.example/self-heal',
        extractionSchema: {
            fields: [
                { name: 'CompanyName', required: true },
                { name: 'Email', required: false }
            ],
            requiredFields: ['CompanyName']
        },
        taskPayload: {
            extractionScriptCacheEnabled: false
        },
        fetchOptions: {
            crawlSpecDetail: {
                crawlCodePlanner: {
                    ws,
                    userId: 1,
                    workspaceDir: tmpRoot,
                    taskSessionId: 'test-self-heal-script',
                    timeoutMs: 60_000
                },
                codePlannerSelfHealRounds: 2
            }
        },
        qualityOptions: { minNonEmptyFields: 1, minUsefulFieldRatio: null },
        workspace,
        maxRetries: 0,
        attemptsBeforeExtract: 0
    });

    assert.equal(plannerCalls, 2);
    assert.equal(res.success, true);
    assert.equal(String(res.extractResult?.strategy || ''), 'crawl_code_planner');
    assert.equal(String(res.record?.CompanyName || ''), 'Heal Co');
    assert.equal(String(res.record?.Email || ''), 'heal@example.com');
});

test('processHtmlPage shares in-flight planner scripts across same-template detail pages', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-process-page-inflight-'));
    const artifacts = new Map();
    const key = (url, file) => `${url}::${file}`;
    const pageDirFor = (url) => {
        const slug = encodeURIComponent(String(url || ''));
        const dir = path.join(tmpRoot, slug);
        fs.mkdirSync(dir, { recursive: true });
        return dir;
    };
    const workspace = {
        readUrlArtifact: (url, file) => artifacts.get(key(url, file)) ?? null,
        writeUrlArtifact: (url, file, content) => {
            artifacts.set(key(url, file), content);
            const abs = path.join(pageDirFor(url), file);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, String(content || ''), 'utf8');
        },
        resolvePageArtifactAbsPath: (url, file) => {
            const abs = path.join(pageDirFor(url), file);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            return abs;
        }
    };

    let plannerCalls = 0;
    const ws = {
        request: async (action) => {
            assert.equal(action, 'runner.cli.code.plan');
            plannerCalls += 1;
            await new Promise((resolve) => setTimeout(resolve, 120));
            return {
                answer: [
                    'const markdown = String(context.domLlmMarkdownText || "");',
                    'const titleMatch = markdown.match(/^#\\s+(.+)$/m);',
                    'const emailMatch = markdown.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/i);',
                    'return {',
                    '  columns: ["CompanyName", "Email"],',
                    '  rows: [[titleMatch ? titleMatch[1].trim() : "", emailMatch ? emailMatch[0] : ""]]',
                    '};'
                ].join('\n')
            };
        }
    };

    const extractionSchema = {
        fields: [
            { name: 'CompanyName', required: true },
            { name: 'Email', required: false }
        ],
        requiredFields: ['CompanyName']
    };
    const crawlSpecDetail = {
        crawlCodePlanner: {
            ws,
            userId: 1,
            workspaceDir: tmpRoot,
            taskSessionId: 'test-inflight-shared-script',
            timeoutMs: 60_000
        },
        codePlannerSelfHealRounds: 1
    };

    const [first, second] = await Promise.all([
        processHtmlPage({
            html: '<html><body><h1>Alpha Labs</h1><p>Email alpha@example.com</p></body></html>',
            url: 'https://www.in-cosmetics.com/global/en-gb/exhibitor-directory/exhibitor-details.alpha-labs.org-eb44a3c5-d203-45de-bcd2-25b3916b8207.html',
            finalUrl: 'https://www.in-cosmetics.com/global/en-gb/exhibitor-directory/exhibitor-details.alpha-labs.org-eb44a3c5-d203-45de-bcd2-25b3916b8207.html',
            extractionSchema,
            taskPayload: { extractionScriptCacheEnabled: false },
            fetchOptions: { crawlSpecDetail },
            qualityOptions: { minNonEmptyFields: 1, minUsefulFieldRatio: null },
            workspace,
            maxRetries: 0,
            attemptsBeforeExtract: 0
        }),
        processHtmlPage({
            html: '<html><body><h1>Beta Labs</h1><p>Email beta@example.com</p></body></html>',
            url: 'https://www.in-cosmetics.com/global/en-gb/exhibitor-directory/exhibitor-details.beta-labs.org-59bd3c1d-3816-4f01-9c82-ddac9a044e1f.html',
            finalUrl: 'https://www.in-cosmetics.com/global/en-gb/exhibitor-directory/exhibitor-details.beta-labs.org-59bd3c1d-3816-4f01-9c82-ddac9a044e1f.html',
            extractionSchema,
            taskPayload: { extractionScriptCacheEnabled: false },
            fetchOptions: { crawlSpecDetail },
            qualityOptions: { minNonEmptyFields: 1, minUsefulFieldRatio: null },
            workspace,
            maxRetries: 0,
            attemptsBeforeExtract: 0
        })
    ]);

    assert.equal(plannerCalls, 1);
    assert.equal(first.success, true);
    assert.equal(second.success, true);
    assert.equal(String(first.record?.CompanyName || ''), 'Alpha Labs');
    assert.equal(String(second.record?.CompanyName || ''), 'Beta Labs');
});

test('processHtmlPage fallback planner hard-timeout retries then skips', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsphere-process-page-fallback-timeout-'));
    const artifacts = new Map();
    const key = (url, file) => `${url}::${file}`;
    const pageDirFor = (url) => {
        const slug = encodeURIComponent(String(url || ''));
        const dir = path.join(tmpRoot, slug);
        fs.mkdirSync(dir, { recursive: true });
        return dir;
    };
    const workspace = {
        readUrlArtifact: (url, file) => artifacts.get(key(url, file)) ?? null,
        writeUrlArtifact: (url, file, content) => {
            artifacts.set(key(url, file), content);
            const abs = path.join(pageDirFor(url), file);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            fs.writeFileSync(abs, String(content || ''), 'utf8');
        },
        resolvePageArtifactAbsPath: (url, file) => {
            const abs = path.join(pageDirFor(url), file);
            fs.mkdirSync(path.dirname(abs), { recursive: true });
            return abs;
        }
    };

    let plannerCalls = 0;
    const ws = {
        request: async (action) => {
            assert.equal(action, 'runner.cli.code.plan');
            plannerCalls += 1;
            if (plannerCalls === 1) {
                // First round: no script so fallback kicks in.
                return { answer: '{"done":false,"nextAction":{"type":"wait","seconds":1}}' };
            }
            // Fallback rounds: hang forever (simulates stuck planner endpoint).
            return await new Promise(() => {});
        }
    };

    const t0 = Date.now();
    const res = await processHtmlPage({
        html: '<html><body><h1>Timeout Co</h1><p>Email timeout@example.com</p></body></html>',
        url: 'https://ex.example/fallback-timeout',
        finalUrl: 'https://ex.example/fallback-timeout',
        extractionSchema: {
            fields: [
                { name: 'CompanyName', required: true },
                { name: 'Email', required: false }
            ],
            requiredFields: ['CompanyName']
        },
        taskPayload: {
            extractionScriptCacheEnabled: false
        },
        fetchOptions: {
            crawlSpecDetail: {
                crawlCodePlanner: {
                    ws,
                    userId: 1,
                    workspaceDir: tmpRoot,
                    taskSessionId: 'test-fallback-hard-timeout',
                    timeoutMs: 60_000
                },
                codePlannerSelfHealRounds: 1,
                fallbackPlannerHardTimeoutMs: 1000
            }
        },
        qualityOptions: { minNonEmptyFields: 1, minUsefulFieldRatio: null },
        workspace,
        maxRetries: 0,
        attemptsBeforeExtract: 0
    });
    const elapsed = Date.now() - t0;

    assert.ok(elapsed < 8000);
    assert.equal(plannerCalls, 4);
    assert.equal(res.success, false);
    assert.equal(String(res.extractResult?.strategy || ''), 'crawl_code_planner_failed');
});
});
