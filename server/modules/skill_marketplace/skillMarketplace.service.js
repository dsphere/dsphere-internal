import { randomUUID } from 'crypto';
import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import JSZip from 'jszip';
import { getOSSClientForTenant } from '../../utils/ossClient.js';
import { tenantWhere, withTenantId } from '../../utils/tenantScope.js';
import db from '../../db.js';
import { throwIfStorageQuotaExceeded } from '../tenants/storageQuota.service.js';
import { getAiModelForModule, getAllActiveAiModels, callAiModel } from '../../utils/aiModelHelper.js';
import { settlePlatformAiUsageIfNeeded } from '../wallet/walletBilling.service.js';

// Cron: scheduleCron('0 3 * * *', ...) - 每天 3:00 技能市场清理
// Workday check: isWorkday() - 工作日清理

const logger = {
  info: (...args) => console.log('[skillMarketplace]', ...args),
  warn: (...args) => console.warn('[skillMarketplace]', ...args),
};
logger.error = (...args) => console.error('[skillMarketplace]', ...args);

const MAX_UPLOAD_SIZE_BYTES = 15 * 1024 * 1024;
const MAX_CREATE_REQUEST_RETENTION_MS = 10 * 60 * 1000;
const skillCreateRequests = new Map();

const toArray = (value) => {
    if (Array.isArray(value)) return value;
    if (value == null || value === '') return [];
    if (typeof value === 'string') {
        return value
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
    }
    return [];
};

const sanitizeText = (value) => String(value || '').trim();
const sanitizeSkillId = (value) => sanitizeText(value).toLowerCase().replace(/[^a-z0-9._-]/g, '-');
const parseJsonSafe = (value, fallback = []) => {
    if (Array.isArray(value)) return value;
    if (value == null || value === '') return fallback;
    if (typeof value === 'object') return value;
    try {
        const parsed = JSON.parse(String(value));
        return parsed ?? fallback;
    } catch {
        return fallback;
    }
};

const sanitizeFileName = (value) => {
    const cleaned = String(value || '')
        .replace(/[^\w.-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    return cleaned || 'skill-package.zip';
};

const sanitizeVersion = (value, fallback = '1.0.0') => {
    const raw = sanitizeText(value);
    if (!raw) return fallback;
    return raw.slice(0, 64);
};

const toErrorMessage = (error) => String(error?.message || error || 'Unknown error');

const parseSkillsShUrl = (rawUrl) => {
    const normalized = sanitizeText(rawUrl);
    if (!normalized) throw new Error('skillUrl is required');
    let parsed;
    try {
        parsed = new URL(normalized);
    } catch {
        throw new Error('Only skills.sh URLs are supported.');
    }
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'skills.sh') {
        throw new Error('Only skills.sh URLs are supported.');
    }
    const segments = parsed.pathname.split('/').map((item) => item.trim()).filter(Boolean);
    if (segments.length < 3) {
        throw new Error('Unsupported skill URL format.');
    }
    const owner = segments[0];
    const repo = segments[1];
    const skillName = segments[2];
    if (!owner || !repo || !skillName) throw new Error('Unsupported skill URL format.');
    return {
        owner,
        repo,
        skillName,
        repositoryUrl: `https://github.com/${owner}/${repo}`
    };
};

const cleanupCreateSkillRequestStore = () => {
    const now = Date.now();
    for (const [requestId, item] of skillCreateRequests.entries()) {
        const createdAtMs = new Date(item.createdAt || 0).getTime();
        if (!createdAtMs || (now - createdAtMs) > MAX_CREATE_REQUEST_RETENTION_MS) {
            skillCreateRequests.delete(requestId);
        }
    }
};

const setCreateRequestState = (requestId, patch) => {
    const current = skillCreateRequests.get(requestId);
    if (!current) return;
    skillCreateRequests.set(requestId, {
        ...current,
        ...patch,
        updatedAt: new Date().toISOString()
    });
};

const resolveNpxCommand = () => (process.platform === 'win32' ? 'npx.cmd' : 'npx');

const runCommand = async ({ command, args, cwd, timeoutMs = 120000 }) => {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            cwd,
            shell: false,
            env: {
                ...process.env,
                CI: process.env.CI || '1',
                npm_config_yes: process.env.npm_config_yes || 'true',
                NPM_CONFIG_YES: process.env.NPM_CONFIG_YES || 'true'
            }
        });
        let stdout = '';
        let stderr = '';
        const timer = setTimeout(() => {
            child.kill('SIGTERM');
        }, Math.max(30_000, Number(timeoutMs) || 120_000));
        child.stdout.on('data', (chunk) => {
            stdout += String(chunk || '');
        });
        child.stderr.on('data', (chunk) => {
            stderr += String(chunk || '');
        });
        child.on('error', (error) => {
            clearTimeout(timer);
            reject(error);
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
};

const runSkillsAddCommand = async ({ repositoryUrl, skillName, skillUrl, cwd }) => {
    const repoSlug = String(repositoryUrl || '')
        .replace(/^https?:\/\/github\.com\//i, '')
        .replace(/\.git$/i, '')
        .trim();
    const attempts = [
        ['-y', 'skills', 'add', repositoryUrl, '--skill', skillName, '--yes'],
        repoSlug ? ['-y', 'skills', 'add', repoSlug, '--skill', skillName, '--yes'] : null,
        skillUrl ? ['-y', 'skills', 'add', skillUrl, '--yes'] : null,
        ['-y', 'skills', 'add', repositoryUrl, '--yes']
    ].filter(Boolean);
    let lastError = null;
    const errors = [];
    for (const args of attempts) {
        try {
            return await runCommand({
                command: resolveNpxCommand(),
                args,
                cwd,
                timeoutMs: 240000
            });
        } catch (error) {
            lastError = error;
            errors.push(`npx ${args.join(' ')} -> ${toErrorMessage(error)}`);
        }
    }
    const summary = errors.length > 0
        ? errors.slice(0, 3).join(' | ')
        : toErrorMessage(lastError);
    throw new Error(`Import failed: ${summary}`);
};

const buildOssPath = (fileName) => {
    const safeName = sanitizeFileName(fileName);
    return `skill-marketplace/packages/${Date.now()}-${safeName}`;
};

const resolveRunnerJobsRootDir = (jobFolderPathValue) => {
    const normalizedBaseDir = String(jobFolderPathValue || '').trim();
    if (!normalizedBaseDir) return '';
    const isQueueFolderBase = path.basename(normalizedBaseDir).toLowerCase() === 'queue';
    return isQueueFolderBase ? path.dirname(normalizedBaseDir) : normalizedBaseDir;
};

const resolveSkillInstallJobsDirs = (jobFolderPathValue) => {
    const root = resolveRunnerJobsRootDir(jobFolderPathValue);
    if (!root) return null;
    const baseDir = path.join(root, 'skill-install-jobs');
    return {
        queueDir: path.join(baseDir, 'queue'),
        claimedDir: path.join(baseDir, 'claimed'),
        completedDir: path.join(baseDir, 'completed'),
        failedDir: path.join(baseDir, 'failed')
    };
};

const ensureSkillInstallJobsDirs = async (jobFolderPathValue) => {
    const dirs = resolveSkillInstallJobsDirs(jobFolderPathValue);
    if (!dirs) return null;
    await fs.mkdir(dirs.queueDir, { recursive: true });
    await fs.mkdir(dirs.claimedDir, { recursive: true });
    await fs.mkdir(dirs.completedDir, { recursive: true });
    await fs.mkdir(dirs.failedDir, { recursive: true });
    return dirs;
};

const sanitizeJobFileSegment = (value, fallback = 'task') => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    || fallback;

const enqueueLocalSkillInstallJob = async ({ userId, skill }, tenantId = null) => {
    const actorId = Number(userId || 0);
    if (!actorId || !skill?.id) return null;
    const packageUrl = sanitizeText(skill.package_url);
    if (!packageUrl) return null;
    const { whereClause, params: tenantParams } = tenantWhere(tenantId, 'cfg');
    const [configRows] = await db.query(
        `
        SELECT job_folder_path
        FROM dsphere_cli_user_configs cfg
        WHERE cfg.user_id = ?
          AND ${whereClause}
        ORDER BY cfg.updated_at DESC, cfg.created_at DESC
        LIMIT 1
        `,
        [actorId, ...tenantParams]
    );
    const jobFolderPath = String(configRows?.[0]?.job_folder_path || '').trim();
    if (!jobFolderPath) return null;
    const dirs = await ensureSkillInstallJobsDirs(jobFolderPath);
    if (!dirs?.queueDir) return null;
    const nowIso = new Date().toISOString();
    const taskId = `skl_${Date.now()}_${randomUUID().slice(0, 8)}`;
    const job = {
        id: taskId,
        type: 'SKILL_INSTALL',
        status: 'queued',
        createdAt: nowIso,
        updatedAt: nowIso,
        userId: String(actorId),
        skillRecordId: String(skill.id),
        packageUrl,
        packageFileName: sanitizeText(skill.package_file_name) || `skill-${sanitizeText(skill.id)}.zip`,
        packagePath: sanitizeText(skill.package_path),
        name: sanitizeText(skill.name),
        version: sanitizeText(skill.version || '1.0.0')
    };
    const fileName = `${Date.now()}_${sanitizeJobFileSegment(skill.id)}_skill-install.json`;
    const targetPath = path.join(dirs.queueDir, fileName);
    await fs.writeFile(targetPath, `${JSON.stringify(job, null, 2)}\n`, 'utf8');
    return {
        fileName,
        filePath: targetPath,
        task: job
    };
};

const storePackageFile = async ({ fileName, buffer, tenantId = null }) => {
    const safeName = sanitizeFileName(fileName);
    const ossClient = await getOSSClientForTenant(tenantId);
    if (!ossClient) {
        throw new Error('OSS storage is not configured');
    }
    const ossPath = buildOssPath(safeName);
    await ossClient.put(ossPath, buffer, {
        headers: { 'x-oss-object-acl': 'private' }
    });
    const signedUrl = ossClient.signatureUrl(ossPath, {
        expires: 604800,
        method: 'GET',
        response: { 'content-disposition': 'inline' }
    });
    return {
        packageFileName: safeName,
        packagePath: ossPath,
        packageUrl: signedUrl.startsWith('http://') ? signedUrl.replace('http://', 'https://') : signedUrl,
        storageType: 'oss'
    };
};

const normalizeManifestSkillIds = (manifest) => {
    const direct = toArray(manifest?.skillIds);
    if (direct.length > 0) {
        return direct.map(sanitizeSkillId).filter(Boolean);
    }
    const nested = Array.isArray(manifest?.skills)
        ? manifest.skills
            .map((item) => sanitizeSkillId(item?.id || item?.skillId || item?.name))
            .filter(Boolean)
        : [];
    return nested;
};

const parseManifestFromZipBuffer = async (buffer) => {
    const zip = await JSZip.loadAsync(buffer);
    const allFiles = Object.values(zip.files || {});
    const fileEntries = allFiles.filter((entry) => entry && !entry.dir);
    if (fileEntries.length <= 0) {
        throw new Error('ZIP package must contain at least one file.');
    }
    const files = allFiles.map((entry) => entry.name);
    const manifestName = files.find((name) => /(^|\/)(skill-manifest\.json|manifest\.json)$/i.test(name));
    if (!manifestName) {
        return {
            name: '',
            description: '',
            version: '1.0.0',
            tags: [],
            skillIds: [],
            manifest: null
        };
    }
    const content = await zip.file(manifestName)?.async('string');
    if (!content) {
        return {
            name: '',
            description: '',
            version: '1.0.0',
            tags: [],
            skillIds: [],
            manifest: null
        };
    }
    let manifest = null;
    try {
        manifest = JSON.parse(content);
    } catch {
        return {
            name: '',
            description: '',
            version: '1.0.0',
            tags: [],
            skillIds: [],
            manifest: null
        };
    }
    const skillIds = normalizeManifestSkillIds(manifest);
    return {
        name: sanitizeText(manifest?.name),
        description: sanitizeText(manifest?.description),
        version: sanitizeText(manifest?.version || '1.0.0'),
        tags: toArray(manifest?.tags),
        skillIds,
        manifest
    };
};

const findSkillFolderFromWorkspace = async (workspaceDir, targetSkillName) => {
    const queue = [workspaceDir];
    const wanted = sanitizeSkillId(targetSkillName);
    const candidateFolders = [];
    while (queue.length > 0) {
        const current = queue.shift();
        const entries = await fs.readdir(current, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(current, entry.name);
            if (entry.isDirectory()) {
                const normalized = sanitizeSkillId(entry.name);
                const skillMdPath = path.join(fullPath, 'SKILL.md');
                try {
                    await fs.access(skillMdPath);
                    if (normalized === wanted) return fullPath;
                    candidateFolders.push(fullPath);
                } catch {
                    // ignore
                }
                if (entry.name !== 'node_modules' && entry.name !== '.git') {
                    queue.push(fullPath);
                }
            }
        }
    }
    if (candidateFolders.length <= 0) return '';
    const fuzzy = candidateFolders.find((folderPath) => sanitizeSkillId(path.basename(folderPath)).includes(wanted));
    return fuzzy || candidateFolders[0] || '';
};

const addDirectoryToZip = async (zip, folderPath, basePath = '') => {
    const entries = await fs.readdir(folderPath, { withFileTypes: true });
    for (const entry of entries) {
        const absPath = path.join(folderPath, entry.name);
        const relPath = basePath ? `${basePath}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
            await addDirectoryToZip(zip, absPath, relPath);
            continue;
        }
        const fileBuffer = await fs.readFile(absPath);
        zip.file(relPath, fileBuffer);
    }
};

const buildSkillZipFromFolder = async (folderPath) => {
    const zip = new JSZip();
    await addDirectoryToZip(zip, folderPath, path.basename(folderPath));
    return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

const resolveSkillCreateModel = async (tenantId = null) => {
    const { model } = await getAiModelForModule('dsphere_cli_skill_match', async () => {
        const active = await getAllActiveAiModels(tenantId);
        if (!Array.isArray(active) || active.length <= 0) {
            throw new Error('No active AI model found for skill creation');
        }
        return active[0];
    }, 'skill creation', tenantId);
    return model;
};

const createSkillZipFromAiPrompt = async ({ name, description, tenantId = null, actorUserId = null, requestId = null }) => {
    const model = await resolveSkillCreateModel(tenantId);
    const messages = [
        {
            role: 'system',
            content: [
                'You generate a concise reusable codex skill package manifest.',
                'Return strict JSON with keys: name, description, version, tags, skillIds, skillMarkdown.',
                'skillMarkdown must be valid markdown for SKILL.md and include practical usage instructions.',
                'Do not include markdown fences.'
            ].join('\n')
        },
        {
            role: 'user',
            content: JSON.stringify({ name, description })
        }
    ];
    const aiRaw = await callAiModel(model, messages, {
        temperature: 0.2,
        max_tokens: 1800,
        returnMetadata: true,
        _meta: { operation: 'skill_marketplace_create_request', requestId }
    });
    await settlePlatformAiUsageIfNeeded({
        tenantId,
        requestId,
        userId: actorUserId,
        operation: 'skill_marketplace_create_request',
        aiModel: model,
        aiResult: aiRaw
    });
    let parsed = null;
    try {
        parsed = JSON.parse(String(aiRaw?.content || '').trim());
    } catch {
        throw new Error('Skill matcher model returned invalid JSON');
    }
    const safeName = sanitizeText(parsed?.name) || sanitizeText(name) || 'Generated Skill';
    const safeDescription = sanitizeText(parsed?.description) || sanitizeText(description);
    const safeVersion = sanitizeVersion(parsed?.version);
    const tags = toArray(parsed?.tags).slice(0, 12);
    const skillIds = toArray(parsed?.skillIds).map(sanitizeSkillId).filter(Boolean).slice(0, 5);
    const skillMarkdown = String(parsed?.skillMarkdown || '').trim();
    if (!skillMarkdown) {
        throw new Error('Skill matcher model returned empty skillMarkdown');
    }
    const zip = new JSZip();
    zip.file('SKILL.md', `${skillMarkdown}\n`);
    zip.file('skill-manifest.json', JSON.stringify({
        name: safeName,
        description: safeDescription,
        version: safeVersion,
        tags,
        skillIds: skillIds.length > 0 ? skillIds : [sanitizeSkillId(safeName)]
    }, null, 2));
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    return {
        buffer,
        metadata: {
            name: safeName,
            description: safeDescription,
            version: safeVersion,
            tags
        }
    };
};

const toSkillResponse = (row) => {
    const tags = parseJsonSafe(row?.tags_json, []);
    const skillIds = parseJsonSafe(row?.runtime_skill_ids_json, []);
    const manifest = parseJsonSafe(row?.manifest_json, null);
    return {
        id: String(row.id),
        name: sanitizeText(row.name),
        description: sanitizeText(row.description),
        version: sanitizeText(row.version || '1.0.0'),
        tags: Array.isArray(tags) ? tags : [],
        skillIds: Array.isArray(skillIds) ? skillIds : [],
        manifest,
        packageFileName: sanitizeText(row.package_file_name),
        packagePath: sanitizeText(row.package_path),
        packageUrl: sanitizeText(row.package_url),
        storageType: sanitizeText(row.storage_type || 'oss'),
        createdBy: row.created_by != null ? String(row.created_by) : null,
        createdByName: row.created_by_name ? String(row.created_by_name) : null,
        createdByAvatarUrl: row.created_by_avatar_url ? String(row.created_by_avatar_url) : null,
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
        installed: Boolean(row.user_installed_at),
        installedAt: row.user_installed_at ? new Date(row.user_installed_at).toISOString() : null
    };
};

export const createSkillRequest = async ({ actorUserId, actorName, name, description, tenantId = null }) => {
    const safeName = sanitizeText(name);
    const safeDescription = sanitizeText(description);
    if (!actorUserId) throw new Error('userId is required');
    if (!safeName) throw new Error('name is required');
    if (!safeDescription) throw new Error('description is required');

    cleanupCreateSkillRequestStore();
    const requestId = randomUUID();
    const nowIso = new Date().toISOString();
    skillCreateRequests.set(requestId, {
        requestId,
        status: 'queued',
        name: safeName,
        description: safeDescription,
        createdBy: String(actorUserId),
        createdByName: sanitizeText(actorName) || null,
        createdAt: nowIso,
        updatedAt: nowIso,
        error: null,
        resultSkillId: null
    });

    void (async () => {
        try {
            setCreateRequestState(requestId, { status: 'running' });
            const generated = await createSkillZipFromAiPrompt({
                name: safeName,
                description: safeDescription,
                tenantId,
                actorUserId,
                requestId
            });
            const createdSkill = await uploadSkillPackage({
                file: {
                    originalname: `${sanitizeFileName(sanitizeSkillId(generated.metadata.name) || 'generated-skill')}.zip`,
                    buffer: generated.buffer,
                    size: generated.buffer.length
                },
                actorUserId,
                actorName,
                name: generated.metadata.name,
                description: generated.metadata.description,
                tags: generated.metadata.tags.join(',')
            }, tenantId);
            setCreateRequestState(requestId, {
                status: 'completed',
                resultSkillId: String(createdSkill?.id || '')
            });
        } catch (error) {
            setCreateRequestState(requestId, {
                status: 'failed',
                error: toErrorMessage(error)
            });
        }
    })();

    return {
        requestId,
        status: 'queued'
    };
};

export const getCreateSkillRequestStatus = async (requestId) => {
    cleanupCreateSkillRequestStore();
    const key = sanitizeText(requestId);
    if (!key || !skillCreateRequests.has(key)) {
        throw new Error('Skill create request not found');
    }
    return skillCreateRequests.get(key);
};

export const importSkillFromUrl = async ({ actorUserId, actorName, skillUrl, tenantId = null }) => {
    if (!actorUserId) throw new Error('userId is required');
    const parsed = parseSkillsShUrl(skillUrl);
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'skill-marketplace-import-'));
    try {
        await runSkillsAddCommand({
            repositoryUrl: parsed.repositoryUrl,
            skillName: parsed.skillName,
            skillUrl: sanitizeText(skillUrl),
            cwd: tmpDir
        });
        const skillFolder = await findSkillFolderFromWorkspace(tmpDir, parsed.skillName);
        if (!skillFolder) {
            throw new Error('Failed to locate installed skill files.');
        }
        const zipBuffer = await buildSkillZipFromFolder(skillFolder);
        return uploadSkillPackage({
            file: {
                originalname: `${sanitizeFileName(parsed.skillName)}.zip`,
                buffer: zipBuffer,
                size: zipBuffer.length
            },
            actorUserId,
            actorName,
            name: parsed.skillName,
            description: `Imported from ${sanitizeText(skillUrl)}`,
            tags: 'imported,skills.sh'
        }, tenantId);
    } finally {
        await fs.rm(tmpDir, { recursive: true, force: true });
    }
};

export const getSkillDownloadInfo = async (skillId, { userId, tenantId = null } = {}) => {
    const skill = await getSkillById(skillId, { userId, tenantId });
    const packagePath = sanitizeText(skill?.packagePath);
    const packageFileName = sanitizeText(skill?.packageFileName);
    if (!packageFileName.toLowerCase().endsWith('.zip')) {
        throw new Error('Only .zip files can be downloaded.');
    }
    if (!packagePath) {
        return {
            skillId: String(skill?.id || skillId),
            fileName: packageFileName,
            downloadUrl: sanitizeText(skill?.packageUrl)
        };
    }
    const ossClient = await getOSSClientForTenant(tenantId);
    if (!ossClient) {
        return {
            skillId: String(skill?.id || skillId),
            fileName: packageFileName,
            downloadUrl: sanitizeText(skill?.packageUrl)
        };
    }
    const signedUrl = ossClient.signatureUrl(packagePath, {
        expires: 600,
        method: 'GET',
        response: {
            'content-disposition': `attachment; filename="${sanitizeFileName(packageFileName)}"`
        }
    });
    const downloadUrl = signedUrl.startsWith('http://') ? signedUrl.replace('http://', 'https://') : signedUrl;
    return {
        skillId: String(skill?.id || skillId),
        fileName: packageFileName,
        downloadUrl
    };
};

export const listSkills = async ({ userId, search, tenantId = null }) => {
    const keyword = sanitizeText(search).toLowerCase();
    const { whereClause, params: tenantParams } = tenantWhere(tenantId, 's');
    const params = [Number(userId || 0), ...tenantParams];
    let whereSql = `WHERE (${whereClause})`;
    if (keyword) {
        whereSql = `
            WHERE (${whereClause})
            AND (
                LOWER(s.name) LIKE ?
                OR LOWER(COALESCE(s.description, '')) LIKE ?
                OR LOWER(COALESCE(s.version, '')) LIKE ?
                OR LOWER(COALESCE(CAST(s.tags_json AS CHAR), '')) LIKE ?
                OR LOWER(COALESCE(CAST(s.runtime_skill_ids_json AS CHAR), '')) LIKE ?
            )
        `;
        const like = `%${keyword}%`;
        params.push(like, like, like, like, like);
    }
    const [rows] = await db.query(
        `
        SELECT
            s.*,
            u.name AS created_by_name,
            u.avatar_url AS created_by_avatar_url,
            i.installed_at AS user_installed_at
        FROM skill_marketplace_skills s
        LEFT JOIN users u
            ON u.id = s.created_by
        LEFT JOIN skill_marketplace_user_installs i
            ON i.skill_id = s.id
            AND i.user_id = ?
        ${whereSql}
        ORDER BY s.updated_at DESC
        `,
        params
    );
    return rows.map(toSkillResponse);
};

export const getSkillById = async (skillId, { userId, tenantId = null } = {}) => {
    const { whereClause, params: tenantParams } = tenantWhere(tenantId, 's');
    const [rows] = await db.query(
        `
        SELECT
            s.*,
            u.name AS created_by_name,
            u.avatar_url AS created_by_avatar_url,
            i.installed_at AS user_installed_at
        FROM skill_marketplace_skills s
        LEFT JOIN users u
            ON u.id = s.created_by
        LEFT JOIN skill_marketplace_user_installs i
            ON i.skill_id = s.id
            AND i.user_id = ?
        WHERE s.id = ?
          AND ${whereClause}
        LIMIT 1
        `,
        [Number(userId || 0), String(skillId), ...tenantParams]
    );
    if (!rows?.[0]) throw new Error('Skill not found');
    return toSkillResponse(rows[0]);
};

export const uploadSkillPackage = async ({ file, actorUserId, actorName, name, description, tags }, tenantId = null) => {
    if (!actorUserId) throw new Error('userId is required');
    if (!file?.buffer) throw new Error('ZIP file is required');
    if (!String(file?.originalname || '').toLowerCase().endsWith('.zip')) {
        throw new Error('Only ZIP skill packages are supported.');
    }
    if (Number(file.size || 0) > MAX_UPLOAD_SIZE_BYTES) {
        throw new Error(`ZIP file exceeds ${Math.floor(MAX_UPLOAD_SIZE_BYTES / (1024 * 1024))}MB limit.`);
    }
    await throwIfStorageQuotaExceeded(tenantId, file.buffer.length);

    // Validate skill package structure
    const { validateSkillPackage } = await import('./skillValidator.service.js');
    const validation = await validateSkillPackage(file.buffer);
    if (!validation.valid) {
        const errMsg = validation.errors.join('; ');
        throw new Error(`Invalid skill package: ${errMsg}`);
    }

    const manifest = await parseManifestFromZipBuffer(file.buffer);
    const stored = await storePackageFile({
        fileName: file.originalname,
        buffer: file.buffer,
        tenantId
    });
    const skillId = randomUUID();
    const mergedTags = Array.from(
        new Set([...toArray(tags), ...toArray(manifest.tags)].map((item) => sanitizeText(item)).filter(Boolean))
    );
    const insertRow = withTenantId({
        id: skillId,
        name: sanitizeText(name) || manifest.name || sanitizeText(file.originalname.replace(/\.zip$/i, '')),
        description: sanitizeText(description) || manifest.description || '',
        version: manifest.version || '1.0.0',
        tags_json: JSON.stringify(mergedTags),
        runtime_skill_ids_json: JSON.stringify(manifest.skillIds),
        manifest_json: manifest.manifest ? JSON.stringify(manifest.manifest) : null,
        package_file_name: stored.packageFileName,
        package_path: stored.packagePath,
        package_url: stored.packageUrl,
        storage_type: stored.storageType,
        created_by: Number(actorUserId),
        updated_by: Number(actorUserId)
    }, tenantId);
    const cols = Object.keys(insertRow);
    const ph = cols.map(() => '?').join(', ');
    await db.query(
        `
        INSERT INTO skill_marketplace_skills (${cols.join(', ')})
        VALUES (${ph})
        `,
        cols.map((c) => insertRow[c])
    );
    const [rows] = await db.query(
        `
        SELECT s.*, ? AS created_by_name, NULL AS user_installed_at
        , NULL AS created_by_avatar_url
        FROM skill_marketplace_skills s
        WHERE s.id = ?
        LIMIT 1
        `,
        [sanitizeText(actorName) || null, skillId]
    );
    return toSkillResponse(rows[0]);
};

export const updateSkillMetadata = async (skillId, patch, { actorUserId, tenantId = null }) => {
    const { whereClause, params: tenantParams } = tenantWhere(tenantId, 's');
    const [existingRows] = await db.query(
        `
        SELECT s.*, u.name AS created_by_name
        , u.avatar_url AS created_by_avatar_url
        FROM skill_marketplace_skills s
        LEFT JOIN users u ON u.id = s.created_by
        WHERE s.id = ?
          AND ${whereClause}
        LIMIT 1
        `,
        [String(skillId), ...tenantParams]
    );
    const current = existingRows?.[0];
    if (!current) throw new Error('Skill not found');
    const existingTags = parseJsonSafe(current.tags_json, []);
    const tagsPatch = toArray(patch?.tags);
    const nextTags = tagsPatch.length > 0 ? tagsPatch : existingTags;
    await db.query(
        `
        UPDATE skill_marketplace_skills s
        SET
            s.name = ?,
            s.description = ?,
            s.version = ?,
            s.tags_json = ?,
            s.updated_by = ?,
            s.updated_at = CURRENT_TIMESTAMP
        WHERE s.id = ?
          AND ${whereClause}
        `,
        [
            sanitizeText(patch?.name) || sanitizeText(current.name),
            sanitizeText(patch?.description) || sanitizeText(current.description),
            sanitizeText(patch?.version) || sanitizeText(current.version || '1.0.0'),
            JSON.stringify(nextTags),
            actorUserId ? Number(actorUserId) : null,
            String(skillId),
            ...tenantParams
        ]
    );
    const [rows] = await db.query(
        `
        SELECT
            s.*,
            u.name AS created_by_name,
            u.avatar_url AS created_by_avatar_url,
            NULL AS user_installed_at
        FROM skill_marketplace_skills s
        LEFT JOIN users u ON u.id = s.created_by
        WHERE s.id = ?
          AND ${whereClause}
        LIMIT 1
        `,
        [String(skillId), ...tenantParams]
    );
    return toSkillResponse(rows[0]);
};

export const removeSkill = async (skillId, { tenantId = null }) => {
    const { whereClause, params: tenantParams } = tenantWhere(tenantId);
    const [exists] = await db.query(
        `SELECT id FROM skill_marketplace_skills WHERE id = ? AND (${whereClause}) LIMIT 1`,
        [String(skillId), ...tenantParams]
    );
    if (!exists?.[0]) {
        throw new Error('Skill not found');
    }
    await db.query(`DELETE FROM skill_marketplace_skills WHERE id = ? AND (${whereClause})`, [String(skillId), ...tenantParams]);
    return { ok: true };
};

export const listMyInstalls = async ({ userId, tenantId = null }) => {
    if (!userId) throw new Error('userId is required');
    const { whereClause, params: tenantParams } = tenantWhere(tenantId, 's');
    const [rows] = await db.query(
        `
        SELECT
            i.user_id,
            i.skill_id AS skill_record_id,
            i.installed_at,
            s.*,
            u.name AS created_by_name,
            u.avatar_url AS created_by_avatar_url
        FROM skill_marketplace_user_installs i
        INNER JOIN skill_marketplace_skills s
            ON s.id = i.skill_id
        LEFT JOIN users u
            ON u.id = s.created_by
        WHERE i.user_id = ?
          AND ${whereClause}
        ORDER BY i.updated_at DESC
        `,
        [Number(userId), ...tenantParams]
    );
    return rows.map((row) => ({
        userId: String(row.user_id),
        skillRecordId: String(row.skill_record_id),
        installedAt: row.installed_at ? new Date(row.installed_at).toISOString() : null,
        skill: toSkillResponse({
            ...row,
            user_installed_at: row.installed_at
        })
    }));
};

export const installSkillForUser = async (skillId, { userId, tenantId = null }) => {
    if (!userId) throw new Error('userId is required');
    const { whereClause, params: tenantParams } = tenantWhere(tenantId);
    const [skillRows] = await db.query(
        `
        SELECT id, name, version, package_file_name, package_path, package_url
        FROM skill_marketplace_skills
        WHERE id = ?
          AND (${whereClause})
        LIMIT 1
        `,
        [String(skillId), ...tenantParams]
    );
    if (!skillRows?.[0]) {
        throw new Error('Skill not found');
    }
    await db.query(
        `
        INSERT INTO skill_marketplace_user_installs (user_id, skill_id, installed_at, updated_at)
        VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON DUPLICATE KEY UPDATE
            installed_at = VALUES(installed_at),
            updated_at = CURRENT_TIMESTAMP
        `,
        [Number(userId), String(skillId)]
    );
    let localInstallJob = null;
    try {
        localInstallJob = await enqueueLocalSkillInstallJob({
            userId,
            skill: skillRows[0]
        }, tenantId);
    } catch (error) {
        console.warn(
            `[SkillMarketplace] Failed to enqueue local install job for skill ${String(skillId)}:`,
            String(error?.message || error)
        );
    }
    return {
        ok: true,
        skillId: String(skillId),
        localInstallQueued: Boolean(localInstallJob?.task?.id),
        localInstallJobId: localInstallJob?.task?.id || null
    };
};

export const uninstallSkillForUser = async (skillId, { userId }) => {
    if (!userId) throw new Error('userId is required');
    await db.query(
        'DELETE FROM skill_marketplace_user_installs WHERE user_id = ? AND skill_id = ?',
        [Number(userId), String(skillId)]
    );
    return { ok: true, skillId: String(skillId) };
};

export const getRuntimeSkillCandidatesForUser = async (userId, tenantId = null) => {
    if (!userId) return [];
    const installs = await listMyInstalls({ userId, tenantId });
    return installs
        .map((row) => row.skill)
        .filter(Boolean)
        .map((skill) => ({
            skillRecordId: String(skill.id),
            name: sanitizeText(skill.name),
            description: sanitizeText(skill.description),
            tags: toArray(skill.tags),
            skillIds: toArray(skill.skillIds),
            version: sanitizeText(skill.version)
        }));
};

/**
 * Get all skill candidates available in the tenant (not limited to user installs).
 * Used by CLI skill matching to discover any skill in the marketplace.
 */
export const getRuntimeSkillCandidatesForTenant = async (tenantId) => {
    if (!tenantId) return [];
    const [skills] = await db.query(
        `SELECT id, name, description, version, tags_json, runtime_skill_ids_json
         FROM skill_marketplace_skills
         WHERE tenant_id = ? AND asset_kind = 'skill'
         ORDER BY name ASC`,
        [tenantId]
    );
    return (skills || []).map((skill) => ({
        skillRecordId: String(skill.id),
        name: sanitizeText(skill.name),
        description: sanitizeText(skill.description),
        tags: parseJsonSafe(skill.tags_json, []),
        skillIds: parseJsonSafe(skill.runtime_skill_ids_json, []),
        version: sanitizeText(skill.version)
    }));
};

export const getInstalledRuntimeSkillIdsForUser = async (userId, tenantId = null) => {
    const candidates = await getRuntimeSkillCandidatesForUser(userId, tenantId);
    return Array.from(new Set(
        candidates.flatMap((item) => toArray(item.skillIds).map((skillId) => sanitizeSkillId(skillId)).filter(Boolean))
    ));
};

// ---------------------------------------------------------------------------
// Task 7 V3 addition: expose file-private helpers so marketSync.service.js can
// reuse the already-shipped parseSkillsShUrl / runSkillsAddCommand /
// findSkillFolderFromWorkspace without duplicating logic. Keep this block
// minimal — do NOT promote these to public exports unless a second caller
// needs them outside the marketplace module.
// ---------------------------------------------------------------------------

/**
 * Read a folder produced by `runSkillsAddCommand` and extract
 * name/description/version/tags from SKILL.md front-matter + optional
 * skill-manifest.json. Mirrors the subset of parseManifestFromZipBuffer
 * that marketSync needs (it works on a directory, not a ZIP buffer).
 */
const parseManifestFromFolder = async (folderPath) => {
    const empty = {
        name: '',
        description: '',
        version: '1.0.0',
        tags: [],
        skillIds: [],
        manifest: null
    };
    try {
        const entries = await fs.readdir(folderPath, { withFileTypes: true });
        const manifestEntry = entries.find((e) => e.isFile() && /^(skill-manifest|manifest)\.json$/i.test(e.name));
        let manifest = null;
        if (manifestEntry) {
            try {
                const raw = await fs.readFile(path.join(folderPath, manifestEntry.name), 'utf8');
                manifest = JSON.parse(raw);
            } catch {
                manifest = null;
            }
        }
        const skillMdEntry = entries.find((e) => e.isFile() && /^skill\.md$/i.test(e.name));
        let skillMdName = '';
        let skillMdDescription = '';
        if (skillMdEntry) {
            try {
                const body = await fs.readFile(path.join(folderPath, skillMdEntry.name), 'utf8');
                const lines = String(body || '').split(/\r?\n/).map((s) => s.trim());
                const heading = lines.find((line) => /^#\s+/.test(line));
                if (heading) skillMdName = heading.replace(/^#\s+/, '').trim();
                const paragraphs = String(body || '')
                    .split(/\r?\n\r?\n/g)
                    .map((part) => part.replace(/\r?\n/g, ' ').trim())
                    .filter(Boolean);
                skillMdDescription = paragraphs.find((p) => !p.startsWith('#')) || '';
            } catch {
                // ignore
            }
        }
        const name = sanitizeText(manifest?.name) || skillMdName || path.basename(folderPath);
        const description = sanitizeText(manifest?.description) || skillMdDescription || '';
        const version = sanitizeText(manifest?.version || '1.0.0');
        const tags = toArray(manifest?.tags);
        const skillIds = normalizeManifestSkillIds(manifest || {});
        return {
            name,
            description,
            version,
            tags,
            skillIds: skillIds.length > 0 ? skillIds : (name ? [sanitizeSkillId(name)] : []),
            manifest
        };
    } catch {
        return empty;
    }
};

/**
 * Get skill recommendations for a user based on:
 * 1. Popular skills in the tenant they haven't installed
 * 2. Skills similar to ones they've already installed (by tags)
 * @param {object} params - Parameters
 * @param {string} params.userId - User ID
 * @param {string} params.tenantId - Tenant ID
 * @param {number} [params.limit=5] - Max recommendations
 * @returns {Promise<Array<{id: string, name: string, description: string, reason: string}>>}
 */
export const getSkillRecommendations = async ({ userId, tenantId, limit = 5 }) => {
    if (!userId) throw new Error('userId is required');
    const tid = requireTenantId(tenantId, 'getSkillRecommendations');
    const safeLimit = Math.max(1, Math.min(10, Number(limit) || 5));

    // Get user's installed skill IDs
    const [installedRows] = await db.query(
        `SELECT skill_id FROM skill_marketplace_user_installs WHERE user_id = ?`,
        [Number(userId)]
    );
    const installedSkillIds = new Set((installedRows || []).map((row) => row.skill_id));

    // Get tags from installed skills for similarity matching
    const [installedTagsRows] = await db.query(
        `SELECT tags_json FROM skill_marketplace_skills s
         INNER JOIN skill_marketplace_user_installs i ON s.id = i.skill_id
         WHERE i.user_id = ? AND s.tenant_id = ?`,
        [Number(userId), tid]
    );
    const userTags = new Set();
    for (const row of (installedTagsRows || [])) {
        const tags = parseJsonSafe(row.tags_json, []);
        tags.forEach((tag) => userTags.add(String(tag).toLowerCase()));
    }

    // Get popular skills not installed by user
    const { whereClause, params: tenantParams } = tenantWhere(tid, 's');
    const [popularRows] = await db.query(
        `SELECT s.id, s.name, s.description, s.tags_json, COUNT(i.id) as install_count
         FROM skill_marketplace_skills s
         LEFT JOIN skill_marketplace_user_installs i ON s.id = i.skill_id
         WHERE (${whereClause}) AND s.asset_kind = 'skill'
         GROUP BY s.id
         ORDER BY install_count DESC
         LIMIT ?`,
        [...tenantParams, safeLimit * 3]
    );

    const recommendations = [];
    for (const row of (popularRows || [])) {
        if (installedSkillIds.has(row.id)) continue;
        if (recommendations.length >= safeLimit) break;

        const tags = parseJsonSafe(row.tags_json, []);
        const matchingTags = tags.filter((tag) => userTags.has(String(tag).toLowerCase()));
        let reason = 'Popular in your organization';
        if (matchingTags.length > 0) {
            reason = `Similar to skills you use (${matchingTags.slice(0, 2).join(', ')})`;
        } else if (row.install_count > 3) {
            reason = `Used by ${row.install_count} team members`;
        }

        recommendations.push({
            id: row.id,
            name: sanitizeText(row.name),
            description: sanitizeText(row.description)?.slice(0, 100) || '',
            reason
        });
    }

    return recommendations;
};

/**
 * V3 internals for marketSync.service.js. Do not import in product code.
 */
export const __internal = {
    parseSkillsShUrl,
    runSkillsAddCommand,
    findSkillFolderFromWorkspace,
    parseManifestFromFolder,
    buildSkillZipFromFolder
};
