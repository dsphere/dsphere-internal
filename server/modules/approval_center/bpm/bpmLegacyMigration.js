/**
 * BPM Legacy Migration
 * 
 * Converts existing linear steps_json format to BPM graph definitions.
 * Provides compatibility layer for existing approval domains.
 */

import { BPM_NODE_TYPES, BPM_EDGE_TYPES, BPM_LEGACY_FLOW_KEYS, BPM_DEFAULTS } from './bpmTypes.js';
import { createEmptyDefinition } from './bpmSchema.js';

/**
 * @typedef {Object} LegacyStep
 * @property {string} [kind] - 'supervisor_chain', 'role', 'fixed_user'
 * @property {number} [approver_id] - Direct approver user ID
 * @property {string} [approver_role] - Role key for role-based approval
 * @property {number} [maxDepth] - Max supervisor chain depth
 * @property {string} [roleKey] - Role key for role steps
 * @property {number} [userId] - User ID for fixed_user steps
 */

/**
 * Convert a legacy step to BPM node(s)
 * @param {LegacyStep} step 
 * @param {number} index 
 * @returns {Object[]} Array of BPM nodes (supervisor_chain expands to one node with config)
 */
function legacyStepToNodes(step, index) {
    const baseX = 200 + (index * 150);
    const baseY = 200;
    
    if (step.kind === 'supervisor_chain') {
        return [{
            id: `step-${index}`,
            type: BPM_NODE_TYPES.SUPERVISOR_TASK,
            label: `Supervisor Chain (depth ${step.maxDepth || BPM_DEFAULTS.maxSupervisorChainDepth})`,
            config: {
                maxDepth: step.maxDepth || BPM_DEFAULTS.maxSupervisorChainDepth,
                skipSelf: true,
                taskName: 'Supervisor Approval',
                allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT']
            },
            position: { x: baseX, y: baseY }
        }];
    }
    
    if (step.kind === 'role') {
        return [{
            id: `step-${index}`,
            type: BPM_NODE_TYPES.ROLE_TASK,
            label: `Role: ${step.roleKey || 'unknown'}`,
            config: {
                assigneeRole: step.roleKey,
                taskName: `${step.roleKey} Approval`,
                allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT'],
                assignmentStrategy: 'any' // Any user with role can act
            },
            position: { x: baseX, y: baseY }
        }];
    }
    
    if (step.kind === 'fixed_user') {
        return [{
            id: `step-${index}`,
            type: BPM_NODE_TYPES.USER_TASK,
            label: `User: ${step.userId}`,
            config: {
                assigneeUserId: step.userId,
                taskName: 'User Approval',
                allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT']
            },
            position: { x: baseX, y: baseY }
        }];
    }
    
    // Legacy flat format with approver_id or approver_role
    if (step.approver_id != null) {
        return [{
            id: `step-${index}`,
            type: BPM_NODE_TYPES.USER_TASK,
            label: `Approver ${step.approver_id}`,
            config: {
                assigneeUserId: step.approver_id,
                taskName: 'Approval',
                allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT']
            },
            position: { x: baseX, y: baseY }
        }];
    }
    
    if (step.approver_role != null) {
        return [{
            id: `step-${index}`,
            type: BPM_NODE_TYPES.ROLE_TASK,
            label: `Role: ${step.approver_role}`,
            config: {
                assigneeRole: step.approver_role,
                taskName: `${step.approver_role} Approval`,
                allowedActions: ['APPROVE', 'REJECT', 'RETURN', 'COMMENT'],
                assignmentStrategy: 'any'
            },
            position: { x: baseX, y: baseY }
        }];
    }
    
    // Unknown step type - create placeholder
    return [{
        id: `step-${index}`,
        type: BPM_NODE_TYPES.USER_TASK,
        label: `Unknown Step ${index}`,
        config: {
            assigneeUserId: null,
            taskName: 'Unknown Approval',
            allowedActions: ['APPROVE', 'REJECT', 'COMMENT']
        },
        position: { x: baseX, y: baseY }
    }];
}

/**
 * Convert legacy steps_json to BPM definition
 * @param {string} flowKey 
 * @param {LegacyStep[]|string} stepsJson 
 * @param {Object} [options]
 * @param {string} [options.name]
 * @param {string} [options.description]
 * @returns {{ definition: Object, warnings: string[] }}
 */
export function convertLegacyStepsToBpm(flowKey, stepsJson, options = {}) {
    const warnings = [];
    
    // Parse steps_json if string
    let steps;
    try {
        steps = typeof stepsJson === 'string' ? JSON.parse(stepsJson) : stepsJson;
    } catch (e) {
        return {
            definition: null,
            warnings: ['Failed to parse steps_json: ' + e.message]
        };
    }
    
    if (!Array.isArray(steps)) {
        return {
            definition: null,
            warnings: ['steps_json must be an array']
        };
    }
    
    if (steps.length === 0) {
        // Return minimal valid definition
        const definition = createEmptyDefinition(flowKey, options.name || flowKey);
        warnings.push('Empty steps array - created minimal definition');
        return { definition, warnings };
    }
    
    // Convert steps to nodes
    const taskNodes = [];
    for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        if (!step || typeof step !== 'object') {
            warnings.push(`Step ${i}: invalid step object, skipping`);
            continue;
        }
        const nodes = legacyStepToNodes(step, i);
        taskNodes.push(...nodes);
    }
    
    if (taskNodes.length === 0) {
        const definition = createEmptyDefinition(flowKey, options.name || flowKey);
        warnings.push('No valid steps found - created minimal definition');
        return { definition, warnings };
    }
    
    // Build complete definition with start and end nodes
    const nodes = [
        {
            id: 'start',
            type: BPM_NODE_TYPES.START,
            label: 'Start',
            position: { x: 50, y: 200 }
        },
        ...taskNodes,
        {
            id: 'end-approved',
            type: BPM_NODE_TYPES.END,
            label: 'Approved',
            config: { resultStatus: 'APPROVED' },
            position: { x: 200 + (taskNodes.length * 150), y: 200 }
        },
        {
            id: 'end-rejected',
            type: BPM_NODE_TYPES.END,
            label: 'Rejected',
            config: { resultStatus: 'REJECTED' },
            position: { x: 200 + (taskNodes.length * 150), y: 350 }
        }
    ];
    
    // Build edges (linear chain)
    const edges = [];
    
    // Start to first task
    edges.push({
        id: 'start-to-step-0',
        sourceNodeId: 'start',
        targetNodeId: taskNodes[0].id,
        type: BPM_EDGE_TYPES.SEQUENCE
    });
    
    // Chain tasks together
    for (let i = 0; i < taskNodes.length - 1; i++) {
        edges.push({
            id: `step-${i}-to-step-${i + 1}`,
            sourceNodeId: taskNodes[i].id,
            targetNodeId: taskNodes[i + 1].id,
            type: BPM_EDGE_TYPES.SEQUENCE,
            label: 'Approved'
        });
    }
    
    // Last task to end
    edges.push({
        id: `step-${taskNodes.length - 1}-to-end`,
        sourceNodeId: taskNodes[taskNodes.length - 1].id,
        targetNodeId: 'end-approved',
        type: BPM_EDGE_TYPES.SEQUENCE,
        label: 'Approved'
    });
    
    const definition = {
        id: null,
        flowKey,
        version: 1,
        name: options.name || flowKey,
        description: options.description || `Migrated from legacy steps_json (${steps.length} steps)`,
        nodes,
        edges,
        metadata: {
            migratedFromLegacy: true,
            originalStepsCount: steps.length,
            migratedAt: new Date().toISOString()
        },
        isActive: false
    };
    
    return { definition, warnings };
}

/**
 * Convert BPM definition back to legacy steps_json format
 * Used for backward compatibility with existing runtime
 * @param {Object} definition 
 * @returns {{ steps: Object[], warnings: string[] }}
 */
export function convertBpmToLegacySteps(definition) {
    const warnings = [];
    const steps = [];
    
    if (!definition || !definition.nodes || !definition.edges) {
        return { steps: [], warnings: ['Invalid definition'] };
    }
    
    // Build adjacency for traversal
    const nodeMap = new Map(definition.nodes.map(n => [n.id, n]));
    const outgoing = new Map();
    for (const edge of definition.edges) {
        if (!outgoing.has(edge.sourceNodeId)) {
            outgoing.set(edge.sourceNodeId, []);
        }
        outgoing.get(edge.sourceNodeId).push(edge);
    }
    
    // Find start node
    const startNode = definition.nodes.find(n => n.type === BPM_NODE_TYPES.START);
    if (!startNode) {
        return { steps: [], warnings: ['No START node found'] };
    }
    
    // Traverse linearly (for backward compat, we only support linear paths)
    const visited = new Set();
    let currentId = startNode.id;
    
    while (currentId && !visited.has(currentId)) {
        visited.add(currentId);
        const node = nodeMap.get(currentId);
        
        if (!node) break;
        
        // Convert task nodes to legacy steps
        if (node.type === BPM_NODE_TYPES.USER_TASK) {
            steps.push({
                kind: 'fixed_user',
                userId: node.config?.assigneeUserId
            });
        } else if (node.type === BPM_NODE_TYPES.ROLE_TASK) {
            steps.push({
                kind: 'role',
                roleKey: node.config?.assigneeRole
            });
        } else if (node.type === BPM_NODE_TYPES.SUPERVISOR_TASK) {
            steps.push({
                kind: 'supervisor_chain',
                maxDepth: node.config?.maxDepth || BPM_DEFAULTS.maxSupervisorChainDepth
            });
        }
        
        // Move to next node (take first outgoing edge)
        const nextEdges = outgoing.get(currentId) || [];
        if (nextEdges.length > 1) {
            warnings.push(`Node ${currentId} has multiple outgoing edges - taking first`);
        }
        currentId = nextEdges[0]?.targetNodeId;
        
        // Stop at END nodes
        if (node.type === BPM_NODE_TYPES.END) break;
    }
    
    return { steps, warnings };
}

/**
 * Check if a flow key is a known legacy flow
 * @param {string} flowKey 
 * @returns {boolean}
 */
export function isLegacyFlowKey(flowKey) {
    return Object.values(BPM_LEGACY_FLOW_KEYS).includes(flowKey);
}

/**
 * Get migration status for a legacy definition
 * @param {Object} legacyDef - Legacy approval_flow_definitions row
 * @returns {{ canMigrate: boolean, complexity: string, issues: string[] }}
 */
export function assessMigrationComplexity(legacyDef) {
    const issues = [];
    
    if (!legacyDef || !legacyDef.steps_json) {
        return { canMigrate: false, complexity: 'unknown', issues: ['No steps_json found'] };
    }
    
    let steps;
    try {
        steps = typeof legacyDef.steps_json === 'string' 
            ? JSON.parse(legacyDef.steps_json) 
            : legacyDef.steps_json;
    } catch {
        return { canMigrate: false, complexity: 'unknown', issues: ['Invalid steps_json'] };
    }
    
    if (!Array.isArray(steps)) {
        return { canMigrate: false, complexity: 'unknown', issues: ['steps_json is not an array'] };
    }
    
    // Assess complexity
    let complexity = 'simple';
    
    if (steps.length === 0) {
        complexity = 'simple';
    } else if (steps.length <= 3) {
        complexity = 'simple';
    } else if (steps.length <= 10) {
        complexity = 'medium';
    } else {
        complexity = 'complex';
        issues.push(`Large number of steps (${steps.length})`);
    }
    
    // Check for unsupported step types
    for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        if (!step || typeof step !== 'object') {
            issues.push(`Step ${i}: invalid object`);
            continue;
        }
        
        // Check for unknown kind
        if (step.kind && !['supervisor_chain', 'role', 'fixed_user'].includes(step.kind)) {
            issues.push(`Step ${i}: unknown kind "${step.kind}"`);
        }
        
        // Check for missing required fields
        if (step.kind === 'role' && !step.roleKey) {
            issues.push(`Step ${i}: role step missing roleKey`);
        }
        if (step.kind === 'fixed_user' && !step.userId) {
            issues.push(`Step ${i}: fixed_user step missing userId`);
        }
    }
    
    return {
        canMigrate: issues.length === 0 || issues.every(i => !i.includes('unknown kind')),
        complexity,
        issues
    };
}

/**
 * Generate migration report for all legacy definitions
 * @param {Object[]} legacyDefs - Array of approval_flow_definitions rows
 * @returns {Object} Migration report
 */
export function generateMigrationReport(legacyDefs) {
    const report = {
        total: legacyDefs.length,
        canMigrate: 0,
        cannotMigrate: 0,
        byComplexity: { simple: 0, medium: 0, complex: 0, unknown: 0 },
        byFlowKey: {},
        issues: []
    };
    
    for (const def of legacyDefs) {
        const assessment = assessMigrationComplexity(def);
        
        if (assessment.canMigrate) {
            report.canMigrate++;
        } else {
            report.cannotMigrate++;
        }
        
        report.byComplexity[assessment.complexity] = 
            (report.byComplexity[assessment.complexity] || 0) + 1;
        
        if (!report.byFlowKey[def.flow_key]) {
            report.byFlowKey[def.flow_key] = { versions: 0, canMigrate: 0 };
        }
        report.byFlowKey[def.flow_key].versions++;
        if (assessment.canMigrate) {
            report.byFlowKey[def.flow_key].canMigrate++;
        }
        
        if (assessment.issues.length > 0) {
            report.issues.push({
                flowKey: def.flow_key,
                version: def.version,
                issues: assessment.issues
            });
        }
    }
    
    return report;
}
