import { hasUnscopedRdProjectAccess } from '../../config/authz.js';
import * as rdProjectService from './rdProject.service.js';
import * as iterationService from './productIteration.service.js';
import { sendReleaseNotificationEmail } from '../release_history/releaseHistory.notifications.js';
import config from '../../config.js';
import { safeDecodeIdentityHeader } from '../../utils/safeDecodeIdentityHeader.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

// --- Projects ---

export const getProjects = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const fields = String(req.query.fields || '').trim().toLowerCase();
        const ids = String(req.query.ids || '').trim();
        const projects = fields === 'basic'
            ? await rdProjectService.getProjectsBasic(userId, isFullAccess, ids, tenantId)
            : await rdProjectService.getProjects(userId, isFullAccess, tenantId);
        res.json(projects);
    } catch (error) {
        console.error('Error fetching R&D projects:', error);
        res.status(500).json({ error: 'Failed to fetch R&D projects', details: error.message });
    }
};

export const getMyActiveProjectCount = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const count = await rdProjectService.getMyActiveProjectCount(userId, isFullAccess, tenantId);
        res.json({ count });
    } catch (error) {
        console.error('Error fetching my active R&D project count:', error);
        res.status(500).json({ error: 'Failed to fetch my active R&D project count', details: error.message });
    }
};

export const getProjectsByCustomer = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { customerId } = req.params;
        const projects = await rdProjectService.getProjectsByCustomer(userId, isFullAccess, customerId, tenantId);
        res.json(projects);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        console.error('Error fetching customer R&D projects:', error);
        res.status(500).json({ error: 'Failed to fetch customer R&D projects', details: error.message });
    }
};

export const getProjectWeeklyReports = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        const rows = await rdProjectService.getProjectWeeklyReports(userId, isFullAccess, projectId, tenantId);
        res.json(rows);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.message === 'Unauthorized') {
            return res.status(403).json({ error: 'Unauthorized access to project' });
        }
        console.error('Error fetching project weekly reports:', error);
        res.status(500).json({ error: 'Failed to fetch project weekly reports' });
    }
};

export const createProjectWeeklyReport = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const { projectId } = req.params;
        const row = await rdProjectService.createProjectWeeklyReport(userId, isFullAccess, userName, ipAddress, projectId, req.body || {}, tenantId);
        res.status(201).json(row);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        if (error.message === 'Unauthorized') {
            return res.status(403).json({ error: 'Unauthorized access to project' });
        }
        console.error('Error creating project weekly report:', error);
        res.status(500).json({ error: 'Failed to create project weekly report' });
    }
};

export const getTaskViews = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const { projectId } = req.params;
        const views = await rdProjectService.getTaskViews(userId, isFullAccess, projectId, tenantId);
        return res.json({ views });
    } catch (error) {
        if (error.message === 'Unauthorized') return res.status(403).json({ error: 'Unauthorized access to project' });
        console.error('Error fetching RD task views:', error);
        return res.status(500).json({ error: 'Failed to fetch RD task views' });
    }
};

export const putTaskViews = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const { projectId } = req.params;
        const views = Array.isArray(req.body?.views) ? req.body.views : [];
        const saved = await rdProjectService.putTaskViews(userId, isFullAccess, projectId, views, tenantId);
        return res.json({ views: saved });
    } catch (error) {
        if (error.message === 'Unauthorized') return res.status(403).json({ error: 'Unauthorized access to project' });
        console.error('Error saving RD task views:', error);
        return res.status(500).json({ error: 'Failed to save RD task views' });
    }
};

export const createProject = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const tenantId = getTenantId(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';

        const project = await rdProjectService.createProject(userId, userName, ipAddress, req.body, tenantId);
        res.status(201).json(project);
    } catch (error) {
        console.error('Error creating R&D project:', error);
        res.status(500).json({ error: 'Failed to create R&D project', details: error.message });
    }
};

export const updateProject = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const { id } = req.params;

        const project = await rdProjectService.updateProject(userId, userName, isFullAccess, ipAddress, id, req.body, tenantId);
        res.json(project);
    } catch (error) {
        if (error.message === 'Unauthorized') {
            return res.status(403).json({ error: 'Unauthorized access to project' });
        }
        console.error('Error updating R&D project:', error);
        res.status(500).json({ error: 'Failed to update R&D project', details: error.message });
    }
};

export const deleteProject = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const { id } = req.params;

        await rdProjectService.deleteProject(userId, userName, isFullAccess, ipAddress, id, tenantId);
        res.json({ success: true });
    } catch (error) {
        if (error.message === 'Unauthorized') {
            return res.status(403).json({ error: 'Unauthorized access to project' });
        }
        console.error('Error deleting R&D project:', error);
        res.status(500).json({ error: 'Failed to delete R&D project' });
    }
};

export const getProjectRequirements = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { id } = req.params;
        const requirements = await rdProjectService.getProjectRequirements(userId, isFullAccess, id, tenantId);
        res.json(requirements);
    } catch (error) {
        if (error.message === 'Unauthorized') return res.status(403).json({ error: 'Unauthorized access to project' });
        console.error('Error fetching project requirements:', error);
        res.status(500).json({ error: 'Failed to fetch project requirements', details: error.message });
    }
};

// --- Tasks ---

const normalizeArray = (val) => {
    if (!val) return undefined;
    if (Array.isArray(val)) return val;
    if (typeof val === 'string') return val.split(',');
    return [val];
};

const validateEnvUserPasswordShape = (body, res) => {
    if (!body || !Object.prototype.hasOwnProperty.call(body, 'envUserPassword')) return true;
    const value = body.envUserPassword;
    if (value == null || typeof value === 'string') return true;
    res.status(400).json({ error: 'envUserPassword must be a string, null, or undefined' });
    return false;
};

export const getTasks = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        const { search, page, limit, status, priority, category, assignee, sort, sortBy, sortOrder, iterationId, productLineIds, customerIds, createdBy, qaModuleId, severity, createdAtStart, createdAtEnd, productModule } = req.query;
        const filters = { status, priority, category, assignee, sort, sortBy, sortOrder };
        if (iterationId) filters.iterationId = normalizeArray(iterationId);
        if (productLineIds) filters.productLineIds = normalizeArray(productLineIds);
        if (customerIds) filters.customerIds = normalizeArray(customerIds);
        if (createdBy) filters.createdBy = normalizeArray(createdBy);
        if (qaModuleId) filters.qaModuleId = normalizeArray(qaModuleId);
        if (severity) filters.severity = normalizeArray(severity);
        if (productModule) filters.productModule = normalizeArray(productModule);
        if (createdAtStart) filters.createdAtStart = createdAtStart;
        if (createdAtEnd) filters.createdAtEnd = createdAtEnd;
        if (String(req.query.excludeIncompleteTerminal || '').toLowerCase() === 'true' || req.query.excludeIncompleteTerminal === '1') {
            filters.excludeIncompleteTerminal = true;
        }
        const tasks = await rdProjectService.getTasks(userId, isFullAccess, projectId, search, page, limit, filters, {}, tenantId);
        res.json(tasks);
    } catch (error) {
        if (error.message === 'Unauthorized') {
            return res.status(403).json({ error: 'Unauthorized access to project' });
        }
        console.error('Error fetching R&D tasks:', error);
        res.status(500).json({ error: 'Failed to fetch R&D tasks' });
    }
};

export const getTasksPaginated = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { search, page, limit, status, priority, category, assignee, sort, sortBy, sortOrder, iterationId, productLineIds, customerIds, createdBy, qaModuleId, severity, createdAtStart, createdAtEnd, productModule } = req.query;
        const filters = { status, priority, category, assignee, sort, sortBy, sortOrder };
        if (iterationId) filters.iterationId = normalizeArray(iterationId);
        if (productLineIds) filters.productLineIds = normalizeArray(productLineIds);
        if (customerIds) filters.customerIds = normalizeArray(customerIds);
        if (createdBy) filters.createdBy = normalizeArray(createdBy);
        if (qaModuleId) filters.qaModuleId = normalizeArray(qaModuleId);
        if (severity) filters.severity = normalizeArray(severity);
        if (productModule) filters.productModule = normalizeArray(productModule);
        if (createdAtStart) filters.createdAtStart = createdAtStart;
        if (createdAtEnd) filters.createdAtEnd = createdAtEnd;
        if (String(req.query.excludeIncompleteTerminal || '').toLowerCase() === 'true' || req.query.excludeIncompleteTerminal === '1') {
            filters.excludeIncompleteTerminal = true;
        }
        const compactRaw = String(req.query.compact ?? '').trim().toLowerCase();
        const compactList = compactRaw === '1' || compactRaw === 'true' || compactRaw === 'yes';
        // List endpoint is already protected by RD_PROJECTS page ACL middleware.
        // Do not additionally scope by project membership, otherwise granted non-admin
        // users may see an empty list despite having page access.
        const tasks = await rdProjectService.getTasks(
            userId,
            isFullAccess,
            null,
            search,
            page,
            limit,
            filters,
            { bypassMembershipScope: true, ...(compactList ? { compactList: true } : {}) },
            tenantId
        );
        res.json(tasks);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        console.error('Error fetching paginated R&D tasks:', error);
        res.status(500).json({ error: 'Failed to fetch R&D tasks' });
    }
};

export const getAllTasks = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { view, customerId, iterationIds } = req.query;

        if (String(view || '').trim().toLowerCase() === 'sales_project_detail') {
            const tasks = await rdProjectService.getAllTasksForSalesProjectDetail(userId, isFullAccess, {
                customerId,
                iterationIds,
                tenantId
            });
            return res.json(tasks);
        }

        const tasks = await rdProjectService.getAllTasks(userId, isFullAccess, tenantId);
        res.json(tasks);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        console.error('Error fetching all R&D tasks:', error);
        res.status(500).json({ error: 'Failed to fetch all R&D tasks' });
    }
};

export const getUrgentTaskCount = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { customerId } = req.query;
        if (!customerId) return res.status(400).json({ error: 'customerId is required' });
        const count = await rdProjectService.getUrgentTaskCountByCustomer(userId, isFullAccess, customerId, tenantId);
        res.json({ count });
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        console.error('Error fetching urgent task count:', error);
        res.status(500).json({ error: 'Failed to fetch urgent task count' });
    }
};

export const getTasksByCustomer = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { customerId } = req.params;
        const { page, limit } = req.query;

        const tasks = await rdProjectService.getTasksByCustomer(userId, isFullAccess, customerId, page, limit, tenantId);
        res.json(tasks);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        console.error('Error fetching customer R&D tasks:', error);
        res.status(500).json({ error: 'Failed to fetch customer R&D tasks' });
    }
};

export const getMyTasks = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const fields = String(req.query.fields || '').trim().toLowerCase();
        if (fields === 'summary') {
            const stats = await rdProjectService.getMyTaskProjectStats(userId, isFullAccess, tenantId);
            return res.json(stats);
        }
        const tasks = await rdProjectService.getMyTasks(userId, isFullAccess, tenantId);
        res.json(tasks);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        console.error('Error fetching my R&D tasks:', error);
        res.status(500).json({ error: 'Failed to fetch my R&D tasks' });
    }
};

export const getStarredTasks = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const tenantId = getTenantId(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const taskIds = await rdProjectService.getStarredTaskIds(userId, tenantId);
        return res.json({ taskIds });
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        console.error('Error fetching starred RD tasks:', error);
        return res.status(500).json({ error: 'Failed to fetch starred RD tasks' });
    }
};

export const setTaskStarred = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const { id } = req.params;
        const starred = req.body?.starred !== false;
        const result = await rdProjectService.setTaskStarred(userId, isFullAccess, id, starred, tenantId);
        return res.json(result);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        console.error('Error updating RD task star:', error);
        if (error.message === 'Task not found') return res.status(404).json({ error: 'Task not found' });
        if (error.message === 'Invalid task id') return res.status(400).json({ error: 'Invalid task id' });
        if (error.message === 'Unauthorized') return res.status(401).json({ error: 'Unauthorized' });
        return res.status(500).json({ error: 'Failed to update RD task star' });
    }
};

export const getChildTasks = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { id } = req.params;
        const children = await rdProjectService.getChildTasks(userId, isFullAccess, id, tenantId);
        res.json(children);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: 'Tenant context is required' });
        if (error.message === 'Unauthorized') return res.status(403).json({ error: 'Unauthorized access to task' });
        if (error.message === 'Task not found') return res.status(404).json({ error: 'Task not found' });
        console.error('Error fetching child tasks:', error);
        res.status(500).json({ error: 'Failed to fetch child tasks', details: error.message });
    }
};

export const getTaskById = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { id } = req.params;

        const task = await rdProjectService.getTaskById(userId, isFullAccess, id, tenantId);
        res.json(task);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: 'Tenant context is required' });
        if (error.message === 'Unauthorized') return res.status(403).json({ error: 'Unauthorized access to task' });
        if (error.message === 'Task not found') return res.status(404).json({ error: 'Task not found' });
        console.error('Error fetching R&D task:', error);
        res.status(500).json({ error: 'Failed to fetch R&D task' });
    }
};

/** POST /api/rd-tasks/:id/flush-activity-buffer — commit buffered autosave activity into one follow-up (explicit user intent). */
export const flushTaskActivityBuffer = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const { id } = req.params;
        const result = await rdProjectService.flushTaskActivityBufferForUser(userId, isFullAccess, id, tenantId);
        res.json(result);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: 'Tenant context is required' });
        if (error.message === 'Unauthorized') return res.status(403).json({ error: 'Unauthorized access to task' });
        if (error.message === 'Task not found') return res.status(404).json({ error: 'Task not found' });
        console.error('Error flushing RD task activity buffer:', error);
        res.status(500).json({ error: 'Failed to flush activity buffer' });
    }
};

export const createTask = async (req, res) => {
    try {
        if (!validateEnvUserPasswordShape(req.body, res)) return;
        const userId = req.headers['x-user-id'];
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const tenantId = getTenantId(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';

        const task = await rdProjectService.createTask(userId, isFullAccess, userName, ipAddress, req.body, tenantId);
        res.status(201).json(task);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        if (error?.code === 'TICKET_ALREADY_HAS_LINKED_RD_TASK') {
            return res.status(409).json({ error: 'This ticket already has a linked R&D task.', code: error.code });
        }
        if (String(error?.message || '').startsWith('QA defect required fields missing:')) {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'Unauthorized') {
            return res.status(403).json({ error: 'Unauthorized access to project' });
        }
        console.error('Error creating R&D task:', error);
        res.status(500).json({ error: 'Failed to create R&D task' });
    }
};

export const updateTask = async (req, res) => {
    try {
        if (!validateEnvUserPasswordShape(req.body, res)) return;
        const userId = req.headers['x-user-id'];
        const tenantId = getTenantId(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const { id } = req.params;

        const task = await rdProjectService.updateTask(userId, userName, ipAddress, id, req.body, tenantId);
        res.json(task);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        if (error?.code === 'TICKET_ALREADY_HAS_LINKED_RD_TASK') {
            return res.status(409).json({ error: 'This ticket already has a linked R&D task.', code: error.code });
        }
        if (String(error?.message || '').startsWith('QA defect required fields missing:')) {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'Unauthorized') {
            return res.status(403).json({ error: 'Unauthorized access to task' });
        }
        console.error('Error updating R&D task:', error);
        res.status(500).json({ error: 'Failed to update R&D task' });
    }
};

export const batchAssignTasks = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const tenantId = getTenantId(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const { projectId, taskIds, assignedTo } = req.body || {};
        if (!Array.isArray(taskIds) || taskIds.length === 0) {
            return res.status(400).json({ error: 'non-empty taskIds are required' });
        }
        const result = await rdProjectService.batchAssignTasks(userId, userName, ipAddress, projectId, taskIds, assignedTo, tenantId);
        res.json(result);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        if (error.message === 'Unauthorized') {
            return res.status(403).json({ error: 'Unauthorized access to project' });
        }
        console.error('Error batch assigning R&D tasks:', error);
        res.status(500).json({ error: 'Failed to batch assign tasks' });
    }
};

export const updateTaskStatus = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const tenantId = getTenantId(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const { id } = req.params;
        const { status } = req.body;

        const task = await rdProjectService.updateTaskStatus(userId, userName, ipAddress, id, status, tenantId);
        res.json(task);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        if (error.message === 'Unauthorized') {
            return res.status(403).json({ error: 'Unauthorized access to task' });
        }
        console.error('Error updating task status:', error);
        res.status(500).json({ error: 'Failed to update task status' });
    }
};

export const deleteTask = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const tenantId = getTenantId(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const { id } = req.params;

        await rdProjectService.deleteTask(userId, userName, ipAddress, id, tenantId);
        res.json({ success: true });
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        if (error.message === 'Unauthorized') {
            return res.status(403).json({ error: 'Unauthorized access to task' });
        }
        console.error('Error deleting task:', error);
        res.status(500).json({ error: 'Failed to delete task' });
    }
};

// --- Design Docs ---

export const getDesignDocs = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { taskId } = req.params;
        const docs = await rdProjectService.getDesignDocs(taskId, tenantId);
        res.json(docs);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        console.error('Error fetching design docs:', error);
        res.status(500).json({ error: 'Failed to fetch design docs' });
    }
};

export const upsertDesignDoc = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { taskId } = req.params;
        const { docType, docUrl } = req.body;
        if (!docType || typeof docType !== 'string') {
            return res.status(400).json({ error: 'Parameter "docType" is required.' });
        }
        const result = await rdProjectService.upsertDesignDoc(taskId, docType, docUrl || '', tenantId);
        res.json(result || { deleted: true });
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        console.error('Error upserting design doc:', error);
        res.status(500).json({ error: 'Failed to upsert design doc' });
    }
};

// --- Follow-ups ---

export const getFollowUps = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { taskId } = req.params;
        const followUps = await rdProjectService.getFollowUps(taskId, tenantId);
        res.json(followUps);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        console.error('Error fetching follow-ups:', error);
        res.status(500).json({ error: 'Failed to fetch follow-ups' });
    }
};

export const createFollowUp = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const tenantId = getTenantId(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const { taskId } = req.params;
        const { content } = req.body;

        const followUp = await rdProjectService.createFollowUp(userId, content, taskId, tenantId);
        res.status(201).json(followUp);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        console.error('Error creating follow-up:', error);
        res.status(500).json({ error: 'Failed to create follow-up' });
    }
};

export const updateFollowUp = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const tenantId = getTenantId(req);
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const { id } = req.params;
        const { content } = req.body;

        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const followUp = await rdProjectService.updateFollowUp(userId, userName, isFullAccess, ipAddress, id, content, tenantId);
        res.json(followUp);
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: 'Tenant context is required' });
        if (error.message === 'Unauthorized') return res.status(403).json({ error: 'Unauthorized' });
        if (error.message === 'Follow-up not found') return res.status(404).json({ error: 'Follow-up not found' });
        console.error('Error updating follow-up:', error);
        res.status(500).json({ error: 'Failed to update follow-up' });
    }
};

export const deleteFollowUp = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const tenantId = getTenantId(req);
        const isFullAccess = hasUnscopedRdProjectAccess(req);
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const { id } = req.params;

        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        await rdProjectService.deleteFollowUp(userId, userName, isFullAccess, ipAddress, id, tenantId);
        res.json({ success: true });
    } catch (error) {
        if (error?.code === 'TENANT_REQUIRED') return res.status(403).json({ error: 'Tenant context is required' });
        if (error.message === 'Unauthorized') return res.status(403).json({ error: 'Unauthorized' });
        if (error.message === 'Follow-up not found') return res.status(404).json({ error: 'Follow-up not found' });
        console.error('Error deleting follow-up:', error);
        res.status(500).json({ error: 'Failed to delete follow-up' });
    }
};

// --- Product Iterations ---

export const getAllIterations = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const pageQ = req.query.page;
        const limitQ = req.query.limit;
        if (pageQ !== undefined && pageQ !== '' || limitQ !== undefined && limitQ !== '') {
            const result = await iterationService.getIterationsPaged(req.query || {}, tenantId);
            return res.json(result);
        }
        const iterations = await iterationService.getAllIterations(tenantId);
        res.json(iterations);
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
        console.error('Error fetching all iterations:', error);
        res.status(500).json({ error: 'Failed to fetch iterations', details: error.message });
    }
};

export const getIterationListFilterMeta = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const meta = await iterationService.getIterationListFilterMeta(tenantId);
        res.json(meta);
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
        console.error('Error fetching iteration list filter meta:', error);
        res.status(500).json({ error: 'Failed to fetch iteration filter meta', details: error.message });
    }
};

export const getIterationsDirectory = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const projectId = String(req.query.projectId || '').trim() || null;
        const productLineId = String(req.query.productLineId || '').trim() || null;
        const idsRaw = String(req.query.ids || '').trim();
        const ids = idsRaw ? idsRaw.split(',').map((s) => s.trim()).filter(Boolean) : [];
        const iterations = await iterationService.getIterationsDirectory({ projectId, ids, productLineId, tenantId });
        res.json(iterations);
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
        console.error('Error fetching iteration directory:', error);
        res.status(500).json({ error: 'Failed to fetch iteration directory', details: error.message });
    }
};

export const getProjectIterations = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { projectId } = req.params;
        const iterations = await iterationService.getProjectIterations(projectId, tenantId);
        res.json(iterations);
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
        console.error('Error fetching iterations:', error);
        res.status(500).json({ error: 'Failed to fetch iterations', details: error.message });
    }
};

export const getIterationById = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { id } = req.params;
        const iteration = await iterationService.getIterationById(id, tenantId);

        if (!iteration) {
            return res.status(404).json({ error: 'Iteration not found' });
        }

        res.json(iteration);
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
        console.error('Error fetching iteration:', error);
        res.status(500).json({ error: 'Failed to fetch iteration', details: error.message });
    }
};

export const createIteration = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';

        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const { productLineIds: _productLineIds } = req.body;
        if (req.body.version) {
            return res.status(400).json({ error: '版本号请在发布迭代时填写，创建/编辑时不指定' });
        }

        const iteration = await iterationService.createIteration(req.body, userId, userName, tenantId);
        res.status(201).json(iteration);
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
        console.error('Error creating iteration:', error);
        res.status(500).json({ error: 'Failed to create iteration', details: error.message });
    }
};

export const updateIteration = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const userId = req.headers['x-user-id'];
        const { id } = req.params;

        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const { version, productLineIds } = req.body;
        if (version) {
            if (!iterationService.validateVersionFormat(version)) {
                return res.status(400).json({ error: 'Version must be in x.y.z format (e.g. 2.4.0)' });
            }
            const existing = await iterationService.getIterationById(id, tenantId);
            const versionChanged = existing?.version !== version;
            const plIds = Array.isArray(productLineIds) && productLineIds.length > 0
                ? productLineIds
                : existing?.productLineIds;
            if (versionChanged && plIds && plIds.length > 0) {
                const conflict = await iterationService.checkVersionUniqueness(version, plIds, id, tenantId);
                if (conflict) {
                    return res.status(409).json({
                        code: 'VERSION_CONFLICT',
                        message: `版本 ${version} 已被迭代「${conflict.conflictingIterationName}」占用，请调整`,
                        conflictingIterationId: conflict.conflictingIterationId
                    });
                }
            }
        }

        const iteration = await iterationService.updateIteration(id, req.body, userId, tenantId);
        res.json(iteration);
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
        console.error('Error updating iteration:', error);
        res.status(500).json({ error: 'Failed to update iteration', details: error.message });
    }
};

export const suggestVersion = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const productLineIds = String(req.query.productLineIds || '').split(',').filter(Boolean);
        const isBugfixOnly = req.query.isBugfixOnly === 'true';
        if (productLineIds.length === 0) {
            return res.status(400).json({ error: 'productLineIds is required' });
        }
        const suggestedVersion = await iterationService.suggestVersion(productLineIds, isBugfixOnly, tenantId);
        res.json({ suggestedVersion });
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
        console.error('Error suggesting version:', error);
        res.status(500).json({ error: 'Failed to suggest version' });
    }
};

export const deleteIteration = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const userId = req.headers['x-user-id'];
        const { id } = req.params;

        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        await iterationService.deleteIteration(id, userId, tenantId);
        res.json({ success: true });
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
        console.error('Error deleting iteration:', error);
        res.status(500).json({ error: 'Failed to delete iteration', details: error.message });
    }
};

export const sendIterationNotification = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { id } = req.params;
        const iteration = await iterationService.getIterationById(id, tenantId);
        if (!iteration) {
            return res.status(404).json({ error: 'Iteration not found' });
        }
        if (iteration.notificationSentAt) {
            return res.status(409).json({ error: 'Notification already sent' });
        }

        await iterationService.markIterationNotificationSent(id, tenantId);

        const releasePayload = {
            id: iteration.id,
            product_name: iteration.name,
            version: iteration.version || '-',
            release_date: iteration.endDate || iteration.updatedAt,
            status: 'released',
            release_environment: '',
            release_notes: iteration.goalDescription || '',
            detail_url: `${config.appUrl}/product?tab=ITERATIONS&view=LIST&iterationId=${iteration.id}`,
        };
        try {
            const result = await sendReleaseNotificationEmail(releasePayload, iteration.memberIds);
            res.json({ message: 'Notification sent', ...result });
        } catch (emailError) {
            await iterationService.clearIterationNotificationSent(id, tenantId);
            throw emailError;
        }
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') return res.status(403).json({ error: error.message });
        console.error('[IterationNotification] Send failed:', error);
        res.status(500).json({ error: 'Failed to send notification', details: error.message });
    }
};

// --- Code Reviews ---
export const getCodeReviews = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { q, status } = req.query;
        const rows = await rdProjectService.getCodeReviews({ q, status }, tenantId);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching code reviews:', error);
        res.status(500).json({ error: 'Failed to fetch code reviews' });
    }
};

export const getCodeReviewOptions = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const options = await rdProjectService.getCodeReviewOptions(tenantId);
        res.json(options);
    } catch (error) {
        console.error('Error fetching code review options:', error);
        res.status(500).json({ error: 'Failed to fetch code review options' });
    }
};

export const createCodeReview = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const row = await rdProjectService.createCodeReview(userId, userName, ipAddress, req.body || {}, tenantId);
        res.status(201).json(row);
    } catch (error) {
        if (error.message === 'Requirement is required') return res.status(400).json({ error: error.message });
        console.error('Error creating code review:', error);
        res.status(500).json({ error: 'Failed to create code review' });
    }
};

export const updateCodeReview = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'] ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown') : 'Unknown';
        const ipAddress = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const { id } = req.params;
        const row = await rdProjectService.updateCodeReview(id, userId, userName, ipAddress, req.body || {}, tenantId);
        res.json(row);
    } catch (error) {
        if (error.message === 'Invalid code review id') return res.status(400).json({ error: error.message });
        if (error.message === 'Code review not found') return res.status(404).json({ error: error.message });
        if (error.message === 'Requirement is required') return res.status(400).json({ error: error.message });
        console.error('Error updating code review:', error);
        res.status(500).json({ error: 'Failed to update code review' });
    }
};
