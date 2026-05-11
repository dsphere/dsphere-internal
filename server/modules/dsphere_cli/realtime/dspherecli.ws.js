import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { WebSocketServer } from 'ws';
import pool from '../../../db.js';
import { sendEmail } from '../../../emailService.js';
import { getLoginCodeTemplate, getActionVerificationTemplate } from '../../../templates/email.js';
import { logAction } from '../../../auditService.js';
import { getOSSClientForTenant } from '../../../utils/ossClient.js';
import * as desktopRunnerService from '../http/dspherecli.service.js';
import * as webCliRelayService from '../webcli/webCliRelay.service.js';
import { internalAppAssistantChat } from '../assistant/internalAssistantChat.service.js';
import * as agentDoorKeeperService from '../assistant/agentDoorKeeper.service.js';
import * as qaService from '../../qa/qa.service.js';
import * as productManualService from '../../product_manual/productManual.service.js';
import {
    startCliOauthRequest,
    getCliOauthRequest,
    exchangeCliOauthCode,
    buildCliOauthAuthorizeUrl
} from '../../auth/cliOauth.service.js';
import { resolveCliOauthServerBaseUrlFromHint } from '../../auth/resolveCliOauthServerBaseUrl.js';
import { resolveRolesForUser, splitPermissionsByPrefix } from '../../../config/permissions.js';
import * as extensionBridgeService from '../extension/extensionBridge.service.js';
import * as crawlHtmlSessionService from '../crawl/crawlHtmlSession.service.js';
import * as skillMarketplaceService from '../../skill_marketplace/skillMarketplace.service.js';

const REQUEST_TIMEOUT_MS = 120000;
const EMAIL_CI_COLLATION = 'utf8mb4_unicode_ci';
let usersTenantIdColumnAvailability = null;

const usersTableHasTenantIdColumn = async () => {
    if (typeof usersTenantIdColumnAvailability === 'boolean') {
        return usersTenantIdColumnAvailability;
    }
    try {
        const [rows] = await pool.query(
            `SELECT 1
             FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = 'users'
               AND COLUMN_NAME = 'tenant_id'
             LIMIT 1`
        );
        usersTenantIdColumnAvailability = rows.length > 0;
    } catch {
        usersTenantIdColumnAvailability = false;
    }
    return usersTenantIdColumnAvailability;
};

const resolveUserTenantMemberships = async (email) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail) return [];
    const hasTenantIdColumn = await usersTableHasTenantIdColumn();
    if (!hasTenantIdColumn) {
        const [legacyRows] = await pool.query(
            `SELECT u.id AS userId,
                    NULL AS tenantId,
                    NULL AS tenantName,
                    NULL AS tenantSlug,
                    NULL AS tenantLogoUrl
             FROM users u
             WHERE u.email COLLATE ${EMAIL_CI_COLLATION} = (? COLLATE ${EMAIL_CI_COLLATION})`,
            [normalizedEmail]
        );
        return legacyRows.length
            ? [{
                userId: legacyRows[0].userId,
                tenantId: null,
                tenantName: '',
                tenantSlug: '',
                tenantLogoUrl: null
            }]
            : [];
    }

    const [rows] = await pool.query(
        `SELECT u.id AS userId, u.tenant_id AS tenantId,
                t.name AS tenantName, t.slug AS tenantSlug, NULL AS tenantLogoUrl
         FROM users u
         LEFT JOIN tenants t ON BINARY t.id = BINARY u.tenant_id
         WHERE u.email COLLATE ${EMAIL_CI_COLLATION} = (? COLLATE ${EMAIL_CI_COLLATION})`,
        [normalizedEmail]
    );
    if (!rows.length) return [];
    return rows
        .filter((r) => r.tenantId !== null && r.tenantId !== undefined)
        .map((r) => ({
            userId: r.userId,
            tenantId: r.tenantId,
            tenantName: r.tenantName || r.tenantSlug || r.tenantId,
            tenantSlug: r.tenantSlug || '',
            tenantLogoUrl: r.tenantLogoUrl || null
        }));
};

const resolveExtensionPlanAiTimeoutMsForWs = () => {
    const n = Number(process.env.DSPHERE_EXTENSION_PLAN_AI_TIMEOUT_MS);
    if (Number.isFinite(n) && n >= 30_000) return Math.min(n, 600_000);
    return 240_000;
};

const resolveRequestTimeoutMs = (action) => {
    const key = String(action || '').trim();
    if (key === 'runner.cli.extension.planStep' || key === 'runner.cli.navigator.plan' || key === 'runner.cli.navigator.planAndVerify') {
        return Math.min(
            600_000,
            Math.max(REQUEST_TIMEOUT_MS, resolveExtensionPlanAiTimeoutMsForWs() + 90_000)
        );
    }
    if (key === 'upload.file.commitChunked' || key === 'upload.file.chunk' || key === 'upload.file.initChunked') {
        return 600_000;
    }
    if (key === 'runner.cli.bridge.executeBatch') {
        return Math.max(REQUEST_TIMEOUT_MS, 180_000);
    }
    return REQUEST_TIMEOUT_MS;
};

const hashPassword = (password, salt) => (
    crypto.createHash('sha256').update(`${password}${salt}`).digest('hex')
);

const sanitizePathSegment = (segment) => {
    const safe = String(segment || '')
        .trim()
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/_{2,}/g, '_');
    return safe || 'file';
};

const normalizeStoragePath = (inputPath) => {
    if (!inputPath) return '';
    const parts = String(inputPath)
        .replace(/\\/g, '/')
        .split('/')
        .map((part) => part.trim())
        .filter((part) => part && part !== '.' && part !== '..')
        .map(sanitizePathSegment);
    return parts.join('/');
};

const authLoginWithPassword = async ({ email, password }) => {
    if (!email || !password) throw new Error('Email and password are required');
    const hasTenantIdColumn = await usersTableHasTenantIdColumn();
    const tenantJoin = hasTenantIdColumn
        ? 'LEFT JOIN tenants t ON BINARY t.id = BINARY users.tenant_id'
        : '';
    const extraCols = hasTenantIdColumn
        ? ', users.tenant_id AS userTenantId, t.slug AS tenantSlug'
        : '';
    const [users] = await pool.query(
        `
        SELECT id, name, email, role_ids, avatar_url, signature, password_hash, salt, preferred_language, preferences
        ${extraCols}
        FROM users
        ${tenantJoin}
        WHERE users.email = ?
        `,
        [email]
    );
    if (!users.length) throw new Error('User not found');
    const user = users[0];
    if (!user.password_hash || !user.salt) {
        throw new Error('Password not set for this user. Use OTP login.');
    }
    const inputHash = hashPassword(password, user.salt);
    if (inputHash !== user.password_hash) throw new Error('Incorrect password');

    const userTenantId = hasTenantIdColumn && user.userTenantId != null && String(user.userTenantId).trim() !== ''
        ? String(user.userTenantId).trim()
        : null;
    const { roleNames, pageAccess, permissions } = await resolveRolesForUser(pool, user, userTenantId);
    const { uiPermissions, apiPermissions } = splitPermissionsByPrefix(permissions);
    let preferences = null;
    try {
        preferences = user.preferences
            ? (typeof user.preferences === 'string' ? JSON.parse(user.preferences) : user.preferences)
            : null;
    } catch {
        preferences = null;
    }

    logAction(String(user.id), user.name, 'LOGIN', 'System', '0', 'User logged in via Password.', 'ws');
    const tenantId = userTenantId;
    const tenantSlug = hasTenantIdColumn && user.tenantSlug ? String(user.tenantSlug).trim() : null;
    return {
        id: String(user.id),
        name: user.name,
        email: user.email,
        role: roleNames[0] || null,
        roles: roleNames,
        avatarUrl: user.avatar_url,
        signature: user.signature,
        pageAccess,
        permissions,
        uiPermissions,
        apiPermissions,
        preferred_language: user.preferred_language,
        preferences,
        tenantId,
        tenantSlug: tenantSlug || null
    };
};

const authSendCode = async ({ email, type, actionName }) => {
    if (!email) throw new Error('Email is required');
    const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    if (!users.length) throw new Error('User not found. Please contact your administrator.');
    const user = users[0];

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + (10 * 60000));
    await pool.query(
        'INSERT INTO login_codes (email, code, expires_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE code = ?, expires_at = ?',
        [email, code, expiresAt, code, expiresAt]
    );

    const html = type === 'ACTION_VERIFICATION'
        ? getActionVerificationTemplate(user.name, code, actionName)
        : getLoginCodeTemplate(user.name, code);
    const subject = type === 'ACTION_VERIFICATION'
        ? (actionName ? `[DSphere] 安全验证：${actionName}` : '[DSphere] 安全操作验证')
        : '您的 DSphere 验证码';
    await sendEmail(email, subject, html);
    return { message: 'Verification code sent' };
};

const authVerifyCode = async ({ email, code }) => {
    if (!email || !code) throw new Error('Email and code are required');
    const [rows] = await pool.query(
        'SELECT * FROM login_codes WHERE email = ? AND code = ? AND expires_at > NOW()',
        [email, code]
    );
    if (!rows.length) throw new Error('Invalid or expired code');
    await pool.query('DELETE FROM login_codes WHERE email = ?', [email]);

    const hasTenantIdColumn = await usersTableHasTenantIdColumn();
    const tenantJoin = hasTenantIdColumn
        ? 'LEFT JOIN tenants t ON BINARY t.id = BINARY users.tenant_id'
        : '';
    const extraCols = hasTenantIdColumn
        ? ', users.tenant_id AS userTenantId, t.slug AS tenantSlug'
        : '';
    const [users] = await pool.query(
        `
        SELECT id, name, email, role_ids, avatar_url AS avatarUrl, signature, preferences
        ${extraCols}
        FROM users
        ${tenantJoin}
        WHERE users.email = ?
        `,
        [email]
    );
    if (!users.length) throw new Error('User not found');
    const user = users[0];

    const userTenantId = hasTenantIdColumn && user.userTenantId != null && String(user.userTenantId).trim() !== ''
        ? String(user.userTenantId).trim()
        : null;
    const { roleNames, pageAccess, permissions } = await resolveRolesForUser(pool, user, userTenantId);
    const { uiPermissions, apiPermissions } = splitPermissionsByPrefix(permissions);
    let preferences = null;
    try {
        preferences = user.preferences
            ? (typeof user.preferences === 'string' ? JSON.parse(user.preferences) : user.preferences)
            : null;
    } catch {
        preferences = null;
    }

    logAction(String(user.id), user.name, 'LOGIN', 'System', '0', 'User logged in via OTP.', 'ws');
    const tenantId = userTenantId;
    const tenantSlug = hasTenantIdColumn && user.tenantSlug ? String(user.tenantSlug).trim() : null;
    return {
        id: String(user.id),
        name: user.name,
        email: user.email,
        role: roleNames[0] || null,
        roles: roleNames,
        avatarUrl: user.avatarUrl,
        signature: user.signature,
        pageAccess,
        permissions,
        uiPermissions,
        apiPermissions,
        preferences,
        tenantId,
        tenantSlug: tenantSlug || null
    };
};

const authGetUserByEmail = async (email, tenantId = null) => {
    const hasTenantIdColumn = await usersTableHasTenantIdColumn();
    const normalizedTenantId = String(tenantId || '').trim();
    const tenantJoin = hasTenantIdColumn
        ? 'LEFT JOIN tenants t ON BINARY t.id = BINARY u.tenant_id'
        : '';
    const extraCols = hasTenantIdColumn
        ? ', u.tenant_id AS userTenantId, t.slug AS tenantSlug'
        : '';
    const whereClause = hasTenantIdColumn && normalizedTenantId
        ? `WHERE u.email COLLATE ${EMAIL_CI_COLLATION} = (? COLLATE ${EMAIL_CI_COLLATION}) AND BINARY u.tenant_id = BINARY ?`
        : `WHERE u.email COLLATE ${EMAIL_CI_COLLATION} = (? COLLATE ${EMAIL_CI_COLLATION})`;
    const params = hasTenantIdColumn && normalizedTenantId
        ? [email, normalizedTenantId]
        : [email];
    const [users] = await pool.query(
        `
        SELECT u.id, u.name, u.email, u.role_ids, u.avatar_url AS avatarUrl, u.signature, u.preferred_language, u.preferences
        ${extraCols}
        FROM users u
        ${tenantJoin}
        ${whereClause}
        `,
        params
    );
    if (!users.length) throw new Error('User not found');
    const user = users[0];
    const resolvedTenantId = hasTenantIdColumn && user.userTenantId != null && String(user.userTenantId).trim() !== ''
        ? String(user.userTenantId).trim()
        : null;
    const { roleNames, pageAccess, permissions } = await resolveRolesForUser(pool, user, resolvedTenantId);
    const { uiPermissions, apiPermissions } = splitPermissionsByPrefix(permissions);
    let preferences = null;
    try {
        preferences = user.preferences
            ? (typeof user.preferences === 'string' ? JSON.parse(user.preferences) : user.preferences)
            : null;
    } catch {
        preferences = null;
    }
    const tenantSlug = hasTenantIdColumn && user.tenantSlug ? String(user.tenantSlug).trim() : null;
    return {
        id: String(user.id),
        name: user.name,
        email: user.email,
        role: roleNames[0] || null,
        roles: roleNames,
        avatarUrl: user.avatarUrl,
        signature: user.signature,
        pageAccess,
        permissions,
        uiPermissions,
        apiPermissions,
        preferred_language: user.preferred_language || 'en',
        preferences,
        tenantId: resolvedTenantId,
        tenantSlug: tenantSlug || null
    };
};

const authOauthStart = async ({
    state,
    redirectUri,
    codeChallenge,
    codeChallengeMethod = 'S256',
    serverBaseUrl
}) => {
    const startResult = startCliOauthRequest({
        state,
        redirectUri,
        codeChallenge,
        codeChallengeMethod
    });
    const baseUrl = resolveCliOauthServerBaseUrlFromHint(serverBaseUrl);
    if (!baseUrl) throw new Error('serverBaseUrl is required');
    const authorizeUrl = buildCliOauthAuthorizeUrl({
        serverBaseUrl: baseUrl,
        state: startResult.state
    });
    return {
        state: startResult.state,
        authorizeUrl,
        expiresAt: new Date(startResult.expiresAt).toISOString()
    };
};

const authOauthExchange = async ({ state, code, codeVerifier, tenantId = null }) => {
    const normalizedState = String(state || '').trim();
    const pendingRequest = getCliOauthRequest(normalizedState);
    const pendingEmail = String(pendingRequest?.email || '').trim().toLowerCase();
    const pendingTenantId = String(pendingRequest?.tenantId || '').trim() || null;
    const selectedTenantId = String(tenantId || '').trim() || null;

    // If OAuth approval did not embed tenant and user has multiple memberships,
    // ask CLI to choose tenant first, then retry exchange with tenantId.
    if (!pendingTenantId && pendingEmail) {
        const memberships = await resolveUserTenantMemberships(pendingEmail);
        const eligibleTenantIds = memberships.map((m) => String(m.tenantId || '').trim()).filter(Boolean);
        if (selectedTenantId) {
            if (eligibleTenantIds.length > 0 && !eligibleTenantIds.includes(selectedTenantId)) {
                throw new Error('Chosen tenant is not in the eligible list');
            }
            if (pendingRequest) {
                pendingRequest.tenantId = selectedTenantId;
            }
        }
        if (memberships.length > 1) {
            if (selectedTenantId) {
                // Tenant chosen, continue with exchange.
            } else {
            return {
                requiresTenantSelection: true,
                code: 'TENANT_SELECTION_REQUIRED',
                tenants: memberships.map((m) => ({
                    id: m.tenantId,
                    name: m.tenantName,
                    slug: m.tenantSlug,
                    logoUrl: m.tenantLogoUrl
                }))
            };
            }
        }
    }

    const { email, tenantId: resolvedTenantId } = exchangeCliOauthCode({ state, code, codeVerifier });
    const user = await authGetUserByEmail(email, resolvedTenantId);
    logAction(String(user.id), user.name, 'LOGIN', 'System', '0', 'User logged in via OAuth CLI.', 'ws');
    return user;
};

const uploadBufferToOss = async ({ fileName, buffer, folder = 'uploads', storagePath, tenantId = null }) => {
    if (!fileName) throw new Error('fileName is required');
    if (!buffer || !Buffer.isBuffer(buffer)) throw new Error('buffer is required');
    const client = await getOSSClientForTenant(tenantId);
    if (!client) {
        throw new Error('OSS storage not configured');
    }
    const sanitizedFolder = sanitizePathSegment(folder);
    const ext = fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.')) : '';
    const baseNameRaw = ext ? fileName.slice(0, -ext.length) : fileName;
    const baseName = baseNameRaw.replace(/[^a-zA-Z0-9-_]/g, '') || 'file';
    const normalizedStoragePath = normalizeStoragePath(storagePath);
    const generatedPath = `${sanitizedFolder}/${Date.now()}-${baseName}${ext}`;
    let targetPath = normalizedStoragePath || generatedPath;
    if (!targetPath.includes('.') && ext) targetPath = `${targetPath}${ext}`;
    await client.put(targetPath, buffer, {
        headers: {
            'x-oss-object-acl': 'private'
        }
    });
    const signedUrl = client.signatureUrl(targetPath, {
        expires: 604800,
        method: 'GET',
        response: { 'content-disposition': 'inline' }
    });
    const url = signedUrl.startsWith('http://') ? signedUrl.replace('http://', 'https://') : signedUrl;
    const ossUrl = `https://${client.options.bucket}.${client.options.region}.aliyuncs.com/${targetPath}`;
    return {
        url,
        filePath: targetPath,
        ossUrl,
        fileName,
        fileSize: buffer.length
    };
};

const uploadFileToOss = ({ fileName, fileContentBase64, folder = 'uploads', storagePath, tenantId = null }) => {
    if (!fileContentBase64) throw new Error('fileContentBase64 is required');
    const buffer = Buffer.from(fileContentBase64, 'base64');
    return uploadBufferToOss({ fileName, buffer, folder, storagePath, tenantId });
};

const CHUNK_UPLOAD_IDLE_MS = 60_000;
const DEFAULT_SERVER_CHUNK_SIZE = 512_000;
/** @type {Map<string, { filePath: string, nextChunkIndex: number, chunkSizeBytes: number, lastTouch: number }>} */
const chunkUploadSessions = new Map();

const pruneStaleChunkUploads = () => {
    const now = Date.now();
    for (const [uploadId, session] of chunkUploadSessions.entries()) {
        if (now - session.lastTouch <= CHUNK_UPLOAD_IDLE_MS) continue;
        try {
            fs.rmSync(path.dirname(session.filePath), { recursive: true, force: true });
        } catch {
            // ignore
        }
        chunkUploadSessions.delete(uploadId);
    }
};

const cleanupChunkSession = (uploadId) => {
    const session = chunkUploadSessions.get(uploadId);
    if (!session) return;
    try {
        fs.rmSync(path.dirname(session.filePath), { recursive: true, force: true });
    } catch {
        // ignore
    }
    chunkUploadSessions.delete(uploadId);
};

const initChunkedUpload = ({ chunkSizeBytes } = {}) => {
    pruneStaleChunkUploads();
    const n = Number(chunkSizeBytes);
    const size = Number.isFinite(n) && n >= 16_384 && n <= 8_388_608 ? Math.floor(n) : DEFAULT_SERVER_CHUNK_SIZE;
    const uploadId = crypto.randomUUID();
    const dir = path.join(os.tmpdir(), `dsphere-upload-${uploadId}`);
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, 'payload.bin');
    fs.writeFileSync(filePath, Buffer.alloc(0));
    chunkUploadSessions.set(uploadId, {
        filePath,
        nextChunkIndex: 0,
        chunkSizeBytes: size,
        lastTouch: Date.now()
    });
    return { uploadId, chunkSizeBytes: size };
};

const appendChunkedUpload = ({ uploadId, chunkIndex, chunkBase64 } = {}) => {
    pruneStaleChunkUploads();
    const id = String(uploadId || '').trim();
    if (!id) throw new Error('uploadId is required');
    if (chunkBase64 == null || chunkBase64 === '') throw new Error('chunkBase64 is required');
    const session = chunkUploadSessions.get(id);
    if (!session) throw new Error('Unknown or expired uploadId');
    const idx = Number(chunkIndex);
    if (!Number.isFinite(idx) || idx < 0 || Math.floor(idx) !== idx) {
        throw new Error('chunkIndex must be a non-negative integer');
    }
    if (idx !== session.nextChunkIndex) {
        throw new Error(`Invalid chunk sequence: expected ${session.nextChunkIndex}, got ${idx}`);
    }
    let chunkBuf;
    try {
        chunkBuf = Buffer.from(String(chunkBase64), 'base64');
    } catch {
        throw new Error('chunkBase64 is invalid');
    }
    if (chunkBuf.length > session.chunkSizeBytes + 1024) {
        throw new Error('chunk exceeds negotiated chunkSizeBytes');
    }
    session.lastTouch = Date.now();
    fs.appendFileSync(session.filePath, chunkBuf);
    session.nextChunkIndex = idx + 1;
    return { bytesAppended: chunkBuf.length, nextChunkIndex: session.nextChunkIndex };
};

const commitChunkedUpload = async ({ uploadId, fileName, folder = 'uploads', storagePath, tenantId = null } = {}) => {
    pruneStaleChunkUploads();
    const id = String(uploadId || '').trim();
    if (!id) throw new Error('uploadId is required');
    if (!fileName) throw new Error('fileName is required');
    const session = chunkUploadSessions.get(id);
    if (!session) throw new Error('Unknown or expired uploadId');
    session.lastTouch = Date.now();
    let buffer;
    try {
        buffer = fs.readFileSync(session.filePath);
    } catch (err) {
        cleanupChunkSession(id);
        throw err;
    }
    try {
        const result = await uploadBufferToOss({ fileName, buffer, folder, storagePath, tenantId });
        return result;
    } finally {
        cleanupChunkSession(id);
    }
};

const toNullableTrimmedString = (value) => {
    if (value == null) return null;
    const normalized = String(value).trim();
    return normalized || null;
};

const resolveWsTenantContext = async (payload = {}, meta = {}) => {
    const explicitTenantId = toNullableTrimmedString(payload?.tenantId)
        || toNullableTrimmedString(meta?.tenantId);
    if (explicitTenantId) {
        return { tenantId: explicitTenantId, userId: toNullableTrimmedString(payload?.userId) || toNullableTrimmedString(meta?.userId) };
    }

    const userId = toNullableTrimmedString(payload?.userId)
        || toNullableTrimmedString(meta?.userId);
    if (!userId) return { tenantId: null, userId: null };

    try {
        const [rows] = await pool.query(
            'SELECT tenant_id FROM users WHERE id = ? LIMIT 1',
            [userId]
        );
        const tenantId = toNullableTrimmedString(rows?.[0]?.tenant_id);
        return { tenantId, userId };
    } catch {
        return { tenantId: null, userId };
    }
};

const ACTION_HANDLERS = {
    'runner.heartbeat': async ({ payload, tenantId, userId }) => (
        desktopRunnerService.upsertRunnerHeartbeat(payload || {}, payload?.userId || userId || null, tenantId)
    ),
    'runner.jobs.leaseNext': async ({ payload, tenantId }) => {
        const job = await desktopRunnerService.leaseNextRunJob(payload || {}, tenantId);
        return { job: job || null };
    },
    'runner.config.get': async ({ payload, tenantId }) => (
        desktopRunnerService.getRunnerConfig(payload?.userId || null, { hostOs: payload?.hostOs || null }, tenantId)
    ),
    'runner.config.upsert': async ({ payload, tenantId }) => (
        desktopRunnerService.upsertRunnerConfig(payload || {}, payload?.userId || null, tenantId)
    ),
    'runner.localProjects.list': async ({ payload, tenantId }) => (
        desktopRunnerService.getRunnerLocalProjects(payload?.userId || null, tenantId)
    ),
    'runner.vibeCodeAgents.syncDetected': async ({ payload }) => (
        desktopRunnerService.syncDetectedVibeCodeAgents(payload || {}, payload?.userId || null)
    ),
    'runner.manualJobs.create': async ({ payload }) => (
        productManualService.createManualJob(payload || {}, payload?.userId || null)
    ),
    'runner.manualJobs.list': async ({ payload }) => (
        productManualService.listManualJobs(payload || {})
    ),
    'runner.manualJobs.get': async ({ payload }) => (
        productManualService.getManualJobById(payload?.jobId || null)
    ),
    'runner.manualJobs.leaseNext': async ({ payload }) => (
        productManualService.leaseNextManualJob(payload || {})
    ),
    'runner.manualJobs.updateStatus': async ({ payload }) => (
        productManualService.updateManualJobStatus(payload || {})
    ),
    'runner.manualJobs.complete': async ({ payload }) => (
        productManualService.upsertManualDocumentFromJob(payload || {})
    ),
    'runner.manualJobs.fail': async ({ payload }) => (
        productManualService.failManualJob(payload || {})
    ),
    'runner.manuals.latest': async ({ payload }) => (
        productManualService.getLatestApprovedProductManual(payload || {})
    ),
    'runner.ruleScanJobs.leaseNext': async ({ payload }) => (
        desktopRunnerService.leaseNextRunnerRuleScanJob(payload || {})
    ),
    'runner.ruleScanJobs.complete': async ({ payload }) => (
        desktopRunnerService.completeRunnerRuleScanJob(payload || {})
    ),
    'runner.ruleScanJobs.fail': async ({ payload }) => (
        desktopRunnerService.failRunnerRuleScanJob(payload || {})
    ),
    'runner.aiModels.active': async ({ tenantId }) => (
        desktopRunnerService.getActiveAiModelSummaries(tenantId)
    ),
    'runner.aiModels.active.withSecrets': async ({ tenantId }) => (
        desktopRunnerService.getActiveAiModelRuntimeSecrets(tenantId)
    ),
    'runner.cli.task.classify': async ({ payload }) => (
        desktopRunnerService.classifyCliAutomationTask(payload || {})
    ),
    'runner.cli.crawl.strategy': async ({ payload, tenantId }) => (
        desktopRunnerService.planCrawlStrategy(payload || {}, tenantId)
    ),
    'runner.cli.unknownCommand.plan': async ({ payload, tenantId }) => (
        desktopRunnerService.planUnknownCliCommand(payload || {}, tenantId)
    ),
    'runner.cli.code.plan': async ({ payload, tenantId }) => (
        desktopRunnerService.planCodeCliCommand(payload || {}, tenantId)
    ),
    'runner.cli.terminal.plan': async ({ payload, tenantId }) => (
        desktopRunnerService.planTerminalCliCommand(payload || {}, tenantId)
    ),
    'runner.cli.filesystem.plan': async ({ payload, tenantId }) => (
        desktopRunnerService.planFilesystemCliCommand(payload || {}, tenantId)
    ),
    'runner.cli.domCleaner.convert': async ({ payload, tenantId }) => (
        desktopRunnerService.planDomCleanerMarkdown(payload || {}, tenantId)
    ),
    'runner.cli.browser.plan': async ({ payload, tenantId }) => (
        desktopRunnerService.planBrowserAutomationTask(payload || {}, tenantId)
    ),
    'runner.cli.browser.script': async ({ payload, tenantId }) => (
        desktopRunnerService.generateBrowserAutomationScript(payload || {}, tenantId)
    ),
    'runner.cli.browser.step': async ({ payload, tenantId }) => (
        desktopRunnerService.decideBrowserAutomationStep(payload || {}, tenantId)
    ),
    'runner.cli.extension.planStep': async ({ payload, tenantId }) => (
        desktopRunnerService.planExtensionAutomationStep(payload || {}, tenantId)
    ),
    'runner.cli.navigator.plan': async ({ payload, tenantId }) => (
        desktopRunnerService.planNavigatorStep(payload || {}, tenantId)
    ),
    'runner.cli.navigator.plan.stream': 'STREAMING_HANDLER',
    'runner.cli.navigator.verify': async ({ payload, tenantId }) => (
        desktopRunnerService.verifyNavigatorStep(payload || {}, tenantId)
    ),
    'runner.cli.navigator.planAndVerify': async ({ payload, tenantId }) => (
        desktopRunnerService.planAndVerifyNavigatorStep(payload || {}, tenantId)
    ),
    'runner.cli.memory.get': async ({ payload }) => (
        desktopRunnerService.queryCliMemoryItems(payload || {}, payload?.userId || null)
    ),
    'runner.cli.memory.save': async ({ payload }) => (
        desktopRunnerService.ingestCliMemoryItems(payload || {}, payload?.userId || null)
    ),
    'runner.cli.memory.hints': async ({ payload }) => (
        desktopRunnerService.queryCliMemoryHints(payload || {})
    ),
    'runner.cli.memory.feedback': async ({ payload }) => (
        desktopRunnerService.upsertCliMemoryFeedback(payload || {}, payload?.reviewerId || null)
    ),
    'runner.cli.memory.syncBatch': async ({ payload }) => (
        desktopRunnerService.syncCliMemoryBatch(payload || {}, payload?.userId || null)
    ),
    'runner.cli.memory.cacheSync': async ({ payload }) => {
        const cliMemoryCacheService = await import('../memory/cliMemoryCache.service.js');
        return cliMemoryCacheService.syncCacheEntries(payload || {});
    },
    'runner.cli.memory.cachePull': async ({ payload }) => {
        const cliMemoryCacheService = await import('../memory/cliMemoryCache.service.js');
        return cliMemoryCacheService.pullCacheEntries(payload || {});
    },
    'runner.cli.memory.eraseRequest': async ({ payload }) => (
        desktopRunnerService.requestCliMemoryErase(payload || {})
    ),
    'runner.cli.memory.eraseConfirm': async ({ payload }) => (
        desktopRunnerService.confirmCliMemoryErase(payload || {})
    ),
    'runner.cli.embedding.generate': async ({ payload, tenantId }) => {
        const embeddingService = await import('../memory/embedding.service.js');
        return embeddingService.generateEmbeddings(
            payload?.texts || [],
            { model: payload?.model, dimensions: payload?.dimensions, tenantId }
        );
    },
    'runner.cli.skills.match': async ({ payload, tenantId }) => (
        desktopRunnerService.matchCliSkillsForGoal(payload || {}, payload?.userId || null, tenantId)
    ),
    'runner.cli.skills.create': async ({ payload, tenantId }) => (
        desktopRunnerService.createCliSkillPackage(payload || {}, tenantId)
    ),
    'runner.cli.skills.list': async ({ payload, tenantId }) => {
        const { search, limit, offset } = payload || {};
        return skillMarketplaceService.listSkills({
            userId: payload?.userId,
            search,
            limit: Number(limit) || 50,
            offset: Number(offset) || 0,
            tenantId
        });
    },
    'runner.cli.skills.install': async ({ payload, tenantId, userId }) => {
        const skillId = String(payload?.skillId || '').trim();
        if (!skillId) throw new Error('skillId is required');
        const actorUserId = payload?.userId || userId;
        if (!actorUserId) throw new Error('userId is required');
        return skillMarketplaceService.installSkillForUser(skillId, { userId: actorUserId, tenantId });
    },
    'runner.cli.skills.uninstall': async ({ payload, userId }) => {
        const skillId = String(payload?.skillId || '').trim();
        if (!skillId) throw new Error('skillId is required');
        const actorUserId = payload?.userId || userId;
        if (!actorUserId) throw new Error('userId is required');
        return skillMarketplaceService.uninstallSkillForUser(skillId, { userId: actorUserId });
    },
    'runner.cli.skills.my': async ({ payload, tenantId, userId }) => {
        const actorUserId = payload?.userId || userId;
        if (!actorUserId) throw new Error('userId is required');
        return skillMarketplaceService.listMyInstalls({ userId: actorUserId, tenantId });
    },
    'runner.cli.skills.info': async ({ payload, tenantId, userId }) => {
        const skillId = String(payload?.skillId || '').trim();
        if (!skillId) throw new Error('skillId is required');
        const actorUserId = payload?.userId || userId;
        return skillMarketplaceService.getSkillById(skillId, { userId: actorUserId, tenantId });
    },
    'runner.internal.appAssistant.chat': async ({ payload }) => internalAppAssistantChat(payload || {}),
    'runner.webCliRelay.leaseNext': async ({ payload }) => {
        const job = await webCliRelayService.leaseNextRunnerWebCliRelayJob(payload || {});
        return { job: job || null };
    },
    'runner.webCliRelay.complete': async ({ payload }) => (
        webCliRelayService.completeRunnerWebCliRelayJob(payload || {})
    ),
    'runner.webCliRelay.fail': async ({ payload }) => (
        webCliRelayService.failRunnerWebCliRelayJob(payload || {})
    ),
    'runner.webCliRelay.appendLog': async ({ payload }) => (
        webCliRelayService.appendRunnerWebCliRelayLog(payload || {})
    ),
    'runner.webCliRelay.get': async ({ payload }) => (
        webCliRelayService.getRunnerWebCliRelayJobByIdForUser(payload || {})
    ),
    'runner.webCliRelay.cancel': async ({ payload }) => (
        webCliRelayService.cancelRunnerWebCliRelayJobForUser(payload || {})
    ),
    'runner.webCliRelay.requestConfirmation': async ({ payload }) => (
        webCliRelayService.requestRelayConfirmation(payload || {})
    ),
    'runner.webCliRelay.getConfirmationStatus': async ({ payload }) => (
        webCliRelayService.getRelayConfirmationStatus(payload || {})
    ),
    'runner.runs.complete': async ({ payload }) => {
        const runId = String(payload?.runId || '').trim();
        if (!runId) throw new Error('runId is required');
        const tenantId = payload?.tenantId || null;
        return qaService.completeRunJob(runId, payload?.data || {}, tenantId);
    },
    'runner.runs.addArtifact': async ({ payload }) => {
        const runId = String(payload?.runId || '').trim();
        if (!runId) throw new Error('runId is required');
        const tenantId = payload?.tenantId || null;
        return qaService.addRunArtifact(runId, payload?.data || {}, tenantId);
    },
    'upload.file': async ({ payload }) => uploadFileToOss(payload || {}),
    'upload.file.initChunked': async ({ payload }) => initChunkedUpload(payload || {}),
    'upload.file.chunk': async ({ payload }) => appendChunkedUpload(payload || {}),
    'upload.file.commitChunked': async ({ payload }) => commitChunkedUpload(payload || {}),
    'auth.login': async ({ payload }) => authLoginWithPassword(payload || {}),
    'auth.sendCode': async ({ payload }) => authSendCode(payload || {}),
    'auth.verifyCode': async ({ payload }) => authVerifyCode(payload || {}),
    'auth.oauth.start': async ({ payload }) => authOauthStart(payload || {}),
    'auth.oauth.exchange': async ({ payload }) => authOauthExchange(payload || {}),
    'agent.doorkeeper.session.open': async ({ payload }) => (
        agentDoorKeeperService.doorkeeperSessionOpen(payload || {})
    ),
    'agent.doorkeeper.session.get': async ({ payload }) => (
        agentDoorKeeperService.doorkeeperSessionGet(payload || {})
    ),
    'agent.doorkeeper.work.enqueue': async ({ payload }) => (
        agentDoorKeeperService.doorkeeperWorkEnqueue(payload || {})
    ),
    'agent.doorkeeper.ai.invoke': async ({ payload }) => (
        agentDoorKeeperService.doorkeeperAiInvoke(payload || {})
    ),
    'agent.doorkeeper.agent.report': async ({ payload }) => (
        agentDoorKeeperService.doorkeeperAgentReport(payload || {})
    ),
    'agent.doorkeeper.directive.poll': async ({ payload }) => (
        agentDoorKeeperService.doorkeeperDirectivePoll(payload || {})
    ),
    'agent.doorkeeper.directive.ack': async ({ payload }) => (
        agentDoorKeeperService.doorkeeperDirectiveAck(payload || {})
    ),
    'runner.cli.bridge.executeAction': async ({ payload }) => {
        const result = await extensionBridgeService.executeActionDirect(payload?.action, payload?.userId, { tabUrl: payload?.tabUrl });
        return result;
    },
    'runner.cli.bridge.executeBatch': async ({ payload }) => {
        const actions = Array.isArray(payload?.actions) ? payload.actions : [];
        const batchTabUrl = payload?.tabUrl || null;
        const hasSequentialDeps = actions.some(a => a?.dependsOnPrevious === true);
        if (!hasSequentialDeps && actions.length > 1) {
            const settled = await Promise.allSettled(
                actions.map(action => {
                    const actionTabUrl = action?.tabUrl || batchTabUrl;
                    return extensionBridgeService.executeActionDirect(action, payload?.userId, actionTabUrl ? { tabUrl: actionTabUrl } : undefined);
                })
            );
            return {
                results: settled.map(s => s.status === 'fulfilled' ? s.value : { status: 'failed', error: s.reason?.message || 'batch_action_failed' })
            };
        }
        const results = [];
        for (const action of actions) {
            const actionTabUrl = action?.tabUrl || batchTabUrl;
            const result = await extensionBridgeService.executeActionDirect(action, payload?.userId, actionTabUrl ? { tabUrl: actionTabUrl } : undefined);
            results.push(result);
        }
        return { results };
    },
    'runner.cli.crawl-html.awaitPage': 'AWAIT_PAGE_HANDLER',
    'ws.ping': async () => ({ pong: true, now: new Date().toISOString() })
};

const classifyErrorCode = (error) => {
    const message = String(error?.message || '');
    const badRequestMessages = new Set([
        'machineName is required',
        'runnerAgentId is required',
        'userId is required',
        'runId is required',
        'Email is required',
        'Email and code are required',
        'Email and password are required',
        'state is required',
        'codeChallenge is required',
        'code and codeVerifier are required',
        'serverBaseUrl is required',
        'redirectUri must be a valid URL',
        'redirectUri protocol must be http, https, or chrome-extension',
        'redirectUri must be localhost, chrome-extension, or chromiumapp callback',
        'Unsupported codeChallengeMethod',
        'fileName is required',
        'fileContentBase64 is required',
        'buffer is required',
        'Unknown or expired uploadId',
        'chunkIndex must be a non-negative integer',
        'Invalid chunk sequence',
        'chunkBase64 is required',
        'chunk exceeds negotiated chunkSizeBytes',
        'chunkBase64 is invalid',
        'goal is required',
        'userId is required',
        'message or messages is required',
        'clientRequestId is required',
        'clientRequestId is too long',
        'jobId is required',
        'action is required'
    ]);
    if (badRequestMessages.has(message)) return 'bad_request';
    if (/not found/i.test(message)) return 'not_found';
    if (/invalid|expired|incorrect|failed|required/i.test(message)) return 'bad_request';
    return 'internal_error';
};

export const attachDspherecliWebSocketServer = ({ httpServer: _httpServer }) => {
    // FU-T5H-05: this server hosts two WebSocketServer instances on the same
    // httpServer (this one + /ws/dsphere from dspherecli.orchestrator.ws.js).
    // Using `{ server, path }` makes each wss register its own `upgrade`
    // listener on httpServer; for any incoming upgrade BOTH wss run their
    // path check, and the one whose path does not match writes
    // `HTTP/1.1 400 Bad Request` to the same TCP socket the matching wss
    // already responded `101 Switching Protocols` on. The cli receiver then
    // parses the leading `H` (0x48) as the next ws frame and throws
    // `RangeError: Invalid WebSocket frame: RSV1 must be clear`.
    //
    // Fix: build the wss in `noServer` mode and let the central upgrade
    // dispatcher in server/index.js route by path so only the matching wss
    // ever touches the socket.
    const wss = new WebSocketServer({ noServer: true });

    wss.on('connection', (socket) => {
        socket.isAlive = true;
        socket.on('pong', () => { socket.isAlive = true; });

        socket.on('message', async (raw) => {
            let message = null;
            try {
                message = JSON.parse(String(raw || '{}'));
            } catch {
                socket.send(JSON.stringify({
                    id: null,
                    ok: false,
                    error: 'Invalid JSON payload',
                    code: 'bad_request'
                }));
                return;
            }

            const id = message?.id ?? null;
            const action = String(message?.action || '').trim();
            if (!action) {
                socket.send(JSON.stringify({
                    id,
                    ok: false,
                    error: 'action is required',
                    code: 'bad_request'
                }));
                return;
            }

            const handler = ACTION_HANDLERS[action];
            if (!handler) {
                socket.send(JSON.stringify({
                    id,
                    ok: false,
                    error: `Unsupported action: ${action}`,
                    code: 'not_supported'
                }));
                return;
            }

            const timeout = setTimeout(() => {
                if (socket.readyState === 1) {
                    socket.send(JSON.stringify({
                        id,
                        ok: false,
                        error: `Action timed out: ${action}`,
                        code: 'timeout'
                    }));
                }
            }, resolveRequestTimeoutMs(action));

            if (handler === 'STREAMING_HANDLER') {
                try {
                    const streamPayload = message?.payload || {};
                    const streamMeta = message?.meta || {};
                    const { tenantId: streamResolvedTenantId } = await resolveWsTenantContext(streamPayload, streamMeta);
                    const streamStickyTenantId = toNullableTrimmedString(socket.dsphereTenantId);
                    const streamTenantId = streamResolvedTenantId || streamStickyTenantId || null;
                    if (streamTenantId && !streamStickyTenantId) {
                        socket.dsphereTenantId = streamTenantId;
                    }
                    const streamGen = desktopRunnerService.planNavigatorStepStreaming(streamPayload, streamTenantId);
                    let finalData = null;
                    for await (const event of streamGen) {
                        if (socket.readyState !== 1) break;
                        if (event.type === 'complete') {
                            finalData = event.data;
                        } else {
                            socket.send(JSON.stringify({ id, ok: true, stream: true, event }));
                        }
                    }
                    clearTimeout(timeout);
                    if (socket.readyState === 1) {
                        socket.send(JSON.stringify({ id, ok: true, data: finalData }));
                    }
                } catch (error) {
                    clearTimeout(timeout);
                    if (socket.readyState === 1) {
                        socket.send(JSON.stringify({ id, ok: false, error: String(error?.message || 'Unknown error'), code: classifyErrorCode(error) }));
                    }
                }
                return;
            }

            if (handler === 'AWAIT_PAGE_HANDLER') {
                const p = message?.payload || {};
                const sessionId = String(p.sessionId || '').trim();
                const targetUrl = p.targetUrl ? String(p.targetUrl).trim() : null;
                const awaitTimeoutMs = Math.min(Number(p.timeoutMs) || 30000, 60000);

                const reply = (data) => {
                    clearTimeout(timeout);
                    if (socket.readyState === 1) {
                        socket.send(JSON.stringify({ id, ok: true, data }));
                    }
                };
                const replyError = (msg, code) => {
                    clearTimeout(timeout);
                    if (socket.readyState === 1) {
                        socket.send(JSON.stringify({ id, ok: false, error: msg, code }));
                    }
                };

                if (!sessionId) { replyError('sessionId is required', 'bad_request'); return; }

                try {
                    const { pending } = crawlHtmlSessionService.getPendingPages(
                        { sessionId },
                        { userId: p.userId || message?.meta?.userId || 'system' }
                    );
                    const match = targetUrl
                        ? pending.find(pg => pg.url === targetUrl)
                        : pending[0];
                    if (match) { reply({ page: match }); return; }
                } catch { /* session may not exist yet; fall through to listen */ }

                const eventKey = `session:${sessionId}`;
                let settled = false;
                const onPage = (pageData) => {
                    if (settled) return;
                    if (targetUrl && pageData.url !== targetUrl) return;
                    settled = true;
                    clearTimeout(awaitTimer);
                    socket.removeListener('close', onClose);
                    reply({ page: pageData });
                };
                const cleanup = () => {
                    if (!settled) {
                        settled = true;
                        crawlHtmlSessionService.pageIngestEmitter.removeListener(eventKey, onPage);
                    }
                };
                const awaitTimer = setTimeout(() => {
                    cleanup();
                    reply({ page: null });
                }, awaitTimeoutMs);
                const onClose = () => { cleanup(); clearTimeout(awaitTimer); };
                socket.on('close', onClose);
                crawlHtmlSessionService.pageIngestEmitter.on(eventKey, onPage);
                return;
            }

            try {
                const payload = message?.payload || {};
                const meta = message?.meta || {};
                const { tenantId: resolvedTenantId, userId } = await resolveWsTenantContext(payload, meta);
                const stickyTenantId = toNullableTrimmedString(socket.dsphereTenantId);
                const tenantId = resolvedTenantId || stickyTenantId || null;
                if (tenantId && !stickyTenantId) {
                    socket.dsphereTenantId = tenantId;
                }
                const payloadWithTenant = (
                    tenantId
                        ? { ...payload, tenantId: payload?.tenantId || tenantId }
                        : payload
                );
                const data = await handler({
                    payload: payloadWithTenant,
                    meta,
                    tenantId,
                    userId
                });
                clearTimeout(timeout);
                if (socket.readyState === 1) {
                    socket.send(JSON.stringify({
                        id,
                        ok: true,
                        data: data ?? null
                    }));
                }
            } catch (error) {
                clearTimeout(timeout);
                if (socket.readyState === 1) {
                    socket.send(JSON.stringify({
                        id,
                        ok: false,
                        error: String(error?.message || 'Unknown error'),
                        code: classifyErrorCode(error)
                    }));
                }
            }
        });
    });

    const interval = setInterval(() => {
        for (const socket of wss.clients) {
            if (!socket.isAlive) {
                socket.terminate();
                continue;
            }
            socket.isAlive = false;
            socket.ping();
        }
    }, 30000);

    wss.on('close', () => {
        clearInterval(interval);
    });

    return wss;
};
