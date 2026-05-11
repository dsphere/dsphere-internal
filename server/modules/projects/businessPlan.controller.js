import * as businessPlanService from './businessPlan.service.js';
import { guardBusinessPlanRecordById } from './projectAccess.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * Business Plan Records Controller
 * Handles HTTP requests for business plan record management
 */

/**
 * GET /api/projects/:projectId/business-plan
 * Get all business plan records for a project
 */
export const getBusinessPlanRecords = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { projectId } = req.params;
        const records = await businessPlanService.getBusinessPlanRecordsByProject(projectId);
        res.json(records);
    } catch (error) {
        console.error('Error fetching business plan records:', error);
        res.status(500).json({ error: error.message });
    }
};

/**
 * GET /api/business-plan/:id
 * Get a single business plan record by ID
 */
export const getBusinessPlanRecord = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        if (!(await guardBusinessPlanRecordById(req, res, id))) return;
        const record = await businessPlanService.getBusinessPlanRecordById(id);
        res.json(record);
    } catch (error) {
        console.error('Error fetching business plan record:', error);
        res.status(404).json({ error: error.message });
    }
};

/**
 * POST /api/projects/:projectId/business-plan
 * Create a new business plan record
 */
export const createBusinessPlanRecord = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { projectId } = req.params;
        const data = { ...req.body, projectId };
        const record = await businessPlanService.createBusinessPlanRecord(data);
        res.status(201).json(record);
    } catch (error) {
        console.error('Error creating business plan record:', error);
        if (error.code === 'STAGE_GATE_BLOCKED') {
            return res.status(409).json({
                error: 'Stage gate validation failed',
                details: error.details
            });
        }
        res.status(500).json({ error: error.message });
    }
};

/**
 * PUT /api/business-plan/:id
 * Update an existing business plan record
 */
export const updateBusinessPlanRecord = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        if (!(await guardBusinessPlanRecordById(req, res, id))) return;
        const record = await businessPlanService.updateBusinessPlanRecord(id, req.body);
        res.json(record);
    } catch (error) {
        console.error('Error updating business plan record:', error);
        if (error.code === 'STAGE_GATE_BLOCKED') {
            return res.status(409).json({
                error: 'Stage gate validation failed',
                details: error.details
            });
        }
        res.status(500).json({ error: error.message });
    }
};

/**
 * DELETE /api/business-plan/:id
 * Delete a business plan record
 */
export const deleteBusinessPlanRecord = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const _tenantId = getTenantId(req);
        const { id } = req.params;
        if (!(await guardBusinessPlanRecordById(req, res, id))) return;
        const result = await businessPlanService.deleteBusinessPlanRecord(id);
        res.json(result);
    } catch (error) {
        console.error('Error deleting business plan record:', error);
        res.status(500).json({ error: error.message });
    }
};
