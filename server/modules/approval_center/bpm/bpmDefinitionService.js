/**
 * BPM Definition Service
 * 
 * Handles BPM definition CRUD, versioning, validation, deployment, and simulation.
 */

import { randomUUID } from 'crypto';
import prisma from '../../../utils/prisma.js';
import { requireTenantId } from '../../../utils/tenantScope.js';
import { validateBpmDefinition } from './bpmSchema.js';
import { convertLegacyStepsToBpm, convertBpmToLegacySteps } from './bpmLegacyMigration.js';
import { BPM_NODE_TYPES } from './bpmTypes.js';
import { evaluateEdgeConditions, buildEvaluationContext } from './bpmConditionEvaluator.js';

/**
 * Create a new BPM definition
 * @param {Object} params 
 * @returns {Promise<Object>}
 */
export async function createBpmDefinition({ flowKey, name, description, graphJson, isTemplate, userId, tenantId }) {
    const tid = requireTenantId(tenantId, 'createBpmDefinition');
    
    // Validate graph structure
    const graph = typeof graphJson === 'string' ? JSON.parse(graphJson) : graphJson;
    const validation = validateBpmDefinition({ flowKey, nodes: graph.nodes, edges: graph.edges });
    
    if (!validation.valid) {
        const err = new Error('Invalid BPM definition: ' + validation.errors.join('; '));
        err.statusCode = 400;
        err.validationErrors = validation.errors;
        throw err;
    }
    
    const definition = await prisma.bpm_definitions.create({
        data: {
            id: randomUUID(),
            tenant_id: tid,
            flow_key: flowKey,
            name: name || flowKey,
            description: description || null,
            graph_json: graph,
            metadata: { warnings: validation.warnings },
            is_template: isTemplate || false,
            created_by_user_id: userId || null
        }
    });
    
    return definition;
}

/**
 * Update a BPM definition
 * @param {string} definitionId 
 * @param {Object} updates 
 * @returns {Promise<Object>}
 */
export async function updateBpmDefinition(definitionId, { name, description, graphJson, metadata, tenantId }) {
    const tid = requireTenantId(tenantId, 'updateBpmDefinition');
    
    const existing = await prisma.bpm_definitions.findUnique({
        where: { id: definitionId }
    });
    
    if (!existing || existing.tenant_id !== tid) {
        const err = new Error('Definition not found');
        err.statusCode = 404;
        throw err;
    }
    
    const updates = {};
    
    if (name !== undefined) updates.name = name;
    if (description !== undefined) updates.description = description;
    if (metadata !== undefined) updates.metadata = metadata;
    
    if (graphJson !== undefined) {
        const graph = typeof graphJson === 'string' ? JSON.parse(graphJson) : graphJson;
        const validation = validateBpmDefinition({ 
            flowKey: existing.flow_key, 
            nodes: graph.nodes, 
            edges: graph.edges 
        });
        
        if (!validation.valid) {
            const err = new Error('Invalid BPM definition: ' + validation.errors.join('; '));
            err.statusCode = 400;
            err.validationErrors = validation.errors;
            throw err;
        }
        
        updates.graph_json = graph;
        updates.metadata = { ...existing.metadata, warnings: validation.warnings };
    }
    
    updates.updated_at = new Date();
    
    return prisma.bpm_definitions.update({
        where: { id: definitionId },
        data: updates
    });
}

/**
 * Get a BPM definition by ID
 * @param {string} definitionId 
 * @param {string} tenantId 
 * @returns {Promise<Object|null>}
 */
export async function getBpmDefinition(definitionId, tenantId) {
    const tid = requireTenantId(tenantId, 'getBpmDefinition');
    
    return prisma.bpm_definitions.findFirst({
        where: { id: definitionId, tenant_id: tid },
        include: {
            versions: {
                orderBy: { version: 'desc' },
                take: 10
            },
            created_by: {
                select: { id: true, name: true, avatar_url: true }
            }
        }
    });
}

/**
 * Get definition by flow key
 * @param {string} flowKey 
 * @param {string} tenantId 
 * @returns {Promise<Object|null>}
 */
export async function getBpmDefinitionByFlowKey(flowKey, tenantId) {
    const tid = requireTenantId(tenantId, 'getBpmDefinitionByFlowKey');
    
    return prisma.bpm_definitions.findFirst({
        where: { flow_key: flowKey, tenant_id: tid },
        include: {
            versions: {
                where: { is_active: true },
                take: 1
            }
        }
    });
}

/**
 * List BPM definitions
 * @param {Object} params 
 * @returns {Promise<Object[]>}
 */
export async function listBpmDefinitions({ tenantId, flowKey, isTemplate, limit = 50, offset = 0 }) {
    const tid = requireTenantId(tenantId, 'listBpmDefinitions');
    
    const where = { tenant_id: tid };
    if (flowKey) where.flow_key = flowKey;
    if (isTemplate !== undefined) where.is_template = isTemplate;
    
    const [definitions, total] = await Promise.all([
        prisma.bpm_definitions.findMany({
            where,
            orderBy: { updated_at: 'desc' },
            skip: offset,
            take: limit,
            include: {
                versions: {
                    where: { is_active: true },
                    select: { id: true, version: true, status: true, published_at: true }
                },
                created_by: {
                    select: { id: true, name: true, avatar_url: true }
                }
            }
        }),
        prisma.bpm_definitions.count({ where })
    ]);
    
    return { definitions, total, limit, offset };
}

/**
 * Delete a BPM definition
 * @param {string} definitionId 
 * @param {string} tenantId 
 */
export async function deleteBpmDefinition(definitionId, tenantId) {
    const tid = requireTenantId(tenantId, 'deleteBpmDefinition');
    
    const existing = await prisma.bpm_definitions.findUnique({
        where: { id: definitionId },
        include: { versions: { where: { is_active: true } } }
    });
    
    if (!existing || existing.tenant_id !== tid) {
        const err = new Error('Definition not found');
        err.statusCode = 404;
        throw err;
    }
    
    // Check if there are active instances using this definition
    if (existing.versions.length > 0) {
        const activeInstances = await prisma.approval_instances.count({
            where: {
                definition_version_id: { in: existing.versions.map(v => v.id) },
                status: 'RUNNING'
            }
        });
        
        if (activeInstances > 0) {
            const err = new Error('Cannot delete definition with active instances');
            err.statusCode = 400;
            throw err;
        }
    }
    
    await prisma.bpm_definitions.delete({
        where: { id: definitionId }
    });
}

/**
 * Create a new version of a definition
 * @param {string} definitionId 
 * @param {Object} params 
 * @returns {Promise<Object>}
 */
export async function createBpmDefinitionVersion(definitionId, { graphJson, userId: _userId, tenantId }) {
    const tid = requireTenantId(tenantId, 'createBpmDefinitionVersion');
    
    const definition = await prisma.bpm_definitions.findUnique({
        where: { id: definitionId },
        include: {
            versions: {
                orderBy: { version: 'desc' },
                take: 1
            }
        }
    });
    
    if (!definition || definition.tenant_id !== tid) {
        const err = new Error('Definition not found');
        err.statusCode = 404;
        throw err;
    }
    
    const graph = graphJson 
        ? (typeof graphJson === 'string' ? JSON.parse(graphJson) : graphJson)
        : definition.graph_json;
    
    const validation = validateBpmDefinition({
        flowKey: definition.flow_key,
        nodes: graph.nodes,
        edges: graph.edges
    });
    
    const nextVersion = (definition.versions[0]?.version || 0) + 1;
    
    const version = await prisma.bpm_definition_versions.create({
        data: {
            id: randomUUID(),
            tenant_id: tid,
            definition_id: definitionId,
            version: nextVersion,
            graph_json: graph,
            validation_result: { valid: validation.valid, errors: validation.errors, warnings: validation.warnings },
            status: 'DRAFT',
            is_active: false
        }
    });
    
    return version;
}

/**
 * Publish (deploy) a definition version
 * @param {string} versionId 
 * @param {Object} params 
 * @returns {Promise<Object>}
 */
export async function publishBpmDefinitionVersion(versionId, { userId, tenantId }) {
    const tid = requireTenantId(tenantId, 'publishBpmDefinitionVersion');
    
    return prisma.$transaction(async (tx) => {
        const version = await tx.bpm_definition_versions.findUnique({
            where: { id: versionId },
            include: { definition: true }
        });
        
        if (!version || version.tenant_id !== tid) {
            const err = new Error('Version not found');
            err.statusCode = 404;
            throw err;
        }
        
        // Validate before publish
        const validation = version.validation_result;
        if (validation && !validation.valid) {
            const err = new Error('Cannot publish invalid definition: ' + (validation.errors || []).join('; '));
            err.statusCode = 400;
            throw err;
        }
        
        // Deactivate current active version
        await tx.bpm_definition_versions.updateMany({
            where: {
                definition_id: version.definition_id,
                is_active: true
            },
            data: {
                is_active: false,
                status: 'DEPRECATED',
                deprecated_at: new Date()
            }
        });
        
        // Activate this version
        const published = await tx.bpm_definition_versions.update({
            where: { id: versionId },
            data: {
                is_active: true,
                status: 'PUBLISHED',
                published_by_user_id: userId || null,
                published_at: new Date()
            }
        });
        
        return published;
    });
}

/**
 * Get version history for a definition
 * @param {string} definitionId 
 * @param {string} tenantId 
 * @returns {Promise<Object[]>}
 */
export async function getBpmDefinitionVersions(definitionId, tenantId) {
    const tid = requireTenantId(tenantId, 'getBpmDefinitionVersions');
    
    return prisma.bpm_definition_versions.findMany({
        where: { definition_id: definitionId, tenant_id: tid },
        orderBy: { version: 'desc' },
        include: {
            published_by: {
                select: { id: true, name: true, avatar_url: true }
            }
        }
    });
}

/**
 * Get active version for a flow key
 * @param {string} flowKey 
 * @param {string} tenantId 
 * @returns {Promise<Object|null>}
 */
export async function getActiveVersionByFlowKey(flowKey, tenantId) {
    const tid = requireTenantId(tenantId, 'getActiveVersionByFlowKey');
    
    return prisma.bpm_definition_versions.findFirst({
        where: {
            tenant_id: tid,
            is_active: true,
            definition: {
                flow_key: flowKey
            }
        },
        include: {
            definition: true
        }
    });
}

/**
 * Validate a graph without saving
 * @param {Object} graphJson 
 * @param {string} flowKey 
 * @returns {Object}
 */
export function validateGraph(graphJson, flowKey) {
    const graph = typeof graphJson === 'string' ? JSON.parse(graphJson) : graphJson;
    return validateBpmDefinition({
        flowKey,
        nodes: graph.nodes || [],
        edges: graph.edges || []
    });
}

/**
 * Simulate execution path through graph
 * @param {Object} graphJson 
 * @param {Object} sampleContext - Sample domain data for condition evaluation
 * @returns {Object}
 */
export function simulateExecution(graphJson, sampleContext = {}) {
    const graph = typeof graphJson === 'string' ? JSON.parse(graphJson) : graphJson;
    const nodes = new Map((graph.nodes || []).map(n => [n.id, n]));
    const outgoing = new Map();
    
    for (const node of graph.nodes || []) {
        outgoing.set(node.id, []);
    }
    for (const edge of graph.edges || []) {
        outgoing.get(edge.sourceNodeId)?.push(edge);
    }
    
    const startNode = Array.from(nodes.values()).find(n => n.type === BPM_NODE_TYPES.START);
    if (!startNode) {
        return { success: false, error: 'No START node found', path: [] };
    }
    
    const path = [];
    const visited = new Set();
    let currentId = startNode.id;
    let maxIterations = 100;
    
    while (currentId && maxIterations > 0) {
        maxIterations--;
        
        if (visited.has(currentId)) {
            path.push({ nodeId: currentId, action: 'cycle-detected' });
            break;
        }
        visited.add(currentId);
        
        const node = nodes.get(currentId);
        if (!node) {
            path.push({ nodeId: currentId, action: 'node-not-found' });
            break;
        }
        
        path.push({
            nodeId: node.id,
            nodeType: node.type,
            label: node.label || node.id
        });
        
        if (node.type === BPM_NODE_TYPES.END) {
            break;
        }
        
        const edges = outgoing.get(currentId) || [];
        if (edges.length === 0) {
            path.push({ nodeId: currentId, action: 'dead-end' });
            break;
        }
        
        // For gateways, evaluate conditions
        if (node.type === BPM_NODE_TYPES.EXCLUSIVE_GATEWAY || node.type === BPM_NODE_TYPES.INCLUSIVE_GATEWAY) {
            const evalContext = buildEvaluationContext(
                { applicant_user_id: sampleContext.applicantUserId || 1, current_step_no: path.length },
                sampleContext
            );
            const { passedEdges, defaultEdge, evaluationLog } = evaluateEdgeConditions(edges, evalContext);
            
            path[path.length - 1].evaluation = evaluationLog;
            
            const nextEdge = passedEdges[0] || defaultEdge;
            if (nextEdge) {
                currentId = nextEdge.targetNodeId;
            } else {
                path.push({ action: 'no-valid-path' });
                break;
            }
        } else {
            // Take first edge for non-gateway nodes
            currentId = edges[0].targetNodeId;
        }
    }
    
    return {
        success: maxIterations > 0 && path.some(p => p.nodeType === BPM_NODE_TYPES.END),
        path,
        nodeCount: graph.nodes?.length || 0,
        edgeCount: graph.edges?.length || 0
    };
}

/**
 * Compare two definition versions
 * @param {string} versionId1 
 * @param {string} versionId2 
 * @param {string} tenantId 
 * @returns {Promise<Object>}
 */
export async function compareBpmVersions(versionId1, versionId2, tenantId) {
    const tid = requireTenantId(tenantId, 'compareBpmVersions');
    
    const [v1, v2] = await Promise.all([
        prisma.bpm_definition_versions.findFirst({ where: { id: versionId1, tenant_id: tid } }),
        prisma.bpm_definition_versions.findFirst({ where: { id: versionId2, tenant_id: tid } })
    ]);
    
    if (!v1 || !v2) {
        const err = new Error('Version not found');
        err.statusCode = 404;
        throw err;
    }
    
    const graph1 = v1.graph_json;
    const graph2 = v2.graph_json;
    
    const nodes1 = new Map((graph1.nodes || []).map(n => [n.id, n]));
    const nodes2 = new Map((graph2.nodes || []).map(n => [n.id, n]));
    const edges1 = new Map((graph1.edges || []).map(e => [e.id, e]));
    const edges2 = new Map((graph2.edges || []).map(e => [e.id, e]));
    
    const diff = {
        version1: { id: v1.id, version: v1.version },
        version2: { id: v2.id, version: v2.version },
        nodes: {
            added: [],
            removed: [],
            modified: []
        },
        edges: {
            added: [],
            removed: [],
            modified: []
        }
    };
    
    // Compare nodes
    for (const [id, node] of nodes2) {
        if (!nodes1.has(id)) {
            diff.nodes.added.push(node);
        } else if (JSON.stringify(node) !== JSON.stringify(nodes1.get(id))) {
            diff.nodes.modified.push({ before: nodes1.get(id), after: node });
        }
    }
    for (const [id, node] of nodes1) {
        if (!nodes2.has(id)) {
            diff.nodes.removed.push(node);
        }
    }
    
    // Compare edges
    for (const [id, edge] of edges2) {
        if (!edges1.has(id)) {
            diff.edges.added.push(edge);
        } else if (JSON.stringify(edge) !== JSON.stringify(edges1.get(id))) {
            diff.edges.modified.push({ before: edges1.get(id), after: edge });
        }
    }
    for (const [id, edge] of edges1) {
        if (!edges2.has(id)) {
            diff.edges.removed.push(edge);
        }
    }
    
    return diff;
}

/**
 * Import from legacy steps_json format
 * @param {string} flowKey 
 * @param {Object|string} stepsJson 
 * @param {Object} params 
 * @returns {Promise<Object>}
 */
export async function importFromLegacy({ flowKey, stepsJson, name, userId, tenantId }) {
    const tid = requireTenantId(tenantId, 'importFromLegacy');
    
    const { definition: graphDef, warnings } = convertLegacyStepsToBpm(flowKey, stepsJson, { name });
    
    if (!graphDef) {
        const err = new Error('Failed to convert legacy format: ' + warnings.join('; '));
        err.statusCode = 400;
        throw err;
    }
    
    const definition = await createBpmDefinition({
        flowKey,
        name: graphDef.name,
        description: graphDef.description,
        graphJson: { nodes: graphDef.nodes, edges: graphDef.edges },
        isTemplate: false,
        userId,
        tenantId: tid
    });
    
    return {
        definition,
        warnings,
        legacyStepsCount: Array.isArray(stepsJson) ? stepsJson.length : 0
    };
}

/**
 * Export to legacy steps_json format (for backward compatibility)
 * @param {string} definitionId 
 * @param {string} tenantId 
 * @returns {Promise<Object>}
 */
export async function exportToLegacy(definitionId, tenantId) {
    const tid = requireTenantId(tenantId, 'exportToLegacy');
    
    const definition = await prisma.bpm_definitions.findFirst({
        where: { id: definitionId, tenant_id: tid }
    });
    
    if (!definition) {
        const err = new Error('Definition not found');
        err.statusCode = 404;
        throw err;
    }
    
    const { steps, warnings } = convertBpmToLegacySteps(definition);
    
    return { steps, warnings, flowKey: definition.flow_key };
}
