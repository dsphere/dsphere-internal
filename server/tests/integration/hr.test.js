import request from 'supertest';
import { app } from '../../index.js';
import db from '../../utils/db.js';

// jest.mock('../../modules/hr/hr.service.js') // Edge case: mock HR service

const describeIfDb = process.env.RUN_DB_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

describeIfDb('HR Module Integration Tests', () => {
    let adminUserId, managerUserId, employeeUserId;
    let adminUser, managerUser, employeeUser;

    beforeAll(async () => {
        // Cleanup existing data to ensure clean state
        await db('hr_sick_leave_requests').del();
        await db('hr_salary_records').del();
        await db('hr_salary_base').del();
        await db('hr_employee_assurance').del();
        if (await db.schema.hasTable('hr_asset_hardware')) {
            await db('hr_asset_hardware').del();
        }
        if (await db.schema.hasTable('hr_asset_software')) {
            await db('hr_asset_software').del();
        }
        if (await db.schema.hasTable('hr_asset_certificate')) {
            await db('hr_asset_certificate').del();
        }
        if (await db.schema.hasTable('hr_asset_purchase_contract')) {
            await db('hr_asset_purchase_contract').del();
        }
        if (await db.schema.hasTable('hr_asset_report')) {
            await db('hr_asset_report').del();
        }
        await db('hr_salary_access_audit').del();
        await db('hr_okr_kr_progress_followups').del();
        await db('hr_okr_key_results').del();
        await db('hr_okr_objectives').del();
        await db('users').del();

        // Run migrations to ensure schema is up to date
        await db.migrate.latest();

        // Get role IDs
        const roles = await db('roles').select('id', 'name');
        const getRoleId = (name) => {
            const role = roles.find(r => r.name === name);
            return role ? role.id : null;
        };

        let adminRoleId = getRoleId('Admin');
        let managerRoleId = getRoleId('Manager');
        // If roles don't exist, create them (handling Manager if missing)
        if (!adminRoleId) {
             [adminRoleId] = await db('roles').insert({ name: 'Admin', description: 'Admin Role', permissions: JSON.stringify(['ALL']) });
        }
        if (!managerRoleId) {
             [managerRoleId] = await db('roles').insert({ name: 'Manager', description: 'Manager Role', permissions: JSON.stringify(['HR_MANAGE']) });
        }

        // Create test users
        const users = [
            { name: 'admin_hr', email: 'admin_hr@test.com', role_ids: JSON.stringify([adminRoleId]), password_hash: 'hash' },
            { name: 'manager_hr', email: 'manager_hr@test.com', role_ids: JSON.stringify([managerRoleId]), password_hash: 'hash' },
            { name: 'employee_hr', email: 'employee_hr@test.com', role_ids: JSON.stringify([]), password_hash: 'hash' }
        ];

        await db('users').insert(users);
        
        // Handle different DB return types (pg vs mysql) - knex .returning() might not work on MySQL without specific config
        // So let's fetch them back if needed, or assume IDs are auto-increment
        const fetchedUsers = await db('users').whereIn('email', users.map(u => u.email));
        
        adminUser = fetchedUsers.find(u => u.email === 'admin_hr@test.com');
        adminUser.role = 'Admin';
        
        managerUser = fetchedUsers.find(u => u.email === 'manager_hr@test.com');
        managerUser.role = 'Manager';
        
        employeeUser = fetchedUsers.find(u => u.email === 'employee_hr@test.com');
        employeeUser.role = 'LoggedInUser';

        adminUserId = adminUser.id;
        managerUserId = managerUser.id;
        employeeUserId = employeeUser.id;
    });

    afterAll(async () => {
        // Cleanup
        await db('hr_sick_leave_requests').del();
        await db('hr_salary_records').del();
        await db('hr_salary_base').del();
        await db('hr_employee_assurance').del();
        if (await db.schema.hasTable('hr_asset_hardware')) {
            await db('hr_asset_hardware').del();
        }
        if (await db.schema.hasTable('hr_asset_software')) {
            await db('hr_asset_software').del();
        }
        if (await db.schema.hasTable('hr_asset_certificate')) {
            await db('hr_asset_certificate').del();
        }
        if (await db.schema.hasTable('hr_asset_purchase_contract')) {
            await db('hr_asset_purchase_contract').del();
        }
        if (await db.schema.hasTable('hr_asset_report')) {
            await db('hr_asset_report').del();
        }
        await db('hr_salary_access_audit').del();
        await db('hr_okr_kr_progress_followups').del();
        await db('hr_okr_key_results').del();
        await db('hr_okr_objectives').del();
        if (adminUserId && managerUserId && employeeUserId) {
            await db('users').whereIn('id', [adminUserId, managerUserId, employeeUserId]).del();
        }
        await db.destroy();
    });

    describe('Sick Leave Management', () => {
        let sickLeaveId;

        test('should create a sick leave request as employee', async () => {
            const res = await request(app)
                .post('/api/hr/sick-leave')
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role)
                .send({
                    startDate: '2024-01-01',
                    endDate: '2024-01-03',
                    reason: 'Flu'
                });
            
            expect(res.status).toBe(200);
            expect(res.body.status).toBe('Pending');
            expect(res.body.days).toBe(3);
            sickLeaveId = res.body.id;
            console.log('Sick Leave ID:', sickLeaveId);
        });

        test('should list sick leave requests as manager', async () => {
            const res = await request(app)
                .get(`/api/hr/sick-leave?employeeId=${employeeUserId}`)
                .set('x-user-id', String(managerUserId))
                .set('x-user-role', managerUser.role);

            console.log('Sick Leave List:', res.body);
            expect(res.status).toBe(200);
            expect(res.body.data.length).toBeGreaterThan(0);
            expect(res.body.data.find(item => item.id === sickLeaveId)).toBeTruthy();
        });

        test('should approve sick leave request as manager', async () => {
            const res = await request(app)
                .post(`/api/hr/sick-leave/${sickLeaveId}/approve`)
                .set('x-user-id', String(managerUserId))
                .set('x-user-role', managerUser.role)
                .send({ reviewComment: 'Get well soon' });

            if (res.status !== 200) console.log('Approve Error:', res.body);
            expect(res.status).toBe(200);
            expect(res.body.status).toBe('Approved');
            expect(res.body.reviewComment).toBe('Get well soon');
        });

        test('should list own sick leave requests as employee', async () => {
            const res = await request(app)
                .get('/api/hr/sick-leave')
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role);

            expect(res.status).toBe(200);
            expect(res.body.data.find(r => r.id === sickLeaveId)).toBeTruthy();
        });
    });

    describe('Salary Management', () => {
        let salaryId;

        test('should create salary record as admin', async () => {
            const res = await request(app)
                .post('/api/hr/salary')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    employeeId: employeeUserId,
                    effectiveDate: '2024-02-01',
                    baseSalary: 10000,
                    bonus: 2000,
                    allowance: 500,
                    pension: 800,
                    medical: 200,
                    unemployment: 50,
                    housingFund: 1200,
                    personalTax: 300,
                    otherDeduction: 0
                });
            
            expect(res.status).toBe(200);
            salaryId = res.body.id;
            console.log('Salary ID:', salaryId);
        });

        test('should get own salary as employee', async () => {
            const res = await request(app)
                .get('/api/hr/salary/me')
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role);

            if (res.status !== 200) console.log('Get Own Salary Error:', res.body);
            expect(res.status).toBe(200);
            expect(res.body.baseSalary).toBe(10000);
        });

        test('should download salary PDF as employee', async () => {
            // Need to ensure the record exists (it does from previous test)
            const res = await request(app)
                .get(`/api/hr/salary/${salaryId}/pdf`)
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role);

            if (res.status !== 200) console.log('PDF Download Error:', res.body);
            expect(res.status).toBe(200);
            expect(res.header['content-type']).toBe('application/pdf');
        });

        test('should forbid employee from downloading other employee salary PDF', async () => {
            // Create a salary record for manager first
            const managerSalaryData = {
                employeeId: managerUserId,
                effectiveDate: '2023-02-01',
                baseSalary: 8000,
                bonus: 2000,
                allowance: 500,
                otherDeduction: 0
            };

            const createRes = await request(app)
                .post('/api/hr/salary')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send(managerSalaryData);
            
            expect(createRes.status).toBe(200);
            const managerSalaryRecordId = createRes.body.id;

            // Try to download as employee
            const res = await request(app)
                .get(`/api/hr/salary/${managerSalaryRecordId}/pdf`)
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role);

            // Clean up
            await request(app)
                .delete(`/api/hr/salary/${managerSalaryRecordId}`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role);

            expect(res.status).toBe(403);
        });

        test('should update salary record as admin', async () => {
            const res = await request(app)
                .patch(`/api/hr/salary/${salaryId}`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    baseSalary: 12000
                });

            if (res.status !== 200) console.log('Update Salary Error:', res.body);
            expect(res.status).toBe(200);
            expect(res.body.baseSalary).toBe(12000);
        });

        test('should delete salary record as admin', async () => {
            // We'll delete it later or now? Let's delete it now to test deletion.
            // But if we delete it, we can't use it for history test.
            // Let's create another one for deletion test.
            const tempRes = await request(app)
                .post('/api/hr/salary')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    employeeId: employeeUserId,
                    effectiveDate: '2024-03-01',
                    baseSalary: 11000
                });
            
            if (tempRes.status !== 200) console.log('Create Temp Salary Error:', tempRes.body);
            const tempId = tempRes.body.id;

            const delRes = await request(app)
                .delete(`/api/hr/salary/${tempId}`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role);
            
            if (delRes.status !== 200) console.log('Delete Salary Error:', delRes.body);
            expect(delRes.status).toBe(200);
        });
    });

    describe('OKR Management', () => {
        let objectiveId;

        test('should create Company Objective as Admin', async () => {
            const res = await request(app)
                .post('/api/hr/okr/objectives')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    title: 'Company Growth 2024',
                    level: 'COMPANY',
                    ownerUserId: adminUserId,
                    periodStart: '2024-01-01',
                    periodEnd: '2024-12-31'
                });
            
            expect(res.status).toBe(200);
            expect(res.body.title).toBe('Company Growth 2024');
            objectiveId = res.body.id;
        });

        test('should create Key Result for Objective', async () => {
            const res = await request(app)
                .post(`/api/hr/okr/objectives/${objectiveId}/key-results`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    title: 'Reach 1M Revenue',
                    unit: 'USD',
                    targetValue: 1000000,
                    weight: 1
                });
            
            expect(res.status).toBe(200);
            expect(res.body.targetValue).toBe(1000000);
        });

        test('should create Key Result Follow-up', async () => {
            // First get the KR
            const krsRes = await request(app)
                .get(`/api/hr/okr/objectives/${objectiveId}/key-results`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role);
            
            const krId = krsRes.body[0].id;

            const res = await request(app)
                .post(`/api/hr/okr/key-results/${krId}/progress-followups`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    followUpDate: '2024-02-01',
                    comment: 'Halfway there'
                });

            expect(res.status).toBe(200);
            expect(res.body.comment).toBe('Halfway there');
            expect(res.body.followUpDate).toBe('2024-02-01');
        });

        test('should update Key Result Value', async () => {
             // First get the KR
            const krsRes = await request(app)
                .get(`/api/hr/okr/objectives/${objectiveId}/key-results`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role);
            
            const krId = krsRes.body[0].id;

            const res = await request(app)
                .patch(`/api/hr/okr/key-results/${krId}`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    currentValue: 500000
                });

            expect(res.status).toBe(200);
            expect(res.body.currentValue).toBe(500000);
        });
    });

    describe('HR Asset Hardware Management', () => {
        let hardwareId;

        test('should create hardware asset as admin', async () => {
            const res = await request(app)
                .post('/api/hr/asset-hardware')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    name: 'ThinkPad X1 Carbon',
                    no: 'HW-INTEG-001',
                    status: 'IN_USE',
                    assetType: 'FIXED_ASSET',
                    category: 'LAPTOP',
                    model: 'Gen 12',
                    color: 'Black',
                    screenSize: '14"',
                    operationSystem: 'Windows 11 Pro',
                    purchaseDate: '2026-03-01',
                    cost: 12345.67,
                    owner: 'Integration User',
                    location: 'Shanghai',
                    account: 'integ.user',
                    password: 'integ-pass',
                    notes: 'Integration test row'
                });

            expect(res.status).toBe(200);
            expect(res.body.no).toBe('HW-INTEG-001');
            expect(res.body.assetType).toBe('FIXED_ASSET');
            hardwareId = res.body.id;
        });

        test('should list hardware assets as admin', async () => {
            const res = await request(app)
                .get('/api/hr/asset-hardware')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body.data)).toBe(true);
            expect(res.body.data.find((item) => item.id === hardwareId)).toBeTruthy();
        });

        test('should update hardware asset as admin', async () => {
            const res = await request(app)
                .patch(`/api/hr/asset-hardware/${hardwareId}`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    status: 'UNUSED',
                    assetType: 'CONSUMABLE',
                    notes: 'Updated in integration test'
                });

            expect(res.status).toBe(200);
            expect(res.body.status).toBe('UNUSED');
            expect(res.body.assetType).toBe('CONSUMABLE');
            expect(res.body.notes).toBe('Updated in integration test');
        });
    });

    describe('HR Asset Software Management', () => {
        let softwareId;

        test('should create software asset as admin', async () => {
            const res = await request(app)
                .post('/api/hr/asset-software')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    name: 'Notion Workspace',
                    type: 'SERVICE',
                    website: 'https://notion.so',
                    purchaseDate: '2026-03-01',
                    costCurrency: 'USD',
                    cost: 1200.5,
                    expirationDate: '2027-03-01',
                    account: 'it-admin',
                    password: 'integration-secret',
                    usageDescription: '<p>Internal docs</p>',
                    owner: 'Integration User',
                    accessHolderIds: [String(managerUserId), String(employeeUserId)]
                });

            expect(res.status).toBe(200);
            expect(res.body.name).toBe('Notion Workspace');
            expect(res.body.type).toBe('SERVICE');
            expect(res.body.password).toBe('integration-secret');
            softwareId = res.body.id;
        });

        test('should list software assets as admin', async () => {
            const res = await request(app)
                .get('/api/hr/asset-software')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body.data)).toBe(true);
            expect(res.body.data.find((item) => item.id === softwareId)).toBeTruthy();
        });

        test('should update software asset as admin', async () => {
            const res = await request(app)
                .patch(`/api/hr/asset-software/${softwareId}`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    type: 'SOFTWARE',
                    costCurrency: 'CNY',
                    cost: 8888,
                    usageDescription: '<p>Updated usage</p>'
                });

            expect(res.status).toBe(200);
            expect(res.body.type).toBe('SOFTWARE');
            expect(res.body.costCurrency).toBe('CNY');
            expect(res.body.usageDescription).toContain('Updated usage');
        });
    });

    describe('HR Asset Certificate Management', () => {
        let certificateId;

        test('should create certificate asset as admin', async () => {
            const res = await request(app)
                .post('/api/hr/asset-certificate')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    name: 'ISO 9001',
                    type: 'AUTHENTICATION',
                    ownerEntity: 'DSPHERE',
                    certifiedDate: '2026-01-01',
                    effectiveDate: '2026-02-01',
                    certificateNo: 'CERT-INTEG-001',
                    originalFileName: 'iso9001.pdf',
                    originalFileUrl: 'https://example.com/iso9001.pdf',
                    originalFilePath: 'hr-asset-certificates/iso9001.pdf',
                    notes: '<p>Integration certificate</p>'
                });

            expect(res.status).toBe(200);
            expect(res.body.name).toBe('ISO 9001');
            expect(res.body.type).toBe('AUTHENTICATION');
            expect(res.body.ownerEntity).toBe('DSPHERE');
            expect(res.body.registerNumber || '').toBe('');
            certificateId = res.body.id;
        });

        test('should create software copyright certificate with register number', async () => {
            const res = await request(app)
                .post('/api/hr/asset-certificate')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    name: 'Core Platform Copyright',
                    type: 'SOFTWARE_COPYRIGHT',
                    ownerEntity: 'DSPHERE',
                    registerNumber: 'SR-2026-0001'
                });

            expect(res.status).toBe(200);
            expect(res.body.type).toBe('SOFTWARE_COPYRIGHT');
            expect(res.body.registerNumber).toBe('SR-2026-0001');
        });

        test('should list certificate assets as admin', async () => {
            const res = await request(app)
                .get('/api/hr/asset-certificate')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body.data)).toBe(true);
            expect(res.body.data.find((item) => item.id === certificateId)).toBeTruthy();
        });

        test('should update certificate asset as admin', async () => {
            const res = await request(app)
                .patch(`/api/hr/asset-certificate/${certificateId}`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    ownerEntity: 'WEBSPHERE',
                    type: 'SOFTWARE_COPYRIGHT',
                    registerNumber: 'SR-UPDATED-002',
                    notes: '<p>Updated integration certificate</p>'
                });

            expect(res.status).toBe(200);
            expect(res.body.ownerEntity).toBe('WEBSPHERE');
            expect(res.body.registerNumber).toBe('SR-UPDATED-002');
            expect(res.body.notes).toContain('Updated integration certificate');
        });

        test('should reject AI parse when file is missing', async () => {
            const res = await request(app)
                .post('/api/hr/asset-certificate/parse-software-copyright')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role);

            expect(res.status).toBe(400);
            expect(String(res.body.error || '')).toContain('No file uploaded');
        });
    });

    describe('HR Asset Purchase Contract Management', () => {
        let purchaseContractId;

        test('should create purchase contract asset as admin', async () => {
            const res = await request(app)
                .post('/api/hr/asset-purchase-contract')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    sellerName: 'Demo Legal Services Co.',
                    type: 'LEGAL',
                    startDate: '2026-04-01',
                    endDate: '2027-04-01',
                    costCurrency: 'USD',
                    cost: 1800,
                    requirementFulfilled: false,
                    contractFileName: 'legal-service-contract.pdf',
                    contractFileUrl: 'https://example.com/legal-service-contract.pdf',
                    contractFilePath: 'hr-asset-purchase-contracts/legal-service-contract.pdf',
                    followingMember: 'manager_hr',
                    notes: '<p>Initial legal services contract</p>'
                });

            expect(res.status).toBe(200);
            expect(res.body.sellerName).toBe('Demo Legal Services Co.');
            expect(res.body.type).toBe('LEGAL');
            expect(res.body.costCurrency).toBe('USD');
            expect(res.body.requirementFulfilled).toBe(false);
            purchaseContractId = res.body.id;
        });

        test('should list purchase contract assets as admin', async () => {
            const res = await request(app)
                .get('/api/hr/asset-purchase-contract')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body.data)).toBe(true);
            expect(res.body.data.find((item) => item.id === purchaseContractId)).toBeTruthy();
        });

        test('should update purchase contract asset as admin', async () => {
            const res = await request(app)
                .patch(`/api/hr/asset-purchase-contract/${purchaseContractId}`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    type: 'COUNSEL',
                    requirementFulfilled: true,
                    notes: '<p>Updated contract follow-up notes</p>'
                });

            expect(res.status).toBe(200);
            expect(res.body.type).toBe('COUNSEL');
            expect(res.body.requirementFulfilled).toBe(true);
            expect(res.body.notes).toContain('Updated contract follow-up notes');
        });
    });

    describe('HR Asset Report Management', () => {
        let reportId;

        test('should create report asset as admin', async () => {
            const res = await request(app)
                .post('/api/hr/asset-report')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    name: 'Finance Weekly Summary',
                    type: 'RECEIVED',
                    fileName: 'finance-weekly-summary.pdf',
                    date: '2026-04-15',
                    fileUrl: 'https://example.com/finance-weekly-summary.pdf',
                    filePath: 'hr-asset-reports/finance-weekly-summary.pdf',
                    followingMember: 'manager_hr',
                    description: '<p>Weekly report from finance partner</p>'
                });

            expect(res.status).toBe(200);
            expect(res.body.name).toBe('Finance Weekly Summary');
            expect(res.body.type).toBe('RECEIVED');
            expect(res.body.fileName).toBe('finance-weekly-summary.pdf');
            reportId = res.body.id;
        });

        test('should list report assets as admin', async () => {
            const res = await request(app)
                .get('/api/hr/asset-report')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role);

            expect(res.status).toBe(200);
            expect(Array.isArray(res.body.data)).toBe(true);
            expect(res.body.data.find((item) => item.id === reportId)).toBeTruthy();
        });

        test('should update report asset as admin', async () => {
            const res = await request(app)
                .patch(`/api/hr/asset-report/${reportId}`)
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    type: 'SEND_OUT',
                    description: '<p>Updated report status</p>'
                });

            expect(res.status).toBe(200);
            expect(res.body.type).toBe('SEND_OUT');
            expect(res.body.description).toContain('Updated report status');
        });
    });

    describe('HR Module Security & Validation', () => {
        test('should return 401 for unauthenticated access', async () => {
            const res = await request(app).get('/api/hr/salary/me');
            expect(res.status).toBe(401);
        });

        test('should forbid employee from creating salary record', async () => {
            const res = await request(app)
                .post('/api/hr/salary')
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role)
                .send({
                    employeeId: employeeUserId,
                    effectiveDate: '2024-01-01',
                    baseSalary: 5000
                });
            expect(res.status).toBe(403);
        });

        test('should forbid employee from viewing another employee sick leave', async () => {
            const res = await request(app)
                .get(`/api/hr/sick-leave?employeeId=${managerUserId}`)
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role);
            expect(res.status).toBe(403);
        });

        test('should forbid employee from editing another employee sick leave', async () => {
            // Manager creates a sick leave
            const createRes = await request(app)
                .post('/api/hr/sick-leave')
                .set('x-user-id', String(managerUserId))
                .set('x-user-role', managerUser.role)
                .send({
                    startDate: '2024-01-01',
                    endDate: '2024-01-02',
                    reason: 'Manager Sick'
                });
            const leaveId = createRes.body.id;

            // Employee tries to edit it
            const res = await request(app)
                .patch(`/api/hr/sick-leave/${leaveId}`)
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role)
                .send({ reason: 'Hacked' });
            
            expect(res.status).toBe(403);

            // Cleanup
            await db('hr_sick_leave_requests').where({ id: leaveId }).del();
        });

        test('should validate required fields for sick leave creation', async () => {
            const res = await request(app)
                .post('/api/hr/sick-leave')
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role)
                .send({
                    reason: 'No Dates'
                });
            // Service throws Error without status code, so it defaults to 500
            expect(res.status).toBe(500); 
            expect(res.body.error).toContain('startDate and endDate are required');
        });

        test('should forbid employee from editing approved sick leave', async () => {
            // Employee creates sick leave
            const createRes = await request(app)
                .post('/api/hr/sick-leave')
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role)
                .send({
                    startDate: '2024-02-01',
                    endDate: '2024-02-02',
                    reason: 'To be approved'
                });
            const leaveId = createRes.body.id;

            // Manager approves it
            await request(app)
                .post(`/api/hr/sick-leave/${leaveId}/approve`)
                .set('x-user-id', String(managerUserId))
                .set('x-user-role', managerUser.role)
                .send({ reviewComment: 'Approved' });

            // Employee tries to edit it
            const res = await request(app)
                .patch(`/api/hr/sick-leave/${leaveId}`)
                .set('x-user-id', String(employeeUserId))
                .set('x-user-role', employeeUser.role)
                .send({ reason: 'Changed my mind' });

            expect(res.status).toBe(400);
            expect(res.body.error).toBe('Only pending requests can be edited');

            // Cleanup
            await db('hr_sick_leave_requests').where({ id: leaveId }).del();
        });

        test('should validate required fields for salary creation', async () => {
            const res = await request(app)
                .post('/api/hr/salary')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send({
                    // Missing employeeId and effectiveDate
                    baseSalary: 5000
                });
            expect(res.status).toBe(500);
            expect(res.body.error).toBe('employeeId is required');
        });

        test('should return 409 for duplicate salary record', async () => {
            const salaryData = {
                employeeId: employeeUserId,
                effectiveDate: '2024-03-01',
                baseSalary: 6000
            };

            // Create first time
            await request(app)
                .post('/api/hr/salary')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send(salaryData);

            // Create second time
            const res = await request(app)
                .post('/api/hr/salary')
                .set('x-user-id', String(adminUserId))
                .set('x-user-role', adminUser.role)
                .send(salaryData);

            expect(res.status).toBe(409);
            expect(res.body.error).toContain('Salary record already exists');

            // Cleanup
            await db('hr_salary_records').where({ 
                employee_id: employeeUserId, 
                effective_date: '2024-03-01' 
            }).del();
        });
        
        test('should forbid non-admin from creating COMPANY level OKR', async () => {
            const res = await request(app)
                .post('/api/hr/okr/objectives')
                .set('x-user-id', String(managerUserId)) // Manager, not Admin
                .set('x-user-role', managerUser.role)
                .send({
                    title: 'Company Objective by Manager',
                    level: 'COMPANY',
                    ownerUserId: managerUserId,
                    periodStart: '2024-01-01',
                    periodEnd: '2024-12-31'
                });
            
            expect(res.status).toBe(403);
        });
    });
});
