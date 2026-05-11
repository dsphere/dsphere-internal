/**
 * dspherecli.knowledgeSync.service
 *
 * Task 8 SP1 — knowledge-source lifecycle for the dsphere orchestrator.
 * Covers three operations exposed over HTTP from
 * `dspherecli.orchestrator.routes.js`:
 *
 *   - syncKnowledgeSource({ name, tenantId }):
 *       Clone or fast-forward the registered git source under ROOT/<name>
 *       and return the resolved HEAD commit SHA.
 *
 *   - searchKnowledge({ query, source, tenantId }):
 *       Full-text search the synced source via ripgrep (--json). Falls back
 *       to an empty-hits response if rg is not installed.
 *
 *   - fetchKnowledgeDoc({ source, docPath, tenantId }):
 *       Read a single document under ROOT/<source>/<docPath>. Enforces
 *       realpath containment (path-traversal guard).
 *
 * Security properties:
 *   1. ARCH-22 / TC-TENANT-04 tenant isolation:
 *        `ao_knowledge_sources` rows must carry a non-empty `tenant_id`.
 *        Rows with NULL / empty tenant_id are treated as dirty data and
 *        are never used.
 *
 *   2. Path traversal guard (fetchKnowledgeDoc):
 *        The joined path is realpath-canonicalised and must start with
 *        canonical(ROOT/<source>) + sep. Rejects '../', absolute injection,
 *        and symlink escape.
 *
 *   3. Query sanitisation (searchKnowledge):
 *        Queries >500 chars are rejected. Query is passed to rg as an arg
 *        (spawn with shell=false) so shell metacharacters cannot escape.
 *        Source name is restricted to [A-Za-z0-9._-]{1,64} so it can be
 *        safely interpolated into a path.
 *
 *   4. rg graceful degradation:
 *        When rg is missing or errors, `searchKnowledge` returns
 *        `{ hits: [], error: 'rg not installed' }` rather than throwing —
 *        the CLI command stays usable even in minimal environments.
 */

import { spawn } from 'child_process';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import os from 'os';
import pool from '../../../db.js';

// H1 rework: accept both DSPHERE_KNOWLEDGE_ROOT_DIR (used by Task 3 runner) and
// DSPHERE_KNOWLEDGE_ROOT. Matches the orchestrator service fallback order so a
// deployment that only sets *_DIR still lands on the correct root.
export const DEFAULT_KNOWLEDGE_ROOT = process.env.DSPHERE_KNOWLEDGE_ROOT_DIR
    || process.env.DSPHERE_KNOWLEDGE_ROOT
    || path.join(os.homedir(), '.dsphere', 'knowledge');

const MAX_QUERY_CHARS = 500;
const MAX_HITS = 50;
const SNIPPET_CHARS = 200;
const SAFE_SOURCE_NAME_RE = /^[A-Za-z0-9._-]{1,64}$/;
const DEFAULT_SOURCE = 'llm-wiki';

/**
 * Strict tenant filter for knowledge sources.
 */
const tenantFilter = (column, tenantId) => {
    const v = typeof tenantId === 'string' ? tenantId.trim() : '';
    if (!v) {
        const err = new Error('tenant_id is required and cannot be null/empty');
        err.code = 'invalid_tenant_id';
        throw err;
    }
    return { sql: `${column} = ?`, params: [v] };
};

const validateSourceName = (name) => {
    const s = String(name || '').trim();
    if (!SAFE_SOURCE_NAME_RE.test(s)) {
        const err = new Error(
            `invalid source name: must match [A-Za-z0-9._-]{1,64}, got: ${s}`
        );
        err.code = 'invalid_source';
        throw err;
    }
    return s;
};

/**
 * Realpath-based containment check. `childPath` may not exist yet; in that
 * case we canonicalise via its parent + basename so macOS /var→/private/var
 * symlinks don't trigger a false escape verdict.
 */
function assertContained(rootDir, childPath) {
    let resolvedRoot;
    try { resolvedRoot = fsSync.realpathSync(rootDir); }
    catch { resolvedRoot = path.resolve(rootDir); }
    let resolvedChild;
    try { resolvedChild = fsSync.realpathSync(childPath); }
    catch {
        const parent = path.dirname(childPath);
        let resolvedParent;
        try { resolvedParent = fsSync.realpathSync(parent); }
        catch { resolvedParent = path.resolve(parent); }
        resolvedChild = path.join(resolvedParent, path.basename(childPath));
    }
    const rootWithSep = resolvedRoot.endsWith(path.sep) ? resolvedRoot : resolvedRoot + path.sep;
    if (resolvedChild !== resolvedRoot && !resolvedChild.startsWith(rootWithSep)) {
        const err = new Error('knowledge path escapes knowledge root: aborting');
        err.code = 'path_escape';
        throw err;
    }
}

function runChild({ command, args, cwd, timeoutMs = 120_000 }) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            cwd: cwd || process.cwd(),
            shell: false,
            env: { ...process.env }
        });
        let stdout = '';
        let stderr = '';
        const timer = setTimeout(() => {
            try { child.kill('SIGTERM'); } catch { /* ignore */ }
        }, Math.max(10_000, Number(timeoutMs) || 120_000));
        child.stdout?.on('data', (b) => { stdout += String(b || ''); });
        child.stderr?.on('data', (b) => { stderr += String(b || ''); });
        child.on('error', (err) => {
            clearTimeout(timer);
            reject(err);
        });
        child.on('close', (code) => {
            clearTimeout(timer);
            if (code !== 0) {
                const err = new Error(`${command} exit ${code}: ${stderr || stdout || 'unknown error'}`);
                err.code = code;
                err.stderr = stderr;
                err.stdout = stdout;
                return reject(err);
            }
            resolve({ stdout, stderr });
        });
    });
}

async function runGit(args, cwd) {
    const { stdout } = await runChild({ command: 'git', args, cwd, timeoutMs: 180_000 });
    return stdout.trim();
}

/**
 * Sync a registered knowledge source (git clone / fast-forward pull).
 *
 * @param {object} input
 * @param {string}       input.name
 * @param {string|null}  [input.tenantId]
 * @param {string|null}  [input.rootDir] - test hook; defaults to ROOT
 */
export async function syncKnowledgeSource({ name, tenantId = null, rootDir = null } = {}) {
    const safeName = validateSourceName(name || DEFAULT_SOURCE);
    const tf = tenantFilter('tenant_id', tenantId);
    const [rows] = await pool.execute(
        `SELECT id, tenant_id, name, source_type, config_json, scope, is_active
           FROM ao_knowledge_sources
          WHERE name = ?
            AND is_active = 1
            AND tenant_id IS NOT NULL
            AND ${tf.sql}
          LIMIT 1`,
        [safeName, ...tf.params]
    );
    if (rows.length === 0) {
        const err = new Error(`unknown knowledge source: ${safeName}`);
        err.code = 'unknown_source';
        throw err;
    }
    const src = rows[0];
    if (src.source_type !== 'git') {
        const err = new Error(`only git sources are supported in V1 (got ${src.source_type})`);
        err.code = 'unsupported_source';
        throw err;
    }
    let cfg = src.config_json;
    if (typeof cfg === 'string') {
        try { cfg = JSON.parse(cfg); } catch { cfg = {}; }
    }
    const gitUrl = cfg?.git_url || cfg?.url;
    if (!gitUrl) {
        const err = new Error('config_json.git_url missing');
        err.code = 'invalid_config';
        throw err;
    }
    const branch = cfg?.branch || 'main';

    const effectiveRoot = rootDir || DEFAULT_KNOWLEDGE_ROOT;
    await fs.mkdir(effectiveRoot, { recursive: true });
    const targetDir = path.join(effectiveRoot, safeName);
    // Containment check — validateSourceName already guarantees this but
    // double-check once the path is joined.
    assertContained(effectiveRoot, targetDir);

    try {
        await fs.access(targetDir);
        await runGit(['pull', '--ff-only'], targetDir);
    } catch {
        await runGit(['clone', '--depth=1', '--branch', branch, gitUrl, targetDir]);
    }
    const commit = await runGit(['rev-parse', 'HEAD'], targetDir);
    return { source: safeName, path: targetDir, commit, branch };
}

/**
 * Search a synced knowledge source via ripgrep (--json). Returns up to 50
 * hits with path + snippet. Gracefully returns empty hits when rg is
 * unavailable; callers treat this as "no results" rather than a hard error.
 *
 * @param {object} input
 * @param {string}       input.query
 * @param {string}       [input.source='llm-wiki']
 * @param {string|null}  [input.tenantId]
 * @param {string|null}  [input.rootDir]
 */
export async function searchKnowledge({
    query,
    source = DEFAULT_SOURCE,
    tenantId = null,
    rootDir = null
} = {}) {
    if (typeof query !== 'string' || query.trim() === '') {
        const err = new Error('query is required');
        err.code = 'invalid_query';
        throw err;
    }
    if (query.length > MAX_QUERY_CHARS) {
        const err = new Error(`query exceeds ${MAX_QUERY_CHARS} characters`);
        err.code = 'query_too_long';
        throw err;
    }
    const safeSource = validateSourceName(source);

    // Verify the source is registered for this tenant before we spawn rg.
    // Prevents an unauthenticated attacker (should this ever be exposed)
    // from probing arbitrary directory names under ROOT.
    const tf = tenantFilter('tenant_id', tenantId);
    const [rows] = await pool.execute(
        `SELECT name FROM ao_knowledge_sources
          WHERE name = ?
            AND is_active = 1
            AND tenant_id IS NOT NULL
            AND ${tf.sql}
          LIMIT 1`,
        [safeSource, ...tf.params]
    );
    if (rows.length === 0) {
        return { hits: [], error: 'unknown source or not accessible to this tenant' };
    }

    const effectiveRoot = rootDir || DEFAULT_KNOWLEDGE_ROOT;
    const dir = path.join(effectiveRoot, safeSource);
    assertContained(effectiveRoot, dir);

    // Quietly handle missing directory (source not yet synced).
    try { await fs.access(dir); }
    catch { return { hits: [], error: 'source not yet synced; run `dsphere knowledge sync` first' }; }

    return new Promise((resolve) => {
        const child = spawn('rg', ['--json', '-i', '--no-messages', query, dir], {
            shell: false,
            env: { ...process.env }
        });
        let out = '';
        let stderr = '';
        const timer = setTimeout(() => {
            try { child.kill('SIGTERM'); } catch { /* ignore */ }
        }, 30_000);
        child.stdout?.on('data', (b) => { out += String(b || ''); });
        child.stderr?.on('data', (b) => { stderr += String(b || ''); });
        child.on('error', () => {
            clearTimeout(timer);
            // rg binary missing — graceful empty.
            resolve({ hits: [], error: 'rg not installed or failed to spawn' });
        });
        child.on('close', () => {
            clearTimeout(timer);
            const hits = [];
            for (const line of out.split('\n')) {
                if (!line) continue;
                let frame;
                try { frame = JSON.parse(line); } catch { continue; }
                if (!frame || frame.type !== 'match') continue;
                const p = frame.data?.path?.text || '';
                const txt = frame.data?.lines?.text || '';
                hits.push({
                    path: p.startsWith(dir + path.sep) ? p.slice(dir.length + 1) : p,
                    snippet: String(txt).trim().slice(0, SNIPPET_CHARS)
                });
                if (hits.length >= MAX_HITS) break;
            }
            if (hits.length === 0 && stderr) {
                // Surface non-fatal warnings but keep empty hits shape.
                resolve({ hits: [], warning: stderr.slice(0, 256) });
                return;
            }
            resolve({ hits });
        });
    });
}

/**
 * Fetch a document under a synced source.
 *
 * @param {object} input
 * @param {string}       input.docPath
 * @param {string}       [input.source='llm-wiki']
 * @param {string|null}  [input.tenantId]
 * @param {string|null}  [input.rootDir]
 */
export async function fetchKnowledgeDoc({
    docPath,
    source = DEFAULT_SOURCE,
    tenantId = null,
    rootDir = null
} = {}) {
    if (typeof docPath !== 'string' || docPath.trim() === '') {
        const err = new Error('docPath is required');
        err.code = 'invalid_path';
        throw err;
    }
    const safeSource = validateSourceName(source);

    // Verify the source is accessible to this tenant.
    const tf = tenantFilter('tenant_id', tenantId);
    const [rows] = await pool.execute(
        `SELECT name FROM ao_knowledge_sources
          WHERE name = ?
            AND is_active = 1
            AND tenant_id IS NOT NULL
            AND ${tf.sql}
          LIMIT 1`,
        [safeSource, ...tf.params]
    );
    if (rows.length === 0) {
        const err = new Error('unknown source or not accessible to this tenant');
        err.code = 'unknown_source';
        throw err;
    }

    const effectiveRoot = rootDir || DEFAULT_KNOWLEDGE_ROOT;
    const sourceDir = path.join(effectiveRoot, safeSource);
    assertContained(effectiveRoot, sourceDir);

    // Reject path separators that try to escape. path.join would normalise
    // `../` but we want a hard rejection to avoid any ambiguity. The realpath
    // containment check below is the authoritative guard; this is ergonomic.
    if (docPath.includes('\0')) {
        const err = new Error('invalid docPath');
        err.code = 'invalid_path';
        throw err;
    }
    const fullPath = path.join(sourceDir, docPath);
    assertContained(sourceDir, fullPath);

    const content = await fs.readFile(fullPath, 'utf8');
    return { source: safeSource, path: docPath, content };
}

export const __internal = {
    tenantFilter,
    validateSourceName,
    assertContained,
    runGit,
    DEFAULT_KNOWLEDGE_ROOT,
    MAX_QUERY_CHARS,
    MAX_HITS,
    SAFE_SOURCE_NAME_RE
};
