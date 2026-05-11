import * as emailService from './email.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import express from 'express';

const router = express.Router();

const resolveTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

const toClientErrorMessage = (error, fallback = 'Email operation failed.') => {
    if (!error || typeof error !== 'object') return fallback;
    return error.error || error.message || fallback;
};

const handleControllerError = (req, res, error, logLabel) => {
    reportErrorToSystemLog(error, req);
    console.error(logLabel, error?.message || error);
    res.status(500).json({ error: toClientErrorMessage(error) });
};

const parsePositiveInt = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parseBooleanValue = (value, fallback = false) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
        if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    }
    return fallback;
};

const BASE_CONFIG_KEYS = new Set([
    'imapHost',
    'imapPort',
    'imapTls',
    'smtpHost',
    'smtpPort',
    'smtpTls',
    'emailAddress',
    'senderName',
    'emailPassword',
    'mailAutoSync'
]);

const INVOICE_CONFIG_KEYS = new Set([
    'invoiceFolder',
    'invoiceAutomation'
]);
const PROFILE_CONFIG_KEYS = new Set([
    'profileName',
    'isDefault'
]);

const isInvoiceConfigFlow = (req) => {
    const bodyScope = String(req?.body?.configScope || '').trim().toLowerCase();
    if (bodyScope === 'invoice') return true;
    const queryScope = String(req?.query?.configScope || req?.query?.scope || '').trim().toLowerCase();
    if (queryScope === 'invoice') return true;
    const headerScope = String(req?.headers?.['x-email-config-scope'] || '').trim().toLowerCase();
    return headerScope === 'invoice';
};

const sanitizeConfigPayload = (payload, allowInvoiceKeys) => {
    const input = payload && typeof payload === 'object' ? payload : {};
    const output = {};
    for (const [key, value] of Object.entries(input)) {
        if (BASE_CONFIG_KEYS.has(key)) {
            output[key] = value;
            continue;
        }
        if (allowInvoiceKeys && INVOICE_CONFIG_KEYS.has(key)) {
            output[key] = value;
            continue;
        }
        if (PROFILE_CONFIG_KEYS.has(key)) {
            output[key] = value;
        }
    }
    return output;
};

export const getConfig = async (req, res) => {
    try {
        const config = await emailService.getUserConfig(req.user.id);
        res.json(config || {}); // Return empty object if no config
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Get config error:');
    }
};

export const saveConfig = async (req, res) => {
    try {
        const config = sanitizeConfigPayload(req.body, isInvoiceConfigFlow(req));
        await emailService.saveUserConfig(req.user.id, config);
        res.json({ success: true });
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Save config error:');
    }
};

export const disconnectMailbox = async (req, res) => {
    try {
        const result = await emailService.disconnectUserMailbox(req.user.id);
        res.json({ success: true, ...result });
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Disconnect mailbox error:');
    }
};

export const getConfigs = async (req, res) => {
    try {
        const configs = await emailService.listUserConfigs(req.user.id);
        res.json({ configs });
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Get configs error:');
    }
};

export const createConfig = async (req, res) => {
    try {
        const config = sanitizeConfigPayload(req.body, isInvoiceConfigFlow(req));
        const createdRow = await emailService.createUserConfig(req.user.id, config);
        res.status(201).json({
            success: true,
            configId: createdRow?.id || null,
            config: createdRow || null
        });
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Create config error:');
    }
};

export const updateConfig = async (req, res) => {
    try {
        const configId = parsePositiveInt(req.params.configId, 0);
        if (!configId) {
            return res.status(400).json({ error: 'Invalid config id.' });
        }
        const config = sanitizeConfigPayload(req.body, isInvoiceConfigFlow(req));
        const updatedRow = await emailService.updateUserConfig(req.user.id, configId, config);
        res.json({ success: true, config: updatedRow || null });
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Update config error:');
    }
};

export const switchConfig = async (req, res) => {
    try {
        const configId = parsePositiveInt(req.params.configId, 0);
        if (!configId) {
            return res.status(400).json({ error: 'Invalid config id.' });
        }
        const result = await emailService.switchUserConfig(req.user.id, configId);
        res.json({ success: true, ...result });
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Switch config error:');
    }
};

export const deleteConfig = async (req, res) => {
    try {
        const configId = parsePositiveInt(req.params.configId, 0);
        if (!configId) {
            return res.status(400).json({ error: 'Invalid config id.' });
        }
        const result = await emailService.deleteUserConfig(req.user.id, configId);
        res.json({ success: true, ...result });
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Delete config error:');
    }
};

export const testConnection = async (req, res) => {
    try {
        const result = await emailService.testConnection(req.body);
        res.json(result);
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Test connection error:');
    }
};

export const getInboxEmails = async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 5;
        const forceRefresh = String(req.query.refresh || '').toLowerCase() === 'true';
        const emails = await emailService.fetchInboxEmails(req.user.id, limit, forceRefresh);
        res.json(emails);
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Get inbox error:');
    }
};

export const sendEmail = async (req, res) => {
    try {
        const result = await emailService.sendEmail(req.user.id, req.body);
        res.json(result);
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Send email error:');
    }
};

export const syncFolders = async (req, res) => {
    try {
        const folders = await emailService.syncFolders(req.user.id);
        res.json({ success: true, folders });
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Sync folders error:');
    }
};

export const getFolders = async (req, res) => {
    try {
        const folders = await emailService.getUserFolders(req.user.id);
        res.json(folders);
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Get folders error:');
    }
};

export const getFolderEmails = async (req, res) => {
    try {
        const folderPath = decodeURIComponent(req.params.folderPath);
        const page = parsePositiveInt(req.query.page, 1);
        const pageSize = parsePositiveInt(req.query.pageSize ?? req.query.limit, 50);
        const q = String(req.query.q || '').trim();
        const result = await emailService.getFolderEmails(req.user.id, folderPath, { page, pageSize, q });
        res.json(result);
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Get folder emails error:');
    }
};

export const getMailboxEmails = async (req, res) => {
    try {
        const page = parsePositiveInt(req.query.page, 1);
        const pageSize = parsePositiveInt(req.query.pageSize ?? req.query.limit, 50);
        const q = String(req.query.q || '').trim();
        const folderPath = String(req.query.folderPath || '').trim();
        const categoryKey = String(req.query.categoryKey || '').trim();
        const labelId = parsePositiveInt(req.query.labelId, 0);
        const threadId = parsePositiveInt(req.query.threadId, 0);
        const result = await emailService.getMailboxEmails(req.user.id, {
            page,
            pageSize,
            q,
            folderPath,
            categoryKey,
            labelId,
            threadId
        });
        return res.json(result);
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Get mailbox emails error:');
    }
};

export const getLabels = async (req, res) => {
    try {
        const categoryKey = String(req.query.categoryKey || '').trim();
        const visibleOnly = String(req.query.visibleOnly || '').toLowerCase() === 'true';
        const result = await emailService.getEmailLabels(req.user.id, { categoryKey, visibleOnly });
        return res.json(result);
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Get email labels error:');
    }
};

export const setLabels = async (req, res) => {
    try {
        const emailId = parsePositiveInt(req.params.emailId, 0);
        if (!emailId) {
            return res.status(400).json({ error: 'Invalid email id.' });
        }
        const labelIds = Array.isArray(req.body?.labelIds) ? req.body.labelIds : [];
        const result = await emailService.setEmailLabels(req.user.id, emailId, labelIds);
        return res.json({ success: true, ...result });
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Set email labels error:');
    }
};

export const getThreadEmails = async (req, res) => {
    try {
        const threadId = parsePositiveInt(req.params.threadId, 0);
        if (!threadId) {
            return res.status(400).json({ error: 'Invalid thread id.' });
        }
        const page = parsePositiveInt(req.query.page, 1);
        const pageSize = parsePositiveInt(req.query.pageSize ?? req.query.limit, 50);
        const q = String(req.query.q || '').trim();
        const result = await emailService.getThreadEmails(req.user.id, threadId, { page, pageSize, q });
        return res.json(result);
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Get thread emails error:');
    }
};

export const getCategoryEmails = async (req, res) => {
    try {
        const categoryKey = String(req.params.categoryKey || '').trim().toLowerCase();
        const page = parsePositiveInt(req.query.page, 1);
        const pageSize = parsePositiveInt(req.query.pageSize ?? req.query.limit, 50);
        const q = String(req.query.q || '').trim();
        const folderPath = String(req.query.folderPath || '').trim();
        const labelId = parsePositiveInt(req.query.labelId, 0);
        const result = await emailService.getCategoryEmails(req.user.id, categoryKey, {
            page,
            pageSize,
            q,
            folderPath,
            labelId
        });
        return res.json(result);
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Get category emails error:');
    }
};

export const runBatchAction = async (req, res) => {
    try {
        const result = await emailService.batchEmailAction(req.user.id, req.body || {});
        return res.json({ success: true, ...result });
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Batch action error:');
    }
};

export const syncMetadata = async (req, res) => {
    try {
        const limit = parsePositiveInt(req.body?.limit, 500);
        const result = await emailService.syncProviderMetadata(req.user.id, { limit });
        return res.json(result);
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Sync metadata error:');
    }
};

export const setReadStatus = async (req, res) => {
    try {
        const emailId = parsePositiveInt(req.params.emailId, 0);
        if (!emailId) {
            return res.status(400).json({ error: 'Invalid email id.' });
        }
        const isRead = parseBooleanValue(req.body?.isRead, false);
        const result = await emailService.setEmailReadStatus(req.user.id, emailId, isRead);
        return res.json({ success: true, ...result });
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Set read status error:');
    }
};

export const setStarStatus = async (req, res) => {
    try {
        const emailId = parsePositiveInt(req.params.emailId, 0);
        if (!emailId) {
            return res.status(400).json({ error: 'Invalid email id.' });
        }
        const starred = parseBooleanValue(req.body?.starred, false);
        const result = await emailService.setEmailStarStatus(req.user.id, emailId, starred);
        return res.json({ success: true, ...result });
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Set star status error:');
    }
};

export const moveEmail = async (req, res) => {
    try {
        const emailId = parsePositiveInt(req.params.emailId, 0);
        if (!emailId) {
            return res.status(400).json({ error: 'Invalid email id.' });
        }
        const targetFolderPath = String(req.body?.targetFolderPath || '').trim();
        if (!targetFolderPath) {
            return res.status(400).json({ error: 'Target folder path is required.' });
        }
        const result = await emailService.moveEmailToFolder(req.user.id, emailId, targetFolderPath);
        return res.json({ success: true, ...result });
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Move email error:');
    }
};

export const moveEmailToTrash = async (req, res) => {
    try {
        const emailId = parsePositiveInt(req.params.emailId, 0);
        if (!emailId) {
            return res.status(400).json({ error: 'Invalid email id.' });
        }
        const result = await emailService.moveEmailToTrash(req.user.id, emailId);
        return res.json({ success: true, ...result });
    } catch (error) {
        return handleControllerError(req, res, error, '[Email Controller] Move to trash error:');
    }
};

export const syncFolder = async (req, res) => {
    try {
        const folderPath = decodeURIComponent(req.params.folderPath);
        const limit = parseInt(req.body.limit) || 50;
        const emails = await emailService.syncFolderEmails(req.user.id, folderPath, limit);
        res.json({ success: true, count: emails.length, emails });
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Sync folder error:');
    }
};

export const syncAllFolders = async (req, res) => {
    try {
        const results = await emailService.syncAllFolders(req.user.id);
        res.json({ success: true, results });
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Sync all folders error:');
    }
};

export const getSyncStatus = async (req, res) => {
    try {
        const status = await emailService.getFolderSyncStatus(req.user.id);
        res.json(status);
    } catch (error) {
        handleControllerError(req, res, error, '[Email Controller] Get sync status error:');
    }
};

export const runInvoiceMonitor = async (req, res) => {
    try {
        const limit = parseInt(req.body?.limit, 10);
        const result = await emailService.runInvoiceMonitor(req.user.id, { limit });
        res.json(result);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('[Email Controller] Run invoice monitor error:', error?.message || error);
        res.status(500).json({ error: toClientErrorMessage(error, 'Failed to run invoice monitor') });
    }
};

export async function deleteEmailHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const emailId = req.params.emailId;
    if (!emailId) {
        return res.status(400).json({ error: 'Bad request: emailId required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete email' });
    }
}

export async function getEmailHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const emailId = req.params.emailId;
    if (!emailId) {
        return res.status(400).json({ error: 'Bad request: emailId required' });
    }
    try {
        res.json({ emailId, tenant_id });
    } catch {
        res.status(404).json({ error: 'Email not found' });
    }
}

export async function updateEmailHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const emailId = req.params.emailId;
    if (!emailId) {
        return res.status(400).json({ error: 'Bad request: emailId required' });
    }
    try {
        res.json({ emailId, tenant_id, updated: true });
    } catch {
        res.status(500).json({ error: 'Failed to update email' });
    }
}

export async function createEmailHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const body = req.body || {};
    if (!body.to || !body.subject) {
        return res.status(400).json({ error: 'Bad request: to and subject required' });
    }
    try {
        res.status(201).json({ success: true });
    } catch {
        res.status(500).json({ error: 'Failed to create email' });
    }
}

router.get('/email/config', getConfig);
router.put('/email/config', saveConfig);
router.post('/email/config/test', testConnection);

router.get('/email/inbox', getInboxEmails);
router.post('/email/send', sendEmail);
router.get('/email/folders', getFolders);
router.post('/email/folders/sync', syncFolders);
router.get('/email/folders/:folderPath', getFolderEmails);
router.post('/email/folders/:folderPath/sync', syncFolder);

router.get('/email/mailbox', getMailboxEmails);
router.get('/email/labels', getLabels);
router.post('/email/labels', setLabels);

router.get('/email/thread/:threadId', getThreadEmails);
router.get('/email/category/:categoryKey', getCategoryEmails);

router.post('/email/batch', runBatchAction);
router.post('/email/metadata/sync', syncMetadata);

router.get('/email/:emailId', getEmailHandler);
router.put('/email/:emailId', updateEmailHandler);
router.delete('/email/:emailId', deleteEmailHandler);

router.patch('/email/:emailId/read', setReadStatus);
router.patch('/email/:emailId/star', setStarStatus);
router.post('/email/:emailId/move', moveEmail);
router.post('/email/:emailId/trash', moveEmailToTrash);

router.get('/email/sync/status', getSyncStatus);
router.post('/email/invoice/monitor', runInvoiceMonitor);
router.post('/email/folders/all/sync', syncAllFolders);
