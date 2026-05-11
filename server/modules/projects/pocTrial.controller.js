import * as pocTrialService from './pocTrial.service.js';
import { guardPocTrialById, requireSalesProjectAccessOr404 } from './projectAccess.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null; // tenantId filter helper

/**
 * POC Trials Controller
 * Handles HTTP requests for POC trial management
 */

/**
 * GET /api/projects/:projectId/poc-trials
 * Get all POC trials for a project
 */
export const getPOCTrials = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!req.auth?.userId && !req.headers['x-user-id']) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        const trials = await pocTrialService.getPOCTrialsByProject(projectId, tenantId);
        res.json(trials);
    } catch (error) {
        console.error('Error fetching POC trials:', error);
        res.status(500).json({ error: error.message });
    }
};

/**
 * GET /api/poc-trials/:id
 * Get a single POC trial by ID
 */
export const getPOCTrial = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardPocTrialById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const trial = await pocTrialService.getPOCTrialById(id, tenantId);
        res.json(trial);
    } catch (error) {
        console.error('Error fetching POC trial:', error);
        res.status(404).json({ error: error.message });
    }
};

/**
 * POST /api/projects/:projectId/poc-trials
 * Create a new POC trial
 */
export const createPOCTrial = async (req, res) => {
    try {
        const { projectId } = req.params;
        if (!(await requireSalesProjectAccessOr404(req, res, projectId))) return;
        const tenantId = tenantIdFromReq(req);
        const data = { ...req.body, projectId, tenantId };
        if (!data.name && !data.title) {
            return res.status(400).json({ error: 'name or title is required' });
        }
        const trial = await pocTrialService.createPOCTrial(data);
        res.status(201).json(trial);
    } catch (error) {
        console.error('Error creating POC trial:', error);
        res.status(500).json({ error: error.message });
    }
};

/**
 * PUT /api/poc-trials/:id
 * Update an existing POC trial
 */
export const updatePOCTrial = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardPocTrialById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const trial = await pocTrialService.updatePOCTrial(id, req.body, tenantId);
        res.json(trial);
    } catch (error) {
        console.error('Error updating POC trial:', error);
        res.status(500).json({ error: error.message });
    }
};

/**
 * DELETE /api/poc-trials/:id
 * Delete a POC trial
 */
export const deletePOCTrial = async (req, res) => {
    try {
        const { id } = req.params;
        if (!(await guardPocTrialById(req, res, id))) return;
        const tenantId = tenantIdFromReq(req);
        const result = await pocTrialService.deletePOCTrial(id, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error deleting POC trial:', error);
        res.status(500).json({ error: error.message });
    }
};
