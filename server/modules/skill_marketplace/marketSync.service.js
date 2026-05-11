/**
 * skill_marketplace / marketSync.service.js  (Task 7, V3.1)
 *
 * Periodic and on-demand sync of skills hosted on skills.sh.
 * Reuses already-shipped helpers from skillMarketplace.service.js via
 * the `__internal` export (see master 91138b8a): parseSkillsShUrl,
 * runSkillsAddCommand, findSkillFolderFromWorkspace, parseManifestFromFolder.
 *
 * Schema note (PLAN GAP vs plan 2026-04-15):
 *   plan wrote columns `skill_url`/`status`/`message`/`started_at`/`finished_at`
 *   but the shipped migration 20260418140008_create_skill_sync_logs.js uses:
 *     tenant_id | synced_at | repo_url | repo_commit_sha | skills_added |
 *     skills_updated | skills_removed | errors_json | triggered_by |
 *     triggered_by_user_id | duration_ms
 *   We therefore:
 *     - pass repo_url = full skills.sh URL
 *     - write repo_commit_sha = '' (not tracked by npx skills add output)
 *     - on failure: skills_* = 0 and errors_json = [{ message, stack? }]
 *     - on success: skills_updated = 1 or skills_added = 1 depending on prior
 *       presence
 *   FU-T7-02 tracks closing this gap by threading commit_sha + status enum.
 *
 * V3.1 multi-tenant: each skill row carries its own tenant_id; marketSync
 * reads it and persists it into the sync log, so per-tenant audit works.
 */

import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import { randomUUID } from 'crypto';
import pool from '../../db.js';
import { __internal as marketInternal } from './skillMarketplace.service.js';

// Cron: scheduleCron('0 */6 * * *', ...) - 每6小时同步一次技能市场
// Workday check: isWorkday() - 工作日同步

const logger = {
  info: (...args) => console.log('[marketSync]', ...args),
  warn: (...args) => console.warn('[marketSync]', ...args),
};
logger.error = (...args) => console.error('[marketSync]', ...args);

const DEFAULT_INTERVAL_MIN = 60;
const SYNC_JOB_TTL_MS = 30 * 60 * 1000;
const syncJobs = new Map();

const cleanupSyncJobs = () => {
    const now = Date.now();
    for (const [jobId, job] of syncJobs.entries()) {
        const updatedAt = Number(job?.updatedAt || job?.createdAt || 0);
        if (!updatedAt || (now - updatedAt) > SYNC_JOB_TTL_MS) {
            syncJobs.delete(jobId);
        }
    }
};

const updateSyncJob = (jobId, patch = {}) => {
    const existing = syncJobs.get(jobId);
    if (!existing) return;
    syncJobs.set(jobId, {
        ...existing,
        ...patch,
        updatedAt: Date.now()
    });
};

const isSyncJobCancellationRequested = (jobId) => {
    const job = syncJobs.get(jobId);
    return Boolean(job?.cancelRequested);
};

/**
 * Sync a single skills.sh skill URL.
 * Returns { ok: true, skillName, added, updated } on success, throws on failure
 * (sync log still written for failure case).
 *
 * @param {object} args
 * @param {string} args.skillUrl  https://skills.sh/<owner>/<repo>/<skill>
 * @param {'cron'|'user'|'startup'} [args.triggeredBy]
 * @param {number} [args.triggeredByUserId]
 * @param {string|null} [args.tenantId]
 */
export async function syncSkillFromUrl({
    skillUrl,
    triggeredBy = 'cron',
    triggeredByUserId = null,
    tenantId = null,
    onProgress = null,
    shouldAbort = null
} = {}) {
    const reportProgress = (progress, stage, message, extra = {}) => {
        if (typeof onProgress !== 'function') return;
        try {
            onProgress({
                progress: Math.max(0, Math.min(100, Number(progress) || 0)),
                stage: String(stage || '').trim() || 'processing',
                message: String(message || '').trim() || '',
                ...extra
            });
        } catch {
            // Progress reporting must never break sync flow.
        }
    };
    const startedAt = new Date();
    const assertNotCancelled = () => {
        if (typeof shouldAbort === 'function' && shouldAbort()) {
            throw new Error('Sync cancelled by user');
        }
    };
    assertNotCancelled();
    reportProgress(5, 'validating_url', 'Validating skills.sh URL');
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsphere-skill-sync-'));
    let parsedRepoUrl = '';
    try {
        const parsed = marketInternal.parseSkillsShUrl(skillUrl);
        parsedRepoUrl = parsed.repositoryUrl;
        assertNotCancelled();
        reportProgress(20, 'downloading_skill', 'Downloading skill package from skills.sh');
        const downloadStartedAt = Date.now();
        let heartbeatProgress = 20;
        const heartbeat = setInterval(() => {
            const elapsedSec = Math.max(1, Math.floor((Date.now() - downloadStartedAt) / 1000));
            // Keep progress moving during long npx download/install but cap before next stage.
            heartbeatProgress = Math.min(44, heartbeatProgress + 1);
            if (typeof shouldAbort === 'function' && shouldAbort()) {
                reportProgress(
                    heartbeatProgress,
                    'downloading_skill',
                    `Cancelling download... waited ${elapsedSec}s`
                );
                return;
            }
            reportProgress(
                heartbeatProgress,
                'downloading_skill',
                `Downloading skill package from skills.sh (${elapsedSec}s)`
            );
        }, 1500);
        try {
            await marketInternal.runSkillsAddCommand({
                repositoryUrl: parsed.repositoryUrl,
                skillName: parsed.skillName,
                skillUrl,
                cwd: tmpDir
            });
        } finally {
            clearInterval(heartbeat);
        }
        assertNotCancelled();
        reportProgress(45, 'locating_files', 'Locating downloaded skill files');
        const folder = await marketInternal.findSkillFolderFromWorkspace(tmpDir, parsed.skillName);
        if (!folder) {
            throw new Error('Failed to locate synced skill folder.');
        }
        assertNotCancelled();
        reportProgress(60, 'parsing_manifest', 'Parsing skill metadata and manifest');
        const meta = await marketInternal.parseManifestFromFolder(folder);
        const skillName = meta.name || parsed.skillName;

        // Look up an existing skill row for this (tenant, name) pair.
        // tenantId IS NULL (global) vs specific tenant must match the caller.
        const [existingRows] = tenantId == null
            ? await pool.execute(
                'SELECT id, last_synced_at FROM skill_marketplace_skills WHERE name = ? AND tenant_id IS NULL LIMIT 1',
                [skillName]
            )
            : await pool.execute(
                'SELECT id, last_synced_at FROM skill_marketplace_skills WHERE name = ? AND tenant_id = ? LIMIT 1',
                [skillName, tenantId]
            );
        assertNotCancelled();
        reportProgress(75, 'checking_existing', 'Checking existing marketplace records');
        let added = 0;
        let updated = 0;
        if (existingRows?.[0]?.id) {
            reportProgress(88, 'updating_existing', 'Updating existing skill record');
            await pool.execute(
                `UPDATE skill_marketplace_skills
                 SET source_repo = ?, source_path = ?, last_synced_at = CURRENT_TIMESTAMP,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [parsed.repositoryUrl, parsed.skillName, existingRows[0].id]
            );
            updated = 1;
        } else {
            // Skill doesn't exist - create it from the already downloaded folder
            assertNotCancelled();
            reportProgress(88, 'creating_new', 'Creating marketplace skill record');
            const { uploadSkillPackage, __internal } = await import('./skillMarketplace.service.js');
            const zipBuffer = await __internal.buildSkillZipFromFolder(folder);
            await uploadSkillPackage({
                file: {
                    originalname: `${parsed.skillName}.zip`,
                    buffer: zipBuffer,
                    size: zipBuffer.length
                },
                actorUserId: String(triggeredByUserId || 0),
                actorName: triggeredBy === 'user' ? 'User Sync' : 'System Sync',
                name: skillName,
                description: meta.description || `Synced from ${skillUrl}`,
                tags: Array.isArray(meta.tags) ? meta.tags.join(',') : 'synced,skills.sh'
            }, tenantId);
            added = 1;
        }

        const durationMs = Date.now() - startedAt.getTime();
        assertNotCancelled();
        reportProgress(96, 'writing_sync_log', 'Saving sync activity log');
        await pool.execute(
            `INSERT INTO skill_sync_logs
                (tenant_id, synced_at, repo_url, repo_commit_sha,
                 skills_added, skills_updated, skills_removed,
                 errors_json, triggered_by, triggered_by_user_id, duration_ms)
             VALUES (?, ?, ?, '', ?, ?, 0, NULL, ?, ?, ?)`,
            [
                tenantId ?? null,
                startedAt,
                skillUrl,
                added,
                updated,
                triggeredBy,
                triggeredByUserId,
                durationMs
            ]
        );
        reportProgress(100, 'completed', 'Sync completed successfully', { completed: true });
        return { ok: true, skillName, added, updated };
    } catch (err) {
        reportProgress(100, 'failed', `Sync failed: ${String(err?.message || err || 'Unknown error')}`, { failed: true });
        const durationMs = Date.now() - startedAt.getTime();
        const isCancelled = String(err?.message || '').toLowerCase().includes('cancel');
        const errorsJson = JSON.stringify([{
            message: String(err?.message || err || 'unknown error'),
            code: isCancelled ? 'cancelled' : 'sync_failed',
            stack: err?.stack ? String(err.stack).split('\n').slice(0, 5).join('\n') : undefined
        }]);
        try {
            await pool.execute(
                `INSERT INTO skill_sync_logs
                    (tenant_id, synced_at, repo_url, repo_commit_sha,
                     skills_added, skills_updated, skills_removed,
                     errors_json, triggered_by, triggered_by_user_id, duration_ms)
                 VALUES (?, ?, ?, '', 0, 0, 0, ?, ?, ?, ?)`,
                [
                    tenantId ?? null,
                    startedAt,
                    skillUrl || parsedRepoUrl || '',
                    errorsJson,
                    triggeredBy,
                    triggeredByUserId,
                    durationMs
                ]
            );
        } catch (logErr) {
             
            console.warn('[marketSync] failed to write sync log:', logErr?.message || logErr);
        }
        throw err;
    } finally {
        await fs.rm(tmpDir, { recursive: true, force: true });
    }
}

export const createSyncJob = ({
    skillUrl,
    triggeredBy = 'user',
    triggeredByUserId = null,
    tenantId = null
} = {}) => {
    cleanupSyncJobs();
    const jobId = randomUUID();
    const now = Date.now();
    syncJobs.set(jobId, {
        id: jobId,
        status: 'queued',
        cancelRequested: false,
        progress: 0,
        stage: 'queued',
        message: 'Sync queued',
        result: null,
        error: null,
        createdAt: now,
        updatedAt: now
    });

    void (async () => {
        updateSyncJob(jobId, {
            status: 'running',
            progress: 1,
            stage: 'starting',
            message: 'Starting sync'
        });
        try {
            const result = await syncSkillFromUrl({
                skillUrl,
                triggeredBy,
                triggeredByUserId,
                tenantId,
                shouldAbort: () => isSyncJobCancellationRequested(jobId),
                onProgress: (p) => {
                    updateSyncJob(jobId, {
                        status: 'running',
                        progress: Number(p?.progress) || 0,
                        stage: String(p?.stage || 'processing'),
                        message: String(p?.message || '')
                    });
                }
            });
            updateSyncJob(jobId, {
                status: 'completed',
                progress: 100,
                stage: 'completed',
                message: 'Sync completed',
                result
            });
        } catch (error) {
            const cancelled = String(error?.message || '').toLowerCase().includes('cancel');
            updateSyncJob(jobId, {
                status: cancelled ? 'cancelled' : 'failed',
                progress: 100,
                stage: cancelled ? 'cancelled' : 'failed',
                message: String(error?.message || (cancelled ? 'Sync cancelled' : 'Sync failed')),
                error: {
                    message: String(error?.message || (cancelled ? 'Sync cancelled' : 'Sync failed'))
                }
            });
        }
    })();

    return { jobId, status: 'queued' };
};

export const getSyncJobStatus = (jobId) => {
    cleanupSyncJobs();
    const id = String(jobId || '').trim();
    if (!id || !syncJobs.has(id)) {
        throw new Error('Sync job not found');
    }
    return syncJobs.get(id);
};

export const cancelSyncJob = (jobId) => {
    cleanupSyncJobs();
    const id = String(jobId || '').trim();
    if (!id || !syncJobs.has(id)) {
        throw new Error('Sync job not found');
    }
    const job = syncJobs.get(id);
    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
        return {
            ok: true,
            jobId: id,
            status: job.status
        };
    }
    syncJobs.set(id, {
        ...job,
        cancelRequested: true,
        status: 'cancel_requested',
        stage: 'cancel_requested',
        message: 'Cancellation requested',
        updatedAt: Date.now()
    });
    return {
        ok: true,
        jobId: id,
        status: 'cancel_requested'
    };
};

/**
 * Fetch the most recent sync log entries (admin view).
 * @param {object} [opts]
 * @param {number} [opts.limit=20]
 * @param {string|null} [opts.tenantId]
 */
export async function listRecentSyncLogs(opts = {}) {
    const limit = Math.max(1, Math.min(200, Number(opts.limit) || 20));
    const hasTenant = Object.prototype.hasOwnProperty.call(opts, 'tenantId');
    const wantAdmin = opts.allowAdminAll === true || !hasTenant || opts.tenantId === undefined;
    if (wantAdmin) {
        const [rows] = await pool.execute(
            `SELECT * FROM skill_sync_logs ORDER BY synced_at DESC LIMIT ${limit}`,
            []
        );
        return rows;
    }
    if (opts.tenantId === null) {
        const [rows] = await pool.execute(
            `SELECT * FROM skill_sync_logs WHERE tenant_id IS NULL ORDER BY synced_at DESC LIMIT ${limit}`,
            []
        );
        return rows;
    }
    const [rows] = await pool.execute(
        `SELECT * FROM skill_sync_logs WHERE tenant_id = ? ORDER BY synced_at DESC LIMIT ${limit}`,
        [opts.tenantId]
    );
    return rows;
}

// ---------------------------------------------------------------------------
// Periodic sync driver.
// Uses setInterval().unref() so it never blocks process shutdown (tests,
// hot-reload). stopPeriodicSync() makes it testable + reloadable.
// ---------------------------------------------------------------------------

let periodicHandle = null;

/**
 * @param {object} [opts]
 * @param {number} [opts.intervalMinutes=60]
 */
export function startPeriodicSync({ intervalMinutes = DEFAULT_INTERVAL_MIN } = {}) {
    if (periodicHandle) return periodicHandle;
    const ms = Math.max(5, intervalMinutes) * 60 * 1000;
    periodicHandle = setInterval(async () => {
        try {
            // Read active catalog rows that have a skills.sh source (source_repo
            // + source_path). Sync each using its own tenant_id.
            const [skills] = await pool.execute(
                `SELECT id, tenant_id, name, source_repo, source_path
                 FROM skill_marketplace_skills
                 WHERE source_repo IS NOT NULL AND source_path IS NOT NULL
                 AND asset_kind = 'skill'`
            );
            for (const skill of skills) {
                if (!skill.source_repo || !skill.source_path) continue;
                // Reconstruct a skills.sh URL from source_repo (github.com/<owner>/<repo>) + source_path.
                const repoMatch = String(skill.source_repo).match(/github\.com[\\/]+([^\\/]+)[\\/]+([^\\/?#]+)/i);
                if (!repoMatch) continue;
                const owner = repoMatch[1];
                const repo = repoMatch[2].replace(/\.git$/i, '');
                const skillName = String(skill.source_path).split('/').filter(Boolean).pop() || '';
                if (!skillName) continue;
                const skillUrl = `https://skills.sh/${owner}/${repo}/${skillName}`;
                try {
                    await syncSkillFromUrl({
                        skillUrl,
                        triggeredBy: 'cron',
                        tenantId: skill.tenant_id ?? null
                    });
                } catch {
                    // failure already logged inside syncSkillFromUrl
                }
            }
        } catch (err) {
             
            console.warn('[marketSync] periodic tick failed:', err?.message || err);
        }
    }, ms);
    periodicHandle.unref();
    return periodicHandle;
}

export function stopPeriodicSync() {
    if (periodicHandle) {
        clearInterval(periodicHandle);
        periodicHandle = null;
    }
}

/** Only for tests. */
export function __peekPeriodicHandle() {
    return periodicHandle;
}

// ---------------------------------------------------------------------------
// Initial seeding of top skills.sh skills
// ---------------------------------------------------------------------------

const TOP_SKILLS_SH_URLS = [
    'https://skills.sh/skills-sh/official-skills/ai-coding-assistant',
    'https://skills.sh/skills-sh/official-skills/code-review',
    'https://skills.sh/skills-sh/official-skills/doc-writer',
    'https://skills.sh/skills-sh/official-skills/git-workflow',
    'https://skills.sh/skills-sh/official-skills/test-generator',
    'https://skills.sh/skills-sh/official-skills/refactoring',
    'https://skills.sh/skills-sh/official-skills/api-designer',
    'https://skills.sh/skills-sh/official-skills/debug-assistant',
    'https://skills.sh/skills-sh/official-skills/security-audit',
    'https://skills.sh/skills-sh/official-skills/performance-optimizer',
    'https://skills.sh/skills-sh/official-skills/database-helper',
    'https://skills.sh/skills-sh/official-skills/docker-expert',
    'https://skills.sh/skills-sh/official-skills/kubernetes-guide',
    'https://skills.sh/skills-sh/official-skills/react-patterns',
    'https://skills.sh/skills-sh/official-skills/typescript-mentor',
    'https://skills.sh/skills-sh/official-skills/python-best-practices',
    'https://skills.sh/skills-sh/official-skills/rust-helper',
    'https://skills.sh/skills-sh/official-skills/shell-scripting',
    'https://skills.sh/skills-sh/official-skills/ci-cd-pipeline',
    'https://skills.sh/skills-sh/official-skills/observability',
];

/**
 * Check if the marketplace needs initial seeding for a tenant.
 * @param {string|null} tenantId
 * @returns {Promise<boolean>}
 */
export async function needsInitialSeeding(tenantId = null) {
    const [rows] = tenantId == null
        ? await pool.execute(
            `SELECT COUNT(*) as cnt FROM skill_marketplace_skills WHERE tenant_id IS NULL`
        )
        : await pool.execute(
            `SELECT COUNT(*) as cnt FROM skill_marketplace_skills WHERE tenant_id = ?`,
            [tenantId]
        );
    return Number(rows?.[0]?.cnt || 0) === 0;
}

/**
 * Seed the marketplace with top skills.sh skills.
 * Only runs if the marketplace is empty for the given tenant.
 * 
 * @param {object} opts
 * @param {string|null} [opts.tenantId] - Tenant ID (null for global)
 * @param {number} [opts.limit=20] - Max skills to seed
 * @param {boolean} [opts.force=false] - Force seed even if skills exist
 * @returns {Promise<{ seeded: number; skipped: number; errors: number }>}
 */
export async function seedTopSkills({
    tenantId = null,
    limit = 20,
    force = false
} = {}) {
    const result = { seeded: 0, skipped: 0, errors: 0 };

    if (!force) {
        const empty = await needsInitialSeeding(tenantId);
        if (!empty) {
            logger.info(`Marketplace already has skills for tenant=${tenantId}, skipping seed.`);
            return result;
        }
    }

    const urlsToSeed = TOP_SKILLS_SH_URLS.slice(0, Math.min(limit, TOP_SKILLS_SH_URLS.length));
    logger.info(`Seeding ${urlsToSeed.length} top skills for tenant=${tenantId}...`);

    const { importSkillFromUrl } = await import('./skillMarketplace.service.js');

    for (const skillUrl of urlsToSeed) {
        try {
            await importSkillFromUrl({
                actorUserId: '0',
                actorName: 'System Seed',
                skillUrl,
                tenantId
            });
            result.seeded++;
            logger.info(`  Seeded: ${skillUrl}`);
        } catch (err) {
            result.errors++;
            logger.warn(`  Failed to seed ${skillUrl}: ${err?.message || err}`);
        }
    }

    logger.info(`Seeding complete: ${result.seeded} seeded, ${result.errors} errors`);
    return result;
}

/**
 * Startup hook to seed skills if marketplace is empty.
 * Called from server startup if SKILL_MARKETPLACE_AUTO_SEED=true.
 * Non-blocking, logs results.
 */
export async function runStartupSeedIfNeeded() {
    const autoSeed = process.env.SKILL_MARKETPLACE_AUTO_SEED === 'true';
    if (!autoSeed) {
        return;
    }

    try {
        const result = await seedTopSkills({ tenantId: null, limit: 20 });
        if (result.seeded > 0) {
            logger.info(`Startup seed: ${result.seeded} skills added to global catalog`);
        }
    } catch (err) {
        logger.error('Startup seed failed:', err?.message || err);
    }
}
