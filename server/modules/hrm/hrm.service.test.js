import { jest } from '@jest/globals';

const repo = {
    createOrganization: jest.fn(),
    updateOrganization: jest.fn(),
    findOrganizationById: jest.fn(),
    listOrganizations: jest.fn(),
    createEmployeeProfile: jest.fn(),
    updateEmployeeProfile: jest.fn(),
    findEmployeeProfileById: jest.fn(),
    findEmployeeProfileByUserId: jest.fn(),
    listEmployeeProfiles: jest.fn(),
    listEmployeeLaborContractsByUserIds: jest.fn(),
    replaceEmployeeLaborContracts: jest.fn(),
    createLifecycleHistory: jest.fn(),
    listLifecycleHistoryByTeamMember: jest.fn(),
    upsertAttendanceRecord: jest.fn(),
    listAttendanceRecords: jest.fn(),
    createChecklistTemplate: jest.fn(),
    findChecklistTemplateById: jest.fn(),
    listChecklistTemplates: jest.fn(),
    createChecklistInstance: jest.fn(),
    findChecklistInstanceById: jest.fn(),
    listChecklistInstances: jest.fn(),
    createChecklistTask: jest.fn(),
    listChecklistTasksByInstanceId: jest.fn(),
    findChecklistTaskById: jest.fn(),
    updateChecklistTask: jest.fn(),
    updateChecklistInstanceStatus: jest.fn(),
    createPerformanceCycle: jest.fn(),
    listPerformanceCycles: jest.fn(),
    findPerformanceCycleById: jest.fn(),
    createPerformanceReview: jest.fn(),
    createCompensationChange: jest.fn(),
    listCompensationChanges: jest.fn(),
    findCompensationChangeById: jest.fn(),
    updateCompensationChangeReview: jest.fn(),
    createPayrollInputBatch: jest.fn(),
    findLatestPayrollBatchByPeriodMonth: jest.fn(),
    createPayrollInputItem: jest.fn(),
    listPayrollInputBatches: jest.fn()
};

const acl = {
    ensureAuthenticated: jest.fn(),
    ensureHrmFeatureEnabled: jest.fn(),
    ensureHrmMasterReadAccess: jest.fn(),
    ensureHrmMasterWriteAccess: jest.fn(),
    canManageHrmMaster: jest.fn(() => true)
};
const notifications = {
    notifyOnEmployeeOnboardingCreated: jest.fn()
};

jest.unstable_mockModule('./hrm.repository.js', () => repo);
jest.unstable_mockModule('./hrm.acl.js', () => acl);
jest.unstable_mockModule('./hrm.notifications.js', () => notifications);

const service = await import('./hrm.service.js');

describe('HRM Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        acl.canManageHrmMaster.mockReturnValue(true);
    });

    test('listHrmAttendance scopes to self for non-admin roles', async () => {
        acl.canManageHrmMaster.mockReturnValue(false);
        repo.findEmployeeProfileByUserId.mockResolvedValue({ id: 'profile-self', user_id: 21 });
        repo.listAttendanceRecords.mockResolvedValue({
            rows: [{ id: 'att-1', user_id: 'profile-self', status: 'PRESENT' }],
            total: 1,
            page: 1,
            limit: 20
        });

        await service.listHrmAttendance({ id: 21, role: 'LoggedInUser' }, {});
        expect(repo.listAttendanceRecords).toHaveBeenCalledWith(expect.objectContaining({
            teamMemberId: 'profile-self'
        }));
    });

    test('createHrmChecklistInstance creates tasks from template json', async () => {
        repo.findChecklistTemplateById.mockResolvedValue({
            id: 'tpl-1',
            category: 'ONBOARDING',
            template_json: [{ title: 'Collect laptop' }, { title: 'Grant account' }]
        });
        repo.findEmployeeProfileById.mockResolvedValue({ id: 'profile-1', line_manager_user_id: 99 });
        repo.findChecklistInstanceById.mockResolvedValue({ id: 'ins-1', user_id: 'profile-1' });
        repo.listChecklistTasksByInstanceId.mockResolvedValue([]);
        const uuidSpy = jest.spyOn(global.Math, 'random').mockReturnValue(0.123456);

        await service.createHrmChecklistInstance(
            { id: 1, role: 'HR' },
            { templateId: 'tpl-1', teamMemberId: 'profile-1' }
        );
        expect(repo.createChecklistInstance).toHaveBeenCalled();
        expect(repo.createChecklistTask).toHaveBeenCalledTimes(2);
        uuidSpy.mockRestore();
    });

    test('createHrmChecklistTemplate stringifies object templateJson payload', async () => {
        repo.findChecklistTemplateById.mockResolvedValue({
            id: 'tpl-1',
            name: 'Onboarding',
            category: 'ONBOARDING',
            trigger_event: 'NEW_HIRE',
            status: 'ACTIVE',
            template_json: '[{"title":"Provision account"}]'
        });

        await service.createHrmChecklistTemplate(
            { id: 1, role: 'HR' },
            {
                name: 'Onboarding',
                category: 'ONBOARDING',
                triggerEvent: 'NEW_HIRE',
                templateJson: [{ title: 'Provision account' }]
            }
        );

        expect(repo.createChecklistTemplate).toHaveBeenCalledWith(expect.objectContaining({
            templateJson: '[{"title":"Provision account"}]'
        }));
    });

    test('createHrmEmployeeProfile triggers onboarding email notifications', async () => {
        repo.findEmployeeProfileByUserId.mockResolvedValue(null);
        repo.createEmployeeProfile.mockResolvedValue(11);
        repo.createLifecycleHistory.mockResolvedValue(undefined);
        repo.findEmployeeProfileById.mockResolvedValue({
            id: 11,
            team_id: 3,
            user_id: 11,
            user_name: 'New Employee',
            user_email: 'new.employee@example.com',
            employee_no: 'EMP-11',
            org_id: null,
            org_name: null,
            position_id: null,
            line_manager_user_id: 22,
            line_manager_name: 'Manager A',
            join_date: '2026-02-26',
            probation_end_date: null,
            first_working_date: null,
            last_working_day: null,
            employment_status: 'ACTIVE',
            work_location: 'Shenzhen',
            phone: '123',
            created_by: 1,
            created_at: null,
            updated_at: null
        });

        const result = await service.createHrmEmployeeProfile(
            { id: 1, role: 'HR' },
            {
                userId: 11,
                employeeNo: 'EMP-11',
                lineManagerUserId: 22,
                joinDate: '2026-02-26',
                personalEmail: 'personal@example.com',
                employmentType: 'Full Time',
                registeredResidenceCity: 'Guangdong / Shenzhen',
                registeredResidenceFullAddress: 'Nanshan District',
                nation: 'China',
                chineseNationality: '汉族',
                politicsStatus: '中共党员',
                laborContracts: [{
                    endDate: '2026-03-31',
                    expirationReminderDays: '15'
                }]
            }
        );

        expect(repo.createEmployeeProfile).toHaveBeenCalledWith(expect.objectContaining({
            userId: 11,
            employeeNo: 'EMP-11',
            personalEmail: 'personal@example.com',
            employmentType: 'Full Time',
            registeredResidenceCity: 'Guangdong / Shenzhen',
            registeredResidenceFullAddress: 'Nanshan District',
            nation: 'China',
            chineseNationality: '汉族',
            politicsStatus: '中共党员'
        }));
        expect(repo.replaceEmployeeLaborContracts).toHaveBeenCalledWith(11, expect.arrayContaining([
            expect.objectContaining({
                endDate: '2026-03-31',
                expirationReminderDays: 15
            })
        ]));
        expect(notifications.notifyOnEmployeeOnboardingCreated).toHaveBeenCalledWith(expect.objectContaining({
            userId: 11,
            userEmail: 'new.employee@example.com',
            lineManagerUserId: 22
        }));
        expect(result.userId).toBe(11);
    });

    test('createHrmEmployeeProfile skips onboarding emails when skipOnboardingNotification is true', async () => {
        repo.findEmployeeProfileByUserId.mockResolvedValue(null);
        repo.createEmployeeProfile.mockResolvedValue(11);
        repo.createLifecycleHistory.mockResolvedValue(undefined);
        repo.findEmployeeProfileById.mockResolvedValue({
            id: 11,
            team_id: 3,
            user_id: 11,
            user_name: 'Imported',
            user_email: 'imported@example.com',
            employee_no: 'EMP-99',
            org_id: null,
            org_name: null,
            position_id: null,
            line_manager_user_id: null,
            line_manager_name: null,
            join_date: '2026-02-26',
            probation_end_date: null,
            first_working_date: null,
            last_working_day: null,
            employment_status: 'ACTIVE',
            work_location: null,
            phone: null,
            created_by: 1,
            created_at: null,
            updated_at: null
        });

        await service.createHrmEmployeeProfile(
            { id: 1, role: 'HR' },
            { userId: 11, employeeNo: 'EMP-99', joinDate: '2026-02-26' },
            { skipOnboardingNotification: true }
        );

        expect(notifications.notifyOnEmployeeOnboardingCreated).not.toHaveBeenCalled();
    });

    test('updateHrmEmployeeProfile sanitizes placeholder values before repository update', async () => {
        repo.findEmployeeProfileById
            .mockResolvedValueOnce({
                id: 6,
                employee_no: 'EMP-6',
                org_id: null,
                position_id: null,
                line_manager_user_id: null,
                birth_date: null,
                join_date: '2020-01-01',
                probation_end_date: null,
                first_working_date: '2011-01-01',
                last_working_day: null,
                employment_status: 'ACTIVE',
                work_location: 'HangZhou',
                phone: '18700001111'
            })
            .mockResolvedValueOnce({
                id: 6,
                user_id: 6,
                employee_no: 'EMP-6',
                employment_status: 'ACTIVE'
            });
        repo.updateEmployeeProfile.mockResolvedValue(undefined);

        await service.updateHrmEmployeeProfile(
            { id: 1, role: 'HR' },
            '6',
            {
                employeeNo: '-',
                lineManagerUserId: '-',
                birthDate: '-',
                probationEndDate: '-',
                lastWorkingDay: '-',
                workLocation: 'HangZhou'
            }
        );

        expect(repo.updateEmployeeProfile).toHaveBeenCalledWith('6', expect.objectContaining({
            employeeNo: 'EMP-6',
            lineManagerUserId: null,
            birthDate: null,
            probationEndDate: null,
            lastWorkingDay: null
        }));
    });

    test('updateHrmEmployeeProfile importOverwrite replaces import-managed fields without merging existing', async () => {
        repo.findEmployeeProfileById
            .mockResolvedValueOnce({
                id: 6,
                employee_no: 'OLD-1',
                org_id: null,
                position_id: null,
                line_manager_user_id: null,
                birth_date: null,
                join_date: '2020-01-01',
                probation_end_date: null,
                first_working_date: '2011-01-01',
                last_working_day: null,
                employment_status: 'ACTIVE',
                work_location: null,
                phone: '111',
                gender: null,
                chinese_id_number: null,
                id_expiry_date: null,
                nation: null,
                politics_status: null,
                marital_status: null,
                bank_card_number: '6222000000000000',
                bank_name: 'Old Bank',
                social_security_payment_location: null,
                social_security_contribution_base: null,
                university_name: 'Old Uni',
                major: null,
                degree: null,
                education_level: null,
                enrollment_date: null,
                graduation_date: null,
                is_full_time: null,
                campus_positions_honors: null,
                emergency_contact_name: 'Old Contact',
                emergency_contact_relationship: null,
                emergency_contact_phone: null,
                emergency_contact_address: null,
                labor_contract: null,
                personal_email: null,
                employment_type: null,
                home_address: null,
                registered_residence_city: null,
                registered_residence_full_address: null,
                chinese_nationality: null,
                one_child: 0
            })
            .mockResolvedValueOnce({
                id: 6,
                user_id: 6,
                employee_no: 'NEW-1',
                employment_status: 'PROBATION'
            });
        repo.updateEmployeeProfile.mockResolvedValue(undefined);

        await service.updateHrmEmployeeProfile(
            { id: 1, role: 'HR' },
            '6',
            {
                employeeNo: 'NEW-1',
                employmentStatus: 'PROBATION',
                joinDate: '2021-06-01',
                phone: null,
                bankName: null,
                universityName: null,
                emergencyContactName: null
            },
            { importOverwrite: true }
        );

        expect(repo.updateEmployeeProfile).toHaveBeenCalledWith(
            '6',
            expect.objectContaining({
                employeeNo: 'NEW-1',
                employmentStatus: 'PROBATION',
                joinDate: '2021-06-01',
                phone: null,
                bankName: null,
                universityName: null,
                emergencyContactName: null
            })
        );
    });

    test('createHrmPayrollInputBatch builds snapshot from approved compensation changes', async () => {
        repo.findLatestPayrollBatchByPeriodMonth.mockResolvedValue({ snapshot_version: 2 });
        repo.listCompensationChanges.mockResolvedValue({
            rows: [
                {
                    id: 'chg-1',
                    user_id: 'profile-1',
                    currency: 'CNY',
                    current_total: 10000,
                    proposed_total: 11000
                }
            ],
            total: 1,
            page: 1,
            limit: 500
        });

        const result = await service.createHrmPayrollInputBatch(
            { id: 1, role: 'HR' },
            { periodMonth: '2026-03' }
        );
        expect(repo.createPayrollInputBatch).toHaveBeenCalledWith(expect.objectContaining({ snapshotVersion: 3 }));
        expect(repo.createPayrollInputItem).toHaveBeenCalledWith(expect.objectContaining({
            userId: 'profile-1',
            basePay: 10000,
            adjustments: 1000,
            finalPay: 11000
        }));
        expect(result.snapshotVersion).toBe(3);
    });

    test('listHrmCompensationChanges masks sensitive totals for non-admin scope', async () => {
        acl.canManageHrmMaster.mockReturnValue(false);
        repo.findEmployeeProfileByUserId.mockResolvedValue({ id: 'profile-self', user_id: 22 });
        repo.listCompensationChanges.mockResolvedValue({
            rows: [{
                id: 'chg-1',
                user_id: 22,
                employee_name: 'Emp',
                effective_date: '2026-03-01',
                currency: 'CNY',
                current_total: 10000,
                proposed_total: 12000,
                change_type: 'ADJUSTMENT',
                status: 'SUBMITTED'
            }],
            total: 1,
            page: 1,
            limit: 20
        });

        const result = await service.listHrmCompensationChanges({ id: 22, role: 'LoggedInUser' }, {});
        expect(result.data[0].currentTotal).toBeNull();
        expect(result.data[0].proposedTotal).toBeNull();
    });

    test('updateHrmChecklistTask auto-completes instance when all tasks done', async () => {
        repo.findChecklistTaskById
            .mockResolvedValueOnce({
                id: 'task-1',
                instance_id: 'inst-1',
                owner_user_id: 1,
                status: 'TODO'
            })
            .mockResolvedValueOnce({
                id: 'task-1',
                instance_id: 'inst-1',
                owner_user_id: 1,
                status: 'DONE'
            });
        repo.findChecklistInstanceById.mockResolvedValue({
            id: 'inst-1',
            user_id: 99
        });
        repo.listChecklistTasksByInstanceId.mockResolvedValue([
            { id: 'task-1', status: 'DONE' },
            { id: 'task-2', status: 'DONE' }
        ]);

        await service.updateHrmChecklistTask({ id: 1, role: 'HR' }, 'task-1', { status: 'DONE' });
        expect(repo.updateChecklistTask).toHaveBeenCalled();
        expect(repo.updateChecklistInstanceStatus).toHaveBeenCalledWith('inst-1', expect.objectContaining({
            status: 'COMPLETED'
        }));
    });

    test('listHrmChecklistTasksByInstanceId rejects access for non-admin non-owner', async () => {
        acl.canManageHrmMaster.mockReturnValue(false);
        repo.findChecklistInstanceById.mockResolvedValue({
            id: 'inst-2',
            user_id: 88
        });

        await expect(
            service.listHrmChecklistTasksByInstanceId({ id: 22, role: 'LoggedInUser' }, 'inst-2')
        ).rejects.toThrow('Forbidden');
    });
});
