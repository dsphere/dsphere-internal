/**
 * BPM Integration Tests
 * 
 * Tests for the BPM (Business Process Management) module including:
 * - Definition CRUD operations
 * - Graph validation
 * - Condition evaluation
 * - Runtime execution
 * - Legacy migration
 * - Security enforcement
 */

import {
    BPM_NODE_TYPES,
    BPM_EDGE_TYPES,
    BPM_CONDITION_OPERATORS,
    validateBpmDefinition,
    createEmptyDefinition,
    evaluateCondition,
    buildEvaluationContext,
    convertLegacyStepsToBpm,
    convertBpmToLegacySteps,
    assessMigrationComplexity,
    validateConditionSafety,
    validateGraphSecurity,
    sanitizeString,
    sanitizeNodeConfig
} from '../../modules/approval_center/bpm/index.js';

describe('BPM Types and Constants', () => {
    it('should export all node types', () => {
        expect(BPM_NODE_TYPES.START).toBe('start');
        expect(BPM_NODE_TYPES.END).toBe('end');
        expect(BPM_NODE_TYPES.USER_TASK).toBe('user_task');
        expect(BPM_NODE_TYPES.ROLE_TASK).toBe('role_task');
        expect(BPM_NODE_TYPES.SUPERVISOR_TASK).toBe('supervisor_task');
        expect(BPM_NODE_TYPES.EXCLUSIVE_GATEWAY).toBe('exclusive_gateway');
        expect(BPM_NODE_TYPES.PARALLEL_GATEWAY).toBe('parallel_gateway');
    });

    it('should export all edge types', () => {
        expect(BPM_EDGE_TYPES.SEQUENCE).toBe('sequence');
        expect(BPM_EDGE_TYPES.CONDITIONAL).toBe('conditional');
        expect(BPM_EDGE_TYPES.DEFAULT).toBe('default');
    });
});

describe('BPM Schema Validation', () => {
    it('should validate a minimal valid definition', () => {
        const def = createEmptyDefinition('test', 'Test Flow');
        const result = validateBpmDefinition(def);
        
        expect(result.valid).toBe(true);
        expect(result.errors).toHaveLength(0);
    });

    it('should reject definition without start node', () => {
        const def = {
            flowKey: 'test',
            nodes: [
                { id: 'end', type: BPM_NODE_TYPES.END, label: 'End' }
            ],
            edges: []
        };
        const result = validateBpmDefinition(def);
        
        expect(result.valid).toBe(false);
        expect(result.errors.some(e => e.includes('START'))).toBe(true);
    });

    it('should reject definition without end node', () => {
        const def = {
            flowKey: 'test',
            nodes: [
                { id: 'start', type: BPM_NODE_TYPES.START, label: 'Start' }
            ],
            edges: []
        };
        const result = validateBpmDefinition(def);
        
        expect(result.valid).toBe(false);
        expect(result.errors.some(e => e.includes('END'))).toBe(true);
    });

    it('should reject definition with duplicate node IDs', () => {
        const def = {
            flowKey: 'test',
            nodes: [
                { id: 'node1', type: BPM_NODE_TYPES.START },
                { id: 'node1', type: BPM_NODE_TYPES.END }
            ],
            edges: []
        };
        const result = validateBpmDefinition(def);
        
        expect(result.valid).toBe(false);
        expect(result.errors.some(e => e.includes('Duplicate'))).toBe(true);
    });

    it('should detect unreachable nodes', () => {
        const def = {
            flowKey: 'test',
            nodes: [
                { id: 'start', type: BPM_NODE_TYPES.START },
                { id: 'orphan', type: BPM_NODE_TYPES.USER_TASK, config: { assigneeUserId: 1 } },
                { id: 'end', type: BPM_NODE_TYPES.END }
            ],
            edges: [
                { id: 'e1', sourceNodeId: 'start', targetNodeId: 'end', type: 'sequence' }
            ]
        };
        const result = validateBpmDefinition(def);
        
        expect(result.valid).toBe(false);
        expect(result.errors.some(e => e.includes('Unreachable'))).toBe(true);
    });

    it('should detect dead-end nodes', () => {
        const def = {
            flowKey: 'test',
            nodes: [
                { id: 'start', type: BPM_NODE_TYPES.START },
                { id: 'task', type: BPM_NODE_TYPES.USER_TASK, config: { assigneeUserId: 1 } },
                { id: 'end', type: BPM_NODE_TYPES.END }
            ],
            edges: [
                { id: 'e1', sourceNodeId: 'start', targetNodeId: 'task', type: 'sequence' }
                // Missing edge from task to end
            ]
        };
        const result = validateBpmDefinition(def);
        
        expect(result.valid).toBe(false);
        expect(result.errors.some(e => e.includes('Dead-end') || e.includes('cannot reach END'))).toBe(true);
    });
});

describe('BPM Condition Evaluation', () => {
    it('should evaluate simple equality condition', () => {
        const condition = {
            operator: BPM_CONDITION_OPERATORS.EQ,
            field: 'domain.amount',
            value: 1000
        };
        const context = { domain: { amount: 1000 } };
        const result = evaluateCondition(condition, context);
        
        expect(result.result).toBe(true);
        expect(result.error).toBeNull();
    });

    it('should evaluate greater than condition', () => {
        const condition = {
            operator: BPM_CONDITION_OPERATORS.GT,
            field: 'domain.amount',
            value: 500
        };
        const context = { domain: { amount: 1000 } };
        const result = evaluateCondition(condition, context);
        
        expect(result.result).toBe(true);
    });

    it('should evaluate AND condition', () => {
        const condition = {
            operator: BPM_CONDITION_OPERATORS.AND,
            conditions: [
                { operator: BPM_CONDITION_OPERATORS.GT, field: 'domain.amount', value: 100 },
                { operator: BPM_CONDITION_OPERATORS.LT, field: 'domain.amount', value: 2000 }
            ]
        };
        const context = { domain: { amount: 500 } };
        const result = evaluateCondition(condition, context);
        
        expect(result.result).toBe(true);
    });

    it('should evaluate OR condition', () => {
        const condition = {
            operator: BPM_CONDITION_OPERATORS.OR,
            conditions: [
                { operator: BPM_CONDITION_OPERATORS.EQ, field: 'domain.type', value: 'leave' },
                { operator: BPM_CONDITION_OPERATORS.EQ, field: 'domain.type', value: 'expense' }
            ]
        };
        const context = { domain: { type: 'expense' } };
        const result = evaluateCondition(condition, context);
        
        expect(result.result).toBe(true);
    });

    it('should evaluate IN condition', () => {
        const condition = {
            operator: BPM_CONDITION_OPERATORS.IN,
            field: 'domain.category',
            value: ['travel', 'office', 'meals']
        };
        const context = { domain: { category: 'travel' } };
        const result = evaluateCondition(condition, context);
        
        expect(result.result).toBe(true);
    });

    it('should reject unknown fields', () => {
        const condition = {
            operator: BPM_CONDITION_OPERATORS.EQ,
            field: 'unknown.field',
            value: 'test'
        };
        const context = { unknown: { field: 'test' } };
        const result = evaluateCondition(condition, context);
        
        expect(result.result).toBe(false);
        expect(result.error).toContain('Unknown field');
    });

    it('should build evaluation context correctly', () => {
        const instance = { applicant_user_id: 123, current_step_no: 2 };
        const domainData = { amount: 1500, type: 'expense' };
        
        const context = buildEvaluationContext(instance, domainData);
        
        expect(context.applicant.userId).toBe(123);
        expect(context.domain.amount).toBe(1500);
        expect(context.domain.type).toBe('expense');
        expect(context.approval.stepNo).toBe(2);
    });
});

describe('BPM Legacy Migration', () => {
    it('should convert supervisor_chain step', () => {
        const legacySteps = [{ kind: 'supervisor_chain', maxDepth: 5 }];
        const { definition } = convertLegacyStepsToBpm('leave', legacySteps);
        
        expect(definition).toBeTruthy();
        expect(definition.nodes.some(n => n.type === BPM_NODE_TYPES.SUPERVISOR_TASK)).toBe(true);
        expect(definition.nodes.find(n => n.type === BPM_NODE_TYPES.SUPERVISOR_TASK)?.config?.maxDepth).toBe(5);
    });

    it('should convert role step', () => {
        const legacySteps = [{ kind: 'role', roleKey: 'finance_manager' }];
        const { definition } = convertLegacyStepsToBpm('expense', legacySteps);
        
        expect(definition).toBeTruthy();
        expect(definition.nodes.some(n => n.type === BPM_NODE_TYPES.ROLE_TASK)).toBe(true);
        expect(definition.nodes.find(n => n.type === BPM_NODE_TYPES.ROLE_TASK)?.config?.assigneeRole).toBe('finance_manager');
    });

    it('should convert fixed_user step', () => {
        const legacySteps = [{ kind: 'fixed_user', userId: 42 }];
        const { definition } = convertLegacyStepsToBpm('payment', legacySteps);
        
        expect(definition).toBeTruthy();
        expect(definition.nodes.some(n => n.type === BPM_NODE_TYPES.USER_TASK)).toBe(true);
        expect(definition.nodes.find(n => n.type === BPM_NODE_TYPES.USER_TASK)?.config?.assigneeUserId).toBe(42);
    });

    it('should convert legacy flat format', () => {
        const legacySteps = [{ approver_id: 10 }, { approver_role: 'admin' }];
        const { definition } = convertLegacyStepsToBpm('test', legacySteps);
        
        expect(definition).toBeTruthy();
        expect(definition.nodes.filter(n => n.type !== BPM_NODE_TYPES.START && n.type !== BPM_NODE_TYPES.END)).toHaveLength(2);
    });

    it('should handle empty steps array', () => {
        const { definition, warnings: convWarnings } = convertLegacyStepsToBpm('empty', []);
        
        expect(definition).toBeTruthy();
        expect(convWarnings.some(w => w.includes('Empty') || w.includes('minimal'))).toBe(true);
    });

    it('should convert back to legacy format', () => {
        const def = {
            nodes: [
                { id: 'start', type: BPM_NODE_TYPES.START },
                { id: 'task1', type: BPM_NODE_TYPES.USER_TASK, config: { assigneeUserId: 5 } },
                { id: 'end', type: BPM_NODE_TYPES.END }
            ],
            edges: [
                { id: 'e1', sourceNodeId: 'start', targetNodeId: 'task1', type: 'sequence' },
                { id: 'e2', sourceNodeId: 'task1', targetNodeId: 'end', type: 'sequence' }
            ]
        };
        
        const { steps } = convertBpmToLegacySteps(def);
        
        expect(steps).toHaveLength(1);
        expect(steps[0].kind).toBe('fixed_user');
        expect(steps[0].userId).toBe(5);
    });

    it('should assess migration complexity correctly', () => {
        const simpleDef = { flow_key: 'test', steps_json: [{ kind: 'role', roleKey: 'admin' }] };
        const simpleResult = assessMigrationComplexity(simpleDef);
        expect(simpleResult.canMigrate).toBe(true);
        expect(simpleResult.complexity).toBe('simple');

        const complexDef = { 
            flow_key: 'test', 
            steps_json: Array(15).fill({ kind: 'role', roleKey: 'approver' })
        };
        const complexResult = assessMigrationComplexity(complexDef);
        expect(complexResult.canMigrate).toBe(true);
        expect(complexResult.complexity).toBe('complex');
    });
});

describe('BPM Security', () => {
    describe('Condition Safety Validation', () => {
        it('should accept valid conditions', () => {
            const errors = [];
            const valid = validateConditionSafety({
                operator: 'eq',
                field: 'domain.amount',
                value: 1000
            }, errors);
            
            expect(valid).toBe(true);
            expect(errors).toHaveLength(0);
        });

        it('should reject unknown operators', () => {
            const errors = [];
            validateConditionSafety({
                operator: 'evil_operator',
                field: 'domain.amount',
                value: 1000
            }, errors);
            
            expect(errors.some(e => e.includes('Disallowed operator'))).toBe(true);
        });

        it('should reject unknown fields', () => {
            const errors = [];
            validateConditionSafety({
                operator: 'eq',
                field: 'system.password',
                value: 'secret'
            }, errors);
            
            expect(errors.some(e => e.includes('Disallowed field'))).toBe(true);
        });

        it('should reject excessive nesting', () => {
            const errors = [];
            let condition = { operator: 'eq', field: 'domain.amount', value: 1 };
            for (let i = 0; i < 15; i++) {
                condition = { operator: 'and', conditions: [condition] };
            }
            
            validateConditionSafety(condition, errors);
            expect(errors.some(e => e.includes('depth'))).toBe(true);
        });

        it('should reject excessively long strings', () => {
            const errors = [];
            validateConditionSafety({
                operator: 'eq',
                field: 'domain.type',
                value: 'x'.repeat(2000)
            }, errors);
            
            expect(errors.some(e => e.includes('too long'))).toBe(true);
        });
    });

    describe('Graph Security Validation', () => {
        it('should accept safe graphs', () => {
            const graph = {
                nodes: [
                    { id: 'start', type: 'start', label: 'Start' },
                    { id: 'end', type: 'end', label: 'End' }
                ],
                edges: [
                    { id: 'e1', sourceNodeId: 'start', targetNodeId: 'end', type: 'sequence' }
                ]
            };
            
            const result = validateGraphSecurity(graph);
            expect(result.safe).toBe(true);
            expect(result.issues).toHaveLength(0);
        });

        it('should detect script injection in labels', () => {
            const graph = {
                nodes: [
                    { id: 'start', type: 'start', label: '<script>alert("xss")</script>' }
                ],
                edges: []
            };
            
            const result = validateGraphSecurity(graph);
            expect(result.safe).toBe(false);
            expect(result.issues.some(i => i.includes('unsafe'))).toBe(true);
        });

        it('should detect javascript: protocol in labels', () => {
            const graph = {
                nodes: [
                    { id: 'start', type: 'start', label: 'javascript:alert(1)' }
                ],
                edges: []
            };
            
            const result = validateGraphSecurity(graph);
            expect(result.safe).toBe(false);
        });
    });

    describe('Input Sanitization', () => {
        it('should sanitize strings', () => {
            const dangerous = '<script>alert("xss")</script>Normal text';
            const sanitized = sanitizeString(dangerous);
            
            expect(sanitized).not.toContain('<script>');
            expect(sanitized).toContain('Normal text');
        });

        it('should truncate long strings', () => {
            const long = 'x'.repeat(2000);
            const sanitized = sanitizeString(long, 100);
            
            expect(sanitized.length).toBe(100);
        });

        it('should sanitize node config', () => {
            const config = {
                assigneeUserId: 123,
                taskName: '<script>evil</script>Good name',
                unknownObject: { nested: 'value' },
                validArray: ['a', 'b', 'c']
            };
            
            const sanitized = sanitizeNodeConfig(config);
            
            expect(sanitized.assigneeUserId).toBe(123);
            expect(sanitized.taskName).not.toContain('<script>');
            expect(sanitized.unknownObject).toBeUndefined();
            expect(sanitized.validArray).toEqual(['a', 'b', 'c']);
        });
    });
});

describe('BPM Empty Definition Creation', () => {
    it('should create a valid empty definition', () => {
        const def = createEmptyDefinition('leave', 'Leave Approval');
        
        expect(def.flowKey).toBe('leave');
        expect(def.name).toBe('Leave Approval');
        expect(def.nodes).toHaveLength(2);
        expect(def.edges).toHaveLength(1);
        expect(def.nodes[0].type).toBe(BPM_NODE_TYPES.START);
        expect(def.nodes[1].type).toBe(BPM_NODE_TYPES.END);
    });
});
