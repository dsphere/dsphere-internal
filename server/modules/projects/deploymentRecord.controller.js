import * as deploymentRecordService from './deploymentRecord.service.js';
import {
    createProjectEventEntry,
    getRequestActor,
    escapeHtml,
    truncateText
} from './projectEvent.helper.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * Deployment Records Controller
 * Handles HTTP requests for deployment record management
 */

/**
 * GET /api/projects/:projectId/deployment-records
 * Get all deployment records for a project
 */
export const getDeploymentRecords = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { projectId } = req.params;
        const records = await deploymentRecordService.getDeploymentRecordsByProject(projectId);
        res.json(records);
    } catch (error) {
        console.error('Error fetching deployment records:', error);
        res.status(500).json({ error: error.message });
    }
};

/**
 * GET /api/deployment-records/:id
 * Get a single deployment record by ID
 */
export const getDeploymentRecord = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        const record = await deploymentRecordService.getDeploymentRecordById(id);
        res.json(record);
    } catch (error) {
        console.error('Error fetching deployment record:', error);
        res.status(404).json({ error: error.message });
    }
};

/**
 * POST /api/projects/:projectId/deployment-records
 * Create a new deployment record
 */
export const createDeploymentRecord = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { projectId } = req.params;
        const data = { ...req.body, projectId };
        const record = await deploymentRecordService.createDeploymentRecord(data);
        try {
            const actor = getRequestActor(req);
            const summary = [
                '<strong>Deployment Record Created</strong>',
                `<strong>Environment:</strong> ${escapeHtml(record.environment || '-')}`,
                `<strong>Date:</strong> ${escapeHtml(record.date || '-')}`,
                `<strong>Members:</strong> ${record.members?.length || 0}${record.members?.length ? ` (${escapeHtml((record.members || []).join(', '))})` : ''}`,
                `<strong>Comments:</strong> ${escapeHtml(truncateText(record.comments || ''))}`
            ].join('<br/>');
            await createProjectEventEntry(projectId, {
                type: 'Deployment',
                description: summary,
                actor
            });
        } catch (eventError) {
            console.error('Failed to create project event for deployment create:', eventError);
        }
        res.status(201).json(record);
    } catch (error) {
        console.error('Error creating deployment record:', error);
        res.status(500).json({ error: error.message });
    }
};

/**
 * PUT /api/deployment-records/:id
 * Update an existing deployment record
 */
export const updateDeploymentRecord = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        const record = await deploymentRecordService.updateDeploymentRecord(id, req.body);
        res.json(record);
    } catch (error) {
        console.error('Error updating deployment record:', error);
        res.status(500).json({ error: error.message });
    }
};

/**
 * DELETE /api/deployment-records/:id
 * Delete a deployment record
 */
export const deleteDeploymentRecord = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        const result = await deploymentRecordService.deleteDeploymentRecord(id);
        res.json(result);
    } catch (error) {
        console.error('Error deleting deployment record:', error);
        res.status(500).json({ error: error.message });
    }
};
