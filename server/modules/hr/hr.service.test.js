import { jest } from '@jest/globals';

const applyTaskAction = jest.fn();
const createApprovalInstance = jest.fn();
const findCurrentPendingTaskForSickLeave = jest.fn();
const resolveApprovalStepsFromStore = jest.fn();

const repo = {
    createSickLeave: jest.fn(),
    updateSickLeave: jest.fn(),
    findSickLeaveById: jest.fn(),
    listSickLeave: jest.fn(),
    reviewSickLeave: jest.fn(),
    deleteSickLeaveById: jest.fn(),
    createSalary: jest.fn(),
    updateSalary: jest.fn(),
    deleteSalary: jest.fn(),
    findSalaryById: jest.fn(),
    findSalaryByEmployeeAndEffectiveDate: jest.fn(),
    findLatestSalaryByEmployee: jest.fn(),
    listSalaryHistoryByEmployee: jest.fn(),
    listSalaryRecords: jest.fn(),
    insertSalaryAudit: jest.fn(),
    createSalaryBase: jest.fn(),
    updateSalaryBase: jest.fn(),
    findSalaryBaseById: jest.fn(),
    listSalaryBase: jest.fn(),
    listEmployeeAssurance: jest.fn(),
    createEmployeeAssurance: jest.fn(),
    updateEmployeeAssurance: jest.fn(),
    findEmployeeAssuranceById: jest.fn(),
    createKpiTemplate: jest.fn(),
    listKpiTemplates: jest.fn(),
    createKpiCycle: jest.fn(),
    createKpiAssignment: jest.fn(),
    updateKpiAssignmentSelf: jest.fn(),
    updateKpiAssignmentManagerScore: jest.fn(),
    findKpiAssignmentById: jest.fn(),
    listKpiAssignments: jest.fn(),
    createOkrObjective: jest.fn(),
    updateOkrObjective: jest.fn(),
    archiveOkrObjective: jest.fn(),
    deleteOkrObjective: jest.fn(),
    updateOkrObjectiveProgress: jest.fn(),
    findOkrObjectiveById: jest.fn(),
    listOkrObjectives: jest.fn(),
    createOkrKeyResult: jest.fn(),
    updateOkrKeyResult: jest.fn(),
    deleteOkrKeyResult: jest.fn(),
    findOkrKeyResultById: jest.fn(),
    listOkrKeyResultsByObjective: jest.fn(),
    createOkrKrProgressFollowUp: jest.fn(),
    listOkrKrProgressFollowUpsByKr: jest.fn(),
    findOkrKrProgressFollowUpById: jest.fn(),
    deleteOkrKrProgressFollowUp: jest.fn(),
    findTeamManagerId: jest.fn(),
    findUserManagerId: jest.fn(),
    isUserManagingTeam: jest.fn(),
    isUserInTeam: jest.fn(),
    listUserTeamIds: jest.fn()
};

const acl = {
    canViewAllLeave: jest.fn(() => false),
    ensureLeaveOwnerOrAdmin: jest.fn(),
    ensureAuthenticated: jest.fn(),
    ensureLeaveViewAccess: jest.fn(),
    ensureSalaryReadAccess: jest.fn(),
    ensureSalaryWriteAccess: jest.fn(),
    ensureKpiManageAccess: jest.fn(),
    ensureKpiReadAccess: jest.fn(),
    ensureOkrObjectiveCreateAccess: jest.fn(),
    ensureOkrObjectiveWriteAccess: jest.fn(),
    ensureOkrFeatureEnabled: jest.fn(),
    getOkrReadableLevels: jest.fn(() => ['COMPANY', 'TEAM', 'MEMBER']),
    ensureOkrLevelApiAccess: jest.fn(),
    canAccessOkrLevelApi: jest.fn(() => true),
    canManageOkrCompany: jest.fn(() => false)
};

const encryption = {
    encrypt: jest.fn((value) => `enc(${value})`),
    decrypt: jest.fn((value) => value),
    encryptSync: jest.fn((value) => `enc(${value})`),
    decryptSync: jest.fn((value) => value)
};

jest.unstable_mockModule('./hr.repository.js', () => repo);
jest.unstable_mockModule('./hr.acl.js', () => acl);
jest.unstable_mockModule('../../encryption.js', () => encryption);
jest.unstable_mockModule('../approval_center/kernel/approvalKernel.service.js', () => ({
    applyTaskAction,
    createApprovalInstance
}));
jest.unstable_mockModule('./hr.sickLeave.approval.js', () => ({
    findCurrentPendingTaskForSickLeave,
    enrichSickLeaveRowsWithApprovalPipeline: jest.fn(async (rows) =>
        rows.map((r) => ({
            ...r,
            _approvalPipelineReady: true,
            _approvalActionAllowed: true
        }))
    )
}));
jest.unstable_mockModule('../approval_center/approvalFlowDefinition.service.js', () => ({
    resolveApprovalStepsFromStore
}));

const service = await import('./hr.service.js');

describe('HR Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('approveSickLeaveRequest rejects when status is not Pending', async () => {
        repo.findSickLeaveById.mockResolvedValue({
            id: 'sl-1',
            employee_id: 5,
            status: 'Approved',
            leave_type: 'Sick',
            start_date: '2026-01-01',
            end_date: '2026-01-02',
            days: 2,
            reason: 'x'
        });
        await expect(
            service.approveSickLeaveRequest({ id: 99, role: 'HR' }, 'sl-1', 'ok')
        ).rejects.toThrow(/not pending approval/);
        expect(acl.ensureAuthenticated).toHaveBeenCalled();
        expect(repo.reviewSickLeave).not.toHaveBeenCalled();
    });

    test('rejectSickLeaveRequest rejects when status is not Pending', async () => {
        repo.findSickLeaveById.mockResolvedValue({
            id: 'sl-2',
            employee_id: 5,
            status: 'Rejected',
            leave_type: 'Sick',
            start_date: '2026-01-01',
            end_date: '2026-01-02',
            days: 2,
            reason: 'x'
        });
        await expect(
            service.rejectSickLeaveRequest({ id: 99, role: 'HR' }, 'sl-2', 'no')
        ).rejects.toThrow(/not pending approval/);
        expect(acl.ensureAuthenticated).toHaveBeenCalled();
        expect(repo.reviewSickLeave).not.toHaveBeenCalled();
    });

    test('approveSickLeaveRequest updates when Pending via approval kernel', async () => {
        findCurrentPendingTaskForSickLeave.mockResolvedValue({ id: 'task-s1' });
        applyTaskAction.mockResolvedValue({ ok: true });
        repo.findSickLeaveById
            .mockResolvedValueOnce({
                id: 'sl-3',
                employee_id: 5,
                status: 'Pending',
                leave_type: 'Sick',
                start_date: '2026-01-01',
                end_date: '2026-01-02',
                days: 2,
                reason: 'x',
                employee_name: 'E',
                reviewed_by_name: null,
                reviewed_at: null,
                review_comment: null,
                created_at: '2026-01-01',
                updated_at: '2026-01-01'
            })
            .mockResolvedValueOnce({
                id: 'sl-3',
                employee_id: 5,
                status: 'Approved',
                leave_type: 'Sick',
                start_date: '2026-01-01',
                end_date: '2026-01-02',
                days: 2,
                reason: 'x',
                employee_name: 'E',
                reviewed_by: 99,
                reviewed_by_name: 'HR',
                reviewed_at: '2026-01-02',
                review_comment: 'ok',
                created_at: '2026-01-01',
                updated_at: '2026-01-02'
            });
        const out = await service.approveSickLeaveRequest({ id: 99, role: 'HR' }, 'sl-3', 'ok');
        expect(acl.ensureAuthenticated).toHaveBeenCalled();
        expect(applyTaskAction).toHaveBeenCalledWith(
            expect.objectContaining({
                taskId: 'task-s1',
                actionKey: 'APPROVE',
                actorUserId: 99,
                comment: 'ok',
                clientEntry: 'hr_module'
            })
        );
        expect(repo.reviewSickLeave).not.toHaveBeenCalled();
        expect(out.status).toBe('Approved');
    });

    test('approveSickLeaveRequest fails when no pending approval task', async () => {
        findCurrentPendingTaskForSickLeave.mockResolvedValue(null);
        repo.findSickLeaveById.mockResolvedValue({
            id: 'sl-none',
            employee_id: 5,
            status: 'Pending',
            leave_type: 'Sick',
            start_date: '2026-01-01',
            end_date: '2026-01-02',
            days: 2,
            reason: 'x',
            employee_name: 'E',
            reviewed_by_name: null,
            reviewed_at: null,
            review_comment: null,
            created_at: '2026-01-01',
            updated_at: '2026-01-01'
        });
        await expect(
            service.approveSickLeaveRequest({ id: 99, role: 'HR' }, 'sl-none', 'ok')
        ).rejects.toThrow(/No pending approval task/);
        expect(applyTaskAction).not.toHaveBeenCalled();
        expect(repo.reviewSickLeave).not.toHaveBeenCalled();
    });

    test('createSalaryRecord encrypts sensitive numbers and persists total compensation', async () => {
        repo.findSalaryByEmployeeAndEffectiveDate.mockResolvedValue(null);
        repo.findSalaryById.mockResolvedValue({
            id: 'salary-1',
            employee_id: 10,
            employee_name: 'Employee A',
            effective_date: '2026-02-19',
            currency: 'CNY',
            base_salary_enc: '10000',
            bonus_enc: '1000',
            allowance_enc: '500',
            deduction_enc: '200',
            total_comp_enc: '11300',
            created_by: 1,
            created_at: '2026-02-19 00:00:00',
            updated_at: '2026-02-19 00:00:00'
        });

        const result = await service.createSalaryRecord(
            { id: 1, role: 'HR_ADMIN' },
            {
                employeeId: 10,
                effectiveDate: '2026-02-19',
                currency: 'CNY',
                baseSalary: 10000,
                bonus: 1000,
                allowance: 500,
                otherDeduction: 200
            }
        );

        expect(acl.ensureSalaryWriteAccess).toHaveBeenCalled();
        expect(repo.createSalary).toHaveBeenCalledWith(
            expect.objectContaining({
                employeeId: 10,
                baseSalaryEnc: 'enc(10000)',
                bonusEnc: 'enc(1000)',
                allowanceEnc: 'enc(500)',
                deductionEnc: 'enc(200)',
                totalCompEnc: 'enc(11300)'
            })
        );
        expect(encryption.encryptSync).toHaveBeenCalled();
        expect(result.employeeId).toBe(10);
    });

    test('createSalaryRecord rejects duplicate employee/effectiveDate pair', async () => {
        repo.findSalaryByEmployeeAndEffectiveDate.mockResolvedValue({
            id: 'salary-existing',
            employee_id: 10,
            effective_date: '2026-02-19'
        });

        await expect(
            service.createSalaryRecord(
                { id: 1, role: 'HR_ADMIN' },
                {
                    employeeId: 10,
                    effectiveDate: '2026-02-19',
                    currency: 'CNY'
                }
            )
        ).rejects.toThrow('Salary record already exists for this employee and effective date');
        expect(repo.createSalary).not.toHaveBeenCalled();
    });

    test('getEmployeeSalary checks ACL before repository read', async () => {
        repo.findLatestSalaryByEmployee.mockResolvedValue(null);
        await service.getEmployeeSalary({ id: 1, role: 'HR_ADMIN' }, 9);
        expect(acl.ensureSalaryReadAccess).toHaveBeenCalledWith({ id: 1, role: 'HR_ADMIN' }, 9);
        expect(repo.findLatestSalaryByEmployee).toHaveBeenCalledWith(9);
    });

    test('editSalaryRecord normalizes ISO effectiveDate to date-only', async () => {
        repo.findSalaryByEmployeeAndEffectiveDate.mockResolvedValue(null);
        repo.findSalaryById
            .mockResolvedValueOnce({
                id: 'salary-2',
                employee_id: 10,
                employee_name: 'Employee B',
                effective_date: '2026-02-01',
                currency: 'CNY',
                base_salary_enc: '10000',
                bonus_enc: '1000',
                allowance_enc: '500',
                deduction_enc: '200',
                total_comp_enc: '11300',
                created_by: 1,
                created_at: '2026-02-19 00:00:00',
                updated_at: '2026-02-19 00:00:00'
            })
            .mockResolvedValueOnce({
                id: 'salary-2',
                employee_id: 10,
                employee_name: 'Employee B',
                effective_date: '2026-02-25',
                currency: 'CNY',
                base_salary_enc: '10000',
                bonus_enc: '1000',
                allowance_enc: '500',
                deduction_enc: '200',
                total_comp_enc: '11300',
                created_by: 1,
                created_at: '2026-02-19 00:00:00',
                updated_at: '2026-02-19 00:00:00'
            });

        await service.editSalaryRecord(
            { id: 1, role: 'HR_ADMIN' },
            'salary-2',
            {
                effectiveDate: '2026-02-25T16:00:00.000Z',
                currency: 'CNY'
            }
        );

        expect(repo.updateSalary).toHaveBeenCalledWith(
            'salary-2',
            expect.objectContaining({
                effectiveDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)
            })
        );
        const [, payload] = repo.updateSalary.mock.calls[0];
        expect(payload.effectiveDate).not.toContain('T');
    });

    test('editSalaryRecord rejects duplicate employee/effectiveDate pair', async () => {
        repo.findSalaryById.mockResolvedValue({
            id: 'salary-3',
            employee_id: 10,
            employee_name: 'Employee C',
            effective_date: '2026-02-01',
            currency: 'CNY',
            base_salary_enc: '10000',
            bonus_enc: '1000',
            allowance_enc: '500',
            deduction_enc: '200',
            total_comp_enc: '11300',
            created_by: 1,
            created_at: '2026-02-19 00:00:00',
            updated_at: '2026-02-19 00:00:00'
        });
        repo.findSalaryByEmployeeAndEffectiveDate.mockResolvedValue({
            id: 'salary-existing',
            employee_id: 10,
            effective_date: '2026-02-25'
        });

        await expect(
            service.editSalaryRecord(
                { id: 1, role: 'HR_ADMIN' },
                'salary-3',
                { effectiveDate: '2026-02-25' }
            )
        ).rejects.toThrow('Salary record already exists for this employee and effective date');
        expect(repo.updateSalary).not.toHaveBeenCalled();
    });

    test('createOkrObjectiveRecord validates and creates objective', async () => {
        repo.isUserManagingTeam.mockResolvedValue(true);
        repo.isUserInTeam.mockResolvedValue(true);
        repo.findOkrObjectiveById.mockResolvedValueOnce({
            id: 'obj-1',
            title: 'Grow ARR',
            level: 'COMPANY',
            parent_objective_id: null,
            owner_user_id: 1,
            owner_name: 'HR',
            team_id: null,
            period_start: '2026-01-01',
            period_end: '2026-03-31',
            status: 'Draft',
            progress: 0
        });

        const result = await service.createOkrObjectiveRecord(
            { id: 1, role: 'HR_ADMIN' },
            {
                title: 'Grow ARR',
                level: 'COMPANY',
                ownerUserId: 1,
                periodStart: '2026-01-01',
                periodEnd: '2026-03-31'
            }
        );

        expect(acl.ensureOkrFeatureEnabled).toHaveBeenCalled();
        expect(acl.ensureOkrObjectiveCreateAccess).toHaveBeenCalled();
        expect(repo.createOkrObjective).toHaveBeenCalled();
        expect(result.title).toBe('Grow ARR');
    });

    test('createOkrObjectiveRecord rejects team objective creation by non-team leader', async () => {
        repo.findTeamManagerId.mockResolvedValue(99);

        await expect(
            service.createOkrObjectiveRecord(
                { id: 2, role: 'Manager' },
                {
                    title: 'Team Objective',
                    level: 'TEAM',
                    linkedKeyResultId: 'kr-company-1',
                    ownerUserId: 2,
                    teamId: '10',
                    periodStart: '2026-01-01',
                    periodEnd: '2026-03-31'
                }
            )
        ).rejects.toThrow('Forbidden');
    });

    test('createOkrObjectiveRecord allows team objective linked to company key result', async () => {
        repo.findTeamManagerId.mockResolvedValue(2);
        repo.findOkrKeyResultById.mockResolvedValue({
            id: 'kr-company-1',
            objective_id: 'obj-company-1'
        });
        repo.findOkrObjectiveById
            .mockResolvedValueOnce({
                id: 'obj-company-1',
                level: 'COMPANY',
                owner_user_id: 1
            })
            .mockResolvedValueOnce({
                id: 'obj-team-1',
                title: 'Team Objective',
                level: 'TEAM',
                linked_key_result_id: 'kr-company-1',
                owner_user_id: 2,
                owner_name: 'Manager A',
                team_id: '10',
                period_start: '2026-01-01',
                period_end: '2026-03-31',
                status: 'Draft',
                progress: 0
            });

        await service.createOkrObjectiveRecord(
            { id: 2, role: 'Manager' },
            {
                title: 'Team Objective',
                level: 'TEAM',
                linkedKeyResultId: 'kr-company-1',
                ownerUserId: 2,
                teamId: '10',
                periodStart: '2026-01-01',
                periodEnd: '2026-03-31'
            }
        );

        expect(repo.createOkrObjective).toHaveBeenCalledWith(
            expect.objectContaining({ linkedKeyResultId: 'kr-company-1' })
        );
    });

    test('createOkrObjectiveRecord rejects team objective linked to non-company key result', async () => {
        repo.findTeamManagerId.mockResolvedValue(2);
        repo.findOkrKeyResultById.mockResolvedValue({
            id: 'kr-team-1',
            objective_id: 'obj-team-parent-1'
        });
        repo.findOkrObjectiveById.mockResolvedValue({
            id: 'obj-team-parent-1',
            level: 'TEAM',
            owner_user_id: 2
        });

        await expect(
            service.createOkrObjectiveRecord(
                { id: 2, role: 'Manager' },
                {
                    title: 'Team Objective',
                    level: 'TEAM',
                    linkedKeyResultId: 'kr-team-1',
                    ownerUserId: 2,
                    teamId: '10',
                    periodStart: '2026-01-01',
                    periodEnd: '2026-03-31'
                }
            )
        ).rejects.toThrow('Team objective can only link to company key results');
    });

    test('createOkrObjectiveRecord allows member objective linked to multiple supervisor key results', async () => {
        repo.findTeamManagerId.mockResolvedValue(8);
        repo.findUserManagerId.mockResolvedValue(11);
        repo.findOkrKeyResultById
            .mockResolvedValueOnce({ id: 'kr-supervisor-1', objective_id: 'obj-supervisor-1' })
            .mockResolvedValueOnce({ id: 'kr-supervisor-2', objective_id: 'obj-supervisor-2' });
        repo.findOkrObjectiveById
            .mockResolvedValueOnce({ id: 'obj-supervisor-1', level: 'TEAM', owner_user_id: 11 })
            .mockResolvedValueOnce({ id: 'obj-supervisor-2', level: 'COMPANY', owner_user_id: 11 })
            .mockResolvedValueOnce({
                id: 'obj-member-9',
                title: 'Member Objective',
                level: 'MEMBER',
                linked_key_result_id: 'kr-supervisor-1',
                owner_user_id: 9,
                owner_name: 'Member A',
                team_id: '10',
                period_start: '2026-01-01',
                period_end: '2026-03-31',
                status: 'Draft',
                progress: 0
            });

        await service.createOkrObjectiveRecord(
            { id: 9, role: 'LoggedInUser' },
            {
                title: 'Member Objective',
                level: 'MEMBER',
                linkedKeyResultIds: ['kr-supervisor-1', 'kr-supervisor-2'],
                ownerUserId: 9,
                teamId: '10',
                periodStart: '2026-01-01',
                periodEnd: '2026-03-31'
            }
        );

        expect(repo.createOkrObjective).toHaveBeenCalledWith(
            expect.objectContaining({
                linkedKeyResultId: 'kr-supervisor-1',
                linkedKeyResultIds: ['kr-supervisor-1', 'kr-supervisor-2']
            })
        );
    });

    test('createOkrObjectiveRecord rejects non-company objective without linked key result', async () => {
        repo.findTeamManagerId.mockResolvedValue(2);
        await expect(
            service.createOkrObjectiveRecord(
                { id: 2, role: 'Manager' },
                {
                    title: 'Team Objective',
                    level: 'TEAM',
                    ownerUserId: 2,
                    teamId: '10',
                    periodStart: '2026-01-01',
                    periodEnd: '2026-03-31'
                }
            )
        ).rejects.toThrow('Linked key result is required');
    });

    test('createOkrObjectiveRecord allows member objective linked to corresponding team leader key result', async () => {
        repo.findOkrKeyResultById.mockResolvedValue({
            id: 'kr-team-lead-1',
            objective_id: 'obj-team-lead-1'
        });
        repo.findTeamManagerId.mockResolvedValue(8);
        repo.findUserManagerId.mockResolvedValue(null);
        repo.findOkrObjectiveById
            .mockResolvedValueOnce({
                id: 'obj-team-lead-1',
                level: 'TEAM',
                owner_user_id: 8
            })
            .mockResolvedValueOnce({
                id: 'obj-member-1',
                title: 'Member Objective',
                level: 'MEMBER',
                linked_key_result_id: 'kr-team-lead-1',
                owner_user_id: 9,
                owner_name: 'Member A',
                team_id: '10',
                period_start: '2026-01-01',
                period_end: '2026-03-31',
                status: 'Draft',
                progress: 0
            });

        await service.createOkrObjectiveRecord(
            { id: 9, role: 'LoggedInUser' },
            {
                title: 'Member Objective',
                level: 'MEMBER',
                linkedKeyResultId: 'kr-team-lead-1',
                ownerUserId: 9,
                teamId: '10',
                periodStart: '2026-01-01',
                periodEnd: '2026-03-31'
            }
        );

        expect(repo.findTeamManagerId).toHaveBeenCalledWith('10');
        expect(repo.createOkrObjective).toHaveBeenCalledWith(
            expect.objectContaining({ linkedKeyResultId: 'kr-team-lead-1' })
        );
    });

    test('createOkrObjectiveRecord allows member objective linked to supervisor key result', async () => {
        repo.findOkrKeyResultById.mockResolvedValue({
            id: 'kr-supervisor-1',
            objective_id: 'obj-supervisor-1'
        });
        repo.findTeamManagerId.mockResolvedValue(8);
        repo.findUserManagerId.mockResolvedValue(11);
        repo.findOkrObjectiveById
            .mockResolvedValueOnce({
                id: 'obj-supervisor-1',
                level: 'TEAM',
                owner_user_id: 11
            })
            .mockResolvedValueOnce({
                id: 'obj-member-2',
                title: 'Member Objective',
                level: 'MEMBER',
                linked_key_result_id: 'kr-supervisor-1',
                owner_user_id: 9,
                owner_name: 'Member A',
                team_id: '10',
                period_start: '2026-01-01',
                period_end: '2026-03-31',
                status: 'Draft',
                progress: 0
            });

        await service.createOkrObjectiveRecord(
            { id: 9, role: 'LoggedInUser' },
            {
                title: 'Member Objective',
                level: 'MEMBER',
                linkedKeyResultId: 'kr-supervisor-1',
                ownerUserId: 9,
                teamId: '10',
                periodStart: '2026-01-01',
                periodEnd: '2026-03-31'
            }
        );

        expect(repo.findUserManagerId).toHaveBeenCalledWith(9);
        expect(repo.createOkrObjective).toHaveBeenCalledWith(
            expect.objectContaining({ linkedKeyResultId: 'kr-supervisor-1' })
        );
    });

    test('createOkrObjectiveRecord allows member objective linking to supervisor-owned company key result', async () => {
        repo.findOkrKeyResultById.mockResolvedValue({
            id: 'kr-company-1',
            objective_id: 'obj-company-1'
        });
        repo.findOkrObjectiveById
            .mockResolvedValueOnce({
                id: 'obj-company-1',
                level: 'COMPANY',
                owner_user_id: 11
            })
            .mockResolvedValueOnce({
                id: 'obj-member-3',
                title: 'Member Objective',
                level: 'MEMBER',
                linked_key_result_id: 'kr-company-1',
                owner_user_id: 9,
                owner_name: 'Member A',
                team_id: '10',
                period_start: '2026-01-01',
                period_end: '2026-03-31',
                status: 'Draft',
                progress: 0
            });
        repo.findTeamManagerId.mockResolvedValue(8);
        repo.findUserManagerId.mockResolvedValue(11);

        await service.createOkrObjectiveRecord(
            { id: 9, role: 'LoggedInUser' },
            {
                title: 'Member Objective',
                level: 'MEMBER',
                linkedKeyResultId: 'kr-company-1',
                ownerUserId: 9,
                teamId: '10',
                periodStart: '2026-01-01',
                periodEnd: '2026-03-31'
            }
        );
        expect(repo.createOkrObjective).toHaveBeenCalledWith(
            expect.objectContaining({ linkedKeyResultId: 'kr-company-1' })
        );
    });

    test('archive objective requires objective creator and no linked key results', async () => {
        repo.findOkrObjectiveById
            .mockResolvedValueOnce({
                id: 'obj-9',
                level: 'TEAM',
                owner_user_id: 8,
                created_by: 2,
                team_id: null,
                status: 'Active'
            })
            .mockResolvedValueOnce({
                id: 'obj-9',
                title: 'OBJ - Team Objective',
                level: 'TEAM',
                owner_user_id: 8,
                created_by: 2,
                owner_name: 'Owner A',
                team_id: null,
                period_start: '2026-01-01',
                period_end: '2026-03-31',
                status: 'Archived',
                progress: 0
            });
        repo.listOkrKeyResultsByObjective.mockResolvedValue([]);

        const result = await service.archiveOkrObjectiveRecord(
            { id: 2, role: 'Manager' },
            'obj-9'
        );

        expect(repo.listOkrKeyResultsByObjective).toHaveBeenCalledWith('obj-9');
        expect(repo.archiveOkrObjective).toHaveBeenCalledWith('obj-9');
        expect(result.status).toBe('Archived');
    });

    test('archiveOkrObjectiveRecord rejects objective deletion when linked key results exist', async () => {
        repo.findOkrObjectiveById.mockResolvedValue({
            id: 'obj-10',
            level: 'TEAM',
            owner_user_id: 8,
            created_by: 2,
            status: 'Active'
        });
        repo.listOkrKeyResultsByObjective.mockResolvedValue([{ id: 'kr-10' }]);

        await expect(
            service.archiveOkrObjectiveRecord({ id: 2, role: 'Manager' }, 'obj-10')
        ).rejects.toThrow('Objective cannot be deleted because it still has linked key results');
        expect(repo.archiveOkrObjective).not.toHaveBeenCalled();
    });

    test('deleteOkrObjectiveRecord hard deletes objective when no linked key results', async () => {
        repo.findOkrObjectiveById.mockResolvedValue({
            id: 'obj-del-1',
            level: 'TEAM',
            owner_user_id: 8,
            created_by: 2,
            status: 'Active'
        });
        repo.listOkrKeyResultsByObjective.mockResolvedValue([]);

        const result = await service.deleteOkrObjectiveRecord(
            { id: 2, role: 'Manager' },
            'obj-del-1'
        );

        expect(repo.deleteOkrObjective).toHaveBeenCalledWith('obj-del-1');
        expect(result).toEqual({ id: 'obj-del-1' });
    });

    test('editOkrKeyResultRecord allows key result creator even if not objective owner', async () => {
        repo.findOkrKeyResultById
            .mockResolvedValueOnce({
                id: 'kr-1',
                objective_id: 'obj-1',
                created_by: 7,
                title: 'KR',
                category: 'Team',
                unit: '%',
                start_value: 0,
                current_value: 10,
                target_value: 100,
                weight: 1,
                status: 'On Track'
            })
            .mockResolvedValueOnce({
                id: 'kr-1',
                objective_id: 'obj-1',
                created_by: 7,
                title: 'KR updated',
                category: 'Team',
                unit: '%',
                start_value: 0,
                current_value: 20,
                target_value: 100,
                weight: 1,
                status: 'On Track'
            });
        repo.findOkrObjectiveById.mockResolvedValue({
            id: 'obj-1',
            owner_user_id: 9,
            created_by: 11
        });
        repo.listOkrKeyResultsByObjective.mockResolvedValue([]);

        await service.editOkrKeyResultRecord(
            { id: 7, role: 'LoggedInUser' },
            'kr-1',
            {
                title: 'KR updated',
                category: 'Team',
                unit: '%',
                startValue: 0,
                currentValue: 20,
                targetValue: 100,
                weight: 1
            }
        );

        expect(repo.updateOkrKeyResult).toHaveBeenCalledWith('kr-1', expect.objectContaining({ title: 'KR updated' }));
    });

    test('editOkrKeyResultRecord supports relinking key result to another objective', async () => {
        repo.findOkrKeyResultById
            .mockResolvedValueOnce({
                id: 'kr-9',
                objective_id: 'obj-1',
                created_by: 7,
                title: 'KR',
                category: 'Team',
                unit: '%',
                start_value: 0,
                current_value: 10,
                target_value: 100,
                weight: 1,
                status: 'On Track'
            })
            .mockResolvedValueOnce({
                id: 'kr-9',
                objective_id: 'obj-2',
                created_by: 7,
                title: 'KR moved',
                category: 'Team',
                unit: '%',
                start_value: 0,
                current_value: 20,
                target_value: 100,
                weight: 1,
                status: 'On Track'
            });
        repo.findOkrObjectiveById
            .mockResolvedValueOnce({
                id: 'obj-1',
                owner_user_id: 9,
                created_by: 11
            })
            .mockResolvedValueOnce({
                id: 'obj-2',
                owner_user_id: 8,
                created_by: 12
            });
        repo.listOkrKeyResultsByObjective.mockResolvedValue([]);

        await service.editOkrKeyResultRecord(
            { id: 7, role: 'LoggedInUser' },
            'kr-9',
            {
                objectiveId: 'obj-2',
                title: 'KR moved',
                category: 'Team',
                unit: '%',
                startValue: 0,
                currentValue: 20,
                targetValue: 100,
                weight: 1
            }
        );

        expect(repo.updateOkrKeyResult).toHaveBeenCalledWith(
            'kr-9',
            expect.objectContaining({ objectiveId: 'obj-2' })
        );
        expect(repo.updateOkrObjectiveProgress).toHaveBeenCalledWith('obj-1', 0);
        expect(repo.updateOkrObjectiveProgress).toHaveBeenCalledWith('obj-2', 0);
    });

    test('editOkrKeyResultRecord rejects non-creator', async () => {
        repo.findOkrKeyResultById.mockResolvedValue({
            id: 'kr-2',
            objective_id: 'obj-2',
            created_by: 7,
            title: 'KR',
            category: 'Team',
            unit: '%',
            start_value: 0,
            current_value: 10,
            target_value: 100,
            weight: 1,
            status: 'On Track'
        });
        repo.findOkrObjectiveById.mockResolvedValue({
            id: 'obj-2',
            owner_user_id: 9,
            created_by: 11
        });

        await expect(
            service.editOkrKeyResultRecord(
                { id: 3, role: 'LoggedInUser' },
                'kr-2',
                {
                    title: 'KR updated',
                    category: 'Team',
                    unit: '%',
                    startValue: 0,
                    currentValue: 20,
                    targetValue: 100,
                    weight: 1
                }
            )
        ).rejects.toThrow('Forbidden');
    });

    test('createOkrKeyResultRecord rejects team objective KR creation by non-team leader', async () => {
        repo.findOkrObjectiveById.mockReset();
        repo.findTeamManagerId.mockReset();
        repo.findOkrObjectiveById.mockResolvedValueOnce({
            id: 'obj-1',
            level: 'TEAM',
            team_id: 10,
            owner_user_id: 1
        });
        repo.findTeamManagerId.mockResolvedValueOnce(9);

        await expect(
            service.createOkrKeyResultRecord(
                { id: 1, role: 'Manager' },
                'obj-1',
                {
                    title: 'KR not allowed',
                    category: 'Team',
                    unit: '%',
                    startValue: 0,
                    currentValue: 10,
                    targetValue: 100,
                    weight: 1
                }
            )
        ).rejects.toThrow('Forbidden');
    });

    test('editOkrObjectiveRecord normalizes ISO datetime period fields to date-only', async () => {
        repo.findOkrObjectiveById.mockReset();
        repo.findOkrObjectiveById
            .mockResolvedValueOnce({
                id: 'obj-1',
                title: 'OBJ - Objective',
                level: 'COMPANY',
                parent_objective_id: null,
                owner_user_id: 1,
                created_by: 1,
                owner_name: 'Admin',
                team_id: null,
                period_start: '2026-01-01',
                period_end: '2026-03-31',
                status: 'Draft',
                progress: 0
            })
            .mockResolvedValueOnce({
                id: 'obj-1',
                title: 'OBJ - Objective Updated',
                level: 'COMPANY',
                parent_objective_id: null,
                owner_user_id: 1,
                created_by: 1,
                owner_name: 'Admin',
                team_id: null,
                period_start: '2026-02-01',
                period_end: '2026-03-31',
                status: 'Active',
                progress: 0
            });

        await service.editOkrObjectiveRecord(
            { id: 1, role: 'HR_ADMIN' },
            'obj-1',
            {
                title: 'OBJ - Objective Updated',
                level: 'COMPANY',
                ownerUserId: 1,
                periodStart: '2026-01-31T16:00:00.000Z',
                periodEnd: '2026-03-31T00:00:00.000Z',
                status: 'Active'
            }
        );

        expect(repo.updateOkrObjective).toHaveBeenCalledWith(
            'obj-1',
            expect.objectContaining({
                periodStart: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
                periodEnd: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)
            })
        );
        const [, payload] = repo.updateOkrObjective.mock.calls[0];
        expect(payload.periodStart).not.toContain('T');
        expect(payload.periodEnd).not.toContain('T');
    });

    test('editOkrObjectiveRecord rejects non-creator even if objective owner', async () => {
        repo.findOkrObjectiveById.mockResolvedValue({
            id: 'obj-11',
            title: 'OBJ - Objective',
            level: 'TEAM',
            owner_user_id: 5,
            created_by: 6,
            period_start: '2026-01-01',
            period_end: '2026-03-31',
            status: 'Active'
        });

        await expect(
            service.editOkrObjectiveRecord(
                { id: 5, role: 'Manager' },
                'obj-11',
                { title: 'OBJ - Updated' }
            )
        ).rejects.toThrow('Forbidden');
        expect(repo.updateOkrObjective).not.toHaveBeenCalled();
    });
});
