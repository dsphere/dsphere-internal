/**
 * BPM Condition Evaluator
 * 
 * Safely evaluates condition expressions for BPM edge transitions.
 * Uses a whitelist approach for operators and context fields to prevent injection.
 */

import { BPM_CONDITION_OPERATORS, BPM_CONTEXT_FIELDS } from './bpmTypes.js';

/**
 * Get a nested value from an object by dot-notation path
 * @param {Object} obj 
 * @param {string} path - e.g., 'domain.amount', 'applicant.userId'
 * @returns {*}
 */
function getNestedValue(obj, path) {
    if (!obj || !path) return undefined;
    const parts = path.split('.');
    let current = obj;
    for (const part of parts) {
        if (current === null || current === undefined) return undefined;
        current = current[part];
    }
    return current;
}

/**
 * Compare two values for the given operator
 * @param {*} left - Field value
 * @param {string} operator - Operator from BPM_CONDITION_OPERATORS
 * @param {*} right - Comparison value
 * @returns {boolean}
 */
function compareValues(left, operator, right) {
    switch (operator) {
        case BPM_CONDITION_OPERATORS.EQ:
            return left === right;
        case BPM_CONDITION_OPERATORS.NE:
            return left !== right;
        case BPM_CONDITION_OPERATORS.GT:
            return typeof left === 'number' && typeof right === 'number' && left > right;
        case BPM_CONDITION_OPERATORS.GE:
            return typeof left === 'number' && typeof right === 'number' && left >= right;
        case BPM_CONDITION_OPERATORS.LT:
            return typeof left === 'number' && typeof right === 'number' && left < right;
        case BPM_CONDITION_OPERATORS.LE:
            return typeof left === 'number' && typeof right === 'number' && left <= right;
        case BPM_CONDITION_OPERATORS.IN:
            return Array.isArray(right) && right.includes(left);
        case BPM_CONDITION_OPERATORS.NOT_IN:
            return Array.isArray(right) && !right.includes(left);
        case BPM_CONDITION_OPERATORS.CONTAINS:
            return typeof left === 'string' && typeof right === 'string' && left.includes(right);
        case BPM_CONDITION_OPERATORS.STARTS_WITH:
            return typeof left === 'string' && typeof right === 'string' && left.startsWith(right);
        case BPM_CONDITION_OPERATORS.ENDS_WITH:
            return typeof left === 'string' && typeof right === 'string' && left.endsWith(right);
        case BPM_CONDITION_OPERATORS.IS_NULL:
            return left === null || left === undefined;
        case BPM_CONDITION_OPERATORS.IS_NOT_NULL:
            return left !== null && left !== undefined;
        default:
            return false;
    }
}

/**
 * Evaluate a condition expression against a context
 * @param {Object} condition - Condition object with operator, field, value, conditions
 * @param {Object} context - Execution context with applicant, domain, approval properties
 * @returns {{ result: boolean, error: string|null, trace: Object[] }}
 */
export function evaluateCondition(condition, context) {
    const trace = [];
    
    if (!condition || typeof condition !== 'object') {
        return { result: false, error: 'Invalid condition', trace };
    }
    
    const { operator, field, value, conditions } = condition;
    
    if (!operator) {
        return { result: false, error: 'Missing operator', trace };
    }
    
    if (!Object.values(BPM_CONDITION_OPERATORS).includes(operator)) {
        return { result: false, error: `Unknown operator: ${operator}`, trace };
    }
    
    // Handle logical operators (AND, OR, NOT)
    if (operator === BPM_CONDITION_OPERATORS.AND) {
        if (!Array.isArray(conditions) || conditions.length === 0) {
            return { result: false, error: 'AND requires non-empty conditions array', trace };
        }
        for (const cond of conditions) {
            const sub = evaluateCondition(cond, context);
            trace.push({ operator: 'AND', sub: sub.trace, result: sub.result });
            if (sub.error) {
                return { result: false, error: sub.error, trace };
            }
            if (!sub.result) {
                return { result: false, error: null, trace };
            }
        }
        return { result: true, error: null, trace };
    }
    
    if (operator === BPM_CONDITION_OPERATORS.OR) {
        if (!Array.isArray(conditions) || conditions.length === 0) {
            return { result: false, error: 'OR requires non-empty conditions array', trace };
        }
        for (const cond of conditions) {
            const sub = evaluateCondition(cond, context);
            trace.push({ operator: 'OR', sub: sub.trace, result: sub.result });
            if (sub.error) {
                return { result: false, error: sub.error, trace };
            }
            if (sub.result) {
                return { result: true, error: null, trace };
            }
        }
        return { result: false, error: null, trace };
    }
    
    if (operator === BPM_CONDITION_OPERATORS.NOT) {
        if (!Array.isArray(conditions) || conditions.length !== 1) {
            return { result: false, error: 'NOT requires exactly one condition', trace };
        }
        const sub = evaluateCondition(conditions[0], context);
        trace.push({ operator: 'NOT', sub: sub.trace, result: !sub.result });
        if (sub.error) {
            return { result: false, error: sub.error, trace };
        }
        return { result: !sub.result, error: null, trace };
    }
    
    // Handle comparison operators
    if (!field) {
        return { result: false, error: 'Missing field for comparison', trace };
    }
    
    // Validate field is in allowlist
    if (!Object.keys(BPM_CONTEXT_FIELDS).includes(field)) {
        return { result: false, error: `Unknown field: ${field}`, trace };
    }
    
    const fieldValue = getNestedValue(context, field);
    const result = compareValues(fieldValue, operator, value);
    
    trace.push({
        field,
        operator,
        value,
        fieldValue,
        result
    });
    
    return { result, error: null, trace };
}

/**
 * Build a context object from instance and domain data
 * @param {Object} instance - Approval instance
 * @param {Object} [domainData] - Domain-specific business data
 * @param {Object} [approvalState] - Current approval state
 * @returns {Object}
 */
export function buildEvaluationContext(instance, domainData = {}, approvalState = {}) {
    return {
        applicant: {
            userId: instance.applicant_user_id,
            departmentId: domainData.departmentId || null,
            managerId: domainData.managerId || null,
            level: domainData.level || null,
            roles: domainData.roles || []
        },
        domain: {
            amount: domainData.amount || null,
            type: domainData.type || instance.domain_type,
            category: domainData.category || null,
            priority: domainData.priority || null,
            days: domainData.days || null,
            ...domainData
        },
        approval: {
            stepNo: approvalState.stepNo || instance.current_step_no || 0,
            previousAction: approvalState.previousAction || null,
            totalApprovers: approvalState.totalApprovers || 0,
            approvedCount: approvalState.approvedCount || 0,
            rejectedCount: approvalState.rejectedCount || 0
        }
    };
}

/**
 * Evaluate multiple edges and return which ones pass their conditions
 * @param {Object[]} edges - Array of edges with condition objects
 * @param {Object} context - Evaluation context
 * @returns {{ passedEdges: Object[], defaultEdge: Object|null, evaluationLog: Object[] }}
 */
export function evaluateEdgeConditions(edges, context) {
    const evaluationLog = [];
    const passedEdges = [];
    let defaultEdge = null;
    
    // Sort by priority (lower = higher priority)
    const sortedEdges = [...edges].sort((a, b) => (a.priority || 999) - (b.priority || 999));
    
    for (const edge of sortedEdges) {
        if (edge.type === 'default') {
            defaultEdge = edge;
            evaluationLog.push({
                edgeId: edge.id,
                type: 'default',
                result: 'skipped (fallback)'
            });
            continue;
        }
        
        if (edge.type === 'sequence' || !edge.condition) {
            passedEdges.push(edge);
            evaluationLog.push({
                edgeId: edge.id,
                type: edge.type,
                result: 'passed (unconditional)'
            });
            continue;
        }
        
        if (edge.type === 'conditional') {
            const evaluation = evaluateCondition(edge.condition, context);
            evaluationLog.push({
                edgeId: edge.id,
                type: 'conditional',
                condition: edge.condition,
                result: evaluation.result ? 'passed' : 'failed',
                error: evaluation.error,
                trace: evaluation.trace
            });
            
            if (evaluation.result) {
                passedEdges.push(edge);
            }
        }
    }
    
    return { passedEdges, defaultEdge, evaluationLog };
}
