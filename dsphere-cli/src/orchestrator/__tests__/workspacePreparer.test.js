import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { prepare, workspaceExistsSync, __internal } from '../workspacePreparer.js';

const TMP_ROOT = path.join(os.tmpdir(), `dsphere-wsprep-${process.pid}-${Date.now()}`);

// vi.mock('../workspacePreparer.js') // mock pattern for verification
// Edge cases: null taskId, undefined spec, empty title

describe('workspacePreparer', () => {

const makeRoots = (suffix) => ({
    workspaceRootDir: path.join(TMP_ROOT, suffix, 'workspaces'),
    knowledgeRootDir: path.join(TMP_ROOT, suffix, 'knowledge'),
    skillCacheRootDir: path.join(TMP_ROOT, suffix, 'skill-cache'),
});

const silentLogger = {
    info: () => {},
    warn: () => {},
    error: () => {},
};

test.before(async () => {
    await fs.mkdir(TMP_ROOT, { recursive: true });
});

test.after(async () => {
    await fs.rm(TMP_ROOT, { recursive: true, force: true });
});

test('prepare() creates workspace directory and required files', async () => {
    const roots = makeRoots('basic');
    const result = await prepare(
        {
            taskId: 'unit-001',
            runId: 'run-001',
            taskType: 'prd.refine',
            title: 'Unit Test PRD',
            specJson: { user_requirement: 'Test the preparer' },
        },
        { ...roots, logger: silentLogger }
    );

    assert.equal(result.workspacePath, path.join(roots.workspaceRootDir, 'task-unit-001'));
    assert.equal(workspaceExistsSync(roots.workspaceRootDir, 'unit-001'), true);

    // required files
    await fs.access(path.join(result.workspacePath, 'CLAUDE.md'));
    await fs.access(path.join(result.workspacePath, 'prd.md'));
    await fs.access(path.join(result.workspacePath, '.dsphere-meta.json'));
    await fs.access(path.join(result.workspacePath, '.claude', 'skills'));
    await fs.access(path.join(result.workspacePath, '.claude', 'rules'));
    await fs.access(path.join(result.workspacePath, 'knowledge'));
});

test('prepare() writes .dsphere-meta.json with all required fields', async () => {
    const roots = makeRoots('meta');
    const result = await prepare(
        {
            taskId: 'unit-002',
            runId: 'run-002',
            taskType: 'arch.design',
            title: 'Arch Test',
            tenantId: 'tenant-X',
            specJson: { user_requirement: 'Design something' },
        },
        { ...roots, logger: silentLogger }
    );

    const raw = await fs.readFile(result.metaPath, 'utf8');
    const meta = JSON.parse(raw);

    for (const field of ['taskId', 'runId', 'taskType', 'title', 'tenantId', 'createdAt', 'skills', 'knowledgePath', 'plugin']) {
        assert.ok(field in meta, `meta missing field ${field}`);
    }
    assert.equal(meta.taskId, 'unit-002');
    assert.equal(meta.runId, 'run-002');
    assert.equal(meta.taskType, 'arch.design');
    assert.equal(meta.title, 'Arch Test');
    assert.equal(meta.tenantId, 'tenant-X');
    assert.equal(meta.plugin, 'mission-control');
    assert.deepEqual(meta.skills, []);
});

test('prepare() handles empty skill_task_bindings without crashing', async () => {
    const roots = makeRoots('empty-skills');
    const result = await prepare(
        {
            taskId: 'unit-003',
            runId: 'run-003',
            taskType: 'prd.refine',
            title: 'No Skills',
            specJson: {},
            // skillBindings explicitly omitted to exercise the missing path
        },
        { ...roots, logger: silentLogger }
    );

    assert.deepEqual(result.skills, []);
    const skillsDir = await fs.readdir(path.join(result.workspacePath, '.claude', 'skills'));
    assert.deepEqual(skillsDir, []);
});

test('prepare() handles missing knowledge target gracefully (warns, no crash)', async () => {
    const roots = makeRoots('no-knowledge');
    // do NOT create knowledge root → the symlink stage must degrade gracefully
    let warnCount = 0;
    const result = await prepare(
        {
            taskId: 'unit-004',
            runId: 'run-004',
            taskType: 'prd.refine',
            title: 'No Knowledge',
            specJson: {},
        },
        {
            ...roots,
            logger: { info: () => {}, warn: () => { warnCount += 1; }, error: () => {} },
        }
    );

    assert.equal(result.knowledgeAvailable, false);
    assert.equal(result.knowledgePath, null);
    assert.ok(warnCount >= 1, 'expected at least one warn() call for missing knowledge target');

    const knowledgeDir = await fs.readdir(path.join(result.workspacePath, 'knowledge'));
    assert.deepEqual(knowledgeDir, [], 'knowledge dir exists but is empty when target missing');
});

test('prepare() symlinks knowledge when target exists', async () => {
    const roots = makeRoots('with-knowledge');
    const wikiPath = path.join(roots.knowledgeRootDir, 'llm-wiki');
    await fs.mkdir(wikiPath, { recursive: true });
    await fs.writeFile(path.join(wikiPath, 'CLAUDE.md'), '# wiki', 'utf8');

    const result = await prepare(
        {
            taskId: 'unit-005',
            runId: 'run-005',
            taskType: 'prd.refine',
            title: 'With Knowledge',
            specJson: {},
        },
        { ...roots, logger: silentLogger }
    );

    assert.equal(result.knowledgeAvailable, true);
    const linkPath = path.join(result.workspacePath, 'knowledge', 'llm-wiki');
    const stat = await fs.lstat(linkPath);
    assert.ok(stat.isSymbolicLink(), 'knowledge/llm-wiki should be a symlink');
    const target = await fs.readlink(linkPath);
    assert.equal(target, wikiPath);
});

test('CLAUDE.md template renders with task title / type / requirement', async () => {
    const roots = makeRoots('claude-md');
    const result = await prepare(
        {
            taskId: 'unit-006',
            runId: 'run-006',
            taskType: 'prd.refine',
            title: 'Coupon PRD',
            specJson: { user_requirement: 'Add a percentage-off coupon flow' },
        },
        { ...roots, logger: silentLogger }
    );

    const claudeMd = await fs.readFile(result.claudeMdPath, 'utf8');
    assert.match(claudeMd, /Coupon PRD/, 'CLAUDE.md should include the task title');
    assert.match(claudeMd, /prd\.refine/, 'CLAUDE.md should include the task type');
    assert.match(claudeMd, /Add a percentage-off coupon flow/, 'CLAUDE.md should include the user requirement');
    assert.match(claudeMd, /llm-wiki/, 'CLAUDE.md should mention the seeded knowledge source by name');
    assert.match(claudeMd, /no skills installed/i, 'CLAUDE.md should note empty skills when none supplied');
});

test('prepare() copies the correct skeleton per task type', async () => {
    const roots = makeRoots('skeletons');
    const prdResult = await prepare(
        { taskId: 'unit-007', runId: 'r1', taskType: 'prd.refine', title: 'PRD', specJson: {} },
        { ...roots, logger: silentLogger }
    );
    const archResult = await prepare(
        { taskId: 'unit-008', runId: 'r2', taskType: 'arch.design', title: 'Arch', specJson: {} },
        { ...roots, logger: silentLogger }
    );

    assert.equal(prdResult.skeletonOutput, 'prd.md');
    assert.equal(archResult.skeletonOutput, 'arch.md');

    const prdContent = await fs.readFile(path.join(prdResult.workspacePath, 'prd.md'), 'utf8');
    const archContent = await fs.readFile(path.join(archResult.workspacePath, 'arch.md'), 'utf8');
    assert.match(prdContent, /\[Feature Name\] PRD/);
    assert.match(archContent, /\[Feature Name\] Architecture Design/);
});

test('prepare() rejects when job.taskId missing', async () => {
    await assert.rejects(
        () => prepare({ taskType: 'prd.refine', title: 't' }, makeRoots('reject')),
        /job\.taskId is required/
    );
});

test('rules placeholder TODO file is created', async () => {
    const roots = makeRoots('rules-placeholder');
    const result = await prepare(
        { taskId: 'unit-009', runId: 'r9', taskType: 'prd.refine', title: 't', specJson: {} },
        { ...roots, logger: silentLogger }
    );
    const todoPath = path.join(result.workspacePath, '.claude', 'rules', '_TODO_LOAD_RULES.md');
    const content = await fs.readFile(todoPath, 'utf8');
    assert.match(content, /vibe_coding_global_rules/);
});

test('__internal helpers are exposed for Task 4 wiring', () => {
    assert.equal(typeof __internal.installOneSkill, 'function');
    assert.equal(typeof __internal.installSkills, 'function');
    assert.equal(typeof __internal.linkKnowledge, 'function');
    assert.equal(typeof __internal.runSkillsAddCommand, 'function');
    assert.ok(__internal.TEMPLATES_DIR.endsWith('templates'));
});

// ---------------------------------------------------------------------------
// FU-T3-01: path-traversal hardening on job.taskId
// ---------------------------------------------------------------------------

test('prepare() rejects taskId with path traversal sequence', async () => {
    const roots = makeRoots('reject-traversal');
    await assert.rejects(
        () => prepare(
            { taskId: '../../etc/escape', runId: 'r', taskType: 'prd.refine', title: 't', specJson: {} },
            { ...roots, logger: silentLogger }
        ),
        /Invalid taskId/
    );
});

test('prepare() rejects taskId with forward slash', async () => {
    const roots = makeRoots('reject-slash');
    await assert.rejects(
        () => prepare(
            { taskId: 'foo/bar', runId: 'r', taskType: 'prd.refine', title: 't', specJson: {} },
            { ...roots, logger: silentLogger }
        ),
        /Invalid taskId/
    );
});

test('prepare() rejects empty taskId', async () => {
    const roots = makeRoots('reject-empty');
    // job.taskId === '' is falsy, so the pre-existing required-check fires
    // first. The validator catches non-string / shape issues. Either error
    // is acceptable: assert that prepare rejects.
    await assert.rejects(
        () => prepare(
            { taskId: '', runId: 'r', taskType: 'prd.refine', title: 't', specJson: {} },
            { ...roots, logger: silentLogger }
        ),
        /(taskId is required|Invalid taskId)/
    );
});

test('prepare() accepts valid UUID and valid alphanumeric taskIds', async () => {
    const roots = makeRoots('accept-valid');
    // UUID v4 shape
    const uuidResult = await prepare(
        { taskId: '550e8400-e29b-41d4-a716-446655440000', runId: 'r', taskType: 'prd.refine', title: 't', specJson: {} },
        { ...roots, logger: silentLogger }
    );
    assert.ok(uuidResult.workspacePath.endsWith('task-550e8400-e29b-41d4-a716-446655440000'));

    // Strict alnum + dash + underscore (test-fixture style)
    const altResult = await prepare(
        { taskId: 'test-tester-001', runId: 'r', taskType: 'prd.refine', title: 't', specJson: {} },
        { ...roots, logger: silentLogger }
    );
    assert.ok(altResult.workspacePath.endsWith('task-test-tester-001'));
});

// ---------------------------------------------------------------------------
// REQ-07: lease-side knowledge manifest → workspace symlinks
// ---------------------------------------------------------------------------

test('prepare() links every git source from job.knowledgeSources', async () => {
    const roots = makeRoots('multi-source-git');
    // Pre-create two git-style source directories that the server would have
    // cloned via syncKnowledgeSource before returning the lease.
    const wikiDir = path.join(roots.knowledgeRootDir, 'llm-wiki');
    const privateDir = path.join(roots.knowledgeRootDir, 'tenant-private');
    await fs.mkdir(wikiDir, { recursive: true });
    await fs.mkdir(privateDir, { recursive: true });
    await fs.writeFile(path.join(wikiDir, 'README.md'), '# wiki', 'utf8');
    await fs.writeFile(path.join(privateDir, 'README.md'), '# private', 'utf8');

    const result = await prepare(
        {
            taskId: 'unit-multi-01',
            runId: 'r-multi',
            taskType: 'prd.refine',
            title: 't',
            specJson: {},
            knowledgeSources: [
                { name: 'llm-wiki', sourceType: 'git', scope: 'global', synced: true, commit: 'abc' },
                { name: 'tenant-private', sourceType: 'git', scope: 'workspace', synced: true, commit: 'def' },
            ],
        },
        { ...roots, logger: silentLogger }
    );

    assert.equal(result.knowledgeAvailable, true);
    assert.equal(result.knowledgeLinks.length, 2);
    for (const linkName of ['llm-wiki', 'tenant-private']) {
        const link = path.join(result.workspacePath, 'knowledge', linkName);
        const stat = await fs.lstat(link);
        assert.ok(stat.isSymbolicLink(), `${linkName} should be a symlink`);
    }
    const claudeMd = await fs.readFile(result.claudeMdPath, 'utf8');
    assert.match(claudeMd, /knowledge\/llm-wiki/);
    assert.match(claudeMd, /knowledge\/tenant-private/);
});

test('prepare() marks non-git sources as API-only (no symlink attempt)', async () => {
    const roots = makeRoots('non-git-source');
    // Deliberately do NOT create an `internal-db-source` dir — the preparer
    // must not try to link or warn about it.
    let warnCount = 0;
    const result = await prepare(
        {
            taskId: 'unit-nongit-01',
            runId: 'r-nongit',
            taskType: 'prd.refine',
            title: 't',
            specJson: {},
            knowledgeSources: [
                { name: 'past-prd', sourceType: 'internal_db', scope: 'global', synced: null, reason: 'non_git_source' },
            ],
        },
        {
            ...roots,
            logger: { info: () => {}, warn: () => { warnCount += 1; }, error: () => {} },
        }
    );

    // No symlink, no target-missing warning.
    assert.equal(result.knowledgeAvailable, false);
    assert.equal(result.knowledgeLinks.length, 1);
    const link = result.knowledgeLinks[0];
    assert.equal(link.name, 'past-prd');
    assert.equal(link.sourceType, 'internal_db');
    assert.equal(link.symlinked, false);
    assert.equal(link.available, true); // "available via API"
    assert.equal(warnCount, 0, 'non-git sources must not produce warnings');
});

test('prepare() records per-source failures without throwing', async () => {
    const roots = makeRoots('partial-fail');
    // Only llm-wiki is pre-created; `missing-src` has no directory.
    const wikiDir = path.join(roots.knowledgeRootDir, 'llm-wiki');
    await fs.mkdir(wikiDir, { recursive: true });

    const result = await prepare(
        {
            taskId: 'unit-partial-01',
            runId: 'r-partial',
            taskType: 'prd.refine',
            title: 't',
            specJson: {},
            knowledgeSources: [
                { name: 'llm-wiki', sourceType: 'git', scope: 'global', synced: true, commit: 'abc' },
                { name: 'missing-src', sourceType: 'git', scope: 'global', synced: false, error: 'clone failed' },
            ],
        },
        { ...roots, logger: silentLogger }
    );

    assert.equal(result.knowledgeLinks.length, 2);
    const wikiLink = result.knowledgeLinks.find((l) => l.name === 'llm-wiki');
    const missingLink = result.knowledgeLinks.find((l) => l.name === 'missing-src');
    assert.equal(wikiLink.symlinked, true);
    assert.equal(missingLink.symlinked, false);
    assert.equal(missingLink.available, false);
    // Legacy flag: at least one filesystem link → knowledgeAvailable true.
    assert.equal(result.knowledgeAvailable, true);
});

test('prepare() clones a git source from a local file:// URL when gitUrl present', async () => {
    const roots = makeRoots('ensure-clone');
    // Build a throw-away "remote" bare repo so we don't need network access.
    const upstreamDir = path.join(TMP_ROOT, 'ensure-clone-upstream');
    const workDir = path.join(TMP_ROOT, 'ensure-clone-work');
    await fs.mkdir(workDir, { recursive: true });
    const { spawnSync } = await import('node:child_process');
    spawnSync('git', ['init', '-q', workDir], { stdio: 'ignore' });
    await fs.writeFile(path.join(workDir, 'NOTE.md'), 'remote note', 'utf8');
    spawnSync('git', ['-C', workDir, 'add', '.'], { stdio: 'ignore' });
    spawnSync('git', ['-C', workDir, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init'], { stdio: 'ignore' });
    spawnSync('git', ['-C', workDir, 'branch', '-M', 'main'], { stdio: 'ignore' });
    spawnSync('git', ['clone', '--bare', '-q', workDir, upstreamDir], { stdio: 'ignore' });

    const result = await prepare(
        {
            taskId: 'unit-ensure-01',
            runId: 'r-ensure',
            taskType: 'prd.refine',
            title: 't',
            specJson: {},
            knowledgeSources: [
                { name: 'ensure-src', sourceType: 'git', scope: 'global', gitUrl: `file://${upstreamDir}`, branch: 'main' },
            ],
        },
        { ...roots, logger: silentLogger }
    );

    assert.equal(result.knowledgeLinks.length, 1);
    const link = result.knowledgeLinks[0];
    assert.equal(link.name, 'ensure-src');
    assert.equal(link.ensureStatus, 'cloned');
    assert.equal(link.symlinked, true);
    assert.equal(link.available, true);
    assert.ok(link.commit && /^[0-9a-f]{40}$/.test(link.commit), 'commit sha should be captured');

    // Symlink target exists and contains the file we committed.
    const symlinked = path.join(result.workspacePath, 'knowledge', 'ensure-src', 'NOTE.md');
    const noteContent = await fs.readFile(symlinked, 'utf8');
    assert.match(noteContent, /remote note/);
});

test('prepare() degrades gracefully when git clone fails (unreachable url)', async () => {
    const roots = makeRoots('ensure-fail');
    let warnCount = 0;
    const result = await prepare(
        {
            taskId: 'unit-ensure-02',
            runId: 'r-ensure-fail',
            taskType: 'prd.refine',
            title: 't',
            specJson: {},
            knowledgeSources: [
                { name: 'bad-src', sourceType: 'git', scope: 'global', gitUrl: 'https://127.0.0.1:1/nowhere.git', branch: 'main' },
            ],
        },
        {
            ...roots,
            logger: { info: () => {}, warn: () => { warnCount += 1; }, error: () => {} },
        }
    );
    assert.equal(result.knowledgeLinks.length, 1);
    const link = result.knowledgeLinks[0];
    assert.equal(link.ensureStatus, 'failed');
    assert.equal(link.symlinked, false);
    assert.equal(link.available, false);
    assert.ok(warnCount >= 1);
    // prepare() must not throw — rest of the workspace artefacts should exist.
    const claudeMd = await fs.readFile(result.claudeMdPath, 'utf8');
    assert.ok(claudeMd.length > 0);
});

test('prepare() falls back to legacy llm-wiki behaviour when knowledgeSources is missing', async () => {
    const roots = makeRoots('legacy-fallback');
    const wikiDir = path.join(roots.knowledgeRootDir, 'llm-wiki');
    await fs.mkdir(wikiDir, { recursive: true });

    const result = await prepare(
        {
            taskId: 'unit-legacy-01',
            runId: 'r-legacy',
            taskType: 'prd.refine',
            title: 't',
            specJson: {},
            // knowledgeSources intentionally omitted (older server build)
        },
        { ...roots, logger: silentLogger }
    );

    assert.equal(result.knowledgeAvailable, true);
    assert.equal(result.knowledgeLinks.length, 1);
    assert.equal(result.knowledgeLinks[0].name, 'llm-wiki');
    const link = path.join(result.workspacePath, 'knowledge', 'llm-wiki');
    const stat = await fs.lstat(link);
    assert.ok(stat.isSymbolicLink());
});

test('prepare() is idempotent on follow-up runs — preserves edits to prd.md / CLAUDE.md', async () => {
    // Regression: every follow-up run used to reset the workspace by
    // re-copying the skeleton (prd.md) and re-rendering CLAUDE.md, wiping
    // any edits Claude made in the prior turn.
    const roots = makeRoots('reprep-idempotent');
    const job = {
        taskId: 'reprep-001',
        runId: 'run-reprep-1',
        taskType: 'prd.refine',
        title: 'Reprep idempotent test',
        specJson: { user_requirement: 'First turn requirement' },
    };
    const first = await prepare(job, { ...roots, logger: silentLogger });
    assert.equal(first.reprepared, false);

    // Simulate the agent editing prd.md and CLAUDE.md during the first turn.
    const prdPath = path.join(first.workspacePath, 'prd.md');
    const claudePath = path.join(first.workspacePath, 'CLAUDE.md');
    const editedPrd = '# Edited by agent turn 1\n\nCustom content must survive reprep.\n';
    const editedClaude = '# Edited CLAUDE.md — must survive reprep\n';
    await fs.writeFile(prdPath, editedPrd, 'utf8');
    await fs.writeFile(claudePath, editedClaude, 'utf8');

    // Capture original meta.createdAt so we can assert it wasn't rewritten.
    const metaRaw1 = await fs.readFile(first.metaPath, 'utf8');
    const meta1 = JSON.parse(metaRaw1);

    // Second prep = simulated follow-up run. runId differs; everything else
    // same. The old behavior would trample prd.md + CLAUDE.md here.
    const followUp = await prepare(
        { ...job, runId: 'run-reprep-2' },
        { ...roots, logger: silentLogger }
    );
    assert.equal(followUp.reprepared, true);
    assert.equal(followUp.workspacePath, first.workspacePath);

    const prdAfter = await fs.readFile(prdPath, 'utf8');
    const claudeAfter = await fs.readFile(claudePath, 'utf8');
    assert.equal(prdAfter, editedPrd, 'prd.md must not be reset to skeleton on follow-up');
    assert.equal(claudeAfter, editedClaude, 'CLAUDE.md must not be re-rendered on follow-up');

    // Meta is likewise preserved (createdAt is a first-run anchor).
    const metaRaw2 = await fs.readFile(first.metaPath, 'utf8');
    const meta2 = JSON.parse(metaRaw2);
    assert.equal(meta2.createdAt, meta1.createdAt, 'meta.createdAt must be preserved on reprep');
    assert.equal(meta2.runId, meta1.runId, 'meta.runId (first run) must be preserved on reprep');
});

test('prepare() first-time call still writes skeleton + CLAUDE.md fresh', async () => {
    const roots = makeRoots('reprep-firsttime');
    const result = await prepare(
        {
            taskId: 'reprep-002',
            runId: 'run-firsttime',
            taskType: 'prd.refine',
            title: 'Firsttime sanity',
            specJson: { user_requirement: 'fresh prep' },
        },
        { ...roots, logger: silentLogger }
    );
    assert.equal(result.reprepared, false);
    const prd = await fs.readFile(path.join(result.workspacePath, 'prd.md'), 'utf8');
    const claude = await fs.readFile(path.join(result.workspacePath, 'CLAUDE.md'), 'utf8');
    assert.ok(prd.length > 0, 'prd.md must be written on first prep');
    assert.ok(claude.length > 0, 'CLAUDE.md must be written on first prep');
    // CLAUDE.md is the Handlebars-rendered template — it should contain the
    // title we passed in.
    assert.ok(claude.includes('Firsttime sanity'), 'CLAUDE.md must include rendered title');
});

test('Edge case: handles empty/null specJson gracefully', async () => {
    const roots = makeRoots('edge-null-spec');
    const result = await prepare(
        {
            taskId: 'unit-edge-01',
            runId: 'r-edge',
            taskType: 'prd.refine',
            title: 'Edge Test',
            specJson: null,
        },
        { ...roots, logger: silentLogger }
    );
    assert.ok(result.workspacePath);
});

});
