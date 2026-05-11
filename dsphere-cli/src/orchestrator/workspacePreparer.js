/**
 * Workspace Preparer (Task 3 / dsphere V1).
 *
 * Prepares the per-task working directory that the orchestrator will hand to
 * Claude Code (or another vibe-code agent). Pure client-side: never imports
 * jobPoller, never opens a DB connection, never spawns the agent. Inputs come
 * from the lease response (`job`) and the runner config (`config`); outputs
 * are filesystem artifacts plus a return manifest.
 *
 * Layout produced under `<workspaceRootDir>/task-<taskId>/`:
 *
 *   ├── CLAUDE.md                      # Handlebars-rendered context
 *   ├── prd.md  | arch.md              # task-type skeleton (copied)
 *   ├── .dsphere-meta.json             # self-describing manifest (read by harvester / Task 8)
 *   ├── .claude/skills/                # populated by `npx skills add` (or empty if no bindings)
 *   ├── .claude/rules/                 # rule .md files (currently empty — see TODO below)
 *   └── knowledge/llm-wiki -> <symlink>  # to <knowledgeRootDir>/llm-wiki
 *
 * Skill install path (ARCH-10 decision — Option A):
 *   This module duplicates the npx invocation pattern from
 *   `server/modules/skill_marketplace/skillMarketplace.service.js#runSkillsAddCommand`
 *   instead of importing it cross-package. This is intentional for V1 because:
 *     - dsphere-cli does not (and should not) import server modules directly;
 *     - Task 7 will expose `runSkillsAddCommand` via `__internal` and at that
 *       point this duplication can be removed (see FOLLOWUP-T3-SKILLINSTALL).
 *   Behavior matches master: try `npx -y skills add <repo> --skill <name>`
 *   first, then `npx -y @vercel/skills add <repo> --skill <name>` as a
 *   fallback. Wrapped in a 3-attempt exponential backoff (1s, 2s, 4s); on
 *   final failure we fall back to the local cache at
 *   `~/.dsphere/skill-cache/<skillName>/` (copied recursively if present).
 *
 * Skill bindings sourcing (Task 7 follow-up):
 *   Skill bindings should ultimately be carried in the lease response
 *   (`job.skillBindings = [{ name, version, repo }]`). Until Task 7 wires the
 *   server to fetch and attach those rows, this module accepts whatever the
 *   caller supplies and degrades gracefully when the array is empty (no
 *   crash; CLAUDE.md notes the empty state).
 *
 * Rules sourcing (gap documented):
 *   The plan calls for reading `vibe_coding_global_rules` from MySQL. The CLI
 *   has no DB connection (HTTP/WS only), and there is no `/rules` endpoint
 *   yet. For Task 3 we leave `.claude/rules/` empty and emit a TODO marker
 *   file describing the gap. Task 8 (or a future task) should add an API
 *   route + apiClient method and call it here.
 */

import fs from 'fs/promises';
import fsSync from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import Handlebars from 'handlebars';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEMPLATES_DIR = path.join(__dirname, 'templates');

const DEFAULT_WORKSPACE_ROOT = path.join(os.homedir(), 'dsphere', 'workspaces');
const DEFAULT_KNOWLEDGE_ROOT = path.join(os.homedir(), '.dsphere', 'knowledge');
const DEFAULT_SKILL_CACHE_ROOT = path.join(os.homedir(), '.dsphere', 'skill-cache');
const DEFAULT_SKILL_REPO = 'https://github.com/multica-ai/ds-skills-market.git';

// FU-T3-01: defense-in-depth taskId validation. Today taskId comes from
// server-generated UUIDs (low risk), but ARCH-13 / NFR-05 require us to
// reject any path-traversal vector before Task 7/8 widens the caller surface
// to UI-driven inputs. Two layers:
//   1. validateTaskId() — reject up-front on shape (UUID v4 OR strict
//      alnum+dash+underscore, 1-64 chars; reject `/`, `\`, `..`, empties).
//   2. assertWorkspaceContainment() — belt-and-suspenders path.resolve check
//      verifying the joined workDir stays under workspaceRootDir.
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_TASKID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const validateTaskId = (taskId) => {
    if (typeof taskId !== 'string' || taskId.length === 0) {
        throw new Error('Invalid taskId: must be UUID or alphanumeric+dash+underscore (1-64 chars), got: <empty-or-non-string>');
    }
    // Explicit reject of path separators / traversal sequences before the
    // regex check so the error message is more specific for the common case.
    if (taskId.includes('/') || taskId.includes('\\') || taskId.includes('..') || taskId.includes('\0')) {
        throw new Error(`Invalid taskId: must be UUID or alphanumeric+dash+underscore (1-64 chars), got: ${taskId}`);
    }
    if (!UUID_V4_RE.test(taskId) && !SAFE_TASKID_RE.test(taskId)) {
        throw new Error(`Invalid taskId: must be UUID or alphanumeric+dash+underscore (1-64 chars), got: ${taskId}`);
    }
};

const assertWorkspaceContainment = (workspaceRootDir, workDir) => {
    // Resolve both sides so symlinks / `..` segments are normalized. Use
    // realpathSync on each side when available (handles macOS /var ->
    // /private/var). The child workDir may not exist yet (we're about to
    // mkdir it), so realpath its parent (= the root) and re-join the basename
    // lexically. This way both sides land in the same canonical namespace.
    let resolvedRoot;
    try {
        resolvedRoot = fsSync.realpathSync(workspaceRootDir);
    } catch {
        resolvedRoot = path.resolve(workspaceRootDir);
    }
    let resolvedWork;
    try {
        resolvedWork = fsSync.realpathSync(workDir);
    } catch {
        // workDir may not exist yet — canonicalize via parent + basename so a
        // symlinked parent (e.g. /var -> /private/var on macOS) doesn't cause
        // a spurious "escape" verdict.
        const parent = path.dirname(workDir);
        let resolvedParent;
        try {
            resolvedParent = fsSync.realpathSync(parent);
        } catch {
            resolvedParent = path.resolve(parent);
        }
        resolvedWork = path.join(resolvedParent, path.basename(workDir));
    }
    const rootWithSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
    if (!resolvedWork.startsWith(rootWithSep)) {
        throw new Error('Workspace path escapes workspaceRootDir: aborting');
    }
};

const TASK_TYPE_TEMPLATE_MAP = Object.freeze({
    'prd.refine': { skeleton: 'prd-skeleton.md', output: 'prd.md', claude: 'claudemd.prd.hbs' },
    'prd.draft':  { skeleton: 'prd-skeleton.md', output: 'prd.md', claude: 'claudemd.prd.hbs' },
    'arch.design': { skeleton: 'arch-skeleton.md', output: 'arch.md', claude: 'claudemd.arch.hbs' },
    'arch.review': { skeleton: 'arch-skeleton.md', output: 'arch.md', claude: 'claudemd.arch.hbs' },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ensureString = (v, fallback = '') => {
    const s = String(v == null ? '' : v).trim();
    return s || fallback;
};

/**
 * Read spec string fields in order, skipping null / whitespace-only values.
 * Avoids a bug where `user_requirement: "  "` is truthy for `||` and hides `goal`
 * (web tasks store the ask in `goal`).
 */
const firstMeaningfulSpecString = (spec, keys) => {
    if (!spec || typeof spec !== 'object') return '';
    for (const k of keys) {
        const v = spec[k];
        if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
};

const resolveTaskDisplayTitle = (job) => {
    if (job?.title != null && String(job.title).trim()) {
        return String(job.title).trim();
    }
    const spec = job?.specJson && typeof job.specJson === 'object' ? job.specJson : {};
    const g = firstMeaningfulSpecString(spec, ['goal', 'user_requirement', 'initial_prompt']);
    if (g) return g.split('\n')[0].trim().slice(0, 256);
    return '';
};

const resolveNpxCommand = () => (process.platform === 'win32' ? 'npx.cmd' : 'npx');

/**
 * Spawn a child process and resolve with { stdout, stderr } on exit code 0.
 * Mirrors the master server `runCommand` shape but lives in the CLI package.
 */
const runCommand = ({ command, args, cwd, timeoutMs = 240_000 }) => new Promise((resolve, reject) => {
    const child = spawn(command, args, {
        cwd,
        shell: false,
        env: {
            ...process.env,
            CI: process.env.CI || '1',
            npm_config_yes: process.env.npm_config_yes || 'true',
            NPM_CONFIG_YES: process.env.NPM_CONFIG_YES || 'true',
        },
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
        try { child.kill('SIGTERM'); } catch { /* ignore */ }
    }, Math.max(30_000, Number(timeoutMs) || 240_000));
    child.stdout?.on('data', (chunk) => { stdout += String(chunk || ''); });
    child.stderr?.on('data', (chunk) => { stderr += String(chunk || ''); });
    child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
    });
    child.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0) {
            const err = new Error(`Command failed (${code}): ${stderr || stdout || 'unknown error'}`);
            err.code = code;
            return reject(err);
        }
        resolve({ stdout, stderr });
    });
});

/**
 * FOLLOWUP-T3-SKILLINSTALL: Replace this duplicated logic with an import of
 * `__internal.runSkillsAddCommand` from skill_marketplace once Task 7 lands.
 */
const runSkillsAddCommand = async ({ repositoryUrl, skillName, cwd, timeoutMs }) => {
    const attempts = [
        ['-y', 'skills', 'add', repositoryUrl, '--skill', skillName],
        ['-y', '@vercel/skills', 'add', repositoryUrl, '--skill', skillName],
    ];
    let lastError = null;
    for (const args of attempts) {
        try {
            return await runCommand({ command: resolveNpxCommand(), args, cwd, timeoutMs });
        } catch (err) {
            lastError = err;
        }
    }
    throw new Error(`runSkillsAddCommand failed: ${lastError?.message || lastError}`);
};

const copyDirRecursive = async (src, dst) => {
    await fs.mkdir(dst, { recursive: true });
    const entries = await fs.readdir(src, { withFileTypes: true });
    for (const entry of entries) {
        const srcPath = path.join(src, entry.name);
        const dstPath = path.join(dst, entry.name);
        if (entry.isDirectory()) {
            // eslint-disable-next-line no-await-in-loop
            await copyDirRecursive(srcPath, dstPath);
        } else if (entry.isSymbolicLink()) {
            // eslint-disable-next-line no-await-in-loop
            const target = await fs.readlink(srcPath);
            // eslint-disable-next-line no-await-in-loop
            await fs.symlink(target, dstPath);
        } else {
            // eslint-disable-next-line no-await-in-loop
            await fs.copyFile(srcPath, dstPath);
        }
    }
};

/**
 * Install a single skill into the workspace. 3-attempt exponential backoff;
 * on final failure, falls back to copying from
 * `<skillCacheRoot>/<skillName>` if present.
 *
 * Returns { name, version, source: 'npx' | 'cache' | 'failed', error? }.
 */
const installOneSkill = async ({ binding, workDir, repo, skillCacheRoot, logger }) => {
    const name = ensureString(binding.name);
    const version = ensureString(binding.version, 'unknown');
    const targetSkillDir = path.join(workDir, '.claude', 'skills', name);

    const delays = [1000, 2000, 4000];
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
            await runSkillsAddCommand({
                repositoryUrl: ensureString(binding.repo, repo),
                skillName: name,
                cwd: workDir,
                timeoutMs: 240_000,
            });
            return { name, version, source: 'npx' };
        } catch (err) {
            lastError = err;
            logger?.warn?.(`[workspacePreparer] skill install attempt ${attempt + 1}/3 failed for ${name}: ${err?.message || err}`);
            if (attempt < 2) {
                // eslint-disable-next-line no-await-in-loop
                await sleep(delays[attempt]);
            }
        }
    }

    // Final fallback: local cache
    const cacheDir = path.join(skillCacheRoot, name);
    try {
        const stat = await fs.stat(cacheDir);
        if (stat.isDirectory()) {
            await copyDirRecursive(cacheDir, targetSkillDir);
            logger?.warn?.(`[workspacePreparer] skill ${name} loaded from local cache after 3 npx failures`);
            return { name, version, source: 'cache' };
        }
    } catch {
        // cache miss
    }

    logger?.error?.(`[workspacePreparer] skill ${name} permanently failed to install: ${lastError?.message || lastError}`);
    return { name, version, source: 'failed', error: String(lastError?.message || lastError || 'unknown') };
};

const installSkills = async ({ bindings, workDir, repo, skillCacheRoot, logger }) => {
    if (!Array.isArray(bindings) || bindings.length === 0) {
        logger?.info?.('[workspacePreparer] no skill bindings supplied; .claude/skills/ left empty');
        return [];
    }
    const results = [];
    for (const binding of bindings) {
        if (!binding?.name) continue;
        // eslint-disable-next-line no-await-in-loop
        const result = await installOneSkill({ binding, workDir, repo, skillCacheRoot, logger });
        results.push(result);
    }
    return results;
};

/**
 * TODO(rules-loader): Once an API endpoint exposes vibe_coding_global_rules
 * to the CLI (Task 8 or a follow-up), pass the fetched rows into prepare()
 * via `job.rules` and write each `.md` here. For Task 3 we leave a marker.
 */
const writeRulesPlaceholder = async (workDir) => {
    const rulesDir = path.join(workDir, '.claude', 'rules');
    await fs.mkdir(rulesDir, { recursive: true });
    const marker = path.join(rulesDir, '_TODO_LOAD_RULES.md');
    await fs.writeFile(
        marker,
        '# TODO: rules loader pending\n\n'
        + 'The `vibe_coding_global_rules` rows are not yet exposed to the CLI '
        + 'over HTTP/WS. Once a `/api/dsphere/rules` endpoint and matching '
        + '`apiClient.listGlobalRules()` exist, the workspace preparer should '
        + 'fetch them and write each rule as a .md file here.\n',
        'utf8'
    );
    return [];
};

const SAFE_SOURCE_NAME_RE = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * Ensure a git-backed knowledge repo exists under `<knowledgeRoot>/<name>`
 * on the CLI machine. Uses the caller's native git (and therefore their
 * SSH agent / credential helper) — credential injection is out of V1 scope
 * and tracked as FU-V2-KNOWLEDGE-CREDS.
 *
 * Behavior:
 *   - Missing directory    → `git clone --depth=1 --branch <branch> <url>`
 *   - Existing .git dir    → `git fetch + git pull --ff-only`
 *   - Partial / corrupt    → warn, skip (leave whatever is there for the
 *                            link step to decide; don't rm -rf user data)
 *
 * Never throws. Returns `{ status, commit?, error? }` describing outcome:
 *   status ∈ { 'cloned' | 'pulled' | 'up_to_date' | 'skipped' | 'failed' }
 *
 * Timeouts are intentionally short (60s per op) — we're on the lease hot
 * path and a stuck clone must not hold up the workspace prep indefinitely.
 */
const ensureKnowledgeRepo = async ({ name, gitUrl, branch, knowledgeRoot, logger }) => {
    if (!gitUrl) {
        return { status: 'skipped', error: 'missing_git_url' };
    }
    const safeBranch = ensureString(branch, 'main');
    const repoDir = path.join(knowledgeRoot, name);
    const gitDir = path.join(repoDir, '.git');

    await fs.mkdir(knowledgeRoot, { recursive: true });

    let hasGitDir = false;
    try {
        const stat = await fs.stat(gitDir);
        hasGitDir = stat.isDirectory();
    } catch { /* not present */ }

    if (!hasGitDir) {
        // Fresh clone. If a non-repo directory sits at the target path, bail
        // out — we don't own it and shouldn't delete it.
        try {
            const stat = await fs.stat(repoDir);
            if (stat.isDirectory()) {
                logger?.warn?.(`[workspacePreparer] ${name}: ${repoDir} exists but is not a git repo — skipping clone`);
                return { status: 'skipped', error: 'target_exists_non_repo' };
            }
        } catch { /* doesn't exist — good */ }

        try {
            await runCommand({
                command: 'git',
                args: ['clone', '--depth=1', '--branch', safeBranch, gitUrl, repoDir],
                timeoutMs: 60_000,
            });
            logger?.info?.(`[workspacePreparer] ${name}: cloned ${gitUrl}@${safeBranch}`);
            const { stdout } = await runCommand({
                command: 'git', args: ['rev-parse', 'HEAD'], cwd: repoDir, timeoutMs: 10_000,
            }).catch(() => ({ stdout: '' }));
            return { status: 'cloned', commit: stdout.trim() || null };
        } catch (err) {
            logger?.warn?.(`[workspacePreparer] ${name}: clone failed (non-fatal): ${err?.message || err}`);
            return { status: 'failed', error: String(err?.message || err) };
        }
    }

    // Existing repo — fetch + fast-forward. Non-ff or fetch failure → warn,
    // use whatever version is on disk (REQ-07 降级 to last version).
    try {
        await runCommand({
            command: 'git', args: ['fetch', '--depth=1', 'origin', safeBranch],
            cwd: repoDir, timeoutMs: 60_000,
        });
        await runCommand({
            command: 'git', args: ['reset', '--hard', `origin/${safeBranch}`],
            cwd: repoDir, timeoutMs: 10_000,
        });
        const { stdout } = await runCommand({
            command: 'git', args: ['rev-parse', 'HEAD'], cwd: repoDir, timeoutMs: 10_000,
        }).catch(() => ({ stdout: '' }));
        logger?.info?.(`[workspacePreparer] ${name}: updated to origin/${safeBranch}`);
        return { status: 'pulled', commit: stdout.trim() || null };
    } catch (err) {
        // Degradation: warn but keep existing on-disk version. The symlink
        // will still point at `<repoDir>` so the agent has stale-but-usable
        // content instead of nothing.
        logger?.warn?.(`[workspacePreparer] ${name}: fetch/pull failed, using last version (non-fatal): ${err?.message || err}`);
        const { stdout } = await runCommand({
            command: 'git', args: ['rev-parse', 'HEAD'], cwd: repoDir, timeoutMs: 10_000,
        }).catch(() => ({ stdout: '' }));
        return { status: 'up_to_date', commit: stdout.trim() || null, error: String(err?.message || err) };
    }
};

/**
 * Link every knowledge source the lease response ships with, falling back to
 * a single 'llm-wiki' symlink when `sources` is empty (preserves pre-lease-
 * manifest behavior for older server builds).
 *
 * Returns:
 *   {
 *     knowledgeAvailable: boolean,          // true if ≥1 source symlinked
 *     knowledgePath: string|null,           // first linked path, for legacy meta
 *     knowledgeLinks: [
 *       { name, sourceType, scope, path, available, synced?, commit?, error? }
 *     ]
 *   }
 *
 * Per-source failures are logged and returned with `available: false`.
 */
const linkKnowledge = async ({ workDir, knowledgeRoot, sources, logger }) => {
    const knowledgeDir = path.join(workDir, 'knowledge');
    await fs.mkdir(knowledgeDir, { recursive: true });

    // Fallback when the server didn't attach a manifest: try the canonical
    // llm-wiki path. Matches Task 3 behavior for older lease responses.
    const effectiveSources = Array.isArray(sources) && sources.length > 0
        ? sources
        : [{ name: 'llm-wiki', sourceType: 'git', scope: 'global' }];

    const links = [];
    for (const src of effectiveSources) {
        const name = ensureString(src?.name);
        if (!name || !SAFE_SOURCE_NAME_RE.test(name)) {
            logger?.warn?.(`[workspacePreparer] skipping invalid knowledge source name: ${String(src?.name)}`);
            continue;
        }

        // Non-git sources (internal_db / mcp / lark) have no filesystem
        // artefact to symlink — they're queried at agent runtime via the
        // /dsphere/knowledge/search|fetch endpoints. Still record them in
        // links[] so CLAUDE.md lists them, but skip the symlink step.
        const isGit = !src?.sourceType || src.sourceType === 'git';
        const sourcePath = path.join(knowledgeRoot, name);
        const linkPath = path.join(knowledgeDir, name);

        let available = false;
        let ensureResult = null;
        if (isGit) {
            // Proactively clone or pull the repo on the CLI machine. When the
            // lease response doesn't carry a gitUrl (older server builds),
            // skip the ensure step and fall back to whatever is on disk.
            if (src?.gitUrl) {
                // eslint-disable-next-line no-await-in-loop
                ensureResult = await ensureKnowledgeRepo({
                    name,
                    gitUrl: src.gitUrl,
                    branch: src.branch,
                    knowledgeRoot,
                    logger,
                });
            }

            try {
                await fs.access(sourcePath);
                available = true;
            } catch {
                logger?.warn?.(`[workspacePreparer] knowledge target missing at ${sourcePath} — ${name} skipped`);
            }
            if (available) {
                try {
                    const stat = await fs.lstat(linkPath);
                    if (stat) {
                        await fs.rm(linkPath, { recursive: true, force: true });
                    }
                } catch { /* doesn't exist */ }
                await fs.symlink(sourcePath, linkPath, 'dir');
            }
        }

        links.push({
            name,
            sourceType: src?.sourceType || null,
            scope: src?.scope || null,
            gitUrl: src?.gitUrl || null,
            branch: src?.branch || null,
            path: isGit && available ? linkPath : null,
            available: isGit ? available : true, // non-git is "available via API"
            symlinked: isGit ? available : false,
            ensureStatus: ensureResult?.status || null,
            commit: ensureResult?.commit || src?.commit || null,
            error: isGit && !available
                ? (ensureResult?.error || src?.error || 'target_missing')
                : null,
        });
    }

    const firstLinked = links.find((l) => l.symlinked) || null;
    return {
        knowledgeAvailable: Boolean(firstLinked),
        knowledgePath: firstLinked ? firstLinked.path : null,
        knowledgeLinks: links,
    };
};

const generateSkeleton = async ({ taskType, workDir }) => {
    const cfg = TASK_TYPE_TEMPLATE_MAP[taskType];
    if (!cfg) return null;
    const src = path.join(TEMPLATES_DIR, cfg.skeleton);
    const dst = path.join(workDir, cfg.output);
    try {
        await fs.access(src);
    } catch {
        return null;
    }
    await fs.copyFile(src, dst);
    return cfg.output;
};

const generateClaudeMd = async ({ job, workDir, skills, knowledgeAvailable, knowledgeLinks = [] }) => {
    const cfg = TASK_TYPE_TEMPLATE_MAP[job.taskType] || TASK_TYPE_TEMPLATE_MAP['prd.refine'];
    const src = path.join(TEMPLATES_DIR, cfg.claude);
    let templateSrc = '';
    try {
        templateSrc = await fs.readFile(src, 'utf8');
    } catch {
        templateSrc = '# Task Context\n\nTitle: {{title}}\nType: {{taskType}}\n';
    }
    const template = Handlebars.compile(templateSrc, { noEscape: true });

    const userRequirement = ensureString(
        firstMeaningfulSpecString(job.specJson, [
            'user_requirement',
            'initial_prompt',
            'goal',
        ])
        || (job?.title != null && String(job.title).trim() ? String(job.title).trim() : ''),
        '(no user requirement supplied)',
    );
    const displayTitle = resolveTaskDisplayTitle(job);

    const renderedSkills = (skills || []).map((s) => ({
        name: s.name,
        description: s.description || '',
    }));

    const content = template({
        title: ensureString(displayTitle, '(untitled task)'),
        taskType: ensureString(job.taskType, 'unknown'),
        taskId: ensureString(job.taskId, 'unknown'),
        runId: ensureString(job.runId, 'unknown'),
        userRequirement,
        skills: renderedSkills,
        knowledgeAvailable: !!knowledgeAvailable,
        knowledgeLinks: (knowledgeLinks || []).map((l) => ({
            name: l.name,
            sourceType: l.sourceType || 'git',
            isGit: !l.sourceType || l.sourceType === 'git',
            isApiOnly: l.sourceType && l.sourceType !== 'git',
            path: `knowledge/${l.name}`,
            symlinked: !!l.symlinked,
            available: !!l.available,
            synced: l.synced === true,
            syncError: l.synced === false ? (l.error || null) : null,
            scope: l.scope || 'global',
        })),
    });

    const dst = path.join(workDir, 'CLAUDE.md');
    await fs.writeFile(dst, content, 'utf8');
    return dst;
};

const writeMetaJson = async ({ job, workDir, skills, knowledgePath, knowledgeLinks = [] }) => {
    const meta = {
        taskId: ensureString(job.taskId),
        runId: ensureString(job.runId),
        taskType: ensureString(job.taskType),
        title: ensureString(resolveTaskDisplayTitle(job)),
        tenantId: job.tenantId == null ? null : String(job.tenantId),
        createdAt: new Date().toISOString(),
        skills: (skills || []).map((s) => ({
            name: s.name,
            version: s.version || 'unknown',
            source: s.source || 'unknown',
        })),
        knowledgePath: knowledgePath || null,
        knowledgeLinks: (knowledgeLinks || []).map((l) => ({
            name: l.name,
            sourceType: l.sourceType,
            scope: l.scope,
            available: !!l.available,
            synced: typeof l.synced === 'boolean' ? l.synced : null,
            commit: l.commit || null,
            error: l.error || null,
        })),
        plugin: 'mission-control',
    };
    const dst = path.join(workDir, '.dsphere-meta.json');
    await fs.writeFile(dst, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    return { metaPath: dst, meta };
};

/**
 * Main entrypoint.
 *
 * @param {object} job - lease response shape from Task 2:
 *   { taskId, runId, taskType, title, tenantId?, specJson?, skillBindings? }
 * @param {object} config - runtime config:
 *   { workspaceRootDir?, knowledgeRootDir?, skillCacheRootDir?, skillMarketRepo?, logger?, onProgress? }
 *
 * onProgress (optional) — `(step: string) => Promise<void>|void`. Called
 * before each workspace preparer milestone so the caller can forward the step
 * to the server for WS fan-out (Task 8 SP3, FU-T5-01 / FU-T6-PROGRESS-01).
 * Known step tokens: 'start', 'clone_skills', 'copy_templates',
 * 'link_knowledge', 'write_claude_md', 'write_meta'. Errors are swallowed —
 * telemetry must never block workspace prep.
 *
 * @returns {Promise<{ workspacePath, skills, claudeMdPath, metaPath, knowledgeAvailable }>}
 */
export async function prepare(job, config = {}) {
    if (!job || typeof job !== 'object') {
        throw new Error('prepare(job, config): job is required');
    }
    if (!job.taskId) {
        throw new Error('prepare(job, config): job.taskId is required');
    }

    // FU-T3-01: validate taskId shape BEFORE any filesystem touch.
    validateTaskId(job.taskId);

    const workspaceRootDir = ensureString(config.workspaceRootDir, DEFAULT_WORKSPACE_ROOT);
    const knowledgeRootDir = ensureString(config.knowledgeRootDir, DEFAULT_KNOWLEDGE_ROOT);
    const skillCacheRoot = ensureString(config.skillCacheRootDir, DEFAULT_SKILL_CACHE_ROOT);
    const skillMarketRepo = ensureString(config.skillMarketRepo, DEFAULT_SKILL_REPO);
    const logger = config.logger || {
        info: (...args) => console.log(...args),
        warn: (...args) => console.warn(...args),
        error: (...args) => console.error(...args),
    };
    // FU-T5-01: best-effort progress reporter. Never throw out of prep for
    // a telemetry failure — the caller is free to implement network-heavy
    // semantics (POST /messages) and we defend against them here.
    const onProgress = typeof config.onProgress === 'function' ? config.onProgress : null;
    const emitProgress = async (step) => {
        if (!onProgress) return;
        try {
            await onProgress(step);
        } catch (err) {
            logger?.warn?.(`[workspacePreparer] onProgress(${step}) failed (non-fatal): ${err?.message || err}`);
        }
    };

    const workDir = path.join(workspaceRootDir, `task-${job.taskId}`);

    // FU-T3-01: belt-and-suspenders — even if validateTaskId is bypassed
    // (e.g. future regex regression), refuse to mkdir outside the root.
    // Ensure the parent exists first so realpathSync can canonicalize macOS
    // /var -> /private/var without ENOENT.
    await fs.mkdir(workspaceRootDir, { recursive: true });
    assertWorkspaceContainment(workspaceRootDir, workDir);

    // Re-prep detection. `.dsphere-meta.json` is written only at the end of a
    // successful first prep, so its presence is our signal that the workspace
    // is already set up. On follow-up runs we must NOT overwrite prd.md /
    // CLAUDE.md / meta, otherwise the agent's edits from the previous turn
    // get reverted to the skeleton and claude's --resume context no longer
    // matches the on-disk state the user was iterating on.
    const metaPath = path.join(workDir, '.dsphere-meta.json');
    let isReprep = false;
    let existingMeta = null;
    try {
        const raw = await fs.readFile(metaPath, 'utf8');
        existingMeta = JSON.parse(raw);
        isReprep = true;
    } catch { /* no meta → first-time prep */ }

    // 1. mkdir (idempotent — fs.mkdir with recursive:true is a no-op if
    // present, and we need the .claude subtree to exist even on re-prep in
    // case the user deleted it).
    await emitProgress('start');
    await fs.mkdir(workDir, { recursive: true });
    await fs.mkdir(path.join(workDir, '.claude', 'skills'), { recursive: true });
    await fs.mkdir(path.join(workDir, '.claude', 'rules'), { recursive: true });

    if (isReprep) {
        // Skip the destructive steps (skeleton copy, CLAUDE.md render, meta
        // rewrite) but still re-link knowledge — symlinks are cheap, and the
        // knowledge source list may have changed between runs. Skills /
        // rules / skeleton are treated as "first-prep only" state.
        await emitProgress('link_knowledge');
        const { knowledgeAvailable, knowledgePath, knowledgeLinks } = await linkKnowledge({
            workDir,
            knowledgeRoot: knowledgeRootDir,
            sources: Array.isArray(job.knowledgeSources) ? job.knowledgeSources : null,
            logger,
        });
        const cfg = TASK_TYPE_TEMPLATE_MAP[job.taskType];
        return {
            workspacePath: workDir,
            skills: Array.isArray(existingMeta?.skills) ? existingMeta.skills : [],
            rules: null,
            claudeMdPath: path.join(workDir, 'CLAUDE.md'),
            metaPath,
            meta: existingMeta,
            knowledgeAvailable,
            knowledgePath,
            knowledgeLinks,
            skeletonOutput: cfg?.output || null,
            reprepared: true,
        };
    }

    // 2. install skills (graceful when bindings empty)
    await emitProgress('clone_skills');
    const skills = await installSkills({
        bindings: job.skillBindings || [],
        workDir,
        repo: skillMarketRepo,
        skillCacheRoot,
        logger,
    });

    // 3. write rules placeholder (gap documented)
    const rules = await writeRulesPlaceholder(workDir);

    // 4. link knowledge (degrades to warning if missing)
    await emitProgress('link_knowledge');
    const { knowledgeAvailable, knowledgePath, knowledgeLinks } = await linkKnowledge({
        workDir,
        knowledgeRoot: knowledgeRootDir,
        sources: Array.isArray(job.knowledgeSources) ? job.knowledgeSources : null,
        logger,
    });

    // 5. copy task-type skeleton
    await emitProgress('copy_templates');
    const skeletonOutput = await generateSkeleton({ taskType: job.taskType, workDir });

    // 6. render CLAUDE.md
    await emitProgress('write_claude_md');
    const claudeMdPath = await generateClaudeMd({
        job, workDir, skills, knowledgeAvailable, knowledgeLinks
    });

    // 7. write self-describing meta
    await emitProgress('write_meta');
    const { metaPath: writtenMetaPath, meta } = await writeMetaJson({
        job, workDir, skills, knowledgePath, knowledgeLinks
    });

    return {
        workspacePath: workDir,
        skills,
        rules,
        claudeMdPath,
        metaPath: writtenMetaPath,
        meta,
        knowledgeAvailable,
        knowledgePath,
        knowledgeLinks,
        skeletonOutput,
        reprepared: false,
    };
}

// Synchronous existsSync wrapper kept for callers that want a quick check; not
// used by `prepare` itself but exported for ergonomics in Task 4 wiring.
export const workspaceExistsSync = (workspaceRootDir, taskId) => {
    if (!taskId) return false;
    return fsSync.existsSync(path.join(workspaceRootDir || DEFAULT_WORKSPACE_ROOT, `task-${taskId}`));
};

export const __internal = {
    runSkillsAddCommand,
    installOneSkill,
    installSkills,
    linkKnowledge,
    ensureKnowledgeRepo,
    generateClaudeMd,
    writeMetaJson,
    writeRulesPlaceholder,
    generateSkeleton,
    validateTaskId,
    assertWorkspaceContainment,
    TEMPLATES_DIR,
    DEFAULT_WORKSPACE_ROOT,
    DEFAULT_KNOWLEDGE_ROOT,
    DEFAULT_SKILL_CACHE_ROOT,
};
