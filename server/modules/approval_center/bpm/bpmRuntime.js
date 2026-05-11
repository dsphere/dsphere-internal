/**
 * BPM Runtime Engine
 * 
 * Executes BPM graph definitions with token-based state management.
 * Supports parallel branches, gateways, timers, and complex routing.
 */

import { randomUUID } from 'crypto';
import prisma from '../../../utils/prisma.js';
import { requireTenantId } from '../../../utils/tenantScope.js';
import {
    BPM_NODE_TYPES,
    BPM_EDGE_TYPES,
    BPM_TOKEN_STATE,
    BPM_TASK_STATUS,
    BPM_DEFAULTS,
    GATEWAY_JOIN_BEHAVIORS,
    isGatewayNode,
    isTaskNode
} from './bpmTypes.js';
import { evaluateEdgeConditions, buildEvaluationContext } from './bpmConditionEvaluator.js';
import { getSupervisorChain } from '../../leave/leave.supervisorChain.js';

/**
 * @typedef {Object} BpmExecutionContext
 * @property {Object} instance - Approval instance
 * @property {Object} definition - BPM definition with graph_json
 * @property {Object} domainData - Domain-specific data
 * @property {string} tenantId - Tenant ID
 */

/**
 * Parse graph from definition
 * @param {Object} definition 
 * @returns {{ nodes: Map, edges: Map, outgoing: Map, incoming: Map }}
 */
function parseGraph(definition) {
    const graphJson = typeof definition.graph_json === 'string'
        ? JSON.parse(definition.graph_json)
        : definition.graph_json;
    
    const nodes = new Map();
    const edges = new Map();
    const outgoing = new Map(); // nodeId -> edges[]
    const incoming = new Map(); // nodeId -> edges[]
    
    for (const node of graphJson.nodes || []) {
        nodes.set(node.id, node);
        outgoing.set(node.id, []);
        incoming.set(node.id, []);
    }
    
    for (const edge of graphJson.edges || []) {
        edges.set(edge.id, edge);
        outgoing.get(edge.sourceNodeId)?.push(edge);
        incoming.get(edge.targetNodeId)?.push(edge);
    }
    
    return { nodes, edges, outgoing, incoming };
}

/**
 * Create a new token at a node
 * @param {Object} tx - Prisma transaction
 * @param {Object} params 
 * @returns {Promise<Object>}
 */
async function createToken(tx, { instanceId, nodeId, parentTokenId, tenantId, context = {} }) {
    const token = await tx.bpm_instance_tokens.create({
        data: {
            id: randomUUID(),
            tenant_id: tenantId,
            instance_id: instanceId,
            node_id: nodeId,
            parent_token_id: parentTokenId || null,
            state: BPM_TOKEN_STATE.ACTIVE,
            context: context,
            entered_at: new Date()
        }
    });
    
    await logEvent(tx, {
        instanceId,
        tokenId: token.id,
        eventType: 'TOKEN_CREATED',
        toNodeId: nodeId,
        tenantId
    });
    
    return token;
}

/**
 * Move a token to a new node
 * @param {Object} tx - Prisma transaction
 * @param {string} tokenId 
 * @param {string} fromNodeId 
 * @param {string} toNodeId 
 * @param {string} tenantId 
 */
async function moveToken(tx, tokenId, fromNodeId, toNodeId, tenantId) {
    await tx.bpm_instance_tokens.update({
        where: { id: tokenId },
        data: {
            node_id: toNodeId,
            entered_at: new Date(),
            updated_at: new Date()
        }
    });
    
    const token = await tx.bpm_instance_tokens.findUnique({ where: { id: tokenId } });
    
    await logEvent(tx, {
        instanceId: token.instance_id,
        tokenId,
        eventType: 'TOKEN_MOVED',
        fromNodeId,
        toNodeId,
        tenantId
    });
}

/**
 * Consume a token (mark as consumed)
 * @param {Object} tx - Prisma transaction
 * @param {string} tokenId 
 */
async function consumeToken(tx, tokenId) {
    const token = await tx.bpm_instance_tokens.update({
        where: { id: tokenId },
        data: {
            state: BPM_TOKEN_STATE.CONSUMED,
            exited_at: new Date(),
            updated_at: new Date()
        }
    });
    
    await logEvent(tx, {
        instanceId: token.instance_id,
        tokenId,
        eventType: 'TOKEN_CONSUMED',
        fromNodeId: token.node_id,
        tenantId: token.tenant_id
    });
}

/**
 * Log a BPM event
 */
async function logEvent(tx, { instanceId, tokenId, taskId, eventType, fromNodeId, toNodeId, actorUserId, payload, tenantId }) {
    await tx.bpm_instance_events.create({
        data: {
            id: randomUUID(),
            tenant_id: tenantId,
            instance_id: instanceId,
            token_id: tokenId || null,
            task_id: taskId || null,
            event_type: eventType,
            from_node_id: fromNodeId || null,
            to_node_id: toNodeId || null,
            actor_user_id: actorUserId || null,
            payload: payload || null
        }
    });
}

/**
 * Create approval tasks for a task node
 * @param {Object} tx - Prisma transaction
 * @param {Object} node - Task node
 * @param {Object} instance - Approval instance
 * @param {string} tokenId - Token at this node
 * @param {Object} context - Execution context
 * @returns {Promise<Object[]>} Created tasks
 */
async function createTasksForNode(tx, node, instance, tokenId, context) {
    const tasks = [];
    const stepNo = context.stepNo || 1;
    const tenantId = context.tenantId;
    
    if (node.type === BPM_NODE_TYPES.USER_TASK) {
        const task = await tx.approval_tasks.create({
            data: {
                id: randomUUID(),
                tenant_id: tenantId,
                instance_id: instance.id,
                step_no: stepNo,
                step_key: node.id,
                assignee_user_id: node.config?.assigneeUserId || null,
                assignee_role: null,
                status: BPM_TASK_STATUS.PENDING,
                due_at: node.config?.dueAfterMs
                    ? new Date(Date.now() + node.config.dueAfterMs)
                    : null
            }
        });
        tasks.push(task);
        
        await logEvent(tx, {
            instanceId: instance.id,
            tokenId,
            taskId: task.id,
            eventType: 'TASK_CREATED',
            toNodeId: node.id,
            tenantId
        });
    }
    
    if (node.type === BPM_NODE_TYPES.ROLE_TASK) {
        const task = await tx.approval_tasks.create({
            data: {
                id: randomUUID(),
                tenant_id: tenantId,
                instance_id: instance.id,
                step_no: stepNo,
                step_key: node.id,
                assignee_user_id: null,
                assignee_role: node.config?.assigneeRole || null,
                status: BPM_TASK_STATUS.PENDING,
                due_at: node.config?.dueAfterMs
                    ? new Date(Date.now() + node.config.dueAfterMs)
                    : null
            }
        });
        tasks.push(task);
        
        await logEvent(tx, {
            instanceId: instance.id,
            tokenId,
            taskId: task.id,
            eventType: 'TASK_CREATED',
            toNodeId: node.id,
            tenantId
        });
    }
    
    if (node.type === BPM_NODE_TYPES.SUPERVISOR_TASK) {
        const maxDepth = node.config?.maxDepth || BPM_DEFAULTS.maxSupervisorChainDepth;
        const chain = await getSupervisorChain(instance.applicant_user_id, maxDepth);
        
        if (chain.length === 0) {
            throw Object.assign(new Error('No supervisor chain found'), { statusCode: 400 });
        }
        
        for (let i = 0; i < chain.length; i++) {
            const task = await tx.approval_tasks.create({
                data: {
                    id: randomUUID(),
                    tenant_id: tenantId,
                    instance_id: instance.id,
                    step_no: stepNo + i,
                    step_key: `${node.id}-${i}`,
                    assignee_user_id: chain[i],
                    assignee_role: null,
                    status: BPM_TASK_STATUS.PENDING,
                    due_at: node.config?.dueAfterMs
                        ? new Date(Date.now() + node.config.dueAfterMs)
                        : null
                }
            });
            tasks.push(task);
            
            await logEvent(tx, {
                instanceId: instance.id,
                tokenId,
                taskId: task.id,
                eventType: 'TASK_CREATED',
                toNodeId: node.id,
                payload: { supervisorIndex: i },
                tenantId
            });
        }
    }
    
    return tasks;
}

/**
 * Execute a single node
 * @param {Object} tx - Prisma transaction
 * @param {Object} token - Current token
 * @param {Object} node - Node to execute
 * @param {Object} graph - Parsed graph
 * @param {BpmExecutionContext} execContext 
 * @returns {Promise<{ action: string, nextTokens: Object[] }>}
 */
async function executeNode(tx, token, node, graph, execContext) {
    const { instance, domainData, tenantId } = execContext;
    const { outgoing } = graph;
    
    // START node - just pass through
    if (node.type === BPM_NODE_TYPES.START) {
        const edges = outgoing.get(node.id) || [];
        if (edges.length !== 1) {
            throw Object.assign(new Error('START node must have exactly one outgoing edge'), { statusCode: 400 });
        }
        const nextNodeId = edges[0].targetNodeId;
        await moveToken(tx, token.id, node.id, nextNodeId, tenantId);
        return { action: 'continue', nextTokens: [{ ...token, node_id: nextNodeId }] };
    }
    
    // END node - complete the token
    if (node.type === BPM_NODE_TYPES.END) {
        await consumeToken(tx, token.id);
        
        // Check if all tokens are consumed
        const activeTokens = await tx.bpm_instance_tokens.count({
            where: {
                instance_id: instance.id,
                state: { in: [BPM_TOKEN_STATE.ACTIVE, BPM_TOKEN_STATE.WAITING] }
            }
        });
        
        if (activeTokens === 0) {
            const resultStatus = node.config?.resultStatus || 'APPROVED';
            await tx.approval_instances.update({
                where: { id: instance.id },
                data: {
                    status: resultStatus,
                    updated_at: new Date()
                }
            });
            
            await logEvent(tx, {
                instanceId: instance.id,
                tokenId: token.id,
                eventType: 'INSTANCE_COMPLETED',
                toNodeId: node.id,
                payload: { resultStatus },
                tenantId
            });
        }
        
        return { action: 'complete', nextTokens: [] };
    }
    
    // Task nodes - create tasks and wait
    if (isTaskNode(node.type)) {
        const pendingTasks = await tx.approval_tasks.count({
            where: {
                instance_id: instance.id,
                step_key: { startsWith: node.id },
                status: BPM_TASK_STATUS.PENDING
            }
        });
        
        if (pendingTasks === 0) {
            // Create tasks for this node
            const stepNo = await getNextStepNo(tx, instance.id);
            await createTasksForNode(tx, node, instance, token.id, { 
                stepNo, 
                tenantId,
                domainData 
            });
        }
        
        // Token waits at this node until task is completed
        return { action: 'wait', nextTokens: [] };
    }
    
    // Gateway nodes
    if (isGatewayNode(node.type)) {
        return await executeGateway(tx, token, node, graph, execContext);
    }
    
    // Timer event - schedule timer and wait
    if (node.type === BPM_NODE_TYPES.TIMER_EVENT) {
        await scheduleTimer(tx, token, node, execContext);
        return { action: 'wait', nextTokens: [] };
    }
    
    // Default: move to next node via sequence flow
    const edges = outgoing.get(node.id) || [];
    if (edges.length === 1) {
        const nextNodeId = edges[0].targetNodeId;
        await moveToken(tx, token.id, node.id, nextNodeId, tenantId);
        return { action: 'continue', nextTokens: [{ ...token, node_id: nextNodeId }] };
    }
    
    return { action: 'wait', nextTokens: [] };
}

/**
 * Execute a gateway node
 */
async function executeGateway(tx, token, node, graph, execContext) {
    const { instance, domainData, tenantId } = execContext;
    const { outgoing, incoming } = graph;
    
    // Exclusive gateway (XOR) - evaluate conditions and take one path
    if (node.type === BPM_NODE_TYPES.EXCLUSIVE_GATEWAY) {
        const edges = outgoing.get(node.id) || [];
        const evalContext = buildEvaluationContext(instance, domainData);
        const { passedEdges, defaultEdge, evaluationLog } = evaluateEdgeConditions(edges, evalContext);
        
        await logEvent(tx, {
            instanceId: instance.id,
            tokenId: token.id,
            eventType: 'GATEWAY_EVALUATED',
            toNodeId: node.id,
            payload: { gatewayType: 'exclusive', evaluationLog },
            tenantId
        });
        
        let targetEdge = passedEdges[0] || defaultEdge;
        if (!targetEdge) {
            throw Object.assign(new Error('No valid path from exclusive gateway'), { statusCode: 400 });
        }
        
        await moveToken(tx, token.id, node.id, targetEdge.targetNodeId, tenantId);
        return { action: 'continue', nextTokens: [{ ...token, node_id: targetEdge.targetNodeId }] };
    }
    
    // Parallel gateway (AND) - fork or join
    if (node.type === BPM_NODE_TYPES.PARALLEL_GATEWAY) {
        const incomingEdges = incoming.get(node.id) || [];
        const outgoingEdges = outgoing.get(node.id) || [];
        
        // If only one incoming edge, this is a SPLIT
        if (incomingEdges.length <= 1 && outgoingEdges.length > 1) {
            // Consume current token
            await consumeToken(tx, token.id);
            
            // Create new tokens for each outgoing path
            const nextTokens = [];
            for (const edge of outgoingEdges) {
                const newToken = await createToken(tx, {
                    instanceId: instance.id,
                    nodeId: edge.targetNodeId,
                    parentTokenId: token.id,
                    tenantId,
                    context: token.context || {}
                });
                nextTokens.push(newToken);
            }
            
            await logEvent(tx, {
                instanceId: instance.id,
                tokenId: token.id,
                eventType: 'GATEWAY_EVALUATED',
                toNodeId: node.id,
                payload: { gatewayType: 'parallel-split', branches: outgoingEdges.length },
                tenantId
            });
            
            return { action: 'fork', nextTokens };
        }
        
        // Multiple incoming edges - this is a JOIN
        const joinBehavior = node.config?.joinBehavior || GATEWAY_JOIN_BEHAVIORS.WAIT_ALL;
        
        // Mark current token as waiting
        await tx.bpm_instance_tokens.update({
            where: { id: token.id },
            data: { state: BPM_TOKEN_STATE.WAITING, updated_at: new Date() }
        });
        
        // Count waiting tokens at this gateway
        const waitingTokens = await tx.bpm_instance_tokens.findMany({
            where: {
                instance_id: instance.id,
                node_id: node.id,
                state: BPM_TOKEN_STATE.WAITING
            }
        });
        
        const requiredTokens = joinBehavior === GATEWAY_JOIN_BEHAVIORS.WAIT_ALL
            ? incomingEdges.length
            : (node.config?.waitCount || 1);
        
        if (waitingTokens.length >= requiredTokens) {
            // Consume all waiting tokens
            for (const wt of waitingTokens) {
                await consumeToken(tx, wt.id);
            }
            
            // Create new token for outgoing path
            if (outgoingEdges.length === 1) {
                const newToken = await createToken(tx, {
                    instanceId: instance.id,
                    nodeId: outgoingEdges[0].targetNodeId,
                    parentTokenId: null,
                    tenantId,
                    context: {}
                });
                
                await logEvent(tx, {
                    instanceId: instance.id,
                    tokenId: token.id,
                    eventType: 'GATEWAY_EVALUATED',
                    toNodeId: node.id,
                    payload: { gatewayType: 'parallel-join', joinedTokens: waitingTokens.length },
                    tenantId
                });
                
                return { action: 'continue', nextTokens: [newToken] };
            }
        }
        
        return { action: 'wait', nextTokens: [] };
    }
    
    // Inclusive gateway (OR) - similar to parallel but at least one path
    if (node.type === BPM_NODE_TYPES.INCLUSIVE_GATEWAY) {
        const edges = outgoing.get(node.id) || [];
        const evalContext = buildEvaluationContext(instance, domainData);
        const { passedEdges, defaultEdge, evaluationLog } = evaluateEdgeConditions(edges, evalContext);
        
        let targetEdges = passedEdges;
        if (targetEdges.length === 0 && defaultEdge) {
            targetEdges = [defaultEdge];
        }
        
        if (targetEdges.length === 0) {
            throw Object.assign(new Error('No valid path from inclusive gateway'), { statusCode: 400 });
        }
        
        await logEvent(tx, {
            instanceId: instance.id,
            tokenId: token.id,
            eventType: 'GATEWAY_EVALUATED',
            toNodeId: node.id,
            payload: { gatewayType: 'inclusive', evaluationLog, paths: targetEdges.length },
            tenantId
        });
        
        if (targetEdges.length === 1) {
            await moveToken(tx, token.id, node.id, targetEdges[0].targetNodeId, tenantId);
            return { action: 'continue', nextTokens: [{ ...token, node_id: targetEdges[0].targetNodeId }] };
        }
        
        // Multiple paths - fork
        await consumeToken(tx, token.id);
        const nextTokens = [];
        for (const edge of targetEdges) {
            const newToken = await createToken(tx, {
                instanceId: instance.id,
                nodeId: edge.targetNodeId,
                parentTokenId: token.id,
                tenantId,
                context: token.context || {}
            });
            nextTokens.push(newToken);
        }
        
        return { action: 'fork', nextTokens };
    }
    
    return { action: 'wait', nextTokens: [] };
}

/**
 * Get next step number for instance
 */
async function getNextStepNo(tx, instanceId) {
    const maxTask = await tx.approval_tasks.findFirst({
        where: { instance_id: instanceId },
        orderBy: { step_no: 'desc' }
    });
    return (maxTask?.step_no || 0) + 1;
}

/**
 * Schedule a timer for a node
 */
async function scheduleTimer(tx, token, node, execContext) {
    const { instance, tenantId } = execContext;
    const config = node.config || {};
    
    let dueAt;
    if (config.timerType === 'duration') {
        dueAt = new Date(Date.now() + (config.duration || 86400000)); // Default 24h
    } else if (config.timerType === 'date' && config.date) {
        dueAt = new Date(config.date);
    } else {
        dueAt = new Date(Date.now() + 86400000);
    }
    
    await tx.bpm_timers.create({
        data: {
            id: randomUUID(),
            tenant_id: tenantId,
            instance_id: instance.id,
            token_id: token.id,
            task_id: null,
            node_id: node.id,
            timer_type: config.timerType?.toUpperCase() || 'DURATION',
            due_at: dueAt,
            status: 'PENDING',
            action_config: config.action || null
        }
    });
    
    await logEvent(tx, {
        instanceId: instance.id,
        tokenId: token.id,
        eventType: 'TIMER_SCHEDULED',
        toNodeId: node.id,
        payload: { dueAt: dueAt.toISOString() },
        tenantId
    });
}

/**
 * Start a new BPM instance
 * @param {Object} params 
 * @returns {Promise<Object>}
 */
export async function startBpmInstance({
    definitionVersionId,
    domainType,
    domainId,
    title,
    applicantUserId,
    domainData = {},
    tenantId
}) {
    const tid = requireTenantId(tenantId, 'startBpmInstance');
    
    return prisma.$transaction(async (tx) => {
        // Load definition version
        const defVersion = await tx.bpm_definition_versions.findUnique({
            where: { id: definitionVersionId },
            include: { definition: true }
        });
        
        if (!defVersion || !defVersion.is_active) {
            throw Object.assign(new Error('Definition version not found or not active'), { statusCode: 400 });
        }
        
        // Create instance
        const instanceId = randomUUID();
        const instance = await tx.approval_instances.create({
            data: {
                id: instanceId,
                tenant_id: tid,
                domain_type: domainType,
                domain_id: domainId,
                title,
                applicant_user_id: applicantUserId,
                status: 'RUNNING',
                current_step_no: 0,
                definition_version_id: definitionVersionId,
                graph_context: domainData
            }
        });
        
        await logEvent(tx, {
            instanceId,
            eventType: 'INSTANCE_CREATED',
            payload: { definitionVersionId, domainType },
            tenantId: tid
        });
        
        // Parse graph and find start node
        const graph = parseGraph(defVersion);
        const startNode = Array.from(graph.nodes.values()).find(n => n.type === BPM_NODE_TYPES.START);
        
        if (!startNode) {
            throw Object.assign(new Error('No START node in definition'), { statusCode: 400 });
        }
        
        // Create initial token at start
        const token = await createToken(tx, {
            instanceId,
            nodeId: startNode.id,
            tenantId: tid
        });
        
        await logEvent(tx, {
            instanceId,
            eventType: 'INSTANCE_STARTED',
            toNodeId: startNode.id,
            tenantId: tid
        });
        
        // Execute from start
        const execContext = {
            instance,
            definition: defVersion,
            domainData,
            tenantId: tid
        };
        
        await advanceExecution(tx, [token], graph, execContext);
        
        return tx.approval_instances.findUnique({
            where: { id: instanceId },
            include: { tasks: { orderBy: { step_no: 'asc' } } }
        });
    });
}

/**
 * Advance execution for given tokens
 */
async function advanceExecution(tx, tokens, graph, execContext) {
    const maxIterations = 100; // Prevent infinite loops
    let iterations = 0;
    let currentTokens = tokens;
    
    while (currentTokens.length > 0 && iterations < maxIterations) {
        iterations++;
        const nextTokens = [];
        
        for (const token of currentTokens) {
            // Refresh token state
            const freshToken = await tx.bpm_instance_tokens.findUnique({
                where: { id: token.id }
            });
            
            if (!freshToken || freshToken.state !== BPM_TOKEN_STATE.ACTIVE) {
                continue;
            }
            
            const node = graph.nodes.get(freshToken.node_id);
            if (!node) {
                throw Object.assign(new Error(`Node not found: ${freshToken.node_id}`), { statusCode: 500 });
            }
            
            const result = await executeNode(tx, freshToken, node, graph, execContext);
            
            if (result.action === 'continue' || result.action === 'fork') {
                nextTokens.push(...result.nextTokens);
            }
        }
        
        currentTokens = nextTokens;
    }
    
    if (iterations >= maxIterations) {
        throw Object.assign(new Error('Execution limit exceeded'), { statusCode: 500 });
    }
}

/**
 * Continue execution after a task is completed
 * @param {string} instanceId 
 * @param {string} taskId 
 * @param {string} action - APPROVE, REJECT, etc.
 * @param {string} tenantId 
 */
export async function continueAfterTaskCompletion(instanceId, taskId, action, tenantId) {
    const tid = requireTenantId(tenantId, 'continueAfterTaskCompletion');
    
    return prisma.$transaction(async (tx) => {
        const instance = await tx.approval_instances.findUnique({
            where: { id: instanceId },
            include: { definition_version: true }
        });
        
        if (!instance || instance.status !== 'RUNNING') {
            return;
        }
        
        if (!instance.definition_version_id || !instance.definition_version) {
            // Legacy instance without BPM definition
            return;
        }
        
        const task = await tx.approval_tasks.findUnique({
            where: { id: taskId }
        });
        
        if (!task) return;
        
        // Find token waiting at this task's node
        const nodeId = task.step_key.split('-')[0]; // Extract base node ID
        const token = await tx.bpm_instance_tokens.findFirst({
            where: {
                instance_id: instanceId,
                node_id: nodeId,
                state: BPM_TOKEN_STATE.ACTIVE
            }
        });
        
        if (!token) return;
        
        const graph = parseGraph(instance.definition_version);
        const node = graph.nodes.get(nodeId);
        
        if (!node) return;
        
        // Check if all tasks for this node are complete
        const pendingTasks = await tx.approval_tasks.count({
            where: {
                instance_id: instanceId,
                step_key: { startsWith: nodeId },
                status: BPM_TASK_STATUS.PENDING
            }
        });
        
        if (pendingTasks > 0) {
            // Still waiting for more tasks
            return;
        }
        
        // Move token to next node
        const outgoingEdges = graph.outgoing.get(nodeId) || [];
        
        if (action === 'REJECT' || action === 'RETURN') {
            // Find rejection end node or handle specially
            const rejectionEdge = outgoingEdges.find(e => 
                e.type === BPM_EDGE_TYPES.EXCEPTION || 
                e.label?.toLowerCase().includes('reject')
            );
            
            if (rejectionEdge) {
                await moveToken(tx, token.id, nodeId, rejectionEdge.targetNodeId, tid);
            } else {
                // Default: terminate token and mark instance rejected
                await tx.bpm_instance_tokens.update({
                    where: { id: token.id },
                    data: { state: BPM_TOKEN_STATE.TERMINATED, updated_at: new Date() }
                });
                
                await tx.approval_instances.update({
                    where: { id: instanceId },
                    data: { status: 'REJECTED', updated_at: new Date() }
                });
                
                await logEvent(tx, {
                    instanceId,
                    tokenId: token.id,
                    eventType: 'INSTANCE_COMPLETED',
                    payload: { resultStatus: 'REJECTED' },
                    tenantId: tid
                });
                
                return;
            }
        } else {
            // APPROVE - continue normal flow
            if (outgoingEdges.length === 0) {
                // No outgoing edges - implicit end
                await consumeToken(tx, token.id);
                return;
            }
            
            // Move to next node
            const nextEdge = outgoingEdges[0];
            await moveToken(tx, token.id, nodeId, nextEdge.targetNodeId, tid);
        }
        
        // Continue execution
        const execContext = {
            instance,
            definition: instance.definition_version,
            domainData: instance.graph_context || {},
            tenantId: tid
        };
        
        const updatedToken = await tx.bpm_instance_tokens.findUnique({
            where: { id: token.id }
        });
        
        if (updatedToken && updatedToken.state === BPM_TOKEN_STATE.ACTIVE) {
            await advanceExecution(tx, [updatedToken], graph, execContext);
        }
    });
}

/**
 * Get execution status for an instance
 */
export async function getInstanceExecutionStatus(instanceId, tenantId) {
    const tid = requireTenantId(tenantId, 'getInstanceExecutionStatus');
    
    const instance = await prisma.approval_instances.findUnique({
        where: { id: instanceId, tenant_id: tid },
        include: {
            tasks: { orderBy: { step_no: 'asc' } },
            tokens: true,
            events: { orderBy: { created_at: 'desc' }, take: 50 },
            timers: { where: { status: 'PENDING' } }
        }
    });
    
    if (!instance) return null;
    
    return {
        instance,
        activeTokens: instance.tokens.filter(t => t.state === BPM_TOKEN_STATE.ACTIVE),
        waitingTokens: instance.tokens.filter(t => t.state === BPM_TOKEN_STATE.WAITING),
        pendingTasks: instance.tasks.filter(t => t.status === BPM_TASK_STATUS.PENDING),
        pendingTimers: instance.timers,
        recentEvents: instance.events
    };
}
