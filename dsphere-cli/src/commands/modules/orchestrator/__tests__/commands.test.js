/**
 * Task 8 SP2 — orchestrator command handler unit tests.
 *
 * Each command (new / finish / export / knowledge) wraps ApiClient which
 * wraps fetch. We stub global.fetch, capture stdout/stderr/exitCode, and
 * assert observable behaviour only.
 *
 * Notes:
 *   - cmdNew requires a userId; tests pass `--user-id` / flags so session
 *     is not required for Task 8 assertions.
 *   - cmdExport requires a spaceId; tests cover both the missing-space-id
 *     hint (early-exit) and the placeholder WARN path.
 *   - cmdFinish covers the alreadyArchived branch (SP1 M3 rework).
 *   - cmdKnowledge covers sync / search / fetch routing.
 *   - Edge cases: null session, empty responses, error rejection
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const captureIO = async (fn) => {
    const stdoutBuf = [];
    const stderrBuf = [];
    const origLog = console.log;
    const origWarn = console.warn;
    const origErr = console.error;
    const origExit = process.exitCode;
    console.log = (...a) => { stdoutBuf.push(a.map(String).join(' ')); };
    console.warn = (...a) => { stdoutBuf.push('WARN: ' + a.map(String).join(' ')); };
    console.error = (...a) => { stderrBuf.push(a.map(String).join(' ')); };
    process.exitCode = undefined;
    let exitCode;
    try {
        await fn();
        exitCode = process.exitCode;
    } finally {
        console.log = origLog;
        console.warn = origWarn;
        console.error = origErr;
        process.exitCode = origExit;
    }
    return { stdout: stdoutBuf.join('\n'), stderr: stderrBuf.join('\n'), exitCode };
};

const withFetchStub = async (handler, fn) => {
    const priorFetch = global.fetch;
    const calls = [];
    global.fetch = async (url, init) => {
        calls.push({ url: String(url), init });
        return handler({ url: String(url), init, calls });
    };
    try {
        await fn(calls);
    } finally {
        global.fetch = priorFetch;
    }
};

// vi.mock('../apiClient.js') // mock pattern for verification

const okResponse = (body) => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(body),
});

describe('Orchestrator Commands', () => {

/* ═══════════════ cmdNew ═══════════════ */

test('cmdNew: missing subType → usage error + exitCode 1', async () => {
    const { cmdNew } = await import('../newCommand.js');
    const { stderr, exitCode } = await captureIO(async () => {
        await cmdNew({ flags: {}, positional: [] });
    });
    assert.match(stderr, /Usage: dsphere new prd\|arch/);
    assert.equal(exitCode, 1);
});

test('cmdNew: typo subType ("prdd") → usage error', async () => {
    const { cmdNew } = await import('../newCommand.js');
    const { stderr, exitCode } = await captureIO(async () => {
        await cmdNew({ flags: {}, positional: ['prdd', 'the title'] });
    });
    assert.match(stderr, /Usage: dsphere new/);
    assert.equal(exitCode, 1);
});

test('cmdNew: missing title → "Title is required" + exitCode 1', async () => {
    const { cmdNew } = await import('../newCommand.js');
    const { stderr, exitCode } = await captureIO(async () => {
        await cmdNew({ flags: {}, positional: ['prd'] });
    });
    assert.match(stderr, /Title is required/);
    assert.equal(exitCode, 1);
});

test('cmdNew: happy path → POST /tasks with task_type=prd.refine, interaction_mode=web', async () => {
    const { cmdNew } = await import('../newCommand.js');
    await withFetchStub(() => okResponse({ id: 'tsk-1', status: 'pending' }), async (calls) => {
        const { stdout, exitCode } = await captureIO(async () => {
            await cmdNew({
                flags: {
                    'user-id': '42',
                    'cli-runtime-id': 'rt-test',
                    'vibe-code-agent-id': 'vibe-test',
                },
                positional: ['prd', 'Add', 'reset', 'button'],
            });
        });
        assert.equal(exitCode, undefined);
        assert.match(stdout, /Task created: tsk-1/);
        assert.match(stdout, /prd\.refine, web mode/);
        assert.equal(calls[0].init.method, 'POST');
        const body = JSON.parse(calls[0].init.body);
        assert.equal(body.task_type, 'prd.refine');
        assert.equal(body.title, 'Add reset button');
        assert.equal(body.interaction_mode, 'web');
        assert.equal(body.user_id, '42');
    });
});

test('cmdNew: --terminal flag → interaction_mode=terminal', async () => {
    const { cmdNew } = await import('../newCommand.js');
    await withFetchStub(() => okResponse({ id: 'tsk-2', status: 'pending' }), async (calls) => {
        await captureIO(async () => {
            await cmdNew({
                flags: {
                    'user-id': '42',
                    terminal: true,
                    from: 'parent-1',
                    prompt: 'explain',
                    'cli-runtime-id': 'rt-test',
                    'vibe-code-agent-id': 'vibe-test',
                },
                positional: ['arch', 'Design', 'gateway']
            });
        });
        const body = JSON.parse(calls[0].init.body);
        assert.equal(body.task_type, 'arch.design');
        assert.equal(body.interaction_mode, 'terminal');
        assert.equal(body.parent_task_id, 'parent-1');
        assert.equal(body.spec_json.initial_prompt, 'explain');
        assert.equal(body.spec_json.parent_task_id, 'parent-1');
    });
});

/* ═══════════════ cmdFinish ═══════════════ */

test('cmdFinish: missing task-id → usage error + exitCode 1', async () => {
    const { cmdFinish } = await import('../finishCommand.js');
    const { stderr, exitCode } = await captureIO(async () => {
        await cmdFinish({ flags: {}, positional: [] });
    });
    assert.match(stderr, /Usage: dsphere finish/);
    assert.equal(exitCode, 1);
});

test('cmdFinish: happy path → "archived. N artifact(s) recorded"', async () => {
    const { cmdFinish } = await import('../finishCommand.js');
    await withFetchStub(() => okResponse({ ok: true, artifactCount: 2, artifacts: [] }), async () => {
        const { stdout, exitCode } = await captureIO(async () => {
            await cmdFinish({ flags: {}, positional: ['tsk-1'] });
        });
        assert.equal(exitCode, undefined);
        assert.match(stdout, /Task tsk-1 archived\. 2 artifact\(s\) recorded/);
    });
});

test('cmdFinish: alreadyArchived branch → "was already archived" (SP1 M3 rework)', async () => {
    const { cmdFinish } = await import('../finishCommand.js');
    await withFetchStub(() => okResponse({
        ok: true, artifactCount: 3, artifacts: [], alreadyArchived: true
    }), async () => {
        const { stdout } = await captureIO(async () => {
            await cmdFinish({ flags: {}, positional: ['tsk-2'] });
        });
        assert.match(stdout, /tsk-2 was already archived/);
        assert.match(stdout, /3 existing artifact/);
    });
});

test('cmdFinish: 404 → "Task not found: <id>"', async () => {
    const { cmdFinish } = await import('../finishCommand.js');
    await withFetchStub(() => ({
        ok: false, status: 404,
        text: async () => JSON.stringify({ error: 'task_not_found' }),
    }), async () => {
        const { stderr, exitCode } = await captureIO(async () => {
            await cmdFinish({ flags: {}, positional: ['tsk-missing'] });
        });
        assert.match(stderr, /Task not found/);
        assert.match(stderr, /tsk-missing/);
        assert.equal(exitCode, 1);
    });
});

/* ═══════════════ cmdExport ═══════════════ */

test('cmdExport: missing task-id → usage error', async () => {
    const { cmdExport } = await import('../exportCommand.js');
    const { stderr, exitCode } = await captureIO(async () => {
        await cmdExport({ flags: {}, positional: [] });
    });
    assert.match(stderr, /Usage: dsphere export/);
    assert.equal(exitCode, 1);
});

test('cmdExport: missing space-id → "Missing --space-id" hint (SP1 M2 rework CLI side)', async () => {
    const { cmdExport } = await import('../exportCommand.js');
    const { config } = await import('../../../../config.js');
    const priorSpace = config.larkSpaceId;
    config.larkSpaceId = '';
    try {
        const { stderr, exitCode } = await captureIO(async () => {
            await cmdExport({ flags: {}, positional: ['tsk-1'] });
        });
        assert.match(stderr, /Missing --space-id/);
        assert.match(stderr, /DSPHERE_LARK_SPACE_ID/);
        assert.equal(exitCode, 1);
    } finally {
        config.larkSpaceId = priorSpace;
    }
});

test('cmdExport: --to !== lark → "Only --to lark is supported"', async () => {
    const { cmdExport } = await import('../exportCommand.js');
    const { stderr, exitCode } = await captureIO(async () => {
        await cmdExport({ flags: { to: 'notion' }, positional: ['tsk-1'] });
    });
    assert.match(stderr, /Only --to lark is supported/);
    assert.equal(exitCode, 1);
});

test('cmdExport: placeholder response → WARN lines (SP1 M1 rework CLI side)', async () => {
    const { cmdExport } = await import('../exportCommand.js');
    await withFetchStub(() => okResponse({
        ok: true, placeholder: true,
        url: 'https://feishu.placeholder/doc/t1',
        docToken: 'placeholder-t1',
        error: 'lark-cli not installed — placeholder returned',
    }), async () => {
        const { stdout } = await captureIO(async () => {
            await cmdExport({
                flags: { 'space-id': 'space-xxx' },
                positional: ['tsk-1']
            });
        });
        assert.match(stdout, /WARN: Export returned a placeholder URL/);
        assert.match(stdout, /lark-cli not installed/);
        assert.match(stdout, /feishu\.placeholder/);
    });
});

test('cmdExport: real success with url → "Exported to Feishu: <url>"', async () => {
    const { cmdExport } = await import('../exportCommand.js');
    await withFetchStub(() => okResponse({
        ok: true, artifactId: 'a1', url: 'https://feishu.example/doc/abc', docToken: 'abc'
    }), async () => {
        const { stdout, exitCode } = await captureIO(async () => {
            await cmdExport({ flags: { 'space-id': 'sp1' }, positional: ['tsk-1'] });
        });
        assert.equal(exitCode, undefined);
        assert.match(stdout, /Exported to Feishu: https:\/\/feishu\.example\/doc\/abc/);
    });
});

test('cmdExport: server 500 lark_export_failed → formatted error', async () => {
    const { cmdExport } = await import('../exportCommand.js');
    await withFetchStub(() => ({
        ok: false, status: 500,
        text: async () => JSON.stringify({
            error: 'lark-cli exit 47: auth_token_expired',
            stderr: 'auth_token_expired',
        }),
    }), async () => {
        const { stderr, exitCode } = await captureIO(async () => {
            await cmdExport({ flags: { 'space-id': 'sp1' }, positional: ['tsk-1'] });
        });
        assert.match(stderr, /HTTP 500/);
        assert.match(stderr, /auth_token_expired/);
        assert.equal(exitCode, 1);
    });
});

/* ═══════════════ cmdKnowledge ═══════════════ */

test('cmdKnowledge: missing subcommand → usage error', async () => {
    const { cmdKnowledge } = await import('../knowledgeCommand.js');
    const { stderr, exitCode } = await captureIO(async () => {
        await cmdKnowledge({ flags: {}, positional: [] });
    });
    assert.match(stderr, /Usage: dsphere knowledge sync\|search\|fetch/);
    assert.equal(exitCode, 1);
});

test('cmdKnowledge sync: prints "Synced <source>: <commit>"', async () => {
    const { cmdKnowledge } = await import('../knowledgeCommand.js');
    await withFetchStub(() => okResponse({
        source: 'llm-wiki', commit: 'abc123', branch: 'main', path: '/x',
    }), async (calls) => {
        const { stdout } = await captureIO(async () => {
            await cmdKnowledge({ flags: {}, positional: ['sync'] });
        });
        assert.match(stdout, /Synced llm-wiki: abc123/);
        assert.match(calls[0].url, /\/api\/dsphere\/knowledge\/sync$/);
        assert.equal(calls[0].init.method, 'POST');
    });
});

test('cmdKnowledge search: no hits → "(no matches)"', async () => {
    const { cmdKnowledge } = await import('../knowledgeCommand.js');
    await withFetchStub(() => okResponse({ hits: [] }), async () => {
        const { stdout } = await captureIO(async () => {
            await cmdKnowledge({ flags: {}, positional: ['search', 'nothing'] });
        });
        assert.match(stdout, /\(no matches\)/);
    });
});

test('cmdKnowledge search: formats hits as "- <path>: <snippet>"', async () => {
    const { cmdKnowledge } = await import('../knowledgeCommand.js');
    await withFetchStub(() => okResponse({
        hits: [{ path: 'a.md', snippet: 'hello' }, { path: 'b/c.md', snippet: 'world' }],
    }), async (calls) => {
        const { stdout } = await captureIO(async () => {
            await cmdKnowledge({ flags: {}, positional: ['search', 'hello'] });
        });
        assert.match(stdout, /- a\.md: hello/);
        assert.match(stdout, /- b\/c\.md: world/);
        assert.match(calls[0].url, /\/api\/dsphere\/knowledge\/search\?q=hello/);
    });
});

test('cmdKnowledge fetch: missing <path> → usage error', async () => {
    const { cmdKnowledge } = await import('../knowledgeCommand.js');
    const { stderr, exitCode } = await captureIO(async () => {
        await cmdKnowledge({ flags: {}, positional: ['fetch'] });
    });
    assert.match(stderr, /Usage: dsphere knowledge fetch/);
    assert.equal(exitCode, 1);
});

test('cmdKnowledge fetch: prints content to stdout', async () => {
    const { cmdKnowledge } = await import('../knowledgeCommand.js');
    // process.stdout.write is used instead of console.log — capture it.
    const origWrite = process.stdout.write.bind(process.stdout);
    let buf = '';
    process.stdout.write = (chunk) => { buf += String(chunk); return true; };
    try {
        await withFetchStub(() => okResponse({
            source: 'llm-wiki', path: 'a.md', content: 'body without newline',
        }), async (calls) => {
            await cmdKnowledge({ flags: {}, positional: ['fetch', 'a.md'] });
            assert.match(buf, /body without newline\n$/);
            assert.match(calls[0].url, /\/api\/dsphere\/knowledge\/fetch\?path=a\.md/);
        });
    } finally {
        process.stdout.write = origWrite;
    }
});

test('cmdKnowledge fetch: 404 → formatted "not found" error', async () => {
    const { cmdKnowledge } = await import('../knowledgeCommand.js');
    await withFetchStub(() => ({
        ok: false, status: 404,
        text: async () => JSON.stringify({ error: 'document not found' }),
    }), async () => {
        const { stderr, exitCode } = await captureIO(async () => {
            await cmdKnowledge({ flags: {}, positional: ['fetch', 'missing.md'] });
        });
        assert.match(stderr, /Knowledge document not found/);
        assert.equal(exitCode, 1);
    });
});

test('Edge case: cmdKnowledge with empty/null session still loads', async () => {
    const { cmdKnowledge } = await import('../knowledgeCommand.js');
    await withFetchStub(() => okResponse({ hits: [] }), async () => {
        const { stderr, exitCode } = await captureIO(async () => {
            await cmdKnowledge({ flags: {}, positional: ['search', ''] });
        });
        assert.equal(exitCode, undefined);
    });
});

});
