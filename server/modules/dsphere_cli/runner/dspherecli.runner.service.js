import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import pool from '../../../db.js';
import { tenantWhere, withTenantId, requireTenantId } from '../../../utils/tenantScope.js';
import { getTestCaseById, getTestRunById } from '../../qa/qa.service.js';
import { parseJsonSafe, toNullableInt } from '../shared/dspherecli.shared.js';
import { resolveProductLineByIdOrName, loadScriptContentFromStorage, convertRequirementToAiCodingInstruction } from './dspherecli.codingInstruction.service.js';
import { selectClaudeRunnerCredential } from './dspherecli.runner.credential.service.js';

const QA_RUNNER_USER_ROLES = new Set(['developer', 'reviewer', 'operator', 'admin']);

const RUNNER_CLIENT_SYSTEM_TYPES = new Set([
    'WINDOWS_INTEL_X64',
    'WINDOWS_ARM_X64',
    'MACOSX_INTEL',
    'MACOSX_M'
]);
const BROWSER_EXTENSION_BROWSERS = new Set([
    'chrome',
    'firefox',
    'microsoft_edge'
]);

const RUNNER_HEARTBEAT_GRACE_SECONDS = 180;
const RULE_SCAN_JOB_DEFAULT_LEASE_MS = Math.max(60_000, Number.parseInt(String(process.env.RUNNER_RULE_SCAN_JOB_LEASE_MS || '900000'), 10) || 900_000);
const RULE_SCAN_JOB_MAX_ATTEMPTS = Math.max(1, Number.parseInt(String(process.env.RUNNER_RULE_SCAN_JOB_MAX_ATTEMPTS || '3'), 10) || 3);
const RULE_SCAN_QUEUE_BACKEND = String(process.env.RUNNER_RULE_SCAN_QUEUE_BACKEND || 'file').trim().toLowerCase() || 'file';


const ensureDir = async (targetPath) => {
    await fs.mkdir(targetPath, { recursive: true });
};

const resolveRunnerQueueDir = (jobFolderPathValue) => {
    const normalizedBaseDir = String(jobFolderPathValue || '').trim();
    if (!normalizedBaseDir) return '';
    const isQueueFolderBase = path.basename(normalizedBaseDir).toLowerCase() === 'queue';
    return isQueueFolderBase ? normalizedBaseDir : path.join(normalizedBaseDir, 'queue');
};

const resolveRunnerJobsRootDir = (jobFolderPathValue) => {
    const normalizedBaseDir = String(jobFolderPathValue || '').trim();
    if (!normalizedBaseDir) return '';
    const isQueueFolderBase = path.basename(normalizedBaseDir).toLowerCase() === 'queue';
    return isQueueFolderBase ? path.dirname(normalizedBaseDir) : normalizedBaseDir;
};

const resolveRuleScanJobsDirs = (jobFolderPathValue) => {
    const root = resolveRunnerJobsRootDir(jobFolderPathValue);
    if (!root) return null;
    const baseDir = path.join(root, 'rule-scan-jobs');
    return {
        baseDir,
        queueDir: path.join(baseDir, 'queue'),
        claimedDir: path.join(baseDir, 'claimed'),
        completedDir: path.join(baseDir, 'completed'),
        failedDir: path.join(baseDir, 'failed')
    };
};

const resolveRdtaskJobsDirs = (jobFolderPathValue) => {
    const queueDir = resolveRunnerQueueDir(jobFolderPathValue);
    if (!queueDir) return null;
    const root = path.dirname(queueDir);
    return {
        queueDir,
        claimedDir: path.join(root, 'claimed'),
        invalidDir: path.join(root, 'invalid'),
        completedDir: path.join(root, 'completed'),
        failedDir: path.join(root, 'failed')
    };
};

const ensureRuleScanJobsDirs = async (jobFolderPathValue) => {
    const dirs = resolveRuleScanJobsDirs(jobFolderPathValue);
    if (!dirs) return null;
    await ensureDir(dirs.queueDir);
    await ensureDir(dirs.claimedDir);
    await ensureDir(dirs.completedDir);
    await ensureDir(dirs.failedDir);
    return dirs;
};

const readRuleScanJobFileRows = async (dirPath) => {
    let entries = [];
    try {
        entries = await fs.readdir(dirPath, { withFileTypes: true });
    } catch {
        return [];
    }
    const rows = [];
    for (const entry of entries) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
        const fullPath = path.join(dirPath, entry.name);
        let raw = '';
        try {
            raw = await fs.readFile(fullPath, 'utf8');
        } catch {
            continue;
        }
        const task = parseJsonSafe(raw);
        if (!task || typeof task !== 'object') continue;
        rows.push({
            fullPath,
            fileName: entry.name,
            task
        });
    }
    return rows;
};

const collectJsonBucketMetrics = async (dirPath) => {
    let entries = [];
    try {
        entries = await fs.readdir(dirPath, { withFileTypes: true });
    } catch {
        return { count: 0, oldestAgeSeconds: null };
    }
    const jsonEntries = entries.filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'));
    if (jsonEntries.length <= 0) {
        return { count: 0, oldestAgeSeconds: null };
    }
    let oldestMs = Number.MAX_SAFE_INTEGER;
    const nowMs = Date.now();
    for (const entry of jsonEntries) {
        try {
            const stat = await fs.stat(path.join(dirPath, entry.name));
            oldestMs = Math.min(oldestMs, Number(stat?.mtimeMs || nowMs));
        } catch {
            // ignore single-file stat failures
        }
    }
    const oldestAgeSeconds = oldestMs === Number.MAX_SAFE_INTEGER
        ? null
        : Math.max(0, Math.floor((nowMs - oldestMs) / 1000));
    return {
        count: jsonEntries.length,
        oldestAgeSeconds
    };
};

const findRuleScanJobByIdInDir = async (dirPath, jobId) => {
    const targetId = String(jobId || '').trim();
    if (!targetId) return null;
    const rows = await readRuleScanJobFileRows(dirPath);
    return rows.find((row) => String(row?.task?.id || '').trim() === targetId) || null;
};

const normalizeRuleScanMaxAttempts = (value) => {
    const parsed = Number.parseInt(String(value || ''), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return RULE_SCAN_JOB_MAX_ATTEMPTS;
    return Math.max(1, Math.min(20, parsed));
};

const toIsoOrEmpty = (value) => {
    const parsed = new Date(String(value || '')).getTime();
    if (!Number.isFinite(parsed) || parsed <= 0) return '';
    return new Date(parsed).toISOString();
};

const sweepExpiredClaimedRuleScanJobs = async (dirs) => {
    const claimedRows = await readRuleScanJobFileRows(dirs?.claimedDir || '');
    if (claimedRows.length <= 0) return;
    const nowMs = Date.now();
    for (const row of claimedRows) {
        const task = row?.task || {};
        const status = String(task?.status || '').trim().toLowerCase();
        if (status && status !== 'running') continue;
        const leaseExpiresAt = toIsoOrEmpty(task?.leaseExpiresAt);
        if (!leaseExpiresAt) continue;
        const expiresMs = new Date(leaseExpiresAt).getTime();
        if (!Number.isFinite(expiresMs) || expiresMs > nowMs) continue;

        const attemptNo = Math.max(0, Number.parseInt(String(task?.attemptNo || '0'), 10) || 0);
        const maxAttempts = normalizeRuleScanMaxAttempts(task?.maxAttempts);
        const nextUpdatedAt = new Date().toISOString();
        if (attemptNo >= maxAttempts) {
            const failedJob = {
                ...task,
                status: 'failed',
                updatedAt: nextUpdatedAt,
                finishedAt: nextUpdatedAt,
                message: String(task?.message || '').trim() || 'Rule scan lease timed out and reached max attempts',
                leaseId: null,
                leasedAt: null,
                leaseExpiresAt: null
            };
            await fs.writeFile(path.join(dirs.failedDir, row.fileName), `${JSON.stringify(failedJob, null, 2)}\n`, 'utf8');
            await fs.unlink(row.fullPath);
            continue;
        }
        const requeuedJob = {
            ...task,
            status: 'queued',
            updatedAt: nextUpdatedAt,
            runnerAgentId: null,
            runnerMachineName: null,
            leaseId: null,
            leasedAt: null,
            leaseExpiresAt: null
        };
        await fs.writeFile(path.join(dirs.queueDir, row.fileName), `${JSON.stringify(requeuedJob, null, 2)}\n`, 'utf8');
        await fs.unlink(row.fullPath);
    }
};

const sanitizeJobFileSegment = (value, fallback = 'task') => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    || fallback;

const normalizeMacAddress = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return null;
    const hex = raw.toLowerCase().replace(/[^0-9a-f]/g, '');
    if (hex.length === 12) {
        return hex.match(/.{1,2}/g).join(':');
    }
    return raw.toLowerCase().slice(0, 64);
};

const normalizeRunnerAgentRow = (row) => {
    const capabilities = parseJsonSafe(row.capabilities) || {};
    const fallbackMachineName = String(row.machine_name || '').trim();
    const capabilityHostName = String(
        capabilities.hostname
        || capabilities.hostName
        || capabilities.computerName
        || capabilities.deviceName
        || ''
    ).trim();
    const normalizedMachineName = capabilityHostName || fallbackMachineName;
    const macAddress = normalizeMacAddress(
        row.mac_address
        || capabilities.macAddress
        || capabilities.mac_address
        || capabilities.mac
        || ''
    );
    return {
        id: row.id,
        userId: row.user_id != null ? String(row.user_id) : null,
        userName: row.user_name || null,
        machineName: normalizedMachineName,
        deviceName: normalizedMachineName,
        macAddress: macAddress || null,
        osType: row.os_type || null,
        osVersion: row.os_version || null,
        runnerVersion: row.runner_version || null,
        status: row.status || 'online',
        capabilities,
        lastHeartbeatAt: row.last_heartbeat_at || null,
        createdAt: row.created_at || null,
        updatedAt: row.updated_at || null
    };
};

/** @returns {'windows'|'macos'|'linux'} */
export const normalizeRunnerHostOs = (value) => {
    const v = String(value || '').trim().toLowerCase();
    if (v === 'macos' || v === 'darwin') return 'macos';
    if (v === 'linux') return 'linux';
    return 'windows';
};

const normalizeRunnerConfigRow = (row) => ({
    id: row.id,
    userId: row.user_id != null ? String(row.user_id) : null,
    userName: row.user_name || null,
    hostOs: normalizeRunnerHostOs(row.host_os),
    jobFolderPath: row.job_folder_path || '',
    userRole: row.user_role || 'developer',
    settings: parseJsonSafe(row.runner_settings_json) || {},
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null
});

const normalizeRunnerClientSystemType = (value) => {
    const v = String(value || '').trim().toUpperCase();
    if (v === 'WINDOWS_INTEL_X64' || v === 'WINDOWS_X64' || v === 'WIN_X64') return 'WINDOWS_INTEL_X64';
    if (v === 'WINDOWS_ARM_X64' || v === 'WIN_ARM_X64' || v === 'WINDOWS_ARM64') return 'WINDOWS_ARM_X64';
    if (v === 'MACOSX_INTEL' || v === 'MAC_INTEL' || v === 'MACOS_INTEL') return 'MACOSX_INTEL';
    if (v === 'MACOSX_M' || v === 'MAC_ARM' || v === 'MACOS_ARM' || v === 'MACOS_M') return 'MACOSX_M';
    return v || 'WINDOWS_INTEL_X64';
};

const normalizeBrowserExtensionBrowser = (value) => {
    const v = String(value || '').trim().toLowerCase();
    if (v === 'chrome') return 'chrome';
    if (v === 'firefox') return 'firefox';
    if (v === 'edge' || v === 'microsoft edge' || v === 'microsoft_edge') return 'microsoft_edge';
    return v;
};

const toPositiveInt = (value) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return Math.floor(parsed);
};

const toNonNegativeInt = (value) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    return Math.floor(parsed);
};

const toOptionalTrimmedString = (value, maxLength = null) => {
    const normalized = String(value || '').trim();
    if (!normalized) return '';
    if (Number.isFinite(Number(maxLength)) && maxLength > 0) {
        return normalized.slice(0, maxLength);
    }
    return normalized;
};

const sanitizeRunnerSettings = (value) => {
    const input = value && typeof value === 'object' ? value : {};
    const settings = {};
    const setString = (key, maxLength = null) => {
        const normalized = toOptionalTrimmedString(input[key], maxLength);
        if (normalized) settings[key] = normalized;
    };
    const setBool = (key) => {
        if (typeof input[key] === 'boolean') settings[key] = input[key];
    };
    const setPositiveInt = (key) => {
        const parsed = toPositiveInt(input[key]);
        if (parsed != null) settings[key] = parsed;
    };
    const setNonNegativeInt = (key) => {
        const parsed = toNonNegativeInt(input[key]);
        if (parsed != null) settings[key] = parsed;
    };
    const setNonNegativeFloat = (key, min = 0, max = Infinity) => {
        const v = input[key];
        if (v == null) return;
        const parsed = Number(v);
        if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            settings[key] = parsed;
        }
    };
    setString('runnerVersion', 64);
    setPositiveInt('pollIntervalMs');
    setPositiveInt('heartbeatIntervalMs');
    setPositiveInt('requestTimeoutMs');
    setPositiveInt('execTimeoutMs');
    setBool('agentRuntimeEnabled');
    setBool('keepRunWorkspace');
    setBool('verbose');
    setBool('headless');
    setPositiveInt('schedulerMaxConcurrentGlobal');
    setPositiveInt('schedulerMaxConcurrentManual');
    setPositiveInt('schedulerMaxConcurrentRuleScan');
    setPositiveInt('schedulerMaxConcurrentRdtask');
    setPositiveInt('schedulerMaxConcurrentSkillInstall');
    setPositiveInt('schedulerMaxConcurrentQaRun');
    setPositiveInt('schedulerMaxConcurrentWebCliRelay');
    setBool('schedulerDynamicConcurrencyEnabled');
    setBool('schedulerPrioritySchedulingEnabled');
    setBool('schedulerCreditPolicyEnabled');
    setPositiveInt('schedulerTaskTypeLimitBrowser');
    setPositiveInt('schedulerTaskTypeLimitApiFile');
    setPositiveInt('schedulerTaskTypeLimitLightweight');
    setPositiveInt('schedulerWorkerPoolSize');
    setPositiveInt('schedulerWeightWebCliRelay');
    setPositiveInt('schedulerWeightManual');
    setPositiveInt('schedulerWeightRuleScan');
    setPositiveInt('schedulerWeightRdtask');
    setPositiveInt('schedulerWeightSkillInstall');
    setPositiveInt('schedulerWeightQaRun');
    setPositiveInt('relayWorkerTimeoutMs');
    setBool('relayInProcess');

    // Navigator efficiency flags
    setBool('navigatorAdaptiveSettleEnabled');
    setBool('navigatorTieredVerifyEnabled');
    setBool('navigatorParallelCaptureEnabled');
    setBool('navigatorMergedPlanVerifyEnabled');
    setBool('navigatorIncrementalDomEnabled');
    setBool('navigatorPlanCacheEnabled');
    setBool('navigatorPersistentBridgeEnabled');
    setBool('navigatorSmartDomPruningEnabled');
    setBool('navigatorActionLookaheadEnabled');
    setBool('navigatorExtensionQueueEnabled');
    setBool('navigatorRoutePrefetchEnabled');
    setBool('navigatorSpeculativePlanEnabled');
    setBool('navigatorModelRoutingEnabled');
    setBool('navigatorStreamingPlanEnabled');
    setBool('navigatorExtensionReadinessGateEnabled');
    setPositiveInt('navigatorExtensionReadinessGateTimeoutMs');
    setBool('navigatorNetworkVerificationEnabled');
    setNonNegativeInt('navigatorNetworkVerificationWindowMs');
    setPositiveInt('navigatorNetworkVerificationMaxEvents');
    setBool('browserNavigateFastPathEnabled');

    // Other CLI flags
    setBool('inProcessCommandChainEnabled');
    setBool('commandChainCheckpointEnabled');
    setBool('isolatedExtractorEnabled');
    setBool('printAiConversation');
    setPositiveInt('automationTimeoutMs');
    setBool('relayLiveOutput');
    if (input.automationRouting && typeof input.automationRouting === 'object') {
        settings.automationRouting = input.automationRouting;
    }

    // OTel
    setBool('otelEnabled');
    setString('otelExporter', 32);
    setString('otelOtlpEndpoint', 512);

    // Upload limits
    setPositiveInt('uploadChunkSizeBytes');
    setPositiveInt('maxArtifactUploadBytes');

    // Memory vector indexing
    setBool('memoryVectorIndexEnabled');
    setPositiveInt('memoryVectorEmbeddingDimensions');
    setString('memoryEmbeddingBackend', 32);

    // Code planner settings
    setPositiveInt('codePlannerTimeoutMs');
    setNonNegativeFloat('minFieldCoverage', 0, 1);

    // Orchestrator workspace paths
    setString('workspaceRootDir', 1024);
    setString('knowledgeRootDir', 1024);
    setString('skillCacheRootDir', 1024);
    setString('skillMarketRepo', 512);

    // Lark integration
    setString('larkSpaceId', 64);
    setString('larkDefaultFolder', 256);

    // Claude custom environment variables (JSON object)
    if (input.claudeCustomEnv && typeof input.claudeCustomEnv === 'object') {
        settings.claudeCustomEnv = input.claudeCustomEnv;
    }

    return settings;
};

const normalizeRunnerLocalProjectRow = (row) => ({
    id: row.id,
    userId: row.user_id != null ? String(row.user_id) : null,
    productLine: row.product_line || '',
    projectName: row.project_name || '',
    projectPath: row.project_path || '',
    cursorCliPath: row.cursor_cli_path || '',
    runnerAgentId: row.runner_agent_id || null,
    runtimeName: row.runtime_machine_name || '',
    gitRepo: row.git_repo || '',
    systemType: row.system_type || 'windows',
    userName: row.owner_user_name || row.user_name || '',
    createdBy: row.created_by != null ? String(row.created_by) : null,
    updatedBy: row.updated_by != null ? String(row.updated_by) : null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null
});

const normalizeRunnerClientConfigRow = (row) => ({
    id: row.id,
    userId: row.user_id != null ? String(row.user_id) : null,
    systemType: row.system_type || 'WINDOWS_INTEL_X64',
    runnerFileName: row.runner_file_name || '',
    runnerFilePath: row.runner_file_path || '',
    runnerFileUrl: row.runner_file_url || '',
    fileSizeBytes: row.file_size_bytes != null ? Number(row.file_size_bytes) : null,
    updatedBy: row.updated_by != null ? String(row.updated_by) : null,
    updatedByName: row.updated_by_name || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null
});

const normalizeBrowserExtensionConfigRow = (row) => ({
    id: row.id,
    userId: row.user_id != null ? String(row.user_id) : null,
    browser: normalizeBrowserExtensionBrowser(row.browser_type || ''),
    version: row.version || '',
    fileName: row.extension_file_name || '',
    filePath: row.extension_file_path || '',
    fileUrl: row.extension_file_url || '',
    fileSizeBytes: row.file_size_bytes != null ? Number(row.file_size_bytes) : null,
    updatedBy: row.updated_by != null ? String(row.updated_by) : null,
    updatedByName: row.updated_by_name || null,
    updatedByAvatarUrl: row.updated_by_avatar_url || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null
});

export const upsertRunnerHeartbeat = async (payload, userId, tenantId = null) => {
    const scopedTenantId = requireTenantId(tenantId, 'dsphere_cli_runtime.upsertRunnerHeartbeat');
    const machineName = String(payload?.machineName || '').trim();
    if (!machineName) throw new Error('machineName is required');
    const actorId = toNullableInt(payload?.userId || userId);
    if (!actorId) throw new Error('userId is required');
    const [userRows] = await pool.query(
        'SELECT id FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
        [actorId, scopedTenantId]
    );
    if (!userRows.length) throw new Error('user not found');
    const runnerAgentId = String(payload?.runnerAgentId || '').trim() || randomUUID();
    const osType = String(payload?.osType || '').trim() || null;
    const osVersion = String(payload?.osVersion || '').trim() || null;
    const runnerVersion = String(payload?.runnerVersion || '').trim() || null;
    const status = String(payload?.status || 'online').trim().toLowerCase();
    const capabilities = payload?.capabilities && typeof payload.capabilities === 'object'
        ? payload.capabilities
        : {};
    const macAddress = normalizeMacAddress(
        payload?.macAddress
        || payload?.mac_address
        || capabilities.macAddress
        || capabilities.mac_address
        || capabilities.mac
        || ''
    );
    const { whereClause, params: tenantParams } = tenantWhere(scopedTenantId);
    const { whereClause: joinedWhereClause } = tenantWhere(scopedTenantId, 'r');

    const [existingById] = await pool.query(
        `SELECT id FROM dsphere_cli_runtime WHERE id = ? AND ${whereClause} LIMIT 1`,
        [runnerAgentId, ...tenantParams]
    );
    const [existingByMac] = macAddress
        ? await pool.query(
            `SELECT id FROM dsphere_cli_runtime WHERE mac_address = ? AND ${whereClause} LIMIT 1`,
            [macAddress, ...tenantParams]
        )
        : [[]];
    const persistedRunnerId = existingByMac?.[0]?.id || runnerAgentId;
    const hasExistingTarget = persistedRunnerId !== runnerAgentId
        || existingById.length > 0;
    if (hasExistingTarget) {
        await pool.query(
            `
            UPDATE dsphere_cli_runtime
            SET user_id = ?, machine_name = ?, os_type = ?, os_version = ?, runner_version = ?, status = ?, capabilities = ?, mac_address = ?, last_heartbeat_at = NOW(), updated_at = NOW()
            WHERE id = ?
              AND ${whereClause}
            `,
            [actorId, machineName, osType, osVersion, runnerVersion, status || 'online', JSON.stringify(capabilities), macAddress, persistedRunnerId, ...tenantParams]
        );
    } else {
        const insertPayload = withTenantId({
            id: runnerAgentId,
            user_id: actorId,
            machine_name: machineName,
            os_type: osType,
            os_version: osVersion,
            runner_version: runnerVersion,
            status: status || 'online',
            capabilities: JSON.stringify(capabilities),
            mac_address: macAddress
        }, scopedTenantId);
        const cols = Object.keys(insertPayload);
        const placeholders = cols.map(() => '?').join(', ');
        await pool.query(
            `
            INSERT INTO dsphere_cli_runtime (${cols.join(', ')}, last_heartbeat_at, created_at, updated_at)
            VALUES (${placeholders}, NOW(), NOW(), NOW())
            `,
            cols.map((k) => insertPayload[k])
        );
    }
    const [rows] = await pool.query(
        `SELECT r.*, u.name AS user_name
           FROM dsphere_cli_runtime r
      LEFT JOIN users u ON u.id = r.user_id AND u.tenant_id = ?
          WHERE r.id = ? AND ${joinedWhereClause}
          LIMIT 1`,
        [scopedTenantId, persistedRunnerId, ...tenantParams]
    );
    return normalizeRunnerAgentRow(rows[0]);
};

export const getRunnerAgentStatus = async (tenantId = null) => {
    const scopedTenantId = requireTenantId(tenantId, 'dsphere_cli_runtime.getRunnerAgentStatus');
    const { whereClause, params: tenantParams } = tenantWhere(scopedTenantId, 'r');
    const [rows] = await pool.query(
        `
        SELECT r.*, u.name AS user_name
        FROM dsphere_cli_runtime r
        LEFT JOIN users u ON u.id = r.user_id AND u.tenant_id = ?
        WHERE COALESCE(r.status, 'online') <> 'offline'
          AND r.last_heartbeat_at IS NOT NULL
          AND r.user_id IS NOT NULL
          AND ${whereClause}
        ORDER BY r.last_heartbeat_at DESC
        LIMIT 1
        `,
        [scopedTenantId, ...tenantParams]
    );
    if (!rows.length) return { online: false, runner: null };
    const row = rows[0];
    // Use UNIX_TIMESTAMP from MySQL directly to avoid timezone mismatch between
    // Node.js (UTC) and MySQL server (CST). mysql2 returns Date objects for
    // DATETIME columns, but new Date(dateObj) may misinterpret the timezone.
    // By computing age via UNIX_TIMESTAMP(NOW()) - UNIX_TIMESTAMP(last_heartbeat_at)
    // we stay in MySQL's timezone throughout.
    let heartbeatAgeSec = Infinity;
    if (row.last_heartbeat_at) {
        const [ageResult] = await pool.query(
            'SELECT UNIX_TIMESTAMP(NOW()) - UNIX_TIMESTAMP(?) AS age_sec',
            [row.last_heartbeat_at]
        );
        heartbeatAgeSec = ageResult?.[0]?.age_sec ?? Infinity;
    }
    const alive = heartbeatAgeSec <= RUNNER_HEARTBEAT_GRACE_SECONDS;
    return {
        online: alive,
        runner: {
            ...normalizeRunnerAgentRow(row),
            heartbeatAgeSec: Number.isFinite(heartbeatAgeSec) ? Math.round(heartbeatAgeSec) : null
        }
    };
};

export const listRunnerAgents = async (tenantId = null) => {
    const scopedTenantId = requireTenantId(tenantId, 'dsphere_cli_runtime.listRunnerAgents');
    const { whereClause, params: tenantParams } = tenantWhere(scopedTenantId, 'r');
    const [rows] = await pool.query(
        `
        SELECT r.*, u.name AS user_name,
               UNIX_TIMESTAMP(NOW()) - UNIX_TIMESTAMP(r.last_heartbeat_at) AS heartbeat_age_sec
        FROM dsphere_cli_runtime r
        LEFT JOIN users u ON u.id = r.user_id AND u.tenant_id = ?
        WHERE r.user_id IS NOT NULL
          AND ${whereClause}
        ORDER BY r.last_heartbeat_at DESC, r.updated_at DESC
        `,
        [scopedTenantId, ...tenantParams]
    );
    return rows.map((row) => {
        const base = normalizeRunnerAgentRow(row);
        const heartbeatAgeSec = row.heartbeat_age_sec != null ? Number(row.heartbeat_age_sec) : Infinity;
        const isRecentHeartbeat = heartbeatAgeSec <= RUNNER_HEARTBEAT_GRACE_SECONDS;
        const dbStatus = String(row.status || 'online').toLowerCase();
        const isOnline = dbStatus !== 'offline' && row.last_heartbeat_at != null && isRecentHeartbeat;
        return {
            ...base,
            status: isOnline ? 'online' : 'offline',
            heartbeatAgeSec: Number.isFinite(heartbeatAgeSec) ? Math.round(heartbeatAgeSec) : null,
        };
    });
};

export const getRunnerConfig = async (userId, options = {}, tenantId = null) => {
    const actorId = toNullableInt(userId);
    const allowLatestFallback = options?.allowLatestFallback === true;
    const hostOs = normalizeRunnerHostOs(options?.hostOs);
    const scopedTenantId = requireTenantId(tenantId, 'dsphere_cli_user_configs.getRunnerConfig');
    const { whereClause, params: tenantParams } = tenantWhere(scopedTenantId, 'cfg');
    if (!actorId && !allowLatestFallback) throw new Error('userId is required');

    const finalize = async (row) => {
        const base = normalizeRunnerConfigRow(row);
        let credential = null;
        try {
            credential = await selectClaudeRunnerCredential(tenantId);
        } catch (err) {
            console.warn(
                `[runner-config] credential lookup threw unexpectedly: ${err.message}`
            );
        }
        if (credential) {
            base.settings = {
                ...base.settings,
                claudeApiKey: credential.apiKey,
                claudeBaseUrl: credential.baseUrl,
                claudeModel: credential.model
            };
        }
        return base;
    };

    if (!actorId && allowLatestFallback) {
        const [latestRows] = await pool.query(
            `
            SELECT cfg.*, u.name AS user_name
            FROM dsphere_cli_user_configs cfg
            LEFT JOIN users u ON u.id = cfg.user_id AND u.tenant_id = ?
            WHERE ${whereClause}
            ORDER BY cfg.updated_at DESC, cfg.created_at DESC
            LIMIT 1
            `,
            [scopedTenantId, ...tenantParams]
        );
        if (!latestRows.length) return null;
        return finalize(latestRows[0]);
    }
    const [rows] = await pool.query(
        `
        SELECT cfg.*, u.name AS user_name
        FROM dsphere_cli_user_configs cfg
        LEFT JOIN users u ON u.id = cfg.user_id AND u.tenant_id = ?
        WHERE cfg.user_id = ?
          AND cfg.host_os = ?
          AND ${whereClause}
        LIMIT 1
        `,
        [scopedTenantId, actorId, hostOs, ...tenantParams]
    );
    if (!rows.length) return null;
    return finalize(rows[0]);
};

export const listRunnerConfigs = async (userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const scopedTenantId = requireTenantId(tenantId, 'dsphere_cli_user_configs.listRunnerConfigs');
    const { whereClause, params: tenantParams } = tenantWhere(scopedTenantId, 'cfg');
    const [rows] = await pool.query(
        `
        SELECT cfg.*, u.name AS user_name
        FROM dsphere_cli_user_configs cfg
        LEFT JOIN users u ON u.id = cfg.user_id AND u.tenant_id = ?
        WHERE cfg.user_id = ?
          AND ${whereClause}
        ORDER BY CASE cfg.host_os WHEN 'windows' THEN 0 WHEN 'macos' THEN 1 WHEN 'linux' THEN 2 ELSE 3 END,
                 cfg.updated_at DESC
        `,
        [scopedTenantId, actorId, ...tenantParams]
    );
    return rows.map((row) => normalizeRunnerConfigRow(row));
};

/**
 * Resolve runner-workspace config for file-queue jobs: prefer hostOs profile, then fall back across
 * windows / macos / linux so APIs keep working when only one profile exists.
 */
/**
 * Resolve runner-workspace: prefer hostOs profile, then fall back across
 * windows / macos / linux (legacy tasks or missing per-OS row).
 */
export const getRunnerConfigWithJobFolderFallback = async (userId, preferredHostOs = null, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) return null;
    const preferred = normalizeRunnerHostOs(preferredHostOs);
    const order = ['windows', 'macos', 'linux'];
    const sequence = [preferred, ...order.filter((os) => os !== preferred)];
    for (const os of sequence) {
        const cfg = await getRunnerConfig(actorId, { hostOs: os }, tenantId);
        if (cfg?.jobFolderPath) return cfg;
    }
    return null;
};

export const upsertRunnerConfig = async (payload, userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const scopedTenantId = requireTenantId(tenantId, 'dsphere_cli_user_configs.upsertRunnerConfig');

    const hostOs = normalizeRunnerHostOs(payload?.hostOs);
    const jobFolderPath = String(payload?.jobFolderPath || '').trim();
    const userRole = String(payload?.userRole || 'developer').trim().toLowerCase();
    const runnerSettings = sanitizeRunnerSettings(payload?.settings);
    if (!jobFolderPath) throw new Error('jobFolderPath is required');
    if (!QA_RUNNER_USER_ROLES.has(userRole)) {
        throw new Error('userRole is invalid');
    }

    const [userRows] = await pool.query(
        'SELECT id FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
        [actorId, scopedTenantId]
    );
    if (!userRows.length) throw new Error('user not found');

    const row = withTenantId({
        id: randomUUID(),
        user_id: actorId,
        host_os: hostOs,
        job_folder_path: jobFolderPath,
        user_role: userRole,
        runner_settings_json: JSON.stringify(runnerSettings)
    }, scopedTenantId);

    await pool.query(
        `INSERT INTO dsphere_cli_user_configs
            (id, user_id, host_os, job_folder_path, user_role, runner_settings_json, tenant_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
         ON DUPLICATE KEY UPDATE
            job_folder_path = VALUES(job_folder_path),
            user_role = VALUES(user_role),
            runner_settings_json = VALUES(runner_settings_json),
            updated_at = NOW()`,
        [row.id, row.user_id, row.host_os, row.job_folder_path, row.user_role, row.runner_settings_json, row.tenant_id]
    );

    const config = await getRunnerConfig(actorId, { hostOs }, tenantId);
    return config;
};

export const getRunnerLocalProjects = async (userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const scopedTenantId = requireTenantId(tenantId, 'local_source_projects.getRunnerLocalProjects');
    const { whereClause: lpTw, params: lpTenantParams } = tenantWhere(scopedTenantId, 'lp');
    const { whereClause: raTw, params: raTenantParams } = tenantWhere(scopedTenantId, 'ra');
    const [rows] = await pool.query(
        `
        SELECT lp.*, u.name AS owner_user_name, ra.machine_name AS runtime_machine_name
        FROM local_source_projects lp
        LEFT JOIN users u ON u.id = lp.user_id AND u.tenant_id = ?
        LEFT JOIN dsphere_cli_runtime ra ON ra.id = lp.runner_agent_id AND ${raTw}
        WHERE lp.user_id = ?
          AND ${lpTw}
        ORDER BY lp.updated_at DESC, lp.created_at DESC
        `,
        [scopedTenantId, ...raTenantParams, actorId, ...lpTenantParams]
    );
    return rows.map(normalizeRunnerLocalProjectRow);
};

export const upsertRunnerLocalProject = async (payload, userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const scopedTenantId = requireTenantId(tenantId, 'local_source_projects.upsertRunnerLocalProject');
    const [userRows] = await pool.query(
        'SELECT id FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
        [actorId, scopedTenantId]
    );
    if (!userRows.length) throw new Error('user not found');

    const id = String(payload?.id || randomUUID()).trim();
    const productLine = String(payload?.productLine || '').trim();
    const projectName = String(payload?.projectName || '').trim();
    const projectPath = String(payload?.projectPath || '').trim();
    const cursorCliPath = String(payload?.cursorCliPath || '').trim();
    const runnerAgentId = String(payload?.runnerAgentId || '').trim() || null;
    const gitRepo = String(payload?.gitRepo || '').trim().slice(0, 2048);
    const systemType = String(payload?.systemType || 'windows').trim().toLowerCase();
    const userName = String(payload?.userName || '').trim();

    if (!projectName) throw new Error('projectName is required');
    if (!projectPath) throw new Error('projectPath is required');
    if (!userName) throw new Error('userName is required');
    if (!['windows', 'macos', 'linux'].includes(systemType)) throw new Error('systemType must be windows, macos, or linux');
    const { whereClause: rtTw, params: rtTenantParams } = tenantWhere(scopedTenantId);
    if (runnerAgentId) {
        const [runnerRows] = await pool.query(
            `SELECT id FROM dsphere_cli_runtime WHERE id = ? AND ${rtTw} LIMIT 1`,
            [runnerAgentId, ...rtTenantParams]
        );
        if (!runnerRows.length) throw new Error('runnerAgentId is invalid');
    }

    const { whereClause: lpTw, params: lpTenantParams } = tenantWhere(scopedTenantId, 'lp');
    const [existingRows] = await pool.query(
        `SELECT lp.id FROM local_source_projects lp WHERE lp.id = ? AND lp.user_id = ? AND ${lpTw} LIMIT 1`,
        [id, actorId, ...lpTenantParams]
    );
    if (existingRows.length > 0) {
        await pool.query(
            `
            UPDATE local_source_projects lp
            SET product_line = ?, project_name = ?, project_path = ?, cursor_cli_path = ?, runner_agent_id = ?, git_repo = ?, system_type = ?, user_name = ?, updated_by = ?, updated_at = NOW()
            WHERE lp.id = ? AND lp.user_id = ?
              AND ${lpTw}
            `,
            [productLine || null, projectName, projectPath, cursorCliPath || null, runnerAgentId || null, gitRepo || null, systemType, userName, actorId, id, actorId, ...lpTenantParams]
        );
    } else {
        const [idRows] = await pool.query(
            `SELECT lp.id FROM local_source_projects lp WHERE lp.id = ? AND ${lpTw} LIMIT 1`,
            [id, ...lpTenantParams]
        );
        if (idRows.length > 0) throw new Error('Local project not found');
        const insertRow = withTenantId({
            id,
            user_id: actorId,
            product_line: productLine || null,
            project_name: projectName,
            project_path: projectPath,
            cursor_cli_path: cursorCliPath || null,
            runner_agent_id: runnerAgentId || null,
            git_repo: gitRepo || null,
            system_type: systemType,
            user_name: userName,
            created_by: actorId,
            updated_by: actorId
        }, scopedTenantId);
        const icols = Object.keys(insertRow);
        const iph = icols.map(() => '?').join(', ');
        await pool.query(
            `
            INSERT INTO local_source_projects (${icols.join(', ')}, created_at, updated_at)
            VALUES (${iph}, NOW(), NOW())
            `,
            icols.map((c) => insertRow[c])
        );
    }

    const { whereClause: raTw, params: raTenantParams } = tenantWhere(scopedTenantId, 'ra');
    const [rows] = await pool.query(
        `
        SELECT lp.*, u.name AS owner_user_name, ra.machine_name AS runtime_machine_name
        FROM local_source_projects lp
        LEFT JOIN users u ON u.id = lp.user_id AND u.tenant_id = ?
        LEFT JOIN dsphere_cli_runtime ra ON ra.id = lp.runner_agent_id AND ${raTw}
        WHERE lp.id = ? AND lp.user_id = ?
          AND ${lpTw}
        LIMIT 1
        `,
        [scopedTenantId, ...raTenantParams, id, actorId, ...lpTenantParams]
    );
    if (!rows.length) throw new Error('Local project not found');
    return normalizeRunnerLocalProjectRow(rows[0]);
};

export const getRunnerClientConfigs = async (userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const scopedTenantId = requireTenantId(tenantId, 'dsphere_cli_client_configs.getRunnerClientConfigs');
    const { whereClause, params: tenantParams } = tenantWhere(scopedTenantId, 'cfg');
    const [rows] = await pool.query(
        `
        SELECT cfg.*, u.name AS updated_by_name
        FROM dsphere_cli_client_configs cfg
        LEFT JOIN users u ON u.id = cfg.updated_by AND u.tenant_id = ?
        WHERE cfg.user_id = ?
          AND ${whereClause}
        ORDER BY cfg.updated_at DESC, cfg.created_at DESC
        `,
        [scopedTenantId, actorId, ...tenantParams]
    );
    return rows.map(normalizeRunnerClientConfigRow);
};

export const upsertRunnerClientConfig = async (payload, userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const scopedTenantId = requireTenantId(tenantId, 'dsphere_cli_client_configs.upsertRunnerClientConfig');
    const [userRows] = await pool.query(
        'SELECT id FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
        [actorId, scopedTenantId]
    );
    if (!userRows.length) throw new Error('user not found');

    const id = String(payload?.id || randomUUID()).trim();
    const systemType = normalizeRunnerClientSystemType(payload?.systemType);
    const runnerFileName = String(payload?.runnerFileName || '').trim();
    const runnerFilePath = String(payload?.runnerFilePath || '').trim();
    const runnerFileUrl = String(payload?.runnerFileUrl || '').trim();
    const fileSizeBytes = toNullableInt(payload?.fileSizeBytes);

    if (!RUNNER_CLIENT_SYSTEM_TYPES.has(systemType)) {
        throw new Error('systemType is invalid');
    }
    if (!runnerFileName) throw new Error('runnerFileName is required');
    if (!runnerFilePath) throw new Error('runnerFilePath is required');

    const { whereClause, params: tenantParams } = tenantWhere(scopedTenantId, 'cfg');
    const [existingRows] = await pool.query(
        `SELECT cfg.id FROM dsphere_cli_client_configs cfg WHERE cfg.id = ? AND cfg.user_id = ? AND ${whereClause} LIMIT 1`,
        [id, actorId, ...tenantParams]
    );

    if (existingRows.length > 0) {
        await pool.query(
            `
            UPDATE dsphere_cli_client_configs cfg
            SET system_type = ?, runner_file_name = ?, runner_file_path = ?, runner_file_url = ?, file_size_bytes = ?, updated_by = ?, updated_at = NOW()
            WHERE cfg.id = ? AND cfg.user_id = ?
              AND ${whereClause}
            `,
            [systemType, runnerFileName, runnerFilePath, runnerFileUrl || null, fileSizeBytes, actorId, id, actorId, ...tenantParams]
        );
    } else {
        const [idRows] = await pool.query(
            `SELECT cfg.id FROM dsphere_cli_client_configs cfg WHERE cfg.id = ? AND ${whereClause} LIMIT 1`,
            [id, ...tenantParams]
        );
        if (idRows.length > 0) throw new Error('Runner client config not found');
        const insertRow = withTenantId({
            id,
            user_id: actorId,
            system_type: systemType,
            runner_file_name: runnerFileName,
            runner_file_path: runnerFilePath,
            runner_file_url: runnerFileUrl || null,
            file_size_bytes: fileSizeBytes,
            updated_by: actorId
        }, tenantId);
        const icols = Object.keys(insertRow);
        const iph = icols.map(() => '?').join(', ');
        await pool.query(
            `
            INSERT INTO dsphere_cli_client_configs (${icols.join(', ')}, created_at, updated_at)
            VALUES (${iph}, NOW(), NOW())
            `,
            icols.map((c) => insertRow[c])
        );
    }

    const [rows] = await pool.query(
        `
        SELECT cfg.*, u.name AS updated_by_name
        FROM dsphere_cli_client_configs cfg
        LEFT JOIN users u ON u.id = cfg.updated_by AND u.tenant_id = ?
        WHERE cfg.id = ? AND cfg.user_id = ?
          AND ${whereClause}
        LIMIT 1
        `,
        [scopedTenantId, id, actorId, ...tenantParams]
    );
    if (!rows.length) throw new Error('Runner client config not found');
    return normalizeRunnerClientConfigRow(rows[0]);
};

export const getBrowserExtensionConfigs = async (userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const scopedTenantId = requireTenantId(tenantId, 'dsphere_browser_extension_configs.getBrowserExtensionConfigs');
    const { whereClause, params: tenantParams } = tenantWhere(scopedTenantId, 'cfg');
    const [rows] = await pool.query(
        `
        SELECT cfg.*, u.name AS updated_by_name, u.avatar_url AS updated_by_avatar_url
        FROM dsphere_browser_extension_configs cfg
        LEFT JOIN users u ON u.id = cfg.updated_by AND u.tenant_id = ?
        WHERE cfg.user_id = ?
          AND ${whereClause}
        ORDER BY cfg.updated_at DESC, cfg.created_at DESC
        `,
        [scopedTenantId, actorId, ...tenantParams]
    );
    return rows.map(normalizeBrowserExtensionConfigRow);
};

export const upsertBrowserExtensionConfig = async (payload, userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const scopedTenantId = requireTenantId(tenantId, 'dsphere_browser_extension_configs.upsertBrowserExtensionConfig');
    const [userRows] = await pool.query(
        'SELECT id FROM users WHERE id = ? AND tenant_id = ? LIMIT 1',
        [actorId, scopedTenantId]
    );
    if (!userRows.length) throw new Error('user not found');

    const id = String(payload?.id || randomUUID()).trim();
    const browser = normalizeBrowserExtensionBrowser(payload?.browser);
    const version = String(payload?.version || '').trim();
    const fileName = String(payload?.fileName || '').trim();
    const filePath = String(payload?.filePath || '').trim();
    const fileUrl = String(payload?.fileUrl || '').trim();
    const fileSizeBytes = toNullableInt(payload?.fileSizeBytes);

    if (!BROWSER_EXTENSION_BROWSERS.has(browser)) {
        throw new Error('browser is invalid');
    }
    if (!version) throw new Error('version is required');
    if (!fileName) throw new Error('fileName is required');
    if (!filePath) throw new Error('filePath is required');

    const { whereClause, params: tenantParams } = tenantWhere(scopedTenantId, 'cfg');
    const [existingRows] = await pool.query(
        `SELECT cfg.id FROM dsphere_browser_extension_configs cfg WHERE cfg.id = ? AND cfg.user_id = ? AND ${whereClause} LIMIT 1`,
        [id, actorId, ...tenantParams]
    );

    if (existingRows.length > 0) {
        await pool.query(
            `
            UPDATE dsphere_browser_extension_configs cfg
            SET browser_type = ?, version = ?, extension_file_name = ?, extension_file_path = ?, extension_file_url = ?, file_size_bytes = ?, updated_by = ?, updated_at = NOW()
            WHERE cfg.id = ? AND cfg.user_id = ?
              AND ${whereClause}
            `,
            [browser, version, fileName, filePath, fileUrl || null, fileSizeBytes, actorId, id, actorId, ...tenantParams]
        );
    } else {
        const [idRows] = await pool.query(
            `SELECT cfg.id FROM dsphere_browser_extension_configs cfg WHERE cfg.id = ? AND ${whereClause} LIMIT 1`,
            [id, ...tenantParams]
        );
        if (idRows.length > 0) throw new Error('Browser extension config not found');
        const insertRow = withTenantId({
            id,
            user_id: actorId,
            browser_type: browser,
            version,
            extension_file_name: fileName,
            extension_file_path: filePath,
            extension_file_url: fileUrl || null,
            file_size_bytes: fileSizeBytes,
            updated_by: actorId
        }, tenantId);
        const icols = Object.keys(insertRow);
        const iph = icols.map(() => '?').join(', ');
        await pool.query(
            `
            INSERT INTO dsphere_browser_extension_configs (${icols.join(', ')}, created_at, updated_at)
            VALUES (${iph}, NOW(), NOW())
            `,
            icols.map((c) => insertRow[c])
        );
    }

    const [rows] = await pool.query(
        `
        SELECT cfg.*, u.name AS updated_by_name, u.avatar_url AS updated_by_avatar_url
        FROM dsphere_browser_extension_configs cfg
        LEFT JOIN users u ON u.id = cfg.updated_by AND u.tenant_id = ?
        WHERE cfg.id = ? AND cfg.user_id = ?
          AND ${whereClause}
        LIMIT 1
        `,
        [scopedTenantId, id, actorId, ...tenantParams]
    );
    if (!rows.length) throw new Error('Browser extension config not found');
    return normalizeBrowserExtensionConfigRow(rows[0]);
};

export const createRunnerRdtaskJob = async (payload, userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');

    const config = await getRunnerConfigWithJobFolderFallback(actorId, payload?.hostOs, tenantId);
    if (!config?.jobFolderPath) {
        throw new Error('runner config not found');
    }

    const { whereClause: rtTw, params: rtTenantParams } = tenantWhere(tenantId);
    const [activeRunnerRows] = await pool.query(
        `
        SELECT id
        FROM dsphere_cli_runtime
        WHERE COALESCE(status, 'online') <> 'offline'
          AND last_heartbeat_at IS NOT NULL
          AND last_heartbeat_at >= DATE_SUB(NOW(), INTERVAL ? SECOND)
          AND ${rtTw}
        ORDER BY last_heartbeat_at DESC
        LIMIT 1
        `,
        [RUNNER_HEARTBEAT_GRACE_SECONDS, ...rtTenantParams]
    );
    const hasActiveRunner = Array.isArray(activeRunnerRows) && activeRunnerRows.length > 0;

    const nowIso = new Date().toISOString();
    const taskId = String(payload?.id || '').trim() || `rdt_${Date.now()}`;
    const title = String(payload?.title || taskId).trim() || taskId;
    const queueDir = resolveRunnerQueueDir(config.jobFolderPath);
    if (!queueDir) {
        throw new Error('runner config not found');
    }
    await ensureDir(queueDir);

    const toStringArray = (value) => (
        Array.isArray(value)
            ? value.map((item) => String(item || '').trim()).filter(Boolean)
            : []
    );
    const productLine = payload?.productLine && typeof payload.productLine === 'object'
        ? payload.productLine
        : {};
    const description = String(payload?.description || '').trim();
    const expectation = String(payload?.expectation || '').trim();
    const taskCategory = String(payload?.taskCategory || '').trim();
    const rdtaskStatus = String(payload?.rdtaskStatus || '').trim();
    const productLineName = String(productLine?.name || '').trim();
    const requirementText = [
        description,
        expectation,
        taskCategory ? `TaskCategory: ${taskCategory}` : '',
        rdtaskStatus ? `Status: ${rdtaskStatus}` : ''
    ].filter(Boolean).join('\n\n');
    const overrideInstruction = String(payload?.aiCodingInstruction || '').trim();
    const vibeAgentType = String(payload?.vibeAgentType || payload?.agentType || '').trim().toLowerCase();
    const vibeAgentName = String(payload?.vibeAgentName || '').trim();
    const shouldGenerateInstruction = !overrideInstruction && Boolean(requirementText);
        const generatedInstruction = shouldGenerateInstruction
        ? await convertRequirementToAiCodingInstruction({
            productLineId: String(productLine?.id || '').trim() || null,
            productLineName,
            requirementText,
            tenantId
        })
        : null;
    const job = {
        id: taskId,
        title,
        description: description || undefined,
        expectation: expectation || undefined,
        taskCategory: taskCategory || undefined,
        rdtaskStatus: rdtaskStatus || undefined,
        status: 'queued',
        priority: String(payload?.priority || 'Medium').trim() || 'Medium',
        createdAt: String(payload?.createdAt || nowIso),
        productLine: {
            id: String(productLine?.id || '').trim() || undefined,
            name: String(productLine?.name || '').trim() || undefined
        },
        requirements: toStringArray(payload?.requirements),
        acceptanceCriteria: toStringArray(payload?.acceptanceCriteria),
        constraints: toStringArray(payload?.constraints),
        aiCodingInstruction: overrideInstruction || String(generatedInstruction?.aiCodingInstruction || '').trim() || undefined,
        aiCodingInstructionGeneratedAt: (overrideInstruction || generatedInstruction) ? nowIso : undefined,
        vibeAgentType: vibeAgentType || undefined,
        vibeAgentName: vibeAgentName || undefined,
        dispatchedAt: nowIso,
        dispatchedBy: {
            userId: String(actorId),
            userRole: String(config.userRole || 'developer').trim() || 'developer'
        },
        runnerOnlineAtDispatch: hasActiveRunner
    };

    const fileName = `${Date.now()}_${sanitizeJobFileSegment(taskId)}_${sanitizeJobFileSegment(title, 'rdtask')}.json`;
    const targetPath = path.join(queueDir, fileName);
    await fs.writeFile(targetPath, `${JSON.stringify(job, null, 2)}\n`, 'utf8');
    return {
        fileName,
        filePath: targetPath,
        bucket: 'queue',
        task: job
    };
};

const createRunnerRuleScanJobFileBackend = async (payload, userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');

    const config = await getRunnerConfigWithJobFolderFallback(actorId, payload?.hostOs, tenantId);
    if (!config?.jobFolderPath) {
        throw new Error('runner config not found');
    }
    const dirs = await ensureRuleScanJobsDirs(config.jobFolderPath);
    if (!dirs?.queueDir) throw new Error('runner config not found');

    const { whereClause: rtTwScan, params: rtScanTenantParams } = tenantWhere(tenantId);
    const [activeRunnerRows] = await pool.query(
        `
        SELECT id
        FROM dsphere_cli_runtime
        WHERE COALESCE(status, 'online') <> 'offline'
          AND last_heartbeat_at IS NOT NULL
          AND last_heartbeat_at >= DATE_SUB(NOW(), INTERVAL ? SECOND)
          AND ${rtTwScan}
        ORDER BY last_heartbeat_at DESC
        LIMIT 1
        `,
        [RUNNER_HEARTBEAT_GRACE_SECONDS, ...rtScanTenantParams]
    );
    const hasActiveRunner = Array.isArray(activeRunnerRows) && activeRunnerRows.length > 0;

    const line = await resolveProductLineByIdOrName({
        productLineId: payload?.productLineId,
        productLineName: payload?.productLineName
    });

    const nowIso = new Date().toISOString();
    const jobId = String(payload?.id || '').trim() || `rule_${Date.now()}`;
    const mode = String(payload?.mode || 'queue').trim() || 'queue';
    const sourceProjectName = String(payload?.sourceProjectName || payload?.projectName || '').trim();
    const sourceProjectPath = String(payload?.sourceProjectPath || payload?.projectPath || '').trim();
    const message = String(payload?.message || '').trim();
    const maxAttempts = normalizeRuleScanMaxAttempts(payload?.maxAttempts);

    const job = {
        id: jobId,
        type: 'RULE_SCANNER',
        mode,
        status: 'queued',
        createdAt: nowIso,
        updatedAt: nowIso,
        productLineId: String(line.id),
        productLineName: String(line.name || ''),
        sourceProjectName: sourceProjectName || undefined,
        sourceProjectPath: sourceProjectPath || undefined,
        message: message || undefined,
        attemptNo: 0,
        maxAttempts,
        leaseId: null,
        leasedAt: null,
        leaseExpiresAt: null,
        dispatchedAt: nowIso,
        dispatchedBy: {
            userId: String(actorId),
            userRole: String(config.userRole || 'developer').trim() || 'developer'
        },
        runnerOnlineAtDispatch: hasActiveRunner
    };

    const fileName = `${Date.now()}_${sanitizeJobFileSegment(jobId)}_rule-scan.json`;
    const targetPath = path.join(dirs.queueDir, fileName);
    await fs.writeFile(targetPath, `${JSON.stringify(job, null, 2)}\n`, 'utf8');
    return {
        fileName,
        filePath: targetPath,
        bucket: 'queue',
        task: job
    };
};

const getRunnerChannelsHealthFileBackend = async (userId, tenantId = null) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const config = await getRunnerConfigWithJobFolderFallback(actorId, null, tenantId);
    if (!config?.jobFolderPath) {
        throw new Error('runner config not found');
    }
    const rdtaskDirs = resolveRdtaskJobsDirs(config.jobFolderPath);
    const ruleScanDirs = resolveRuleScanJobsDirs(config.jobFolderPath);
    const [
        rdtaskQueue,
        rdtaskClaimed,
        rdtaskInvalid,
        rdtaskCompleted,
        rdtaskFailed,
        ruleQueue,
        ruleClaimed,
        ruleCompleted,
        ruleFailed
    ] = await Promise.all([
        collectJsonBucketMetrics(rdtaskDirs?.queueDir || ''),
        collectJsonBucketMetrics(rdtaskDirs?.claimedDir || ''),
        collectJsonBucketMetrics(rdtaskDirs?.invalidDir || ''),
        collectJsonBucketMetrics(rdtaskDirs?.completedDir || ''),
        collectJsonBucketMetrics(rdtaskDirs?.failedDir || ''),
        collectJsonBucketMetrics(ruleScanDirs?.queueDir || ''),
        collectJsonBucketMetrics(ruleScanDirs?.claimedDir || ''),
        collectJsonBucketMetrics(ruleScanDirs?.completedDir || ''),
        collectJsonBucketMetrics(ruleScanDirs?.failedDir || '')
    ]);
    const [manualRows] = await pool.query(
        `
        SELECT
            SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) AS queued_count,
            SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) AS running_count,
            SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count,
            SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed_count
        FROM product_manual_jobs
        `
    );
    const manual = manualRows?.[0] || {};
    return {
        generatedAt: new Date().toISOString(),
        runnerConfig: {
            userId: String(actorId),
            jobFolderPath: String(config.jobFolderPath || '')
        },
        channels: {
            rdtask: {
                queue: rdtaskQueue,
                claimed: rdtaskClaimed,
                invalid: rdtaskInvalid,
                completed: rdtaskCompleted,
                failed: rdtaskFailed
            },
            ruleScan: {
                queue: ruleQueue,
                claimed: ruleClaimed,
                completed: ruleCompleted,
                failed: ruleFailed
            },
            manual: {
                queued: Number(manual.queued_count || 0),
                running: Number(manual.running_count || 0),
                completed: Number(manual.completed_count || 0),
                failed: Number(manual.failed_count || 0)
            }
        }
    };
};

const leaseNextRunnerRuleScanJobFileBackend = async ({ runnerAgentId, machineName, userId, hostOs, tenantId } = {}) => {
    const actorId = toNullableInt(userId);
    if (!actorId) throw new Error('userId is required');
    const config = await getRunnerConfigWithJobFolderFallback(actorId, hostOs, tenantId ?? null);
    if (!config?.jobFolderPath) throw new Error('runner config not found');
    const dirs = await ensureRuleScanJobsDirs(config.jobFolderPath);
    if (!dirs?.queueDir) throw new Error('runner config not found');
    await sweepExpiredClaimedRuleScanJobs(dirs);

    const rows = await readRuleScanJobFileRows(dirs.queueDir);
    if (rows.length <= 0) return null;
    rows.sort((a, b) => {
        const ta = new Date(String(a?.task?.createdAt || '')).getTime() || Number.MAX_SAFE_INTEGER;
        const tb = new Date(String(b?.task?.createdAt || '')).getTime() || Number.MAX_SAFE_INTEGER;
        return ta - tb;
    });
    for (const next of rows) {
        const currentAttemptNo = Math.max(0, Number.parseInt(String(next?.task?.attemptNo || '0'), 10) || 0);
        const maxAttempts = normalizeRuleScanMaxAttempts(next?.task?.maxAttempts);
        if (currentAttemptNo >= maxAttempts) {
            const failedAt = new Date().toISOString();
            const failedJob = {
                ...next.task,
                status: 'failed',
                updatedAt: failedAt,
                finishedAt: failedAt,
                message: String(next?.task?.message || '').trim() || 'Rule scan exceeded max attempts',
                leaseId: null,
                leasedAt: null,
                leaseExpiresAt: null
            };
            await fs.writeFile(path.join(dirs.failedDir, next.fileName), `${JSON.stringify(failedJob, null, 2)}\n`, 'utf8');
            await fs.unlink(next.fullPath);
            continue;
        }
        const nowIso = new Date().toISOString();
        const leaseId = randomUUID();
        const leaseExpiresAt = new Date(Date.now() + RULE_SCAN_JOB_DEFAULT_LEASE_MS).toISOString();
        const claimedJob = {
            ...next.task,
            status: 'running',
            attemptNo: currentAttemptNo + 1,
            maxAttempts,
            leaseId,
            leasedAt: nowIso,
            leaseExpiresAt,
            runnerAgentId: String(runnerAgentId || '').trim() || null,
            runnerMachineName: String(machineName || '').trim() || null,
            startedAt: String(next.task?.startedAt || '') || nowIso,
            updatedAt: nowIso
        };
        const claimedPath = path.join(dirs.claimedDir, next.fileName);
        await fs.writeFile(claimedPath, `${JSON.stringify(claimedJob, null, 2)}\n`, 'utf8');
        await fs.unlink(next.fullPath);
        return claimedJob;
    }
    return null;
};

const completeRunnerRuleScanJobFileBackend = async (payload = {}) => {
    const jobId = String(payload?.jobId || '').trim();
    if (!jobId) throw new Error('jobId is required');
    const actorId = toNullableInt(payload?.userId);
    if (!actorId) throw new Error('userId is required');
    const config = await getRunnerConfigWithJobFolderFallback(actorId, payload?.hostOs, payload?.tenantId ?? null);
    if (!config?.jobFolderPath) throw new Error('runner config not found');
    const dirs = await ensureRuleScanJobsDirs(config.jobFolderPath);
    if (!dirs?.claimedDir) throw new Error('runner config not found');
    const completedExisting = await findRuleScanJobByIdInDir(dirs.completedDir, jobId);
    if (completedExisting?.task) {
        return { ...completedExisting.task, deduped: true };
    }

    const matched = await findRuleScanJobByIdInDir(dirs.claimedDir, jobId);
    if (!matched) throw new Error('rule scan job not found');
    const expectedLeaseId = String(matched?.task?.leaseId || '').trim();
    const leaseId = String(payload?.leaseId || '').trim();
    if (expectedLeaseId && leaseId !== expectedLeaseId) {
        throw new Error('leaseId mismatch');
    }
    const generatedRules = Array.isArray(payload?.generatedRules) ? payload.generatedRules : [];
    const line = await resolveProductLineByIdOrName({
        productLineId: payload?.productLineId || matched.task?.productLineId,
        productLineName: payload?.productLineName || matched.task?.productLineName
    });
    const existingProperty = parseJsonSafe(line?.ai_coding_property) || {};
    const summary = payload?.summary && typeof payload.summary === 'object' ? payload.summary : {};
    const resultFiles = Array.isArray(payload?.resultFiles) ? payload.resultFiles : [];
    const nextProperty = {
        ...existingProperty,
        source: 'rule-scanner-job',
        generatedAt: new Date().toISOString(),
        generatedRules: generatedRules.map((item) => ({
            id: String(item?.id || randomUUID()),
            title: String(item?.title || '').trim(),
            instruction: String(item?.instruction || '').trim(),
            scope: String(item?.scope || 'general').trim() || 'general',
            severity: String(item?.severity || 'medium').trim() || 'medium',
            confidence: Number(item?.confidence || 0),
            tags: Array.isArray(item?.tags) ? item.tags : [],
            evidence: Array.isArray(item?.evidence) ? item.evidence : [],
            source: String(item?.source || 'rule-scanner').trim() || 'rule-scanner'
        })).filter((item) => item.title && item.instruction),
        scanSummary: summary,
        scanResultFiles: resultFiles
    };
    await pool.query(
        'UPDATE product_lines SET ai_coding_property = ?, updated_at = NOW() WHERE id = ?',
        [JSON.stringify(nextProperty), line.id]
    );

    const completedJob = {
        ...matched.task,
        status: 'completed',
        finishedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        summary,
        resultFiles,
        generatedRuleCount: nextProperty.generatedRules.length,
        leaseId: null,
        leaseExpiresAt: null
    };
    const completedPath = path.join(dirs.completedDir, matched.fileName);
    await fs.writeFile(completedPath, `${JSON.stringify(completedJob, null, 2)}\n`, 'utf8');
    await fs.unlink(matched.fullPath);
    return completedJob;
};

const failRunnerRuleScanJobFileBackend = async (payload = {}) => {
    const jobId = String(payload?.jobId || '').trim();
    if (!jobId) throw new Error('jobId is required');
    const actorId = toNullableInt(payload?.userId);
    if (!actorId) throw new Error('userId is required');
    const config = await getRunnerConfigWithJobFolderFallback(actorId, payload?.hostOs, payload?.tenantId ?? null);
    if (!config?.jobFolderPath) throw new Error('runner config not found');
    const dirs = await ensureRuleScanJobsDirs(config.jobFolderPath);
    if (!dirs?.claimedDir) throw new Error('runner config not found');
    const failedExisting = await findRuleScanJobByIdInDir(dirs.failedDir, jobId);
    if (failedExisting?.task) {
        return { ...failedExisting.task, deduped: true };
    }
    const matched = await findRuleScanJobByIdInDir(dirs.claimedDir, jobId);
    if (!matched) throw new Error('rule scan job not found');
    const expectedLeaseId = String(matched?.task?.leaseId || '').trim();
    const leaseId = String(payload?.leaseId || '').trim();
    if (expectedLeaseId && leaseId !== expectedLeaseId) {
        throw new Error('leaseId mismatch');
    }
    const failedJob = {
        ...matched.task,
        status: 'failed',
        updatedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        message: String(payload?.message || matched.task?.message || 'Failed').trim(),
        leaseId: null,
        leaseExpiresAt: null
    };
    const failedPath = path.join(dirs.failedDir, matched.fileName);
    await fs.writeFile(failedPath, `${JSON.stringify(failedJob, null, 2)}\n`, 'utf8');
    await fs.unlink(matched.fullPath);
    return failedJob;
};

// Phase 3 Step 2: broker adapter skeleton.
// Broker path intentionally returns explicit "not configured" errors until
// queue infrastructure is integrated (Redis Streams / MQ / DB queue table).
const createRunnerRuleScanJobBrokerBackend = async () => {
    throw new Error('rule scan broker backend is not configured');
};
const leaseNextRunnerRuleScanJobBrokerBackend = async () => {
    throw new Error('rule scan broker backend is not configured');
};
const completeRunnerRuleScanJobBrokerBackend = async () => {
    throw new Error('rule scan broker backend is not configured');
};
const failRunnerRuleScanJobBrokerBackend = async () => {
    throw new Error('rule scan broker backend is not configured');
};
const getRunnerChannelsHealthBrokerBackend = async (userId, tenantId = null) => {
    const health = await getRunnerChannelsHealthFileBackend(userId, tenantId);
    return {
        ...health,
        ruleScanBrokerConfigured: false
    };
};

const resolveRuleScanQueueBackend = () => {
    if (['file', 'hybrid', 'broker'].includes(RULE_SCAN_QUEUE_BACKEND)) {
        return RULE_SCAN_QUEUE_BACKEND;
    }
    return 'file';
};

const getRuleScanQueueAdapter = () => {
    const configuredBackend = resolveRuleScanQueueBackend();
    const fileAdapter = {
        createJob: createRunnerRuleScanJobFileBackend,
        leaseNextJob: leaseNextRunnerRuleScanJobFileBackend,
        completeJob: completeRunnerRuleScanJobFileBackend,
        failJob: failRunnerRuleScanJobFileBackend,
        getHealth: getRunnerChannelsHealthFileBackend
    };
    const brokerAdapter = {
        createJob: createRunnerRuleScanJobBrokerBackend,
        leaseNextJob: leaseNextRunnerRuleScanJobBrokerBackend,
        completeJob: completeRunnerRuleScanJobBrokerBackend,
        failJob: failRunnerRuleScanJobBrokerBackend,
        getHealth: getRunnerChannelsHealthBrokerBackend
    };
    const callWithFileFallback = async (operationName, fn, fileFn) => {
        try {
            return await fn();
        } catch (error) {
            const message = String(error?.message || error || '');
            if (message.includes('broker backend is not configured')) {
                console.warn(`[Runner] Rule scan ${operationName} falling back to file backend: ${message}`);
                return fileFn();
            }
            throw error;
        }
    };
    const withOperationAudit = (result, audit) => {
        if (result && typeof result === 'object' && !Array.isArray(result)) {
            return {
                ...result,
                operationAudit: {
                    primaryBackend: String(audit?.primaryBackend || ''),
                    fallbackUsed: Boolean(audit?.fallbackUsed),
                    fallbackReason: audit?.fallbackReason ? String(audit.fallbackReason) : null,
                    configuredBackend: String(audit?.configuredBackend || ''),
                    activeBackend: String(audit?.activeBackend || ''),
                    mirrorWrite: String(audit?.mirrorWrite || 'skipped')
                }
            };
        }
        return {
            data: result ?? null,
            operationAudit: {
                primaryBackend: String(audit?.primaryBackend || ''),
                fallbackUsed: Boolean(audit?.fallbackUsed),
                fallbackReason: audit?.fallbackReason ? String(audit.fallbackReason) : null,
                configuredBackend: String(audit?.configuredBackend || ''),
                activeBackend: String(audit?.activeBackend || ''),
                mirrorWrite: String(audit?.mirrorWrite || 'skipped')
            }
        };
    };
    if (configuredBackend === 'file') {
        return {
            configuredBackend,
            activeBackend: 'file',
            adapter: {
                ...fileAdapter,
                createJob: async (...args) => withOperationAudit(
                    await fileAdapter.createJob(...args),
                    {
                        primaryBackend: 'file',
                        fallbackUsed: false,
                        fallbackReason: null,
                        configuredBackend,
                        activeBackend: 'file',
                        mirrorWrite: 'skipped'
                    }
                )
            }
        };
    }
    if (configuredBackend === 'broker') {
        return {
            configuredBackend,
            activeBackend: 'broker+fallback:file',
            adapter: {
                createJob: async (...args) => {
                    try {
                        const brokerResult = await brokerAdapter.createJob(...args);
                        return withOperationAudit(brokerResult, {
                            primaryBackend: 'broker',
                            fallbackUsed: false,
                            fallbackReason: null,
                            configuredBackend,
                            activeBackend: 'broker',
                            mirrorWrite: 'skipped'
                        });
                    } catch (error) {
                        const message = String(error?.message || error || '');
                        if (!message.includes('broker backend is not configured')) throw error;
                        console.warn(`[Runner] Rule scan create falling back to file backend: ${message}`);
                        const fileResult = await fileAdapter.createJob(...args);
                        return withOperationAudit(fileResult, {
                            primaryBackend: 'broker',
                            fallbackUsed: true,
                            fallbackReason: message,
                            configuredBackend,
                            activeBackend: 'file',
                            mirrorWrite: 'skipped'
                        });
                    }
                },
                leaseNextJob: (...args) => callWithFileFallback('lease', () => brokerAdapter.leaseNextJob(...args), () => fileAdapter.leaseNextJob(...args)),
                completeJob: (...args) => callWithFileFallback('complete', () => brokerAdapter.completeJob(...args), () => fileAdapter.completeJob(...args)),
                failJob: (...args) => callWithFileFallback('fail', () => brokerAdapter.failJob(...args), () => fileAdapter.failJob(...args)),
                getHealth: (...args) => callWithFileFallback('health', () => brokerAdapter.getHealth(...args), () => fileAdapter.getHealth(...args))
            }
        };
    }
    // hybrid mode:
    // - create is file-primary with broker mirror write (best-effort)
    // - lease/complete/fail remain file-first for consistency during cutover
    if (configuredBackend === 'hybrid') {
        return {
            configuredBackend,
            activeBackend: 'hybrid(file-primary)',
            adapter: {
                createJob: async (...args) => {
                    const primaryResult = await fileAdapter.createJob(...args);
                    let mirrorWrite = 'success';
                    let fallbackReason = null;
                    try {
                        await brokerAdapter.createJob(...args);
                    } catch (error) {
                        mirrorWrite = 'failed';
                        fallbackReason = String(error?.message || error || 'broker mirror create failed');
                        console.warn(`[Runner] Rule scan hybrid mirror write failed (broker): ${fallbackReason}`);
                    }
                    return withOperationAudit(primaryResult, {
                        primaryBackend: 'file',
                        fallbackUsed: mirrorWrite === 'failed',
                        fallbackReason,
                        configuredBackend,
                        activeBackend: 'hybrid(file-primary)',
                        mirrorWrite
                    });
                },
                leaseNextJob: (...args) => fileAdapter.leaseNextJob(...args),
                completeJob: (...args) => fileAdapter.completeJob(...args),
                failJob: (...args) => fileAdapter.failJob(...args),
                getHealth: (...args) => fileAdapter.getHealth(...args)
            }
        };
    }
    return {
        configuredBackend: 'file',
        activeBackend: 'file',
        adapter: fileAdapter
    };
};

export const createRunnerRuleScanJob = async (payload, userId, tenantId = null) => {
    const { adapter } = getRuleScanQueueAdapter();
    const created = await adapter.createJob(payload, userId, tenantId);
    const audit = created?.operationAudit || {};
    const fallbackReason = audit?.fallbackReason
        ? String(audit.fallbackReason).slice(0, 180)
        : null;
    console.info(`[Runner][Metric] ${JSON.stringify({
        metric: 'rule_scan_create',
        primaryBackend: String(audit?.primaryBackend || ''),
        fallbackUsed: Boolean(audit?.fallbackUsed),
        fallbackReason,
        configuredBackend: String(audit?.configuredBackend || ''),
        activeBackend: String(audit?.activeBackend || ''),
        mirrorWrite: String(audit?.mirrorWrite || 'skipped'),
        timestamp: new Date().toISOString()
    })}`);
    return created;
};

export const leaseNextRunnerRuleScanJob = async (payload = {}) => {
    const { adapter } = getRuleScanQueueAdapter();
    return adapter.leaseNextJob(payload || {});
};

export const completeRunnerRuleScanJob = async (payload = {}) => {
    const { adapter } = getRuleScanQueueAdapter();
    return adapter.completeJob(payload || {});
};

export const failRunnerRuleScanJob = async (payload = {}) => {
    const { adapter } = getRuleScanQueueAdapter();
    return adapter.failJob(payload || {});
};

export const getRunnerChannelsHealth = async (userId, tenantId = null) => {
    const { configuredBackend, activeBackend, adapter } = getRuleScanQueueAdapter();
    const health = await adapter.getHealth(userId, tenantId);
    return {
        ...health,
        ruleScanQueueBackendConfigured: configuredBackend,
        ruleScanQueueBackendActive: activeBackend
    };
};

export const leaseNextRunJob = async ({ runnerAgentId, capabilities = {} }, tenantId = null) => {
    const normalizedRunnerAgentId = String(runnerAgentId || '').trim();
    if (!normalizedRunnerAgentId) throw new Error('runnerAgentId is required');

    const { whereClause, params: tenantParams } = tenantWhere(tenantId, 'qr');
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [rows] = await conn.query(
            `
            SELECT qr.id, qr.tenant_id
            FROM qa_test_runs qr
            WHERE qr.status = 'queued'
              AND ${whereClause}
            ORDER BY qr.created_at ASC
            LIMIT 1
            FOR UPDATE
            `,
            [...tenantParams]
        );
        if (!rows.length) {
            await conn.commit();
            return null;
        }
        const runId = rows[0].id;
        await conn.query(
            `
            UPDATE qa_test_runs qr
            SET qr.status = 'running',
                qr.runner_agent_id = ?,
                qr.started_at = NOW(),
                qr.updated_at = NOW(),
                qr.result_summary = ?
            WHERE qr.id = ?
              AND ${whereClause}
            `,
            [normalizedRunnerAgentId, JSON.stringify({ leaseCapabilities: capabilities || {} }), runId, ...tenantParams]
        );
        await conn.commit();
        const runTenantId = rows[0].tenant_id || null;
        const run = await getTestRunById(runId, runTenantId);
        const testCase = await getTestCaseById(run.testCaseId, runTenantId);
        const caseName = String(testCase?.title || '').trim() || null;
        const jobName = caseName ? `${caseName} - Run` : 'QA Automation Run';
        let scriptContent = '';
        let scriptFilePath = run.scriptFilePath || '';
        let scriptFileUrl = '';
        if (run.scriptSourceType === 'case') {
            scriptContent = String(testCase?.automationScript?.script || '').trim();
            if (!scriptFilePath) {
                scriptFilePath = String(testCase?.automationScript?.filePath || '').trim();
            }
            scriptFileUrl = String(testCase?.automationScript?.fileUrl || '').trim();
        } else {
            const steps = Array.isArray(testCase?.testSteps) ? testCase.testSteps : [];
            const matched = steps.find((s) => Number(s?.stepNumber) === Number(run.scriptStepNumber || -1))
                || steps.find((s) => (
                    String(s?.automationScriptCode || '').trim()
                    || String(s?.automationScriptFilePath || '').trim()
                    || String(s?.automationScriptFileUrl || '').trim()
                ))
                || null;
            scriptContent = String(matched?.automationScriptCode || '').trim();
            if (!scriptFilePath) {
                scriptFilePath = String(matched?.automationScriptFilePath || '').trim();
            }
            scriptFileUrl = String(matched?.automationScriptFileUrl || '').trim();
        }

        if (!scriptContent) {
            scriptContent = await loadScriptContentFromStorage({
                scriptFilePath,
                scriptFileUrl,
                tenantId: runTenantId
            });
        }
        return {
            ...run,
            caseName,
            jobName,
            scriptContent: scriptContent || null
        };
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};
