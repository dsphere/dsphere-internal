import * as roadmapService from './productRoadmap.service.js';
import * as memberService from '../members/member.service.js';
import { logAction } from '../../auditService.js';
import { safeDecodeIdentityHeader } from '../../utils/safeDecodeIdentityHeader.js';
import { STORAGE_QUOTA_EXCEEDED } from '../tenants/storageQuota.service.js';

const resolveActorUserId = (req) =>
    req.auth?.userId
    || req.headers['x-user-id']
    || req.query?.userId
    || req.body?.userId
    || null;

const reqTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const handleTenantRequiredError = (error, res) => {
    if (error?.code === 'TENANT_REQUIRED') {
        res.status(403).json({ error: error.message });
        return true;
    }
    return false;
};

export const getRoadmaps = async (req, res, next) => {
    try {
        const { status } = req.query;
        const roadmaps = await roadmapService.getRoadmaps(status, reqTenantId(req));
        res.json(roadmaps);
    } catch (error) {
        next(error);
    }
};

export const getRoadmapMemberDirectory = async (req, res, next) => {
    try {
        const idsRaw = String(req.query?.ids || '').trim();
        const ids = idsRaw ? idsRaw.split(',').map((id) => id.trim()).filter(Boolean) : [];
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const members = await memberService.getCustomerDirectoryMembers(ids, tenantId);
        res.json(members);
    } catch (error) {
        next(error);
    }
};

export const getRoadmapById = async (req, res, next) => {
    try {
        const { id } = req.params;
        const roadmap = await roadmapService.getRoadmapById(id, reqTenantId(req));
        if (!roadmap) {
            return res.status(404).json({ error: 'Roadmap not found' });
        }
        res.json(roadmap);
    } catch (error) {
        next(error);
    }
};

export const createRoadmap = async (req, res, next) => {
    try {
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';

        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const roadmap = await roadmapService.createRoadmap(req.body, userId, reqTenantId(req));

        await logAction(userId, userName, 'CREATE', 'ProductRoadmap', roadmap.id, `Created Product: ${roadmap.name}`, req.ip, reqTenantId(req));

        res.status(201).json(roadmap);
    } catch (error) {
        next(error);
    }
};

export const updateRoadmap = async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';

        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const roadmap = await roadmapService.updateRoadmap(id, req.body, reqTenantId(req));

        await logAction(userId, userName, 'UPDATE', 'ProductRoadmap', id, `Updated Product: ${roadmap.name}`, req.ip, reqTenantId(req));

        res.json(roadmap);
    } catch (error) {
        next(error);
    }
};

export const deleteRoadmap = async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';

        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        await roadmapService.deleteRoadmap(id, reqTenantId(req));

        await logAction(userId, userName, 'DELETE', 'ProductRoadmap', id, `Deleted Product ${id}`, req.ip, reqTenantId(req));

        res.json({ success: true });
    } catch (error) {
        next(error);
    }
};

// --- Features ---

export const getFeatures = async (req, res, next) => {
    try {
        const { id } = req.params; // roadmapId
        const features = await roadmapService.getFeatures(id, reqTenantId(req));
        res.json(features);
    } catch (error) {
        next(error);
    }
};

export const createFeature = async (req, res, next) => {
    try {
        const { id } = req.params;
        const feature = await roadmapService.createFeature(id, req.body, reqTenantId(req));
        res.status(201).json(feature);
    } catch (error) {
        next(error);
    }
};

export const updateFeature = async (req, res, next) => {
    try {
        const { featureId } = req.params;
        const feature = await roadmapService.updateFeature(featureId, req.body, reqTenantId(req));
        res.json(feature);
    } catch (error) {
        next(error);
    }
};

export const bulkLinkFeatures = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { requirementIds } = req.body || {};
        if (!Array.isArray(requirementIds)) {
            return res.status(400).json({ error: 'requirementIds must be an array' });
        }
        const result = await roadmapService.bulkLinkFeatures(id, requirementIds, reqTenantId(req));
        res.json(result);
    } catch (error) {
        next(error);
    }
};

export const deleteFeature = async (req, res, next) => {
    try {
        const { featureId } = req.params;
        await roadmapService.deleteFeature(featureId, reqTenantId(req));
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
};

export const bulkUnlinkFeatures = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { requirementIds } = req.body || {};
        if (!Array.isArray(requirementIds)) {
            return res.status(400).json({ error: 'requirementIds must be an array' });
        }
        const result = await roadmapService.bulkUnlinkFeatures(id, requirementIds, reqTenantId(req));
        res.json(result);
    } catch (error) {
        next(error);
    }
};

// --- Meetings ---

export const getMeetings = async (req, res, next) => {
    try {
        const { id } = req.params; // roadmapId
        const meetings = await roadmapService.getMeetings(id, reqTenantId(req));
        res.json(meetings);
    } catch (error) {
        next(error);
    }
};

export const createMeeting = async (req, res, next) => {
    try {
        const { id } = req.params; // roadmapId
        const meeting = await roadmapService.createMeeting(id, req.body, reqTenantId(req));
        res.status(201).json(meeting);
    } catch (error) {
        next(error);
    }
};

export const updateMeeting = async (req, res, next) => {
    try {
        const { meetingId } = req.params;
        const meeting = await roadmapService.updateMeeting(meetingId, req.body, reqTenantId(req));
        res.json(meeting);
    } catch (error) {
        next(error);
    }
};

export const deleteMeeting = async (req, res, next) => {
    try {
        const { meetingId } = req.params;
        await roadmapService.deleteMeeting(meetingId, reqTenantId(req));
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
};

export const getRoadmapIterationsTree = async (req, res, next) => {
    try {
        const { id } = req.params;
        const tree = await roadmapService.getRoadmapIterationsTree(id, reqTenantId(req));
        res.json(tree);
    } catch (error) {
        next(error);
    }
};

// --- Knowledge ---

export const createKnowledge = async (req, res, next) => {
    try {
        const { id } = req.params; // roadmapId
        const knowledge = await roadmapService.createKnowledge(id, req.body, reqTenantId(req));
        res.status(201).json(knowledge);
    } catch (error) {
        next(error);
    }
};

export const deleteKnowledge = async (req, res, next) => {
    try {
        const { knowledgeId } = req.params;
        await roadmapService.deleteKnowledge(knowledgeId, reqTenantId(req));
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
};

// --- Product Lines ---

export const getProductLinesDirectory = async (req, res, next) => {
    try {
        const lines = await roadmapService.getProductLinesDirectory(reqTenantId(req));
        res.json(lines);
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const getProductLines = async (req, res, next) => {
    try {
        const lines = await roadmapService.getProductLines(reqTenantId(req));
        res.json(lines);
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const getProductLineById = async (req, res, next) => {
    try {
        const { id } = req.params;
        const line = await roadmapService.getProductLineById(id, reqTenantId(req));
        if (!line) {
            return res.status(404).json({ error: 'Product line not found' });
        }
        res.json(line);
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const getProductLineDatabaseMeta = async (req, res, next) => {
    try {
        const { id } = req.params;
        const line = await roadmapService.getProductLineDatabaseMeta(id, reqTenantId(req));
        if (!line) {
            return res.status(404).json({ error: 'Product line not found' });
        }
        res.json({
            productLineId: line.id,
            databaseMeta: line.database_meta || null,
            updatedAt: line.updated_at || null,
            databaseConfig: line.database_config || null
        });
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const getProductLineApiList = async (req, res, next) => {
    try {
        const { id } = req.params;
        const payload = await roadmapService.getProductLineApiList(id, reqTenantId(req));
        if (!payload) {
            return res.status(404).json({ error: 'Product line not found' });
        }
        res.json(payload);
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const createProductLine = async (req, res, next) => {
    try {
        const userId = req.headers['x-user-id'];
        const line = await roadmapService.createProductLine(req.body, userId, reqTenantId(req));
        res.status(201).json(line);
    } catch (error) {
        next(error);
    }
};

export const updateProductLine = async (req, res, next) => {
    try {
        const { id } = req.params;
        const line = await roadmapService.updateProductLine(id, req.body, reqTenantId(req));
        res.json(line);
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const deleteProductLine = async (req, res, next) => {
    try {
        const { id } = req.params;
        await roadmapService.deleteProductLine(id, reqTenantId(req));
        res.json({ success: true });
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const updateProductLineAiCodingProperty = async (req, res, next) => {
    try {
        const { id } = req.params;
        const payload = req.body?.aiCodingProperty ?? null;
        const line = await roadmapService.updateProductLineAiCodingProperty(id, payload, reqTenantId(req));
        res.json(line);
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const updateProductLineDatabaseMeta = async (req, res, next) => {
    try {
        const { id } = req.params;
        const tenantId = reqTenantId(req);
        const existing = await roadmapService.getProductLineDatabaseMeta(id, tenantId);
        if (!existing) {
            return res.status(404).json({ error: 'Product line not found' });
        }
        const payload = req.body?.databaseMeta ?? null;
        const line = await roadmapService.updateProductLineDatabaseMeta(id, payload, tenantId);
        const refreshed = await roadmapService.getProductLineDatabaseMeta(id, tenantId);
        res.json({
            productLineId: line.id,
            databaseMeta: refreshed?.database_meta || null,
            updatedAt: line.updated_at || null,
            databaseConfig: refreshed?.database_config || null
        });
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const upsertProductLineDatabaseConfig = async (req, res, next) => {
    try {
        const { id } = req.params;
        const tenantId = reqTenantId(req);
        const payload = req.body?.databaseConfig ?? req.body ?? null;
        const line = await roadmapService.upsertProductLineDatabaseConfig(id, payload, tenantId);
        const refreshed = await roadmapService.getProductLineDatabaseMeta(id, tenantId);
        res.json({
            productLineId: line.id,
            databaseMeta: refreshed?.database_meta || null,
            updatedAt: line.updated_at || null,
            databaseConfig: refreshed?.database_config || null
        });
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const refreshProductLineDatabaseMeta = async (req, res, next) => {
    try {
        const { id } = req.params;
        const line = await roadmapService.refreshProductLineDatabaseMeta(id, reqTenantId(req));
        res.json({
            productLineId: line.id,
            databaseMeta: line.database_meta || null,
            updatedAt: line.updated_at || null,
            databaseConfig: line.database_config || null
        });
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const updateProductLineApiList = async (req, res, next) => {
    try {
        const { id } = req.params;
        const payload = req.body?.apiList ?? req.body ?? {};
        const snapshot = await roadmapService.updateProductLineApiList(id, payload, reqTenantId(req));
        res.json(snapshot);
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        next(error);
    }
};

export const dispatchProductLineApiRecordStart = async (req, res, next) => {
    try {
        const { id } = req.params;
        const result = await roadmapService.dispatchProductLineApiRecordStart({
            productLineId: id,
            tenantId: reqTenantId(req),
            userId: resolveActorUserId(req),
            clientRequestId: req.body?.clientRequestId,
            sourceIdentity: req.body?.sourceIdentity
        });
        res.json(result);
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        if (error?.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        if (
            error.message === 'userId is required.'
            || error.message === 'productLineId is required.'
            || error.message === 'Product line website is required before recording APIs.'
        ) {
            return res.status(400).json({ error: error.message });
        }
        next(error);
    }
};

export const getProductLineApiRecordStatus = async (req, res, next) => {
    try {
        const result = await roadmapService.getProductLineApiRecordStatus({
            userId: resolveActorUserId(req),
            clientRequestId: req.query?.clientRequestId
        });
        if (!result.relayJob) {
            return res.status(404).json({ error: 'not_found' });
        }
        res.json(result);
    } catch (error) {
        if (error?.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        if (
            error.message === 'userId is required.'
            || error.message === 'clientRequestId is required.'
        ) {
            return res.status(400).json({ error: error.message });
        }
        next(error);
    }
};

export const mergeProductLineCapturedApiRequests = async (req, res, next) => {
    try {
        const { id } = req.params;
        const capturedRequests = req.body?.capturedRequests ?? [];
        const snapshot = await roadmapService.mergeCapturedProductLineApiRequests(id, capturedRequests, {
            clientRequestId: req.body?.clientRequestId,
            sourceIdentity: req.body?.sourceIdentity,
            userId: resolveActorUserId(req)
        }, reqTenantId(req));
        res.json(snapshot);
    } catch (error) {
        if (handleTenantRequiredError(error, res)) return;
        if (error?.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
};

export const uploadAttachment = async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';

        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const file = req.file;
        const attachment = await roadmapService.uploadAttachment(id, file, userId, userName, reqTenantId(req));

        await logAction(userId, userName, 'UPLOAD', 'RoadmapAttachment', attachment.id, `Uploaded attachment: ${file.originalname}`, req.ip, reqTenantId(req));

        res.status(201).json(attachment);
    } catch (error) {
        if (error?.code === STORAGE_QUOTA_EXCEEDED) {
            return res.status(403).json({ error: error.message, code: STORAGE_QUOTA_EXCEEDED });
        }
        next(error);
    }
};

export const deleteAttachment = async (req, res, next) => {
    try {
        const { attachmentId } = req.params;
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';

        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        await roadmapService.deleteAttachment(attachmentId, reqTenantId(req));

        await logAction(userId, userName, 'DELETE', 'RoadmapAttachment', attachmentId, 'Deleted roadmap attachment', req.ip, reqTenantId(req));

        res.json({ success: true });
    } catch (error) {
        next(error);
    }
};
