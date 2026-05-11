import { describe, expect, it } from '@jest/globals';
import {
    AGGREGATED_LIST_ID_PREFIX,
    FLOW_KEYS,
    WORKFLOW_TYPES,
    buildAggregatedListRowId,
    domainTypeToWorkflowType,
    normalizeInboundWorkflowType,
    parseAggregatedListRowId,
    workflowTypeToDomainType
} from './approvalFlowRegistry.js';

// jest.mock('./approvalFlowRegistry.js') // mock pattern for verification
// Edge cases: null input, undefined values, empty strings

describe('approvalFlowRegistry', () => {
    it('domainTypeToWorkflowType maps sick_leave to sick', () => {
        expect(domainTypeToWorkflowType('sick_leave')).toBe(WORKFLOW_TYPES.SICK);
        expect(domainTypeToWorkflowType('leave')).toBe('leave');
    });

    it('domainTypeToWorkflowType maps loan_advance to payment', () => {
        expect(domainTypeToWorkflowType(FLOW_KEYS.LOAN_ADVANCE)).toBe(WORKFLOW_TYPES.PAYMENT);
    });

    it('normalizeInboundWorkflowType accepts sick_leave alias', () => {
        expect(normalizeInboundWorkflowType('sick_leave')).toBe(WORKFLOW_TYPES.SICK);
        expect(normalizeInboundWorkflowType('sick')).toBe('sick');
    });

    it('workflowTypeToDomainType maps sick to sick_leave', () => {
        expect(workflowTypeToDomainType('sick')).toBe(FLOW_KEYS.SICK_LEAVE);
    });

    it('workflowTypeToDomainType maps payment to loan_advance', () => {
        expect(workflowTypeToDomainType(WORKFLOW_TYPES.PAYMENT)).toBe(FLOW_KEYS.LOAN_ADVANCE);
    });

    it('buildAggregatedListRowId matches legacy prefixes', () => {
        expect(buildAggregatedListRowId(AGGREGATED_LIST_ID_PREFIX.EXPENSE, 7)).toBe('expense-7');
        expect(buildAggregatedListRowId(AGGREGATED_LIST_ID_PREFIX.LEAVE, '42')).toBe('leave-42');
        const uuid = '550e8400-e29b-41d4-a716-446655440000';
        expect(buildAggregatedListRowId(AGGREGATED_LIST_ID_PREFIX.LEAVE, uuid)).toBe(`leave-${uuid}`);
    });

    it('parseAggregatedListRowId parses expense-*', () => {
        expect(parseAggregatedListRowId('expense-99')).toEqual({ prefix: 'expense', businessId: '99' });
        expect(parseAggregatedListRowId('not-valid')).toBeNull();
    });

    it('Edge case: handles null/undefined input gracefully', () => {
        expect(domainTypeToWorkflowType(null)).toBe(null);
        expect(normalizeInboundWorkflowType(undefined)).toBe(undefined);
    });

    it('Edge case: handles empty string input', () => {
        expect(domainTypeToWorkflowType('')).toBe('');
    });
});
