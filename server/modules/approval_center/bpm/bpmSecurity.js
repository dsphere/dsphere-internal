/**
 * BPM Security Module
 * 
 * Provides security enforcement for BPM operations including:
 * - Tenant isolation
 * - Permission checks
 * - Expression sandboxing
 * - Audit logging
 */

import { requireTenantId } from '../../../utils/tenantScope.js';
import { BPM_CONDITION_OPERATORS, BPM_CONTEXT_FIELDS } from './bpmTypes.js';

/**
 * Expression Safety - Validates that condition expressions only use allowed operators and fields
 */

const ALLOWED_OPERATORS = new Set(Object.values(BPM_CONDITION_OPERATORS));
const ALLOWED_FIELDS = new Set(Object.keys(BPM_CONTEXT_FIELDS));

/**
 * Recursively validate a condition expression for safety
 * @param {Object} condition 
 * @param {string[]} errors - Accumulator for errors
 * @param {number} depth - Current nesting depth
 * @returns {boolean}
 */
export function validateConditionSafety(condition, errors = [], depth = 0) {
    const MAX_DEPTH = 10;
    
    if (depth > MAX_DEPTH) {
        errors.push(`Condition nesting exceeds maximum depth of ${MAX_DEPTH} (potential DoS)`);
        return false;
    }
    
    if (!condition || typeof condition !== 'object') {
        errors.push('Invalid condition structure');
        return false;
    }
    
    const { operator, field, value, conditions } = condition;
    
    // Validate operator
    if (!operator) {
        errors.push('Missing operator');
        return false;
    }
    
    if (!ALLOWED_OPERATORS.has(operator)) {
        errors.push(`Disallowed operator: ${operator}`);
        return false;
    }
    
    // Logical operators with nested conditions
    if (['and', 'or', 'not'].includes(operator)) {
        if (!Array.isArray(conditions)) {
            errors.push(`${operator} requires conditions array`);
            return false;
        }
        return conditions.every(c => validateConditionSafety(c, errors, depth + 1));
    }
    
    // Comparison operators - validate field
    if (field) {
        if (!ALLOWED_FIELDS.has(field)) {
            errors.push(`Disallowed field: ${field}. Use only: ${Array.from(ALLOWED_FIELDS).join(', ')}`);
            return false;
        }
    }
    
    // Validate value types to prevent injection
    if (value !== undefined) {
        const valueType = typeof value;
        if (!['string', 'number', 'boolean'].includes(valueType) && !Array.isArray(value)) {
            errors.push(`Invalid value type: ${valueType}`);
            return false;
        }
        
        // Check for excessively long strings
        if (typeof value === 'string' && value.length > 1000) {
            errors.push('Value string too long (max 1000 chars)');
            return false;
        }
        
        // Check array values
        if (Array.isArray(value)) {
            if (value.length > 100) {
                errors.push('Value array too long (max 100 items)');
                return false;
            }
            for (const item of value) {
                if (!['string', 'number', 'boolean'].includes(typeof item)) {
                    errors.push('Array values must be primitives');
                    return false;
                }
            }
        }
    }
    
    return errors.length === 0;
}

/**
 * Validate an entire BPM graph for security issues
 * @param {Object} graphJson 
 * @returns {{ safe: boolean, issues: string[] }}
 */
export function validateGraphSecurity(graphJson) {
    const issues = [];
    
    if (!graphJson || typeof graphJson !== 'object') {
        return { safe: false, issues: ['Invalid graph structure'] };
    }
    
    const { nodes, edges } = graphJson;
    
    // Validate nodes
    if (Array.isArray(nodes)) {
        for (const node of nodes) {
            if (!node || typeof node !== 'object') continue;
            
            // Check for excessive config data
            if (node.config) {
                const configStr = JSON.stringify(node.config);
                if (configStr.length > 10000) {
                    issues.push(`Node ${node.id}: config too large (${configStr.length} chars)`);
                }
            }
            
            // Validate labels don't contain script injection
            if (node.label && typeof node.label === 'string') {
                if (/<script|javascript:|on\w+=/i.test(node.label)) {
                    issues.push(`Node ${node.id}: label contains potentially unsafe content`);
                }
            }
        }
    }
    
    // Validate edges
    if (Array.isArray(edges)) {
        for (const edge of edges) {
            if (!edge || typeof edge !== 'object') continue;
            
            // Validate condition expressions
            if (edge.condition) {
                const conditionErrors = [];
                validateConditionSafety(edge.condition, conditionErrors, 0);
                if (conditionErrors.length > 0) {
                    issues.push(`Edge ${edge.id}: ${conditionErrors.join('; ')}`);
                }
            }
            
            // Validate label
            if (edge.label && typeof edge.label === 'string') {
                if (/<script|javascript:|on\w+=/i.test(edge.label)) {
                    issues.push(`Edge ${edge.id}: label contains potentially unsafe content`);
                }
            }
        }
    }
    
    return { safe: issues.length === 0, issues };
}

/**
 * Tenant Isolation Middleware for BPM operations
 */

/**
 * Ensure tenant ID is present and valid
 * @param {string} tenantId 
 * @param {string} operation 
 * @returns {string} Validated tenant ID
 */
export function enforceTenantId(tenantId, operation) {
    return requireTenantId(tenantId, `BPM:${operation}`);
}

/**
 * Check if a user has permission to access a BPM definition
 * @param {Object} params 
 * @returns {boolean}
 */
export function checkDefinitionAccess({ definition, tenantId, userId: _userId, operation: _operation }) {
    // Tenant isolation check
    if (definition.tenant_id !== tenantId) {
        return false;
    }
    
    // For now, all users with APPROVAL_CENTER access can manage definitions
    // More granular permissions can be added here
    return true;
}

/**
 * Check if a user can execute actions on an approval instance
 * @param {Object} params 
 * @returns {boolean}
 */
export function checkInstanceAccess({ instance, tenantId, userId, userRoles: _userRoles, operation }) {
    // Tenant isolation
    if (instance.tenant_id !== tenantId) {
        return false;
    }
    
    // Applicant can always view their own instances
    if (operation === 'view' && instance.applicant_user_id === userId) {
        return true;
    }
    
    // Task assignees can act on their tasks
    if (['approve', 'reject', 'comment'].includes(operation)) {
        // This check happens in the kernel, defer to it
        return true;
    }
    
    return true;
}

/**
 * Sanitize user input for BPM operations
 */

/**
 * Sanitize a string value for safe storage/display
 * @param {string} value 
 * @param {number} maxLength 
 * @returns {string}
 */
export function sanitizeString(value, maxLength = 1000) {
    if (typeof value !== 'string') return '';
    
    return value
        .slice(0, maxLength)
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '') // Remove script tags
        .replace(/javascript:/gi, '') // Remove javascript: protocol
        .replace(/on\w+\s*=/gi, ''); // Remove event handlers
}

/**
 * Sanitize node configuration
 * @param {Object} config 
 * @returns {Object}
 */
export function sanitizeNodeConfig(config) {
    if (!config || typeof config !== 'object') return {};
    
    const sanitized = {};
    
    for (const [key, value] of Object.entries(config)) {
        if (typeof value === 'string') {
            sanitized[key] = sanitizeString(value, 500);
        } else if (typeof value === 'number') {
            sanitized[key] = Number.isFinite(value) ? value : 0;
        } else if (typeof value === 'boolean') {
            sanitized[key] = Boolean(value);
        } else if (Array.isArray(value)) {
            sanitized[key] = value.slice(0, 100).map(v => 
                typeof v === 'string' ? sanitizeString(v, 200) : v
            );
        }
        // Skip complex objects to prevent injection
    }
    
    return sanitized;
}

/**
 * Audit Logging for BPM Operations
 */

/**
 * Log a BPM operation for audit trail
 * @param {Object} params 
 */
export async function logBpmAudit({ operation, entityType, entityId, userId, tenantId, details, knex }) {
    try {
        await knex('audit_logs').insert({
            tenant_id: tenantId,
            user_id: String(userId || 'system'),
            action: `BPM_${operation}`,
            entity_type: entityType,
            entity_id: String(entityId || ''),
            details: typeof details === 'string' ? details : JSON.stringify(details),
            created_at: new Date()
        });
    } catch (error) {
        console.error('Failed to log BPM audit:', error);
        // Don't throw - audit logging failure shouldn't break operations
    }
}

/**
 * Rate limiting for BPM operations
 */

const operationCounts = new Map();
const RATE_LIMIT_WINDOW_MS = 60000; // 1 minute
const RATE_LIMITS = {
    'definition:create': 10,
    'definition:update': 30,
    'version:publish': 5,
    'simulation:run': 20,
    'default': 100
};

/**
 * Check if operation is within rate limit
 * @param {string} tenantId 
 * @param {string} operation 
 * @returns {{ allowed: boolean, remaining: number }}
 */
export function checkRateLimit(tenantId, operation) {
    const key = `${tenantId}:${operation}`;
    const now = Date.now();
    const limit = RATE_LIMITS[operation] || RATE_LIMITS.default;
    
    if (!operationCounts.has(key)) {
        operationCounts.set(key, { count: 0, windowStart: now });
    }
    
    const entry = operationCounts.get(key);
    
    // Reset window if expired
    if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
        entry.count = 0;
        entry.windowStart = now;
    }
    
    entry.count++;
    
    return {
        allowed: entry.count <= limit,
        remaining: Math.max(0, limit - entry.count)
    };
}

/**
 * Express middleware for BPM security checks
 */
export function bpmSecurityMiddleware(options = {}) {
    return async (req, res, next) => {
        try {
            const tenantId = req.auth?.tenantId || req.resolvedTenant?.id;
            const userId = req.headers['x-user-id'];
            
            // Enforce tenant ID
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant ID required for BPM operations' });
            }
            
            // Rate limiting
            if (options.rateLimit !== false) {
                const operation = `${req.method.toLowerCase()}:${req.path.split('/')[3] || 'default'}`;
                const rateLimitResult = checkRateLimit(tenantId, operation);
                
                if (!rateLimitResult.allowed) {
                    return res.status(429).json({
                        error: 'Rate limit exceeded',
                        retryAfter: RATE_LIMIT_WINDOW_MS / 1000
                    });
                }
                
                res.setHeader('X-RateLimit-Remaining', rateLimitResult.remaining);
            }
            
            // Attach security context to request
            req.bpmSecurity = {
                tenantId,
                userId,
                validateCondition: validateConditionSafety,
                validateGraph: validateGraphSecurity,
                sanitizeString,
                sanitizeNodeConfig
            };
            
            next();
        } catch (error) {
            console.error('BPM security middleware error:', error);
            return res.status(500).json({ error: 'Security check failed' });
        }
    };
}
