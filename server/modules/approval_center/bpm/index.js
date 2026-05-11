/**
 * BPM Module - Business Process Management for Approval Flows
 * 
 * Exports all BPM types, schemas, runtime, and utilities for approval workflow management.
 */

// Type definitions and constants
export {
    BPM_NODE_TYPES,
    BPM_EDGE_TYPES,
    BPM_ACTIONS,
    BPM_INSTANCE_STATUS,
    BPM_TASK_STATUS,
    BPM_TOKEN_STATE,
    BPM_TIMER_TYPES,
    BPM_CONDITION_OPERATORS,
    BPM_CONTEXT_FIELDS,
    BPM_LEGACY_FLOW_KEYS,
    BPM_DEFAULTS,
    GATEWAY_JOIN_BEHAVIORS,
    isValidNodeType,
    isValidEdgeType,
    isGatewayNode,
    isTaskNode,
    isEventNode
} from './bpmTypes.js';

// Schema and validation
export {
    NODE_CONFIG_SCHEMAS,
    validateCondition,
    validateNode,
    validateEdge,
    validateDefinitionStructure,
    validateDefinitionSemantics,
    validateBpmDefinition,
    createEmptyDefinition
} from './bpmSchema.js';

// Condition evaluation
export {
    evaluateCondition,
    evaluateEdgeConditions,
    buildEvaluationContext
} from './bpmConditionEvaluator.js';

// Runtime engine
export {
    startBpmInstance,
    continueAfterTaskCompletion,
    getInstanceExecutionStatus
} from './bpmRuntime.js';

// Timer service
export {
    processDueTimers,
    scheduleTaskSlaTimer,
    cancelInstanceTimers,
    getInstancePendingTimers
} from './bpmTimerService.js';

// Legacy migration utilities
export {
    convertLegacyStepsToBpm,
    convertBpmToLegacySteps,
    isLegacyFlowKey,
    assessMigrationComplexity,
    generateMigrationReport
} from './bpmLegacyMigration.js';

// Definition service
export {
    createBpmDefinition,
    updateBpmDefinition,
    getBpmDefinition,
    getBpmDefinitionByFlowKey,
    listBpmDefinitions,
    deleteBpmDefinition,
    createBpmDefinitionVersion,
    publishBpmDefinitionVersion,
    getBpmDefinitionVersions,
    getActiveVersionByFlowKey,
    validateGraph,
    simulateExecution,
    compareBpmVersions,
    importFromLegacy,
    exportToLegacy
} from './bpmDefinitionService.js';

// Security
export {
    validateConditionSafety,
    validateGraphSecurity,
    enforceTenantId,
    checkDefinitionAccess,
    checkInstanceAccess,
    sanitizeString,
    sanitizeNodeConfig,
    logBpmAudit,
    checkRateLimit,
    bpmSecurityMiddleware
} from './bpmSecurity.js';

// Routes (for mounting)
export { default as bpmRoutes } from './bpmRoutes.js';
