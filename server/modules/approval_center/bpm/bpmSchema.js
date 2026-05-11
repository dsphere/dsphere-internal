/**
 * BPM Definition Schema
 * 
 * Defines the structure for BPM flow definitions including nodes, edges,
 * and their configuration. Used for validation and serialization.
 */

import {
    BPM_NODE_TYPES,
    BPM_EDGE_TYPES,
    BPM_CONDITION_OPERATORS,
    BPM_CONTEXT_FIELDS,
    BPM_TIMER_TYPES,
    GATEWAY_JOIN_BEHAVIORS,
    BPM_DEFAULTS,
    isValidNodeType,
    isValidEdgeType,
    isGatewayNode,
    isTaskNode
} from './bpmTypes.js';

/**
 * @typedef {Object} BpmNode
 * @property {string} id - Unique node identifier within definition
 * @property {string} type - Node type from BPM_NODE_TYPES
 * @property {string} [label] - Human-readable label
 * @property {Object} [config] - Type-specific configuration
 * @property {Object} [position] - UI position {x, y}
 */

/**
 * @typedef {Object} BpmEdge
 * @property {string} id - Unique edge identifier
 * @property {string} sourceNodeId - Source node ID
 * @property {string} targetNodeId - Target node ID
 * @property {string} type - Edge type from BPM_EDGE_TYPES
 * @property {Object} [condition] - Condition expression for conditional edges
 * @property {number} [priority] - Evaluation priority (lower = first)
 * @property {string} [label] - Human-readable label
 */

/**
 * @typedef {Object} BpmDefinition
 * @property {string} id - Definition UUID
 * @property {string} flowKey - Unique flow identifier (e.g., 'leave', 'expense')
 * @property {number} version - Version number
 * @property {string} name - Display name
 * @property {string} [description] - Flow description
 * @property {BpmNode[]} nodes - Array of nodes
 * @property {BpmEdge[]} edges - Array of edges
 * @property {Object} [metadata] - Additional metadata
 * @property {boolean} isActive - Whether this version is active
 */

/**
 * Node configuration schemas by type
 */
export const NODE_CONFIG_SCHEMAS = Object.freeze({
    [BPM_NODE_TYPES.START]: {
        required: [],
        optional: ['triggerType']
    },
    
    [BPM_NODE_TYPES.END]: {
        required: [],
        optional: ['resultStatus'] // APPROVED, REJECTED, CANCELLED
    },
    
    [BPM_NODE_TYPES.USER_TASK]: {
        required: ['assigneeUserId'],
        optional: ['taskName', 'description', 'dueAfterMs', 'allowedActions', 'formFields']
    },
    
    [BPM_NODE_TYPES.ROLE_TASK]: {
        required: ['assigneeRole'],
        optional: ['taskName', 'description', 'dueAfterMs', 'allowedActions', 'assignmentStrategy']
    },
    
    [BPM_NODE_TYPES.SUPERVISOR_TASK]: {
        required: [],
        optional: ['maxDepth', 'skipSelf', 'taskName', 'description', 'dueAfterMs']
    },
    
    [BPM_NODE_TYPES.EXCLUSIVE_GATEWAY]: {
        required: [],
        optional: ['label', 'defaultEdgeId']
    },
    
    [BPM_NODE_TYPES.PARALLEL_GATEWAY]: {
        required: ['joinBehavior'],
        optional: ['waitCount', 'timeout']
    },
    
    [BPM_NODE_TYPES.INCLUSIVE_GATEWAY]: {
        required: ['joinBehavior'],
        optional: ['minPaths']
    },
    
    [BPM_NODE_TYPES.TIMER_EVENT]: {
        required: ['timerType'],
        optional: ['duration', 'date', 'cycle']
    },
    
    [BPM_NODE_TYPES.ESCALATION_EVENT]: {
        required: ['triggerAfterMs', 'escalateTo'],
        optional: ['escalationType', 'maxEscalations']
    },
    
    [BPM_NODE_TYPES.REWORK_LOOP]: {
        required: ['returnToNodeId'],
        optional: ['maxIterations', 'preserveData']
    },
    
    [BPM_NODE_TYPES.DELEGATE_TASK]: {
        required: ['delegateStrategy'],
        optional: ['candidateUsers', 'candidateRoles']
    }
});

/**
 * Validate a condition expression structure
 * @param {Object} condition 
 * @param {string[]} errors - Accumulator for error messages
 * @param {number} depth - Current nesting depth
 * @returns {boolean}
 */
export function validateCondition(condition, errors = [], depth = 0) {
    if (depth > BPM_DEFAULTS.maxConditionDepth) {
        errors.push(`Condition nesting exceeds maximum depth of ${BPM_DEFAULTS.maxConditionDepth}`);
        return false;
    }
    
    if (!condition || typeof condition !== 'object') {
        errors.push('Condition must be an object');
        return false;
    }
    
    const { operator, field, value, conditions } = condition;
    
    if (!operator) {
        errors.push('Condition missing operator');
        return false;
    }
    
    if (!Object.values(BPM_CONDITION_OPERATORS).includes(operator)) {
        errors.push(`Unknown condition operator: ${operator}`);
        return false;
    }
    
    // Logical operators (AND, OR, NOT)
    if ([BPM_CONDITION_OPERATORS.AND, BPM_CONDITION_OPERATORS.OR].includes(operator)) {
        if (!Array.isArray(conditions) || conditions.length === 0) {
            errors.push(`${operator} operator requires non-empty conditions array`);
            return false;
        }
        return conditions.every(c => validateCondition(c, errors, depth + 1));
    }
    
    if (operator === BPM_CONDITION_OPERATORS.NOT) {
        if (!conditions || !Array.isArray(conditions) || conditions.length !== 1) {
            errors.push('NOT operator requires exactly one condition');
            return false;
        }
        return validateCondition(conditions[0], errors, depth + 1);
    }
    
    // Comparison operators
    if (!field) {
        errors.push(`Condition with operator ${operator} missing field`);
        return false;
    }
    
    // Validate field is in allowlist
    if (!Object.keys(BPM_CONTEXT_FIELDS).includes(field)) {
        errors.push(`Unknown context field: ${field}. Allowed fields: ${Object.keys(BPM_CONTEXT_FIELDS).join(', ')}`);
        return false;
    }
    
    // Null-check operators don't need value
    if ([BPM_CONDITION_OPERATORS.IS_NULL, BPM_CONDITION_OPERATORS.IS_NOT_NULL].includes(operator)) {
        return true;
    }
    
    if (value === undefined) {
        errors.push(`Condition with operator ${operator} missing value`);
        return false;
    }
    
    return true;
}

/**
 * Validate a single node
 * @param {BpmNode} node 
 * @param {string[]} errors 
 * @returns {boolean}
 */
export function validateNode(node, errors = []) {
    if (!node || typeof node !== 'object') {
        errors.push('Node must be an object');
        return false;
    }
    
    const { id, type, config } = node;
    
    if (!id || typeof id !== 'string') {
        errors.push('Node missing id');
        return false;
    }
    
    if (!type || !isValidNodeType(type)) {
        errors.push(`Node ${id}: invalid type "${type}"`);
        return false;
    }
    
    // Validate required config fields
    const schema = NODE_CONFIG_SCHEMAS[type];
    if (schema && schema.required.length > 0) {
        for (const field of schema.required) {
            if (!config || config[field] === undefined) {
                errors.push(`Node ${id} (${type}): missing required config field "${field}"`);
                return false;
            }
        }
    }
    
    // Type-specific validation
    if (type === BPM_NODE_TYPES.TIMER_EVENT && config) {
        if (!Object.values(BPM_TIMER_TYPES).includes(config.timerType)) {
            errors.push(`Node ${id}: invalid timerType "${config.timerType}"`);
            return false;
        }
    }
    
    if (type === BPM_NODE_TYPES.PARALLEL_GATEWAY && config) {
        if (!Object.values(GATEWAY_JOIN_BEHAVIORS).includes(config.joinBehavior)) {
            errors.push(`Node ${id}: invalid joinBehavior "${config.joinBehavior}"`);
            return false;
        }
    }
    
    return true;
}

/**
 * Validate a single edge
 * @param {BpmEdge} edge 
 * @param {Set<string>} nodeIds 
 * @param {string[]} errors 
 * @returns {boolean}
 */
export function validateEdge(edge, nodeIds, errors = []) {
    if (!edge || typeof edge !== 'object') {
        errors.push('Edge must be an object');
        return false;
    }
    
    const { id, sourceNodeId, targetNodeId, type, condition } = edge;
    
    if (!id || typeof id !== 'string') {
        errors.push('Edge missing id');
        return false;
    }
    
    if (!sourceNodeId || !nodeIds.has(sourceNodeId)) {
        errors.push(`Edge ${id}: invalid sourceNodeId "${sourceNodeId}"`);
        return false;
    }
    
    if (!targetNodeId || !nodeIds.has(targetNodeId)) {
        errors.push(`Edge ${id}: invalid targetNodeId "${targetNodeId}"`);
        return false;
    }
    
    if (!type || !isValidEdgeType(type)) {
        errors.push(`Edge ${id}: invalid type "${type}"`);
        return false;
    }
    
    // Conditional edges must have a condition
    if (type === BPM_EDGE_TYPES.CONDITIONAL) {
        if (!condition) {
            errors.push(`Edge ${id}: conditional edge missing condition`);
            return false;
        }
        if (!validateCondition(condition, errors)) {
            return false;
        }
    }
    
    return true;
}

/**
 * Validate entire BPM definition structure
 * @param {BpmDefinition} definition 
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateDefinitionStructure(definition) {
    const errors = [];
    
    if (!definition || typeof definition !== 'object') {
        return { valid: false, errors: ['Definition must be an object'] };
    }
    
    const { flowKey, nodes, edges } = definition;
    
    // Validate flowKey
    if (!flowKey || typeof flowKey !== 'string' || flowKey.trim().length === 0) {
        errors.push('Definition missing flowKey');
    }
    
    // Validate nodes array
    if (!Array.isArray(nodes)) {
        errors.push('Definition nodes must be an array');
        return { valid: false, errors };
    }
    
    if (nodes.length === 0) {
        errors.push('Definition must have at least one node');
    }
    
    if (nodes.length > BPM_DEFAULTS.maxNodes) {
        errors.push(`Definition exceeds maximum of ${BPM_DEFAULTS.maxNodes} nodes`);
    }
    
    // Validate edges array
    if (!Array.isArray(edges)) {
        errors.push('Definition edges must be an array');
        return { valid: false, errors };
    }
    
    if (edges.length > BPM_DEFAULTS.maxEdges) {
        errors.push(`Definition exceeds maximum of ${BPM_DEFAULTS.maxEdges} edges`);
    }
    
    // Build node ID set and validate nodes
    const nodeIds = new Set();
    const nodeIdCounts = new Map();
    
    for (const node of nodes) {
        if (node && node.id) {
            nodeIdCounts.set(node.id, (nodeIdCounts.get(node.id) || 0) + 1);
            nodeIds.add(node.id);
        }
        validateNode(node, errors);
    }
    
    // Check for duplicate node IDs
    for (const [id, count] of nodeIdCounts) {
        if (count > 1) {
            errors.push(`Duplicate node id: ${id}`);
        }
    }
    
    // Validate edges
    const edgeIds = new Set();
    for (const edge of edges) {
        if (edge && edge.id) {
            if (edgeIds.has(edge.id)) {
                errors.push(`Duplicate edge id: ${edge.id}`);
            }
            edgeIds.add(edge.id);
        }
        validateEdge(edge, nodeIds, errors);
    }
    
    // Validate exactly one start node
    const startNodes = nodes.filter(n => n.type === BPM_NODE_TYPES.START);
    if (startNodes.length === 0) {
        errors.push('Definition must have exactly one START node');
    } else if (startNodes.length > 1) {
        errors.push('Definition must have exactly one START node, found ' + startNodes.length);
    }
    
    // Validate at least one end node
    const endNodes = nodes.filter(n => n.type === BPM_NODE_TYPES.END);
    if (endNodes.length === 0) {
        errors.push('Definition must have at least one END node');
    }
    
    return { valid: errors.length === 0, errors };
}

/**
 * Validate graph connectivity and semantics
 * @param {BpmDefinition} definition 
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
export function validateDefinitionSemantics(definition) {
    const errors = [];
    const warnings = [];
    
    const { nodes, edges } = definition;
    
    // Build adjacency structures
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    const outgoingEdges = new Map();
    const incomingEdges = new Map();
    
    for (const node of nodes) {
        outgoingEdges.set(node.id, []);
        incomingEdges.set(node.id, []);
    }
    
    for (const edge of edges) {
        outgoingEdges.get(edge.sourceNodeId)?.push(edge);
        incomingEdges.get(edge.targetNodeId)?.push(edge);
    }
    
    // Find start node
    const startNode = nodes.find(n => n.type === BPM_NODE_TYPES.START);
    if (!startNode) {
        errors.push('No START node found');
        return { valid: false, errors, warnings };
    }
    
    // START should have no incoming edges
    if (incomingEdges.get(startNode.id)?.length > 0) {
        errors.push('START node should not have incoming edges');
    }
    
    // START should have exactly one outgoing edge
    if (outgoingEdges.get(startNode.id)?.length !== 1) {
        errors.push('START node should have exactly one outgoing edge');
    }
    
    // END nodes should have no outgoing edges
    const endNodes = nodes.filter(n => n.type === BPM_NODE_TYPES.END);
    for (const endNode of endNodes) {
        if (outgoingEdges.get(endNode.id)?.length > 0) {
            errors.push(`END node ${endNode.id} should not have outgoing edges`);
        }
    }
    
    // Check reachability from START
    const reachable = new Set();
    const queue = [startNode.id];
    while (queue.length > 0) {
        const nodeId = queue.shift();
        if (reachable.has(nodeId)) continue;
        reachable.add(nodeId);
        for (const edge of outgoingEdges.get(nodeId) || []) {
            queue.push(edge.targetNodeId);
        }
    }
    
    const unreachable = nodes.filter(n => !reachable.has(n.id));
    if (unreachable.length > 0) {
        errors.push(`Unreachable nodes: ${unreachable.map(n => n.id).join(', ')}`);
    }
    
    // Check all paths can reach an END node (no dead ends)
    const canReachEnd = new Set(endNodes.map(n => n.id));
    let changed = true;
    while (changed) {
        changed = false;
        for (const node of nodes) {
            if (canReachEnd.has(node.id)) continue;
            const outgoing = outgoingEdges.get(node.id) || [];
            if (outgoing.some(e => canReachEnd.has(e.targetNodeId))) {
                canReachEnd.add(node.id);
                changed = true;
            }
        }
    }
    
    const deadEnds = nodes.filter(n => !canReachEnd.has(n.id) && n.type !== BPM_NODE_TYPES.END);
    if (deadEnds.length > 0) {
        errors.push(`Dead-end nodes (cannot reach END): ${deadEnds.map(n => n.id).join(', ')}`);
    }
    
    // Validate gateway semantics
    for (const node of nodes) {
        if (isGatewayNode(node.type)) {
            const incoming = incomingEdges.get(node.id) || [];
            const outgoing = outgoingEdges.get(node.id) || [];
            
            // Gateways need at least one incoming edge
            if (incoming.length === 0) {
                errors.push(`Gateway ${node.id} has no incoming edges`);
            }
            
            // Split gateways need multiple outgoing edges
            if (node.type === BPM_NODE_TYPES.EXCLUSIVE_GATEWAY) {
                if (outgoing.length < 2) {
                    warnings.push(`Exclusive gateway ${node.id} has less than 2 outgoing edges`);
                }
                // Should have a default edge
                const hasDefault = outgoing.some(e => e.type === BPM_EDGE_TYPES.DEFAULT);
                if (!hasDefault && outgoing.length > 1) {
                    warnings.push(`Exclusive gateway ${node.id} has no default edge`);
                }
            }
            
            if (node.type === BPM_NODE_TYPES.PARALLEL_GATEWAY) {
                // Parallel split/join validation
                if (outgoing.length > BPM_DEFAULTS.maxParallelBranches) {
                    errors.push(`Parallel gateway ${node.id} exceeds max ${BPM_DEFAULTS.maxParallelBranches} branches`);
                }
            }
        }
        
        // Task nodes should have exactly one outgoing edge (or none for implicit end)
        if (isTaskNode(node.type)) {
            const outgoing = outgoingEdges.get(node.id) || [];
            if (outgoing.length > 1) {
                errors.push(`Task node ${node.id} should have at most one outgoing edge`);
            }
        }
    }
    
    // Validate rework loops don't create infinite cycles without exit
    const reworkNodes = nodes.filter(n => n.type === BPM_NODE_TYPES.REWORK_LOOP);
    for (const rework of reworkNodes) {
        const returnTo = rework.config?.returnToNodeId;
        if (returnTo && !nodeMap.has(returnTo)) {
            errors.push(`Rework node ${rework.id}: returnToNodeId "${returnTo}" not found`);
        }
    }
    
    return { valid: errors.length === 0, errors, warnings };
}

/**
 * Full validation of a BPM definition
 * @param {BpmDefinition} definition 
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
export function validateBpmDefinition(definition) {
    // First validate structure
    const structureResult = validateDefinitionStructure(definition);
    if (!structureResult.valid) {
        return { valid: false, errors: structureResult.errors, warnings: [] };
    }
    
    // Then validate semantics
    const semanticsResult = validateDefinitionSemantics(definition);
    
    return {
        valid: semanticsResult.valid,
        errors: [...structureResult.errors, ...semanticsResult.errors],
        warnings: semanticsResult.warnings
    };
}

/**
 * Create an empty BPM definition template
 * @param {string} flowKey 
 * @param {string} name 
 * @returns {BpmDefinition}
 */
export function createEmptyDefinition(flowKey, name) {
    return {
        id: null, // Will be assigned on save
        flowKey,
        version: 1,
        name: name || flowKey,
        description: '',
        nodes: [
            {
                id: 'start',
                type: BPM_NODE_TYPES.START,
                label: 'Start',
                position: { x: 100, y: 200 }
            },
            {
                id: 'end',
                type: BPM_NODE_TYPES.END,
                label: 'End',
                config: { resultStatus: 'APPROVED' },
                position: { x: 500, y: 200 }
            }
        ],
        edges: [
            {
                id: 'start-to-end',
                sourceNodeId: 'start',
                targetNodeId: 'end',
                type: BPM_EDGE_TYPES.SEQUENCE
            }
        ],
        metadata: {},
        isActive: false
    };
}
