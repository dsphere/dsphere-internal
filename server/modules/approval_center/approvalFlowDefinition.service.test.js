import { jest } from '@jest/globals';

const getSupervisorChain = jest.fn();

jest.unstable_mockModule('../leave/leave.supervisorChain.js', () => ({
    getSupervisorChain
}));

const { expandStepsJsonToApproverSteps } = await import('./approvalFlowDefinition.service.js');

describe('approvalFlowDefinition.service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('expandStepsJsonToApproverSteps expands role-only steps without DB', async () => {
        const steps = [
            { kind: 'role', roleKey: 'Accountant' },
            { kind: 'role', roleKey: 'Admin' }
        ];
        const out = await expandStepsJsonToApproverSteps(steps, 1);
        expect(out).toEqual([
            { approver_id: null, approver_role: 'Accountant' },
            { approver_id: null, approver_role: 'Admin' }
        ]);
        expect(getSupervisorChain).not.toHaveBeenCalled();
    });

    it('expandStepsJsonToApproverSteps expands supervisor_chain via getSupervisorChain', async () => {
        getSupervisorChain.mockResolvedValueOnce([10, 20]);
        const steps = [
            { kind: 'supervisor_chain', maxDepth: 5 },
            { kind: 'role', roleKey: 'Accountant' }
        ];
        const out = await expandStepsJsonToApproverSteps(steps, 7);
        expect(getSupervisorChain).toHaveBeenCalledWith(7, 5);
        expect(out).toEqual([
            { approver_id: 10, approver_role: null },
            { approver_id: 20, approver_role: null },
            { approver_id: null, approver_role: 'Accountant' }
        ]);
    });

    it('expandStepsJsonToApproverSteps defaults supervisor_chain to direct manager depth', async () => {
        getSupervisorChain.mockResolvedValueOnce([10]);
        const steps = [{ kind: 'supervisor_chain' }];
        const out = await expandStepsJsonToApproverSteps(steps, 7);
        expect(getSupervisorChain).toHaveBeenCalledWith(7, 1);
        expect(out).toEqual([{ approver_id: 10, approver_role: null }]);
    });

});
