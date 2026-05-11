/**
 * Orchestrator preparer paths from DSphere CLI Technical Center (runner-workspace)
 * and optional ao_tasks.cli_runtime_id (OS profile via dsphere_cli_runtime).
 */
import path from 'path';
import os from 'os';
import pool from '../../../db.js';
import {
    getRunnerConfig,
    getRunnerConfigWithJobFolderFallback,
    normalizeRunnerHostOs,
} from '../runner/dspherecli.runner.service.js';
import {
    orchestratorPathsFromJobFolder,
    DEFAULT_SKILL_MARKET_REPO,
} from './orchestratorPathsFromJobFolder.js';
import { requireTenantId } from '../../../utils/tenantScope.js';

const runtimeOrSharedTenantSql = (column, tenantId, ctx) => {
    const t = requireTenantId(tenantId, ctx);
    return { sql: `(${column} = ? OR ${column} IS NULL)`, params: [t] };
};

function envFallbackOrchestratorEnvironment() {
    const home = os.homedir();
    return {
        workspaceRootDir:
            process.env.DSPHERE_WORKSPACE_ROOT_DIR
            || process.env.DSPHERE_WORKSPACE_ROOT
            || path.join(home, 'dsphere', 'workspaces'),
        knowledgeRootDir:
            process.env.DSPHERE_KNOWLEDGE_ROOT
            || path.join(home, '.dsphere', 'knowledge'),
        skillCacheRootDir: path.join(home, '.dsphere', 'skill-cache'),
        skillMarketRepo: DEFAULT_SKILL_MARKET_REPO,
    };
}

/**
 * @param {object} p
 * @param {number|string} p.userId
 * @param {string|null|undefined} p.tenantId
 * @param {string|null|undefined} p.cliRuntimeId
 * @returns {Promise<{ workspaceRootDir: string, knowledgeRootDir: string, skillCacheRootDir: string, skillMarketRepo: string }>}
 */
export async function resolveOrchestratorEnvironmentForTask({ userId, tenantId, cliRuntimeId } = {}) {
    const uid = Number(userId);
    if (!uid) {
        return envFallbackOrchestratorEnvironment();
    }

    const tryFromJobFolder = async (hostOsHint) => {
        let cfg = hostOsHint != null
            ? await getRunnerConfig(uid, { hostOs: hostOsHint }, tenantId)
            : null;
        if (!cfg?.jobFolderPath) {
            cfg = await getRunnerConfigWithJobFolderFallback(uid, hostOsHint, tenantId);
        }
        if (cfg?.jobFolderPath) {
            return orchestratorPathsFromJobFolder(cfg.jobFolderPath);
        }
        return null;
    };

    if (cliRuntimeId) {
        const tf = runtimeOrSharedTenantSql('r.tenant_id', tenantId, 'resolveOrchestratorEnvironmentForTask.runtime');
        const [rows] = await pool.execute(
            `SELECT r.id, r.os_type
               FROM dsphere_cli_runtime r
              WHERE r.id = ?
                AND ${tf.sql}
              LIMIT 1`,
            [String(cliRuntimeId), ...tf.params],
        );
        if (rows && rows.length > 0) {
            const hostOs = normalizeRunnerHostOs(rows[0].os_type);
            const fromJob = await tryFromJobFolder(hostOs);
            if (fromJob) return fromJob;
        }
    }

    const anyProfile = await tryFromJobFolder(null);
    if (anyProfile) return anyProfile;
    return envFallbackOrchestratorEnvironment();
}

/**
 * @param {object} task - ao_tasks row (needs user_id, tenant_id, optional cli_runtime_id)
 * @returns {Promise<string>}
 */
export async function resolveWorkspaceRootDirForTask(task) {
    const userId = Number(task.user_id);
    const tenantId = requireTenantId(task.tenant_id, 'resolveWorkspaceRootDirForTask');
    const cliRuntimeId = task.cli_runtime_id != null && task.cli_runtime_id !== ''
        ? String(task.cli_runtime_id)
        : null;
    const env = await resolveOrchestratorEnvironmentForTask({ userId, tenantId, cliRuntimeId });
    return env.workspaceRootDir;
}
