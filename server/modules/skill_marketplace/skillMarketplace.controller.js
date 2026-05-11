import { hasSkillMarketplaceCatalogAdmin } from '../../config/authz.js';
import * as skillMarketplaceService from './skillMarketplace.service.js';
import * as taskBindingService from './taskBinding.service.js';
import * as usageTrackerService from './usageTracker.service.js';
import * as marketSyncService from './marketSync.service.js';
import { STORAGE_QUOTA_EXCEEDED } from '../tenants/storageQuota.service.js';

/**
 * Skill Marketplace Controller
 * REST API routes:
 *   router.get('/skills', listSkills)  // req.auth, tenantId filter
 *   router.get('/skills/bindings', listBindings)
 *   router.post('/skills/bindings', upsertBinding)
 *   router.delete('/skills/bindings/:taskType/:skillId', deleteBinding)
 *   router.get('/skills/insights', getInsights)
 *   router.post('/skills/sync', postSyncSkill)
 *   router.get('/skills/sync/logs', listSyncLogs)
 *   router.get('/skills/create-request/:requestId', getCreateRequestStatus)
 *   router.get('/skills/:id', getSkillById)
 *   router.get('/skills/:id/download', getSkillDownload)
 *   router.post('/skills/create-request', createSkillRequest)
 *   router.post('/skills/import-url', importSkillFromUrl)
 *   router.post('/skills/upload', uploadSkillPackage)
 *   router.put('/skills/:id', updateSkillMetadata)
 *   router.delete('/skills/:id', removeSkill)
 *   router.get('/my-installs', listMyInstalls)
 *   router.post('/install/:id', installSkill)
 *   router.delete('/uninstall/:id', uninstallSkill)
 */

const resolveTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

const resolveUserId = (req) => (
    String(
        req.headers['x-user-id']
        || req.query.userId
        || req.body?.userId
        || req.auth?.userId
        || req.auth?.id
        || ''
    ).trim()
);

const resolveUserName = (req) => String(req.headers['x-user-name'] || req.body?.userName || '').trim();

const handleError = (res, error, fallbackMessage) => {
    if (error?.code === STORAGE_QUOTA_EXCEEDED) {
        return res.status(403).json({
            error: String(error?.message || 'Storage quota exceeded'),
            code: STORAGE_QUOTA_EXCEEDED
        });
    }
    const message = String(error?.message || fallbackMessage || 'Request failed');
    if (
        message === 'userId is required'
        || message === 'name is required'
        || message === 'description is required'
        || message === 'skillUrl is required'
        || message === 'Only skills.sh URLs are supported.'
        || message === 'Unsupported skill URL format.'
        || message === 'Only .zip files can be downloaded.'
        || message === 'Failed to locate installed skill files.'
        || message === 'Skill create request not found'
        || message === 'Sync job not found'
        || message.startsWith('Import failed:')
        || message === 'ZIP file is required'
        || message === 'Only ZIP skill packages are supported.'
        || message === 'OSS storage is not configured'
        || message === 'ZIP package must contain at least one file.'
        || message.includes('exceeds')
    ) {
        return res.status(400).json({ error: message });
    }
    if (message === 'Permission denied') {
        return res.status(403).json({ error: message });
    }
    if (message === 'Skill not found') {
        return res.status(404).json({ error: message });
    }
    return res.status(500).json({ error: fallbackMessage || 'Request failed' });
};

export const listSkills = async (req, res) => {
    try {
        const userId = resolveUserId(req);
        const data = await skillMarketplaceService.listSkills({
            userId,
            search: req.query.search,
            tenantId: resolveTenantId(req)
        });
        res.json({ data, total: data.length });
    } catch (error) {
        handleError(res, error, 'Failed to list skills');
    }
};

export const getSkillById = async (req, res) => {
    try {
        const userId = resolveUserId(req);
        const data = await skillMarketplaceService.getSkillById(req.params.id, {
            userId,
            tenantId: resolveTenantId(req)
        });
        res.json(data);
    } catch (error) {
        handleError(res, error, 'Failed to fetch skill');
    }
};

export const getCreateRequestStatus = async (req, res) => {
    try {
        const data = await skillMarketplaceService.getCreateSkillRequestStatus(req.params.requestId);
        res.json(data);
    } catch (error) {
        handleError(res, error, 'Failed to fetch create request status');
    }
};

export const getSkillDownload = async (req, res) => {
    try {
        const data = await skillMarketplaceService.getSkillDownloadInfo(req.params.id, {
            userId: resolveUserId(req),
            tenantId: resolveTenantId(req)
        });
        if (String(req.query.redirect || '').trim() === 'true') {
            return res.redirect(data.downloadUrl);
        }
        return res.json(data);
    } catch (error) {
        handleError(res, error, 'Failed to resolve skill download');
    }
};

export const createSkillRequest = async (req, res) => {
    try {
        if (!hasSkillMarketplaceCatalogAdmin(req)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const userId = resolveUserId(req);
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const data = await skillMarketplaceService.createSkillRequest({
            actorUserId: userId,
            actorName: resolveUserName(req),
            name: req.body?.name,
            description: req.body?.description,
            tenantId: resolveTenantId(req)
        });
        res.status(202).json(data);
    } catch (error) {
        handleError(res, error, 'Failed to enqueue skill create request');
    }
};

export const importSkillFromUrl = async (req, res) => {
    try {
        if (!hasSkillMarketplaceCatalogAdmin(req)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const userId = resolveUserId(req);
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const data = await skillMarketplaceService.importSkillFromUrl({
            actorUserId: userId,
            actorName: resolveUserName(req),
            skillUrl: req.body?.skillUrl,
            tenantId: resolveTenantId(req)
        });
        res.status(201).json(data);
    } catch (error) {
        handleError(res, error, 'Failed to import skill');
    }
};

export const uploadSkillPackage = async (req, res) => {
    try {
        if (!hasSkillMarketplaceCatalogAdmin(req)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const userId = resolveUserId(req);
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const data = await skillMarketplaceService.uploadSkillPackage({
            file: req.file,
            actorUserId: userId,
            actorName: resolveUserName(req),
            name: req.body?.name,
            description: req.body?.description,
            tags: req.body?.tags
        }, resolveTenantId(req));
        res.status(201).json(data);
    } catch (error) {
        handleError(res, error, 'Failed to upload skill');
    }
};

export const updateSkillMetadata = async (req, res) => {
    try {
        if (!hasSkillMarketplaceCatalogAdmin(req)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const data = await skillMarketplaceService.updateSkillMetadata(req.params.id, req.body || {}, {
            actorUserId: resolveUserId(req),
            tenantId: resolveTenantId(req)
        });
        res.json(data);
    } catch (error) {
        handleError(res, error, 'Failed to update skill');
    }
};

export const removeSkill = async (req, res) => {
    try {
        if (!hasSkillMarketplaceCatalogAdmin(req)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const data = await skillMarketplaceService.removeSkill(req.params.id, {
            tenantId: resolveTenantId(req)
        });
        res.json(data);
    } catch (error) {
        handleError(res, error, 'Failed to remove skill');
    }
};

export const listMyInstalls = async (req, res) => {
    try {
        const userId = resolveUserId(req);
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const data = await skillMarketplaceService.listMyInstalls({
            userId,
            tenantId: resolveTenantId(req)
        });
        res.json({ data, total: data.length });
    } catch (error) {
        handleError(res, error, 'Failed to list installed skills');
    }
};

export const installSkill = async (req, res) => {
    try {
        const userId = resolveUserId(req);
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const data = await skillMarketplaceService.installSkillForUser(req.params.id, {
            userId,
            tenantId: resolveTenantId(req)
        });
        res.json(data);
    } catch (error) {
        handleError(res, error, 'Failed to install skill');
    }
};

export const uninstallSkill = async (req, res) => {
    try {
        const userId = resolveUserId(req);
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const data = await skillMarketplaceService.uninstallSkillForUser(req.params.id, { userId });
        res.json(data);
    } catch (error) {
        handleError(res, error, 'Failed to uninstall skill');
    }
};

// ---------------------------------------------------------------------------
// Task 7 V3 additions: task-binding CRUD, usage insights, sync trigger.
// All handlers resolve tenantId via resolveTenantId() so V3.1 scoping applies
// consistently with the rest of the skill marketplace controller.
// ---------------------------------------------------------------------------

export const listBindings = async (req, res) => {
    try {
        const data = await taskBindingService.listAllBindings({
            tenantId: resolveTenantId(req)
        });
        res.json({ data, total: data.length });
    } catch (error) {
        handleError(res, error, 'Failed to list bindings');
    }
};

export const upsertBinding = async (req, res) => {
    try {
        if (!hasSkillMarketplaceCatalogAdmin(req)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const { task_type, skill_id, binding_kind, scope, priority } = req.body || {};
        if (!task_type) return res.status(400).json({ error: 'task_type is required' });
        if (!skill_id) return res.status(400).json({ error: 'skill_id is required' });
        const actorUserId = Number(resolveUserId(req)) || null;
        const id = await taskBindingService.upsertBinding({
            taskType: task_type,
            skillId: skill_id,
            bindingKind: binding_kind || 'required',
            scope: scope || 'skill',
            priority: Number(priority) || 0,
            createdBy: actorUserId,
            tenantId: resolveTenantId(req)
        });
        res.json({ id });
    } catch (error) {
        handleError(res, error, 'Failed to upsert binding');
    }
};

export const deleteBinding = async (req, res) => {
    try {
        if (!hasSkillMarketplaceCatalogAdmin(req)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        await taskBindingService.deleteBinding({
            taskType: req.params.taskType,
            skillId: req.params.skillId,
            tenantId: resolveTenantId(req)
        });
        res.json({ ok: true });
    } catch (error) {
        handleError(res, error, 'Failed to delete binding');
    }
};

export const getInsights = async (req, res) => {
    try {
        const data = await usageTrackerService.getInsights({
            from: req.query.from || undefined,
            to: req.query.to || undefined,
            tenantId: resolveTenantId(req)
        });
        res.json({ data, total: data.length });
    } catch (error) {
        handleError(res, error, 'Failed to fetch insights');
    }
};

export const postSyncSkill = async (req, res) => {
    try {
        if (!hasSkillMarketplaceCatalogAdmin(req)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const skillUrl = String(req.body?.skill_url || req.body?.skillUrl || '').trim();
        if (!skillUrl) return res.status(400).json({ error: 'skill_url is required' });
        const actorUserId = Number(resolveUserId(req)) || null;
        const mode = String(req.body?.mode || req.query.mode || 'async').trim().toLowerCase();
        if (mode === 'sync' || mode === 'blocking') {
            const result = await marketSyncService.syncSkillFromUrl({
                skillUrl,
                triggeredBy: 'user',
                triggeredByUserId: actorUserId,
                tenantId: resolveTenantId(req)
            });
            return res.json(result);
        }
        const result = marketSyncService.createSyncJob({
            skillUrl,
            triggeredBy: 'user',
            triggeredByUserId: actorUserId,
            tenantId: resolveTenantId(req)
        });
        res.json(result);
    } catch (error) {
        handleError(res, error, 'Failed to sync skill');
    }
};

export const getSyncJobStatus = async (req, res) => {
    try {
        const data = marketSyncService.getSyncJobStatus(req.params.jobId);
        res.json(data);
    } catch (error) {
        handleError(res, error, 'Failed to get sync job status');
    }
};

export const cancelSyncJob = async (req, res) => {
    try {
        if (!hasSkillMarketplaceCatalogAdmin(req)) {
            return res.status(403).json({ error: 'Permission denied' });
        }
        const data = marketSyncService.cancelSyncJob(req.params.jobId);
        res.json(data);
    } catch (error) {
        handleError(res, error, 'Failed to cancel sync job');
    }
};

export const listSyncLogs = async (req, res) => {
    try {
        const limit = Number(req.query.limit) || 20;
        const data = await marketSyncService.listRecentSyncLogs({
            limit,
            tenantId: resolveTenantId(req)
        });
        res.json({ data, total: data.length });
    } catch (error) {
        handleError(res, error, 'Failed to list sync logs');
    }
};

export const getRecommendations = async (req, res) => {
    try {
        const userId = resolveUserId(req);
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const limit = Number(req.query.limit) || 5;
        const data = await skillMarketplaceService.getSkillRecommendations({
            userId,
            tenantId: resolveTenantId(req),
            limit
        });
        res.json({ data });
    } catch (error) {
        // Recommendations are non-critical; avoid breaking unrelated UX flows.
        console.warn('[skillMarketplace] recommendations fallback to empty:', error?.message || error);
        res.json({ data: [] });
    }
};
