/**
 * BPM DSL Type Definitions and Constants
 * 
 * Defines the canonical BPM node types, edge types, execution semantics,
 * and compatibility rules for the approval workflow engine.
 */

/**
 * BPM Node Types - All supported node kinds in flow definitions
 */
export const BPM_NODE_TYPES = Object.freeze({
    // Control flow nodes
    START: 'start',
    END: 'end',
    
    // Task nodes
    USER_TASK: 'user_task',           // Assigned to specific user
    ROLE_TASK: 'role_task',           // Assigned to any user with role
    SUPERVISOR_TASK: 'supervisor_task', // Dynamic supervisor chain
    
    // Gateway nodes
    EXCLUSIVE_GATEWAY: 'exclusive_gateway',   // XOR - one path based on condition
    PARALLEL_GATEWAY: 'parallel_gateway',     // AND - all paths, wait for all
    INCLUSIVE_GATEWAY: 'inclusive_gateway',   // OR - one or more paths
    
    // Event nodes
    TIMER_EVENT: 'timer_event',       // Scheduled delay or deadline
    ESCALATION_EVENT: 'escalation_event', // SLA breach escalation
    
    // Sub-process nodes
    REWORK_LOOP: 'rework_loop',       // Return to previous step for revision
    DELEGATE_TASK: 'delegate_task'    // Reassign to another user
});

/**
 * Gateway behaviors for join semantics
 */
export const GATEWAY_JOIN_BEHAVIORS = Object.freeze({
    WAIT_ALL: 'wait_all',     // Wait for all incoming tokens (AND-join)
    WAIT_ONE: 'wait_one',     // Continue on first token (OR-join)
    WAIT_N: 'wait_n'          // Wait for N tokens (voting)
});

/**
 * BPM Edge Types
 */
export const BPM_EDGE_TYPES = Object.freeze({
    SEQUENCE: 'sequence',     // Normal flow
    CONDITIONAL: 'conditional', // Condition-based flow
    DEFAULT: 'default',       // Default path when no condition matches
    EXCEPTION: 'exception',   // Error/exception flow
    TIMER: 'timer'            // Time-triggered transition
});

/**
 * Approval Actions
 */
export const BPM_ACTIONS = Object.freeze({
    APPROVE: 'APPROVE',
    REJECT: 'REJECT',
    RETURN: 'RETURN',         // Return to previous step
    DELEGATE: 'DELEGATE',     // Reassign to another
    COMMENT: 'COMMENT',
    WITHDRAW: 'WITHDRAW',     // Cancel by applicant
    ESCALATE: 'ESCALATE',     // Manual escalation
    SKIP: 'SKIP'              // Skip with permission
});

/**
 * Instance Statuses
 */
export const BPM_INSTANCE_STATUS = Object.freeze({
    DRAFT: 'DRAFT',
    RUNNING: 'RUNNING',
    SUSPENDED: 'SUSPENDED',
    APPROVED: 'APPROVED',
    REJECTED: 'REJECTED',
    CANCELLED: 'CANCELLED',
    TERMINATED: 'TERMINATED'
});

/**
 * Task Statuses
 */
export const BPM_TASK_STATUS = Object.freeze({
    PENDING: 'PENDING',
    ACTIVE: 'ACTIVE',         // Currently actionable
    APPROVED: 'APPROVED',
    REJECTED: 'REJECTED',
    SKIPPED: 'SKIPPED',
    WITHDRAWN: 'WITHDRAWN',
    DELEGATED: 'DELEGATED',
    EXPIRED: 'EXPIRED'
});

/**
 * Token States (for graph execution)
 */
export const BPM_TOKEN_STATE = Object.freeze({
    ACTIVE: 'active',
    WAITING: 'waiting',       // At gateway, waiting for join
    CONSUMED: 'consumed',
    TERMINATED: 'terminated'
});

/**
 * Timer Types
 */
export const BPM_TIMER_TYPES = Object.freeze({
    DURATION: 'duration',     // Wait for X time
    DATE: 'date',             // Wait until specific date
    CYCLE: 'cycle'            // Recurring (for escalation)
});

/**
 * Condition Operators (whitelist for expression safety)
 */
export const BPM_CONDITION_OPERATORS = Object.freeze({
    EQ: 'eq',           // ==
    NE: 'ne',           // !=
    GT: 'gt',           // >
    GE: 'ge',           // >=
    LT: 'lt',           // <
    LE: 'le',           // <=
    IN: 'in',           // in array
    NOT_IN: 'not_in',   // not in array
    CONTAINS: 'contains',
    STARTS_WITH: 'starts_with',
    ENDS_WITH: 'ends_with',
    IS_NULL: 'is_null',
    IS_NOT_NULL: 'is_not_null',
    AND: 'and',         // logical AND
    OR: 'or',           // logical OR
    NOT: 'not'          // logical NOT
});

/**
 * Context fields available in conditions (typed allowlist)
 */
export const BPM_CONTEXT_FIELDS = Object.freeze({
    // Applicant context
    'applicant.userId': 'number',
    'applicant.departmentId': 'number',
    'applicant.managerId': 'number',
    'applicant.level': 'number',
    'applicant.roles': 'array',
    
    // Domain context (business payload)
    'domain.amount': 'number',
    'domain.type': 'string',
    'domain.category': 'string',
    'domain.priority': 'string',
    'domain.days': 'number',
    
    // Approval context
    'approval.stepNo': 'number',
    'approval.previousAction': 'string',
    'approval.totalApprovers': 'number',
    'approval.approvedCount': 'number',
    'approval.rejectedCount': 'number'
});

/**
 * Legacy flow_key values and their migration mappings
 */
export const BPM_LEGACY_FLOW_KEYS = Object.freeze({
    leave: 'leave',
    sick_leave: 'sick_leave',
    expense: 'expense',
    loan_advance: 'loan_advance'
});

/**
 * Default BPM configuration
 */
export const BPM_DEFAULTS = Object.freeze({
    maxNodes: 50,
    maxEdges: 100,
    maxConditionDepth: 5,
    maxTimerDuration: 30 * 24 * 60 * 60 * 1000, // 30 days in ms
    defaultTaskTimeout: 7 * 24 * 60 * 60 * 1000, // 7 days in ms
    maxSupervisorChainDepth: 1,
    maxParallelBranches: 10,
    maxReworkLoops: 3
});

/**
 * Validate a node type is known
 * @param {string} nodeType 
 * @returns {boolean}
 */
export function isValidNodeType(nodeType) {
    return Object.values(BPM_NODE_TYPES).includes(nodeType);
}

/**
 * Validate an edge type is known
 * @param {string} edgeType 
 * @returns {boolean}
 */
export function isValidEdgeType(edgeType) {
    return Object.values(BPM_EDGE_TYPES).includes(edgeType);
}

/**
 * Check if node type is a gateway
 * @param {string} nodeType 
 * @returns {boolean}
 */
export function isGatewayNode(nodeType) {
    return [
        BPM_NODE_TYPES.EXCLUSIVE_GATEWAY,
        BPM_NODE_TYPES.PARALLEL_GATEWAY,
        BPM_NODE_TYPES.INCLUSIVE_GATEWAY
    ].includes(nodeType);
}

/**
 * Check if node type is a task
 * @param {string} nodeType 
 * @returns {boolean}
 */
export function isTaskNode(nodeType) {
    return [
        BPM_NODE_TYPES.USER_TASK,
        BPM_NODE_TYPES.ROLE_TASK,
        BPM_NODE_TYPES.SUPERVISOR_TASK,
        BPM_NODE_TYPES.DELEGATE_TASK
    ].includes(nodeType);
}

/**
 * Check if node type is an event
 * @param {string} nodeType 
 * @returns {boolean}
 */
export function isEventNode(nodeType) {
    return [
        BPM_NODE_TYPES.TIMER_EVENT,
        BPM_NODE_TYPES.ESCALATION_EVENT
    ].includes(nodeType);
}
