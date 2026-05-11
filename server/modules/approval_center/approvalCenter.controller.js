import {
    countWorkflowTasks,
    getApprovalCenterRecordDetail,
    getInstanceTimeline,
    listApprovalCenterRecords,
    listMyPendingApplications,
    listWorkflowHistory,
    listWorkflowParticipated,
    listWorkflowTasks,
    performWorkflowTaskAction
} from './approvalCenter.service.js';
import { evaluateApiPermissionForRequest } from '../../middleware/pageAccess.js';
import { APPROVAL_WORKFLOW_MODULES } from './approvalFlowRegistry.js';

const getTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getApprovalCenterRecords = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const role = req.headers['x-user-role'];
        const roles = req.headers['x-user-roles'];
        const tenantId = getTenantId(req);
        const data = await listApprovalCenterRecords({ userId, role, roles, tenantId });
        return res.json(data);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message || 'Request failed' });
        }
        console.error('Error fetching approval center records:', error);
        return res.status(500).json({ error: 'Failed to fetch approval center records' });
    }
};

export const getApprovalCenterRecordDetailByType = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const role = req.headers['x-user-role'];
        const roles = req.headers['x-user-roles'];
        const { workflowType, workflowId } = req.params;
        const tenantId = getTenantId(req);
        const hasApprovalCenterReadAccess = evaluateApiPermissionForRequest(req, 'APPROVAL_CENTER', 'READ');
        const data = await getApprovalCenterRecordDetail({
            userId,
            role,
            roles,
            workflowType,
            workflowId,
            hasApprovalCenterReadAccess,
            tenantId
        });
        return res.json(data);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message || 'Request failed' });
        }
        console.error('Error fetching approval center detail:', error);
        return res.status(500).json({ error: 'Failed to fetch approval center detail' });
    }
};

export const getWorkflowTasks = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const role = req.headers['x-user-role'];
        const roles = req.headers['x-user-roles'];
        const tenantId = getTenantId(req);
        const data = await listWorkflowTasks({ userId, role, roles, query: req.query, tenantId });
        return res.json(data);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message || 'Request failed' });
        }
        console.error('Error fetching workflow tasks:', error);
        return res.status(500).json({ error: 'Failed to fetch workflow tasks' });
    }
};

export const getMyPendingApplications = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const data = await listMyPendingApplications({ userId, tenantId });
        return res.json(data);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message || 'Request failed' });
        }
        console.error('Error fetching my pending applications:', error);
        return res.status(500).json({ error: 'Failed to fetch my pending applications' });
    }
};

export const getWorkflowTasksCount = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const data = await countWorkflowTasks({ userId, tenantId });
        return res.json(data);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message || 'Request failed' });
        }
        console.error('Error fetching workflow tasks count:', error?.code || '', error?.message || error);
        return res.status(500).json({ error: 'Failed to fetch workflow tasks count' });
    }
};

export const getWorkflowHistory = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const role = req.headers['x-user-role'];
        const roles = req.headers['x-user-roles'];
        const tenantId = getTenantId(req);
        const data = await listWorkflowHistory({ userId, role, roles, query: req.query, tenantId });
        return res.json(data);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message || 'Request failed' });
        }
        console.error('Error fetching workflow history:', error);
        return res.status(500).json({ error: 'Failed to fetch workflow history' });
    }
};

export const getWorkflowParticipated = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const tenantId = getTenantId(req);
        const data = await listWorkflowParticipated({ userId, tenantId });
        return res.json(data);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message || 'Request failed' });
        }
        console.error('Error fetching workflow participated:', error);
        return res.status(500).json({ error: 'Failed to fetch participated workflows' });
    }
};

export const getInstanceTimelineHttp = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const { instanceId } = req.params;
        const tenantId = getTenantId(req);
        const data = await getInstanceTimeline({ instanceId, userId, tenantId });
        return res.json(data);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message || 'Request failed' });
        }
        console.error('Error fetching instance timeline:', error);
        return res.status(500).json({ error: 'Failed to fetch approval timeline' });
    }
};

export const listFlowModulesHttp = async (_req, res, next) => {
    try {
        return res.json({ data: APPROVAL_WORKFLOW_MODULES });
    } catch (error) {
        next(error);
    }
};

export const postWorkflowTaskAction = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const role = req.headers['x-user-role'];
        const roles = req.headers['x-user-roles'];
        const tenantId = getTenantId(req);
        const { taskId, actionKey } = req.params;
        const data = await performWorkflowTaskAction({
            userId,
            role,
            roles,
            taskId,
            actionKey,
            payload: req.body,
            tenantId
        });
        return res.json(data);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message || 'Request failed' });
        }
        console.error('Error performing workflow task action:', error);
        return res.status(500).json({ error: 'Failed to perform workflow task action' });
    }
};
