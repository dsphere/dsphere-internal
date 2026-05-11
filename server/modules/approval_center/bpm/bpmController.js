/**
 * BPM API Controller
 * 
 * HTTP handlers for BPM definition management, validation, deployment, and simulation.
 */

import * as bpmDefinitionService from './bpmDefinitionService.js';
import { getInstanceExecutionStatus } from './bpmRuntime.js';
import { getInstancePendingTimers } from './bpmTimerService.js';
import { assessMigrationComplexity } from './bpmLegacyMigration.js';

/**
 * Helper to extract tenant ID and user ID from request
 */
function getRequestContext(req) {
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
    const rawUid = req.headers['x-user-id'];
    const userId = Number(rawUid);
    return {
        tenantId,
        userId: Number.isFinite(userId) && userId > 0 ? userId : null
    };
}

/**
 * List all BPM definitions
 * GET /api/approval-center/bpm/definitions
 */
export async function listDefinitions(req, res, next) {
    try {
        const { tenantId } = getRequestContext(req);
        const { flowKey, isTemplate, limit, offset } = req.query;
        
        const result = await bpmDefinitionService.listBpmDefinitions({
            tenantId,
            flowKey,
            isTemplate: isTemplate === 'true' ? true : isTemplate === 'false' ? false : undefined,
            limit: limit ? parseInt(limit, 10) : 50,
            offset: offset ? parseInt(offset, 10) : 0
        });
        
        return res.json(result);
    } catch (error) {
        next(error);
    }
}

/**
 * Get a BPM definition by ID
 * GET /api/approval-center/bpm/definitions/:id
 */
export async function getDefinition(req, res, next) {
    try {
        const { tenantId } = getRequestContext(req);
        const { id } = req.params;
        
        const definition = await bpmDefinitionService.getBpmDefinition(id, tenantId);
        
        if (!definition) {
            return res.status(404).json({ error: 'Definition not found' });
        }
        
        return res.json({ data: definition });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * Get a BPM definition by flow key
 * GET /api/approval-center/bpm/definitions/by-flow-key/:flowKey
 */
export async function getDefinitionByFlowKey(req, res, next) {
    try {
        const { tenantId } = getRequestContext(req);
        const { flowKey } = req.params;
        
        const definition = await bpmDefinitionService.getBpmDefinitionByFlowKey(flowKey, tenantId);
        
        if (!definition) {
            return res.status(404).json({ error: 'Definition not found' });
        }
        
        return res.json({ data: definition });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * Create a new BPM definition
 * POST /api/approval-center/bpm/definitions
 */
export async function createDefinition(req, res, next) {
    try {
        const { tenantId, userId } = getRequestContext(req);
        const { flowKey, name, description, graphJson, isTemplate } = req.body;
        
        if (!flowKey) {
            return res.status(400).json({ error: 'flowKey required' });
        }
        
        const definition = await bpmDefinitionService.createBpmDefinition({
            flowKey,
            name,
            description,
            graphJson: graphJson || { nodes: [], edges: [] },
            isTemplate,
            userId,
            tenantId
        });
        
        return res.status(201).json({ data: definition });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ 
                error: error.message,
                validationErrors: error.validationErrors 
            });
        }
        next(error);
    }
}

/**
 * Update a BPM definition
 * PUT /api/approval-center/bpm/definitions/:id
 */
export async function updateDefinition(req, res, next) {
    try {
        const { tenantId } = getRequestContext(req);
        const { id } = req.params;
        const { name, description, graphJson, metadata } = req.body;
        
        const definition = await bpmDefinitionService.updateBpmDefinition(id, {
            name,
            description,
            graphJson,
            metadata,
            tenantId
        });
        
        return res.json({ data: definition });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ 
                error: error.message,
                validationErrors: error.validationErrors 
            });
        }
        next(error);
    }
}

/**
 * Delete a BPM definition
 * DELETE /api/approval-center/bpm/definitions/:id
 */
export async function deleteDefinition(req, res, next) {
    try {
        const { tenantId } = getRequestContext(req);
        const { id } = req.params;
        
        await bpmDefinitionService.deleteBpmDefinition(id, tenantId);
        
        return res.json({ success: true });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * Create a new version of a definition
 * POST /api/approval-center/bpm/definitions/:id/versions
 */
export async function createVersion(req, res, next) {
    try {
        const { tenantId, userId } = getRequestContext(req);
        const { id } = req.params;
        const { graphJson } = req.body;
        
        const version = await bpmDefinitionService.createBpmDefinitionVersion(id, {
            graphJson,
            userId,
            tenantId
        });
        
        return res.status(201).json({ data: version });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * List versions of a definition
 * GET /api/approval-center/bpm/definitions/:id/versions
 */
export async function listVersions(req, res, next) {
    try {
        const { tenantId } = getRequestContext(req);
        const { id } = req.params;
        
        const versions = await bpmDefinitionService.getBpmDefinitionVersions(id, tenantId);
        
        return res.json({ data: versions });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * Publish (deploy) a definition version
 * POST /api/approval-center/bpm/versions/:versionId/publish
 */
export async function publishVersion(req, res, next) {
    try {
        const { tenantId, userId } = getRequestContext(req);
        const { versionId } = req.params;
        
        const version = await bpmDefinitionService.publishBpmDefinitionVersion(versionId, {
            userId,
            tenantId
        });
        
        return res.json({ data: version });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * Get active version for a flow key
 * GET /api/approval-center/bpm/active/:flowKey
 */
export async function getActiveVersion(req, res, next) {
    try {
        const { tenantId } = getRequestContext(req);
        const { flowKey } = req.params;
        
        const version = await bpmDefinitionService.getActiveVersionByFlowKey(flowKey, tenantId);
        
        if (!version) {
            return res.status(404).json({ error: 'No active version found' });
        }
        
        return res.json({ data: version });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * Validate a graph without saving
 * POST /api/approval-center/bpm/validate
 */
export async function validateGraph(req, res, next) {
    try {
        const { graphJson, flowKey } = req.body;
        
        if (!graphJson) {
            return res.status(400).json({ error: 'graphJson required' });
        }
        
        const result = bpmDefinitionService.validateGraph(graphJson, flowKey || 'validation');
        
        return res.json(result);
    } catch (error) {
        next(error);
    }
}

/**
 * Simulate execution path through graph
 * POST /api/approval-center/bpm/simulate
 */
export async function simulate(req, res, next) {
    try {
        const { graphJson, context } = req.body;
        
        if (!graphJson) {
            return res.status(400).json({ error: 'graphJson required' });
        }
        
        const result = bpmDefinitionService.simulateExecution(graphJson, context || {});
        
        return res.json(result);
    } catch (error) {
        next(error);
    }
}

/**
 * Compare two definition versions
 * GET /api/approval-center/bpm/versions/compare
 */
export async function compareVersions(req, res, next) {
    try {
        const { tenantId } = getRequestContext(req);
        const { version1, version2 } = req.query;
        
        if (!version1 || !version2) {
            return res.status(400).json({ error: 'version1 and version2 required' });
        }
        
        const diff = await bpmDefinitionService.compareBpmVersions(version1, version2, tenantId);
        
        return res.json(diff);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * Import from legacy steps_json format
 * POST /api/approval-center/bpm/import-legacy
 */
export async function importLegacy(req, res, next) {
    try {
        const { tenantId, userId } = getRequestContext(req);
        const { flowKey, stepsJson, name } = req.body;
        
        if (!flowKey || !stepsJson) {
            return res.status(400).json({ error: 'flowKey and stepsJson required' });
        }
        
        const result = await bpmDefinitionService.importFromLegacy({
            flowKey,
            stepsJson,
            name,
            userId,
            tenantId
        });
        
        return res.status(201).json(result);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * Export to legacy steps_json format
 * GET /api/approval-center/bpm/definitions/:id/export-legacy
 */
export async function exportLegacy(req, res, next) {
    try {
        const { tenantId } = getRequestContext(req);
        const { id } = req.params;
        
        const result = await bpmDefinitionService.exportToLegacy(id, tenantId);
        
        return res.json(result);
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * Get BPM execution status for an approval instance
 * GET /api/approval-center/bpm/instances/:instanceId/execution-status
 */
export async function getExecutionStatus(req, res, next) {
    try {
        const { tenantId } = getRequestContext(req);
        const { instanceId } = req.params;
        
        const status = await getInstanceExecutionStatus(instanceId, tenantId);
        
        if (!status) {
            return res.status(404).json({ error: 'Instance not found' });
        }
        
        return res.json({ data: status });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        next(error);
    }
}

/**
 * Get pending timers for an instance
 * GET /api/approval-center/bpm/instances/:instanceId/timers
 */
export async function getInstanceTimers(req, res, next) {
    try {
        const { instanceId } = req.params;
        
        const timers = await getInstancePendingTimers(instanceId);
        
        return res.json({ data: timers });
    } catch (error) {
        next(error);
    }
}

/**
 * Assess migration complexity for legacy definitions
 * POST /api/approval-center/bpm/assess-migration
 */
export async function assessMigration(req, res, next) {
    try {
        const { stepsJson, flowKey } = req.body;
        
        const assessment = assessMigrationComplexity({ 
            flow_key: flowKey, 
            steps_json: stepsJson 
        });
        
        return res.json(assessment);
    } catch (error) {
        next(error);
    }
}
