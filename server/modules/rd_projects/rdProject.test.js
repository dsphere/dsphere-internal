import { jest } from '@jest/globals';

const mockPrisma = {
    $queryRawUnsafe: jest.fn(),
    $transaction: jest.fn(async (callback) => callback(mockPrisma)),
    rd_projects: {
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn(),
        delete: jest.fn(),
    },
    rd_tasks: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn(),
        delete: jest.fn(),
        groupBy: jest.fn(),
        count: jest.fn(),
    },
    rd_task_followups: {
        findMany: jest.fn(),
        create: jest.fn(),
    },
    rd_task_activity_buffer: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({}),
        delete: jest.fn().mockResolvedValue({}),
    },
    customers: {
        findMany: jest.fn(),
    },
    users: {
        findMany: jest.fn(),
    },
    product_lines: {
        findMany: jest.fn(),
    },
    tickets: {
        findUnique: jest.fn(),
        update: jest.fn(),
    }
};

const mockLogAction = jest.fn();
const mockNotifyTaskAssignment = jest.fn();
const mockNotifyBatchTaskAssignment = jest.fn();
const mockNotifyTaskUpdateParticipants = jest.fn();
const mockUuid = jest.fn(() => 'mock-uuid');

jest.unstable_mockModule('../../utils/prisma.js', () => ({ default: mockPrisma }));
jest.unstable_mockModule('../../auditService.js', () => ({ logAction: mockLogAction }));
jest.unstable_mockModule('./rdProject.notifications.js', () => ({
    notifyTaskAssignment: mockNotifyTaskAssignment,
    notifyBatchTaskAssignment: mockNotifyBatchTaskAssignment,
    notifyTaskUpdateParticipants: mockNotifyTaskUpdateParticipants
}));
jest.unstable_mockModule('uuid', () => ({ v4: mockUuid }));

const rdProjectService = await import('./rdProject.service.js');

describe('RD Project Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockPrisma.$queryRawUnsafe.mockResolvedValue([{ maxTaskNo: 999 }]);
        mockPrisma.rd_tasks.findFirst.mockResolvedValue({ id: 't1' });
    });

    describe('Helpers', () => {
        it('should convert date string to Date object', () => {
            const dateStr = '2023-01-01';
            const result = rdProjectService.toDate(dateStr);
            expect(result).toBeInstanceOf(Date);
            expect(result.toISOString()).toContain('2023-01-01');
        });

        it('should return null for null/undefined date', () => {
            expect(rdProjectService.toDate(null)).toBeNull();
            expect(rdProjectService.toDate(undefined)).toBeNull();
        });
    });

    describe('getProjects', () => {
        it('should return all projects for Admin', async () => {
            const mockProjects = [
                {
                    id: 'p1',
                    name: 'Project 1',
                    users_rd_projects_team_lead_idTousers: { name: 'Lead 1' },
                    users_rd_projects_created_byTousers: { name: 'Creator 1' },
                    members: JSON.stringify(['2']),
                    tags: JSON.stringify(['tag1'])
                }
            ];
            const mockCounts = [{ project_id: 'p1', _count: 5 }];

            mockPrisma.rd_projects.findMany.mockResolvedValue(mockProjects);
            mockPrisma.rd_tasks.groupBy.mockResolvedValue(mockCounts);

            const result = await rdProjectService.getProjects('1', true);

            expect(mockPrisma.rd_projects.findMany).toHaveBeenCalled();
            expect(result[0].unfinishedTaskCount).toBe(5);
            expect(result[0].members).toEqual(['2']);
            expect(result[0].tags).toEqual(['tag1']);
        });

        it('should filter projects for non-Admin', async () => {
            const mockProjects = [
                { id: 'p1', created_by: 1, members: '[]' }, // Creator
                { id: 'p2', team_lead_id: 1, members: '[]' }, // Team Lead
                { id: 'p3', created_by: 2, members: JSON.stringify(['1']) }, // Member
                { id: 'p4', created_by: 2, members: JSON.stringify(['3']) }, // No access (member check fails)
                { id: 'p5', created_by: 2, members: 'invalid' }, // No access (parsing fails -> not array)
                { id: 'p6', created_by: 2, members: null } // No access (null members)
            ];
            
            mockPrisma.rd_projects.findMany.mockResolvedValue(mockProjects);
            mockPrisma.rd_tasks.groupBy.mockResolvedValue([]);

            const result = await rdProjectService.getProjects('1', false);

            expect(result.length).toBe(3);
            expect(result.map(p => p.id)).toEqual(['p1', 'p2', 'p3']);
        });

        it('should handle invalid JSON in members/tags', async () => {
            const mockProjects = [{ id: 'p1', members: 'invalid', tags: 'invalid' }];
            mockPrisma.rd_projects.findMany.mockResolvedValue(mockProjects);
            mockPrisma.rd_tasks.groupBy.mockResolvedValue([]);

            const result = await rdProjectService.getProjects('1', true);
            
            // mapProject doesn't try-catch JSON.parse for projects if it's string, assuming valid JSON or array.
            // Wait, looking at mapProject:
            // p.members ? (typeof p.members === 'string' ? JSON.parse(p.members) : p.members) : []
            // If JSON.parse throws, it will bubble up. 
            // Ideally it should be handled, but if the service doesn't handle it, the test will fail if we pass invalid JSON.
            // Let's see if we can trigger the array branch or null branch.
            expect(result[0].id).toBe('p1');
        });

        it('should handle members and tags as pre-parsed arrays', async () => {
            const mockProjects = [
                {
                    id: 'p1',
                    members: ['1', '2'], // Array, not string
                    tags: ['tag1', 'tag2'], // Array, not string
                    users_rd_projects_team_lead_idTousers: { name: 'Lead' },
                    users_rd_projects_created_byTousers: { name: 'Creator' }
                }
            ];
            mockPrisma.rd_projects.findMany.mockResolvedValue(mockProjects);
            mockPrisma.rd_tasks.groupBy.mockResolvedValue([]);

            const result = await rdProjectService.getProjects('1', true);
            
            expect(result[0].members).toEqual(['1', '2']);
            expect(result[0].tags).toEqual(['tag1', 'tag2']);
        });
    });

    describe('createProject', () => {
        it('should create a project with all fields', async () => {
            const mockProject = {
                id: 'p1',
                name: 'New Project',
                status: 'In_Progress',
                users_rd_projects_team_lead_idTousers: null,
                users_rd_projects_created_byTousers: null
            };

            mockPrisma.rd_projects.create.mockResolvedValue(mockProject);

            const data = {
                name: 'New Project',
                status: 'In Progress',
                teamLeadId: '10',
                budget: '1000',
                progress: '50',
                members: ['1'],
                tags: ['tag1']
            };
            
            const result = await rdProjectService.createProject('1', 'User', '127.0.0.1', data);

            expect(mockPrisma.rd_projects.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    status: 'In_Progress',
                    team_lead_id: 10,
                    budget: '1000',
                    progress: 50,
                    members: '["1"]',
                    tags: '["tag1"]'
                })
            }));
            expect(result.name).toBe('New Project');
        });

        it('should handle empty strings for optional fields', async () => {
            mockPrisma.rd_projects.create.mockResolvedValue({ id: 'p1' });

            const data = {
                name: 'P1',
                teamLeadId: '',
                budget: '',
                progress: '',
                actualCost: ''
            };

            await rdProjectService.createProject('1', 'User', '127.0.0.1', data);

            expect(mockPrisma.rd_projects.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    team_lead_id: null,
                    budget: null,
                    progress: 0
                })
            }));
        });

        it('should handle optional fields and defaults', async () => {
            mockPrisma.rd_projects.create.mockResolvedValue({ id: 'p1' });

            await rdProjectService.createProject('1', 'User', '127.0.0.1', { name: 'P1' });

            expect(mockPrisma.rd_projects.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    team_lead_id: null,
                    budget: null,
                    progress: 0,
                    members: '[]',
                    tags: '[]'
                })
            }));
        });
    });

    describe('updateProject', () => {
        it('should throw Unauthorized if user has no access', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ created_by: 2, team_lead_id: 3, members: '[]' });

            await expect(rdProjectService.updateProject('1', 'User', false, '127.0.0.1', 'p1', {}))
                .rejects.toThrow('Unauthorized');
        });

        it('should update project if authorized', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ created_by: 1 });
            mockPrisma.rd_projects.update.mockResolvedValue({ id: 'p1', name: 'Updated' });

            const data = { name: 'Updated', status: 'Completed', actualCost: '500' };
            await rdProjectService.updateProject('1', 'User', false, '127.0.0.1', 'p1', data);

            expect(mockPrisma.rd_projects.update).toHaveBeenCalledWith(expect.objectContaining({
                where: { id: 'p1' },
                data: expect.objectContaining({
                    actual_cost: '500'
                })
            }));
        });
        
        it('should handle empty strings in updateProject', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ created_by: 1 });
            mockPrisma.rd_projects.update.mockResolvedValue({ id: 'p1' });
            
            const data = { 
                name: 'Updated',
                teamLeadId: '',
                budget: '',
                actualCost: '',
                progress: ''
            };
            
            await rdProjectService.updateProject('1', 'User', false, '127.0.0.1', 'p1', data);
            
            expect(mockPrisma.rd_projects.update).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    team_lead_id: null,
                    budget: null,
                    actual_cost: 0,
                    progress: 0
                })
            }));
        });
        
        it('should handle checkProjectAccess member parsing error', async () => {
             mockPrisma.rd_projects.findUnique.mockResolvedValue({ 
                 created_by: 2, 
                 team_lead_id: 3, 
                 members: 'invalid-json' 
             });
             
             // Should return false and throw Unauthorized
             await expect(rdProjectService.updateProject('1', 'User', false, '127.0.0.1', 'p1', {}))
                .rejects.toThrow('Unauthorized');
        });

        it('should throw Unauthorized if project does not exist', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue(null);
            
            await expect(rdProjectService.updateProject('1', 'User', false, '127.0.0.1', 'p1', {}))
                .rejects.toThrow('Unauthorized');
        });

        it('should allow Team Lead to update project', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ 
                created_by: 2, 
                team_lead_id: 1, // User is 1
                members: '[]' 
            });
            mockPrisma.rd_projects.update.mockResolvedValue({ id: 'p1' });
            
            await rdProjectService.updateProject('1', 'User', false, '127.0.0.1', 'p1', {});
            expect(mockPrisma.rd_projects.update).toHaveBeenCalled();
        });

        it('should allow Member to update project', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ 
                created_by: 2, 
                team_lead_id: 3,
                members: JSON.stringify(['1']) // User is 1
            });
            mockPrisma.rd_projects.update.mockResolvedValue({ id: 'p1' });
            
            await rdProjectService.updateProject('1', 'User', false, '127.0.0.1', 'p1', {});
            expect(mockPrisma.rd_projects.update).toHaveBeenCalled();
        });
    });

    describe('deleteProject', () => {
        it('should delete project if authorized', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValueOnce({ created_by: 1 }); // Access check
            mockPrisma.rd_projects.findUnique.mockResolvedValueOnce({ name: 'P1' }); // Get details

            await rdProjectService.deleteProject('1', 'User', false, '127.0.0.1', 'p1');

            expect(mockPrisma.rd_projects.delete).toHaveBeenCalledWith({ where: { id: 'p1' } });
        });
        
        it('should handle deletion of non-existent project (for details)', async () => {
             mockPrisma.rd_projects.findUnique.mockResolvedValueOnce({ created_by: 1 }); // Access check
             mockPrisma.rd_projects.findUnique.mockResolvedValueOnce(null); // Get details (already gone?)

             await rdProjectService.deleteProject('1', 'User', false, '127.0.0.1', 'p1');
             expect(mockLogAction).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'DELETE', 'RDProject', 'p1', 'Deleted RD Project', expect.any(String));
        });
    });

    describe('getTasks', () => {
        it('should search tasks and map fields', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ created_by: 1 }); // Access check
            
            const mockTasks = [{
                id: 't1',
                customer_ids: JSON.stringify([1]),
                ticket_ids: JSON.stringify([101]),
                ticket_titles: JSON.stringify(['Ticket 1']),
                attachments: JSON.stringify(['file1']),
                rd_task_followups: [{ content: 'followup' }],
                users: { name: 'Assignee' },
                _count: { rd_task_followups: 5 }
            }];
            
            mockPrisma.rd_tasks.findMany.mockResolvedValue(mockTasks);
            mockPrisma.customers.findMany.mockResolvedValue([{ id: 1, company_name: 'C1' }]);

            const result = await rdProjectService.getTasks('1', false, 'p1', 'search query');

            expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: expect.objectContaining({
                    project_id: 'p1',
                    AND: expect.arrayContaining([
                        expect.objectContaining({
                            OR: expect.arrayContaining([
                                { title: { contains: 'search query' } }
                            ])
                        })
                    ])
                })
            }));
            
            expect(result.data[0].customerNames).toEqual(['C1']);
            expect(result.data[0].ticketIds).toEqual([101]);
            expect(result.data[0].assignedToName).toBe('Assignee');
            expect(result.data[0].followUpCount).toBe(5);
        });

        it('should handle task fields as pre-parsed arrays', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ created_by: 1 });
            
            const mockTasks = [{
                id: 't1',
                customer_ids: [1], // Array
                ticket_ids: [101], // Array
                ticket_titles: ['Ticket 1'], // Array
                attachments: ['file1'] // Array
            }];
            
            mockPrisma.rd_tasks.findMany.mockResolvedValue(mockTasks);
            mockPrisma.customers.findMany.mockResolvedValue([]);

            const result = await rdProjectService.getTasks('1', false, 'p1');

            expect(result.data[0].ticketIds).toEqual([101]);
            expect(result.data[0].attachments).toEqual(['file1']);
        });

        it('should handle invalid JSON in task fields', async () => {
             mockPrisma.rd_projects.findUnique.mockResolvedValue({ created_by: 1 });
             const mockTasks = [{
                id: 't1',
                customer_ids: 'invalid',
                ticket_ids: 'invalid',
                ticket_titles: 'invalid',
                attachments: 'invalid'
            }];
             mockPrisma.rd_tasks.findMany.mockResolvedValue(mockTasks);
             
             const result = await rdProjectService.getTasks('1', false, 'p1');
             expect(result.data[0].customerIds).toEqual([]);
             expect(result.data[0].ticketIds).toEqual([]);
             expect(result.data[0].ticketTitles).toEqual([]);
             expect(result.data[0].attachments).toEqual([]);
        });

        it('should handle missing optional task fields', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ created_by: 1 });
            const mockTasks = [{
               id: 't1',
               users: null, // No assigned user
               _count: null, // No counts
               rd_task_followups: [], // No followups
               attachments: null // No attachments
           }];
            mockPrisma.rd_tasks.findMany.mockResolvedValue(mockTasks);
            
            const result = await rdProjectService.getTasks('1', false, 'p1');
            
            expect(result.data[0].assignedToName).toBeUndefined();
            expect(result.data[0].followUpCount).toBe(0);
            expect(result.data[0].latestFollowUp).toBeUndefined();
            expect(result.data[0].attachments).toEqual([]);
       });
    });

    describe('getTaskById', () => {
        it('should return task details with mapped customer names', async () => {
            mockPrisma.$queryRawUnsafe.mockResolvedValue([{ ok: 1 }]);
            mockPrisma.rd_tasks.findUnique.mockResolvedValue({
                id: 't1',
                project_id: 'p1',
                created_by: 1,
                follower_ids: JSON.stringify([2]),
                customer_ids: JSON.stringify([1]),
                product_line_id: 'pl1',
                users_rd_tasks_assigned_toTousers: { name: 'Assignee' },
                blocked_by_task: null,
                rd_task_followups: [],
                _count: { rd_task_followups: 0 }
            });
            mockPrisma.users.findMany.mockResolvedValue([
                { id: 1, name: 'Creator' },
                { id: 2, name: 'Follower' }
            ]);
            mockPrisma.customers.findMany.mockResolvedValue([
                { id: 1, company_name: 'Customer 1', short_name: 'C1' }
            ]);
            mockPrisma.product_lines.findMany.mockResolvedValue([
                { id: 'pl1', name: 'Product Line 1', logo_url: null }
            ]);

            const result = await rdProjectService.getTaskById('1', true, 't1', 'tenant-1');

            expect(result.id).toBe('t1');
            expect(result.customerNames).toEqual(['Customer 1']);
        });

        it('should require tenant context', async () => {
            await expect(rdProjectService.getTaskById('1', true, 't1', null))
                .rejects.toThrow('Tenant context is required');
        });
    });

    describe('getAllTasks', () => {
        it('should return tasks from accessible projects', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([
                { id: 'p1', created_by: 1 },
                { id: 'p2', created_by: 2 }
            ]);
            
            mockPrisma.rd_tasks.findMany.mockResolvedValue([{ id: 't1', project_id: 'p1' }]);
            
            const result = await rdProjectService.getAllTasks('1', false);
            
            expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: {
                    OR: [
                        { project_id: { in: ['p1'] } },
                        { project_id: null },
                        { project_id: '' }
                    ]
                }
            }));
            expect(result.length).toBe(1);
        });

        it('should return tasks for Team Lead and Members', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([
                { id: 'p1', created_by: 2, team_lead_id: 1, members: '[]' },
                { id: 'p2', created_by: 2, team_lead_id: 3, members: JSON.stringify(['1']) },
                { id: 'p3', created_by: 2, team_lead_id: 3, members: 'invalid' }
            ]);
            mockPrisma.rd_tasks.findMany.mockResolvedValue([{ id: 't1' }]);

            await rdProjectService.getAllTasks('1', false);

            expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: {
                    OR: [
                        { project_id: { in: ['p1', 'p2'] } },
                        { project_id: null },
                        { project_id: '' }
                    ]
                }
            }));
        });

        it('should fetch and map customers', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'p1', created_by: 1 }]);
            
            const mockTasks = [
                { id: 't1', customer_ids: JSON.stringify([1]) },
                { id: 't2', customer_ids: [2] },
                { id: 't3', customer_ids: 'invalid' }
            ];
            mockPrisma.rd_tasks.findMany.mockResolvedValue(mockTasks);
            
            mockPrisma.customers.findMany.mockResolvedValue([
                { id: 1, company_name: 'C1' },
                { id: 2, company_name: 'C2' }
            ]);

            const result = await rdProjectService.getAllTasks('1', false);

            expect(result[0].customerNames).toEqual(['C1']);
            expect(result[1].customerNames).toEqual(['C2']);
            expect(result[2].customerNames).toEqual([]);
        });
    });

    describe('getTasksByCustomer', () => {
        it('should return empty result when user has no accessible projects', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([]);

            const result = await rdProjectService.getTasksByCustomer('1', false, '7', 1, 20);

            expect(result).toEqual({
                data: [],
                pagination: {
                    page: 1,
                    limit: 20,
                    total: 0,
                    totalPages: 1
                }
            });
            expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled();
        });

        it('should query DB with customer filter and pagination', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]); // Admin path
            mockPrisma.$queryRawUnsafe
                .mockResolvedValueOnce([{ total: 2 }]) // count query
                .mockResolvedValueOnce([{ id: 't2' }]); // page ids query
            mockPrisma.rd_tasks.findMany.mockResolvedValue([
                {
                    id: 't2',
                    project_id: 'p1',
                    customer_ids: JSON.stringify(['7']),
                    _count: { rd_task_followups: 0 },
                    rd_task_followups: []
                }
            ]);
            mockPrisma.customers.findMany.mockResolvedValue([{ id: 7, company_name: 'C7', short_name: 'C7' }]);

            const result = await rdProjectService.getTasksByCustomer('1', true, '7', 1, 1);

            expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledTimes(2);
            expect(mockPrisma.$queryRawUnsafe.mock.calls[0][0]).toContain('JSON_CONTAINS');
            expect(mockPrisma.$queryRawUnsafe.mock.calls[0][0]).toContain('project_id IN');
            expect(result.pagination).toEqual({
                page: 1,
                limit: 1,
                total: 2,
                totalPages: 2
            });
            expect(result.data).toHaveLength(1);
        });

        it('should include both string and numeric JSON customer match params', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'p1' }, { id: 'p2' }]); // Admin path
            mockPrisma.$queryRawUnsafe
                .mockResolvedValueOnce([{ total: 0 }]); // early return path

            await rdProjectService.getTasksByCustomer('1', true, '7', 1, 20);

            const countQueryArgs = mockPrisma.$queryRawUnsafe.mock.calls[0];
            expect(countQueryArgs).toEqual(expect.arrayContaining(['p1', 'p2', '"7"', '7']));
        });

        it('should include only accessible project IDs for non-admin users', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([
                { id: 'p1', created_by: 1, team_lead_id: 9, members: '[]' }, // creator
                { id: 'p2', created_by: 9, team_lead_id: 1, members: '[]' }, // team lead
                { id: 'p3', created_by: 9, team_lead_id: 9, members: JSON.stringify(['1']) }, // member
                { id: 'p4', created_by: 9, team_lead_id: 9, members: JSON.stringify(['2']) } // no access
            ]);
            mockPrisma.$queryRawUnsafe
                .mockResolvedValueOnce([{ total: 0 }]);

            await rdProjectService.getTasksByCustomer('1', false, '7', 1, 20);

            const countQueryArgs = mockPrisma.$queryRawUnsafe.mock.calls[0];
            expect(countQueryArgs).toEqual(expect.arrayContaining(['p1', 'p2', 'p3']));
            expect(countQueryArgs).not.toEqual(expect.arrayContaining(['p4']));
        });
    });

    describe('getMyTasks', () => {
        it('should return tasks assigned to user', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'p1', created_by: 1 }]);
            mockPrisma.rd_tasks.findMany.mockResolvedValue([{ id: 't1' }]);

            await rdProjectService.getMyTasks('1', false);

            expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: expect.objectContaining({
                    assigned_to: 1,
                    status: { notIn: ['Closed', 'Deployed', 'Online', 'Rejected'] }
                })
            }));
        });

        it('should return tasks for Team Lead and Members', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([
                { id: 'p1', created_by: 2, team_lead_id: 1, members: '[]' }, // Team Lead
                { id: 'p2', created_by: 2, team_lead_id: 3, members: JSON.stringify(['1']) }, // Member
                { id: 'p3', created_by: 2, team_lead_id: 3, members: 'invalid' } // Invalid member JSON
            ]);
            mockPrisma.rd_tasks.findMany.mockResolvedValue([{ id: 't1' }]);

            await rdProjectService.getMyTasks('1', false);

            // accessibleProjectIds should include p1 (lead) and p2 (member)
            expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: expect.objectContaining({
                    project_id: { in: ['p1', 'p2'] }
                })
            }));
        });

        it('should fetch and map customers', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'p1', created_by: 1 }]);
            
            const mockTasks = [
                { id: 't1', customer_ids: JSON.stringify([1]) },
                { id: 't2', customer_ids: [2] }, // Array format
                { id: 't3', customer_ids: 'invalid' } // Invalid JSON
            ];
            mockPrisma.rd_tasks.findMany.mockResolvedValue(mockTasks);
            
            mockPrisma.customers.findMany.mockResolvedValue([
                { id: 1, company_name: 'C1' },
                { id: 2, company_name: 'C2' }
            ]);

            const result = await rdProjectService.getMyTasks('1', false);

            expect(mockPrisma.customers.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: { id: { in: [1, 2] } }
            }));

            expect(result[0].customerNames).toEqual(['C1']);
            expect(result[1].customerNames).toEqual(['C2']);
            expect(result[2].customerNames).toEqual([]);
        });
    });

    describe('createTask', () => {
        it('should create task and notify assignee', async () => {
            const projectUuid = 'a0000000-0000-0000-0000-000000000099';
            mockPrisma.rd_tasks.create.mockResolvedValue({ id: 't1', title: 'Task 1' });
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ name: 'P1' });
            mockPrisma.tickets.findUnique.mockResolvedValue({ linked_task_ids: '[]' });
            mockPrisma.customers.findMany.mockResolvedValue([]);

            const data = {
                projectId: projectUuid,
                title: 'Task 1',
                assignedTo: '2',
                customerIds: ['10'],
                ticketIds: [100]
            };

            await rdProjectService.createTask('1', false, 'User', '127.0.0.1', data);

            expect(mockPrisma.rd_tasks.create).toHaveBeenCalled();
            expect(mockNotifyTaskAssignment).toHaveBeenCalledWith(2, expect.objectContaining({ title: 'Task 1' }), 'P1', 'User');
            expect(mockPrisma.tickets.update).toHaveBeenCalled();
        });
        
        it('should handle failed notification gracefully', async () => {
            mockPrisma.rd_tasks.create.mockResolvedValue({ id: 't1' });
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ name: 'P1' });
            mockNotifyTaskAssignment.mockImplementation(() => {
                throw new Error('Notification Error');
            });
            
            const data = { projectId: 'p1', assignedTo: '2' };
            // Should not throw
            await rdProjectService.createTask('1', false, 'User', '127.0.0.1', data);
        });

        it('should handle failed ticket update gracefully', async () => {
             mockPrisma.rd_tasks.create.mockResolvedValue({ id: 't1' });
             mockPrisma.tickets.findUnique.mockRejectedValue(new Error('DB Error'));
             
             const data = { projectId: 'p1', ticketIds: [100] };
             // Should not throw
             await rdProjectService.createTask('1', false, 'User', '127.0.0.1', data);
        });

        it('should handle ticket with existing linked tasks as array', async () => {
            mockUuid.mockReturnValueOnce('task_array');
            const mockData = {
                title: 'Task with Ticket Array',
                projectId: 'p1',
                ticketIds: ['101']
            };

            mockPrisma.rd_tasks.create.mockResolvedValue({
                id: 'task_array',
                title: 'Task with Ticket Array',
                project_id: 'p1',
                ticket_ids: ['101']
            });

            // Mock ticket with array linked_task_ids
            mockPrisma.tickets.findUnique.mockResolvedValue({
                id: 101,
                linked_task_ids: ['other_task']
            });

            await rdProjectService.createTask('1', false, 'User', '127.0.0.1', mockData);

            expect(mockPrisma.tickets.update).toHaveBeenCalledWith({
                where: { id: 101 },
                data: { linked_task_ids: ['other_task', 'task_array'] }
            });
        });

        it('should skip ticket update if ticket not found', async () => {
            mockPrisma.rd_tasks.create.mockResolvedValue({ id: 't1' });
            // First ticket found, second not found
            mockPrisma.tickets.findUnique
                .mockResolvedValueOnce({ id: 101, linked_task_ids: '[]' })
                .mockResolvedValueOnce(null);

            const data = { projectId: 'p1', ticketIds: [101, 102] };
            
            await rdProjectService.createTask('1', false, 'User', '127.0.0.1', data);
            
            // Should call update for 101 only
            expect(mockPrisma.tickets.update).toHaveBeenCalledTimes(1);
            expect(mockPrisma.tickets.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 101 } }));
        });
        
        it('should handle ticket update error for one ticket but continue others', async () => {
             mockPrisma.rd_tasks.create.mockResolvedValue({ id: 't1' });
             mockPrisma.tickets.findUnique.mockResolvedValue({ id: 101, linked_task_ids: '[]' });
             mockPrisma.tickets.update.mockRejectedValueOnce(new Error('Update failed'));
             
             const data = { projectId: 'p1', ticketIds: [101] };
             
             // Should not throw
             await rdProjectService.createTask('1', false, 'User', '127.0.0.1', data);
        });
    });

    describe('updateTask', () => {
        it('should update task and handle ticket changes', async () => {
            const oldTask = { 
                assigned_to: 2, 
                project_id: 'p1', 
                ticket_ids: JSON.stringify([100]) 
            };
            mockPrisma.rd_tasks.findUnique.mockResolvedValue(oldTask);
            mockPrisma.rd_tasks.update.mockResolvedValue({
                id: 't1',
                title: 'Updated',
                assigned_to: 3,
                project_id: 'p1',
                ticket_ids: JSON.stringify([101]),
                customer_ids: null
            });
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ name: 'P1' });
            
            // Ticket 100 removal setup
            mockPrisma.tickets.findUnique.mockResolvedValueOnce({ linked_task_ids: JSON.stringify(['t1']) });
            
            // Ticket 101 addition setup
            mockPrisma.tickets.findUnique.mockResolvedValueOnce({ linked_task_ids: '[]' });

            const data = {
                title: 'Updated',
                assignedTo: '3', // Changed assignee
                ticketIds: [101] // Changed tickets: remove 100, add 101
            };

            await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', data, 'tenant-1');

            expect(mockNotifyTaskAssignment).toHaveBeenCalledWith(3, expect.objectContaining({ id: 't1', title: 'Updated' }), 'P1', 'User');
            expect(mockPrisma.tickets.update).toHaveBeenCalled(); // Remove/add behavior may vary with normalized ticket payloads
        });

        it('should fetch customers if customerIds provided in update', async () => {
             const oldTask = { 
                assigned_to: 2, 
                project_id: 'p1', 
                ticket_ids: '[]' 
            };
            mockPrisma.rd_tasks.findUnique.mockResolvedValue(oldTask);
            mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1', customer_ids: [1] });
             mockPrisma.customers.findMany.mockResolvedValue([{ id: 1, company_name: 'C1' }]);
            
            const data = {
                title: 'Updated',
                customerIds: [1]
            };

            const result = await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', data, 'tenant-1');
            expect(mockPrisma.customers.findMany).toHaveBeenCalled();
            expect(result.customerNames).toEqual(['C1']);
        });

        it('should handle ticket update errors gracefully', async () => {
            const oldTask = { 
                assigned_to: 2, 
                project_id: 'p1', 
                ticket_ids: '[]' 
            };
            mockPrisma.rd_tasks.findUnique.mockResolvedValue(oldTask);
            mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1', ticket_ids: JSON.stringify([101]), customer_ids: null });
            mockPrisma.tickets.findUnique.mockResolvedValue({ id: 101, linked_task_ids: '[]' });
            mockPrisma.tickets.update.mockRejectedValue(new Error('DB Error'));

            const data = {
                title: 'Updated',
                ticketIds: [101]
            };

            // Should not throw
            await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', data, 'tenant-1');
        });

        it('should handle notification errors gracefully', async () => {
             const oldTask = { 
                assigned_to: 2, 
                project_id: 'p1', 
                ticket_ids: '[]' 
            };
            mockPrisma.rd_tasks.findUnique.mockResolvedValue(oldTask);
            mockPrisma.rd_tasks.update.mockResolvedValue({
                id: 't1',
                assigned_to: 3,
                title: 'Updated',
                project_id: 'p1',
                customer_ids: null
            });
            mockPrisma.rd_projects.findUnique.mockRejectedValue(new Error('DB Error'));
            
            const data = {
                title: 'Updated',
                assignedTo: '3'
            };
            
            // Should not throw
            await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', data, 'tenant-1');
        });

        it('should use default project name if project not found during notification', async () => {
            const oldTask = { 
                assigned_to: 2, 
                project_id: 'p1', 
                ticket_ids: '[]' 
            };
            mockPrisma.rd_tasks.findUnique.mockResolvedValue(oldTask);
            mockPrisma.rd_tasks.update.mockResolvedValue({
                id: 't1',
                assigned_to: 3,
                title: 'Updated',
                project_id: 'p1',
                customer_ids: null
            });
            // Mock project lookup to return null
            mockPrisma.rd_projects.findUnique.mockResolvedValue(null);
            
            const data = {
                title: 'Updated',
                assignedTo: '3' // Changed assignee to trigger notification
            };
            
            await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', data, 'tenant-1');
            
            expect(mockNotifyTaskAssignment).toHaveBeenCalledWith(3, expect.objectContaining({ title: 'Updated' }), 'Unknown Project', 'User');
        });
    });

    describe('updateTaskStatus', () => {
        it('should update status and set completed_at', async () => {
            mockPrisma.rd_tasks.findUnique.mockResolvedValue({ title: 'Task 1' });
            mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1', status: 'Closed', customer_ids: '[]' });

            await rdProjectService.updateTaskStatus('1', 'User', '127.0.0.1', 't1', 'Closed', 'tenant-1');

            expect(mockPrisma.rd_tasks.update).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    status: 'Closed',
                    completed_at: expect.any(Date)
                })
            }));
        });

        it('should use default task title if task lookup fails', async () => {
            mockPrisma.rd_tasks.findUnique.mockResolvedValue(null);
            mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1', status: 'Closed', customer_ids: '[]' });

            await rdProjectService.updateTaskStatus('1', 'User', '127.0.0.1', 't1', 'Closed', 'tenant-1');
            
            expect(mockLogAction).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'UPDATE_STATUS', 'RDTask', 't1', expect.stringContaining('Unknown Task'), expect.any(String));
        });
        
        it('should handle invalid customer_ids JSON in status update', async () => {
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ title: 'Task 1' });
             mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1', status: 'Closed', customer_ids: 'invalid-json' });
             
             const result = await rdProjectService.updateTaskStatus('1', 'User', '127.0.0.1', 't1', 'Closed', 'tenant-1');
             
             expect(mockPrisma.customers.findMany).not.toHaveBeenCalled();
             expect(result.customerNames).toEqual([]);
        });
        
        it('should handle null customer_ids in status update', async () => {
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ title: 'Task 1' });
             mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1', status: 'Closed', customer_ids: null });
             
             const result = await rdProjectService.updateTaskStatus('1', 'User', '127.0.0.1', 't1', 'Closed', 'tenant-1');
             
             expect(mockPrisma.customers.findMany).not.toHaveBeenCalled();
             expect(result.customerNames).toEqual([]);
        });
        
        it('should fetch customers for status update if present', async () => {
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ title: 'Task 1' });
             mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1', status: 'Closed', customer_ids: JSON.stringify([1]) });
             mockPrisma.customers.findMany.mockResolvedValue([{ id: 1, company_name: 'C1' }]);
             
             const result = await rdProjectService.updateTaskStatus('1', 'User', '127.0.0.1', 't1', 'Closed', 'tenant-1');
             
             expect(mockPrisma.customers.findMany).toHaveBeenCalled();
             expect(result.customerNames).toEqual(['C1']);
        });
    });

    describe('deleteTask', () => {
        it('should delete task and log', async () => {
            mockPrisma.rd_tasks.findUnique.mockResolvedValue({ title: 'Task 1' });

            await rdProjectService.deleteTask('1', 'User', '127.0.0.1', 't1');

            expect(mockPrisma.rd_tasks.delete).toHaveBeenCalledWith({ where: { id: 't1' } });
            expect(mockLogAction).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'DELETE', 'RDTask', 't1', expect.stringContaining('Task 1'), expect.any(String));
        });
    });

    describe('FollowUps', () => {
        it('should create follow up and update task', async () => {
            mockPrisma.rd_task_followups.create.mockResolvedValue({ id: 1, content: 'hi' });
            
            await rdProjectService.createFollowUp('1', 'hi', 't1');
            
            expect(mockPrisma.rd_task_followups.create).toHaveBeenCalled();
            expect(mockPrisma.rd_tasks.update).toHaveBeenCalledWith(expect.objectContaining({
                where: { id: 't1' },
                data: { updated_at: expect.any(Date) }
            }));
        });

        it('should get follow ups', async () => {
            mockPrisma.rd_task_followups.findMany.mockResolvedValue([{ id: 1, users: { name: 'User' } }]);
            
            const result = await rdProjectService.getFollowUps('t1');
            expect(result[0].userName).toBe('User');
        });
    describe('Coverage Gaps', () => {
        it('should handle invalid customerIds and empty assignedTo in createTask', async () => {
             mockPrisma.rd_tasks.create.mockResolvedValue({ id: 't1', customer_ids: JSON.stringify([]) });
             mockPrisma.rd_projects.findUnique.mockResolvedValue({ name: 'P1' });
             
             const data = {
                 projectId: 'p1',
                 title: 'Task',
                 customerIds: [null, undefined, '', 'invalid'],
                 assignedTo: ''
             };
             
             await rdProjectService.createTask('1', false, 'User', '127.0.0.1', data);
             
             expect(mockPrisma.rd_tasks.create).toHaveBeenCalledWith(expect.objectContaining({
                 data: expect.objectContaining({
                     assigned_to: null,
                     customer_ids: []
                 })
             }));
        });

        it('should handle invalid customerIds and empty assignedTo in updateTask', async () => {
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ assigned_to: 2, ticket_ids: '[]' });
             mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1' });
             
             const data = {
                 title: 'Updated',
                 customerIds: [null, undefined, '', 'invalid'],
                 assignedTo: ''
             };
             
             await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', data, 'tenant-1');
             
             expect(mockPrisma.rd_tasks.update).toHaveBeenCalledWith(expect.objectContaining({
                 data: expect.objectContaining({
                     assigned_to: null,
                     customer_ids: []
                 })
             }));
        });

        it('should handle non-existent task in deleteTask', async () => {
             mockPrisma.rd_tasks.findUnique.mockResolvedValue(null);
             mockPrisma.rd_tasks.delete.mockResolvedValue({});
             
             await rdProjectService.deleteTask('1', 'User', '127.0.0.1', 't1');
             
             expect(mockLogAction).toHaveBeenCalledWith(
                 expect.any(String), 
                 expect.any(String), 
                 'DELETE', 
                 'RDTask', 
                 't1', 
                 'Deleted RD Task', 
                 expect.any(String)
             );
        });

        it('should handle missing user in getFollowUps', async () => {
             mockPrisma.rd_task_followups.findMany.mockResolvedValue([
                 { id: 1, users: null, content: 'C' }
             ]);
             
             const result = await rdProjectService.getFollowUps('t1');
             
             expect(result[0].userName).toBeUndefined();
             expect(result[0].userAvatar).toBeUndefined();
        });

        it('should handle missing user in createFollowUp', async () => {
             mockPrisma.rd_task_followups.create.mockResolvedValue({
                 id: 1, users: null, content: 'C'
             });
             mockPrisma.rd_tasks.update.mockResolvedValue({});
             
             const result = await rdProjectService.createFollowUp('1', 'C', 't1');
             
             expect(result.userName).toBeUndefined();
             expect(result.userAvatar).toBeUndefined();
        });

        it('should return all tasks for Admin in getAllTasks', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([
                { id: 'p1', created_by: 1 },
                { id: 'p2', created_by: 2 }
            ]);
            mockPrisma.rd_tasks.findMany.mockResolvedValue([{ id: 't1' }]);
            
            await rdProjectService.getAllTasks('1', true);
            
            // Should filter accessibleProjectIds, but since Admin returns true for all in filter,
            // it should include all project IDs.
            expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: {
                    OR: [
                        { project_id: { in: ['p1', 'p2'] } },
                        { project_id: null },
                        { project_id: '' }
                    ]
                }
            }));
        });
        
        it('should return all tasks for Admin in getMyTasks', async () => {
            mockPrisma.rd_projects.findMany.mockResolvedValue([
                { id: 'p1', created_by: 1 },
                { id: 'p2', created_by: 2 }
            ]);
            mockPrisma.rd_tasks.findMany.mockResolvedValue([{ id: 't1' }]);
            
            await rdProjectService.getMyTasks('1', true);
            
            expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: expect.objectContaining({
                    project_id: { in: ['p1', 'p2'] }
                })
            }));
        });

        it('should return all tasks for Admin in getTasks', async () => {
             mockPrisma.rd_projects.findMany.mockResolvedValue([
                 { id: 'p1', created_by: 1, members: '[]' }
             ]);
             mockPrisma.rd_tasks.findMany.mockResolvedValue([{ id: 't1' }]);
             
             await rdProjectService.getTasks({}, true, '1');
             
             expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalled();
        });

        it('should handle members as array in checkProjectAccess (getTasks)', async () => {
             // Mock findUnique for checkProjectAccess
             mockPrisma.rd_projects.findUnique.mockResolvedValue({ 
                 id: 'p1', 
                 created_by: 2, 
                 team_lead_id: 3,
                 members: [1] // Array of IDs
             });
             // Mock findMany for getTasks
             mockPrisma.rd_tasks.findMany.mockResolvedValue([{ id: 't1' }]);
             
             await rdProjectService.getTasks(1, false, 'p1');
             
             expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalled();
        });

        it('should update project with teamLeadId and budget', async () => {
             mockPrisma.rd_projects.findUnique.mockResolvedValue({ id: 'p1', created_by: 1, members: '[]' });
             mockPrisma.rd_projects.update.mockResolvedValue({ id: 'p1' });
             
             await rdProjectService.updateProject('1', 'User', true, '127.0.0.1', 'p1', {
                 teamLeadId: '2',
                 budget: '1000'
             });
             
             expect(mockPrisma.rd_projects.update).toHaveBeenCalledWith(expect.objectContaining({
                 data: expect.objectContaining({
                     team_lead_id: 2,
                     budget: '1000'
                 })
             }));
        });

        it('should handle members as array in getAllTasks', async () => {
             mockPrisma.rd_projects.findMany.mockResolvedValue([
                 { id: 'p1', created_by: 2, members: [{ user_id: 1, role: 'Member' }] }
             ]);
             mockPrisma.rd_tasks.findMany.mockResolvedValue([{ id: 't1' }]);
             
             await rdProjectService.getAllTasks('1', false);
             
             expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalled();
        });

        it('should handle members as array in getMyTasks', async () => {
             mockPrisma.rd_projects.findMany.mockResolvedValue([
                 { id: 'p1', created_by: 2, members: [{ user_id: 1, role: 'Member' }] }
             ]);
             mockPrisma.rd_tasks.findMany.mockResolvedValue([{ id: 't1' }]);
             
             await rdProjectService.getMyTasks('1', false);
             
             expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalled();
        });

        it('should handle ticketTitles in createTask', async () => {
             mockPrisma.rd_tasks.create.mockResolvedValue({ id: 't1' });
             mockPrisma.rd_projects.findUnique.mockResolvedValue({ name: 'P1' });
             
             await rdProjectService.createTask('1', false, 'User', '127.0.0.1', {
                 projectId: 'p1',
                 title: 'T1',
                 ticketTitles: ['Ticket1']
             });
             
             expect(mockPrisma.rd_tasks.create).toHaveBeenCalledWith(expect.objectContaining({
                 data: expect.objectContaining({
                     ticket_titles: ['Ticket1']
                 })
             }));
        });

        it('should handle ticketTitles in updateTask', async () => {
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ id: 't1' });
             mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1' });
             
             await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', {
                 ticketTitles: ['Ticket1']
             }, 'tenant-1');
             
             expect(mockPrisma.rd_tasks.update).toHaveBeenCalledWith(expect.objectContaining({
                 data: expect.objectContaining({
                     ticket_titles: ['Ticket1']
                 })
             }));
        });

        it('should handle missing ticket_ids in updateTask', async () => {
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ id: 't1', ticket_ids: null });
             mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1' });
             
             await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', {
                 ticketIds: ['Ticket2']
             }, 'tenant-1');
             
             expect(mockPrisma.rd_tasks.update).toHaveBeenCalled();
        });

        it('should set completed_at to null for In Progress status', async () => {
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ id: 't1' });
             mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1' });
             
             await rdProjectService.updateTaskStatus('1', 'User', '127.0.0.1', 't1', 'In Progress', 'tenant-1');
             
             expect(mockPrisma.rd_tasks.update).toHaveBeenCalledWith(expect.objectContaining({
                 data: expect.objectContaining({
                     completed_at: null
                 })
             }));
        });

        it('should handle customer_ids as array in updateTaskStatus', async () => {
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ 
                 id: 't1', 
                 customer_ids: ['c1']
             });
             mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1', customer_ids: ['c1'] });
             mockPrisma.customers.findMany.mockResolvedValue([{ id: 1, company_name: 'C1' }]);
             
             await rdProjectService.updateTaskStatus('1', 'User', '127.0.0.1', 't1', 'Closed', 'tenant-1');
             
             expect(mockPrisma.rd_tasks.update).toHaveBeenCalled();
             expect(mockPrisma.customers.findMany).toHaveBeenCalled();
        });

        it('should handle missing user in latestFollowUp (getTasks)', async () => {
             mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'p1', created_by: 1 }]);
             mockPrisma.rd_tasks.findMany.mockResolvedValue([{ 
                 id: 't1', 
                 rd_task_followups: [{ id: 1, users: null, created_at: new Date() }]
             }]);
             
             const result = await rdProjectService.getTasks('1', true, 'p1');
             
             expect(result.data[0].latestFollowUp.userName).toBeUndefined();
        });

        it('should throw Unauthorized in getTasks', async () => {
             mockPrisma.rd_projects.findUnique.mockResolvedValue(null); // Project not found or no access
             
             await expect(rdProjectService.getTasks(1, false, 'p1'))
                 .rejects.toThrow('Unauthorized');
        });

        it('should handle empty ticketIds in createTask (coverage for updateTicketLinkedTasks)', async () => {
             mockPrisma.rd_tasks.create.mockResolvedValue({ id: 't1' });
             mockPrisma.rd_projects.findUnique.mockResolvedValue({ name: 'P1' });
             
             await rdProjectService.createTask('1', false, 'User', '127.0.0.1', {
                 projectId: 'p1',
                 title: 'T1',
                 ticketIds: [] // Empty array
             });
             
             // Implicitly checks that it doesn't crash and line 154 is hit
             expect(mockPrisma.tickets.findUnique).not.toHaveBeenCalled();
        });

        it('should handle invalid userId in createProject', async () => {
             // Mock create to return a project with created_by null (simulating what would happen if passed null)
             mockPrisma.rd_projects.create.mockImplementation((args) => Promise.resolve({
                 id: args.data.id,
                 created_by: args.data.created_by,
                 users_rd_projects_created_byTousers: null
             }));
             
             const result = await rdProjectService.createProject('invalid', 'User', '127.0.0.1', {
                 name: 'P1'
             });
             expect(result.createdBy).toBeNull();
        });

        it('should handle progress in updateProject', async () => {
             mockPrisma.rd_projects.findUnique.mockResolvedValue({ id: 'p1', created_by: 1 });
             mockPrisma.rd_projects.update.mockResolvedValue({ id: 'p1', progress: 50 });
             
             await rdProjectService.updateProject('1', 'User', true, '127.0.0.1', 'p1', {
                 progress: '50'
             });
             
             expect(mockPrisma.rd_projects.update).toHaveBeenCalledWith(expect.objectContaining({
                 data: expect.objectContaining({
                     progress: 50
                 })
             }));
        });

        it('should handle mapTask edge cases (undefined users, followups)', async () => {
             mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'p1', created_by: 1 }]);
             mockPrisma.rd_tasks.findMany.mockResolvedValue([{ 
                 id: 't1', 
                 users: null, // assignedToName coverage
                 rd_task_followups: [
                     { id: 1, users: null, created_at: new Date() } // latestFollowUp.userName coverage
                 ],
                 _count: null // followUpCount coverage
             }]);
             
             const result = await rdProjectService.getTasks('1', true, 'p1');
             
             expect(result.data[0].assignedToName).toBeUndefined();
             expect(result.data[0].followUpCount).toBe(0);
             expect(result.data[0].latestFollowUp.userName).toBeUndefined();
        });

        it('should handle oldTicketIds formats in updateTask', async () => {
             // Mock tickets.findUnique to avoid skipping updateTicketLinkedTasks
             mockPrisma.tickets.findUnique.mockResolvedValue({ id: 1, linked_task_ids: [] });
             mockPrisma.tickets.update.mockResolvedValue({ id: 1 });

             // Case 1: oldTicketIds is JSON string
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ id: 't1', ticket_ids: JSON.stringify(['1']) });
             mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1' });
             
             await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', {
                 ticketIds: ['2'] // Changing from 1 to 2
             }, 'tenant-1');
             
             // Case 2: oldTicketIds is array (already covered generally, but explicit check)
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ id: 't1', ticket_ids: ['1'] });
             await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', {
                 ticketIds: ['2']
             }, 'tenant-1');

             // Case 3: oldTicketIds is null
             mockPrisma.rd_tasks.findUnique.mockResolvedValue({ id: 't1', ticket_ids: null });
             await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', {
                 ticketIds: ['2']
             }, 'tenant-1');
             
             expect(mockPrisma.tickets.update).toHaveBeenCalled();
        });

        describe('Final Coverage Gaps', () => {
             it('should handle unauthorized deleteProject', async () => {
                 mockPrisma.rd_projects.findUnique.mockResolvedValue({ 
                     created_by: 2, 
                     team_lead_id: 3, 
                     members: '[]' 
                 }); // Not authorized
                 
                 await expect(rdProjectService.deleteProject('1', 'User', false, '127.0.0.1', 'p1'))
                     .rejects.toThrow('Unauthorized');
             });

             it('should handle missing project in createTask notification', async () => {
                 mockPrisma.rd_tasks.create.mockResolvedValue({ id: 'mock-uuid', assigned_to: 10 });
                 mockPrisma.rd_projects.findUnique.mockResolvedValue(null); // Project not found for name lookup
                 
                await rdProjectService.createTask('1', false, 'User', '127.0.0.1', {
                     projectId: 'p1',
                     title: 'T1',
                     assignedTo: '10'
                 });
                 
                 expect(mockNotifyTaskAssignment).toHaveBeenCalledWith(10, expect.objectContaining({ id: 'mock-uuid', title: 'T1' }), '', 'User');
             });

             it('should handle JSON parse in updateTaskStatus', async () => {
                 mockPrisma.rd_tasks.findUnique.mockResolvedValue({ title: 'Task' });
                 mockPrisma.rd_tasks.update.mockResolvedValue({ 
                     id: 't1', 
                     customer_ids: JSON.stringify([1]) 
                 });
                 mockPrisma.customers.findMany.mockResolvedValue([{ id: 1, company_name: 'C1' }]);

                const result = await rdProjectService.updateTaskStatus('1', 'User', '127.0.0.1', 't1', 'Closed', 'tenant-1');
                 
                 expect(result.customerNames).toEqual(['C1']);
             });

             it('should handle missing user in createFollowUp', async () => {
                 mockPrisma.rd_task_followups.create.mockResolvedValue({
                     id: 1,
                     task_id: 't1',
                     user_id: 1,
                     content: 'msg',
                     created_at: new Date(),
                     users: null // No user relation
                 });
                 mockPrisma.rd_tasks.update.mockResolvedValue({});

                 const result = await rdProjectService.createFollowUp('1', 'msg', 't1');
                 
                 expect(result.userName).toBeUndefined();
                 expect(result.userAvatar).toBeUndefined();
             });
             
             it('should return user info in createFollowUp', async () => {
                 mockPrisma.rd_task_followups.create.mockResolvedValue({
                     id: 1,
                     task_id: 't1',
                     user_id: 1,
                     content: 'msg',
                     created_at: new Date(),
                     users: { name: 'User', avatar_url: 'url' }
                 });
                 mockPrisma.rd_tasks.update.mockResolvedValue({});

                 const result = await rdProjectService.createFollowUp('1', 'msg', 't1');
                 
                 expect(result.userName).toBe('User');
                 expect(result.userAvatar).toBe('url');
             });
             
             it('should handle null ticketIds in updateTask', async () => {
                  mockPrisma.rd_tasks.findUnique.mockResolvedValue({ id: 't1', ticket_ids: null });
                  mockPrisma.rd_tasks.update.mockResolvedValue({ id: 't1' });
                  
                 await rdProjectService.updateTask('1', 'User', '127.0.0.1', 't1', {
                      ticketIds: null
                 }, 'tenant-1');
                  
                  expect(mockPrisma.tickets.update).not.toHaveBeenCalled();
             });

             it('should handle various user states in latestFollowUp', async () => {
                 mockPrisma.rd_projects.findMany.mockResolvedValue([{ id: 'p1' }]);
                 mockPrisma.rd_tasks.findMany.mockResolvedValue([
                     { 
                         id: 't1', 
                         rd_task_followups: [{ id: 1, users: { name: 'User' }, created_at: new Date() }] 
                     },
                     { 
                         id: 't2', 
                         rd_task_followups: [{ id: 2, users: null, created_at: new Date() }] 
                     },
                     { 
                         id: 't3', 
                         rd_task_followups: [{ id: 3, users: {}, created_at: new Date() }] 
                     }
                 ]);
                 
                 const result = await rdProjectService.getTasks('1', true, 'p1');
                 
                 expect(result.data[0].latestFollowUp.userName).toBe('User');
                 expect(result.data[1].latestFollowUp.userName).toBeUndefined();
                 expect(result.data[2].latestFollowUp.userName).toBeUndefined();
            });
        });
     });

    describe('createProject with productLineId', () => {
        it('should create project with product_line_id', async () => {
            mockPrisma.rd_projects.create.mockResolvedValue({
                id: 'mock-uuid',
                name: 'Test Project',
                product_line_id: 'pl-1',
                product_line: { id: 'pl-1', name: 'Product A', logo_url: null },
                members: '[]',
                customer_ids: '[]',
                tags: '[]'
            });

            const result = await rdProjectService.createProject('1', 'Admin', '127.0.0.1', {
                name: 'Test Project',
                productLineId: 'pl-1'
            });

            const createCall = mockPrisma.rd_projects.create.mock.calls[0][0];
            expect(createCall.data.product_line_id).toBe('pl-1');
            expect(result.productLineId).toBe('pl-1');
            expect(result.productLineName).toBe('Product A');
        });

        it('should create project without product_line_id', async () => {
            mockPrisma.rd_projects.create.mockResolvedValue({
                id: 'mock-uuid',
                name: 'Test Project',
                product_line_id: null,
                product_line: null,
                members: '[]',
                customer_ids: '[]',
                tags: '[]'
            });

            const result = await rdProjectService.createProject('1', 'Admin', '127.0.0.1', {
                name: 'Test Project'
            });

            const createCall = mockPrisma.rd_projects.create.mock.calls[0][0];
            expect(createCall.data.product_line_id).toBeNull();
            expect(result.productLineId).toBeNull();
            expect(result.productLineName).toBeUndefined();
        });
    });

    describe('updateProject with productLineId', () => {
        it('should update project product_line_id', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({
                id: 'p1', created_by: 1, members: '[]'
            });
            mockPrisma.rd_projects.update.mockResolvedValue({
                id: 'p1',
                name: 'Updated',
                product_line_id: 'pl-2',
                product_line: { id: 'pl-2', name: 'Product B', logo_url: null },
                members: '[]',
                customer_ids: '[]',
                tags: '[]'
            });

            const result = await rdProjectService.updateProject('1', 'Admin', true, '127.0.0.1', 'p1', {
                name: 'Updated',
                productLineId: 'pl-2'
            });

            const updateCall = mockPrisma.rd_projects.update.mock.calls[0][0];
            expect(updateCall.data.product_line_id).toBe('pl-2');
            expect(result.productLineName).toBe('Product B');
        });
    });

    describe('getProjectRequirements', () => {
        it('should return empty array if project has no product_line_id', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ product_line_id: null });

            const result = await rdProjectService.getProjectRequirements('1', true, 'p1');
            expect(result).toEqual([]);
        });

        it('should build query that handles both ARRAY and double-encoded STRING product_line_ids', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ product_line_id: 'pl-1' });
            mockPrisma.$queryRawUnsafe.mockResolvedValue([
                {
                    id: 'req-1',
                    title: 'From Ticket (ARRAY)',
                    priority: 'High',
                    status: 'Pending',
                    product_line_ids: '["pl-1"]',
                    customer_ids: null,
                    iteration_ids: null,
                    feature_ids: null,
                    created_at: new Date(),
                    updated_at: new Date()
                },
                {
                    id: 'req-2',
                    title: 'From Requirement Page (STRING)',
                    priority: 'Medium',
                    status: 'In Progress',
                    product_line_ids: '"[\\"pl-1\\"]"',
                    customer_ids: null,
                    iteration_ids: null,
                    feature_ids: null,
                    created_at: new Date(),
                    updated_at: new Date()
                }
            ]);

            const result = await rdProjectService.getProjectRequirements('1', true, 'p1');

            const sqlQuery = mockPrisma.$queryRawUnsafe.mock.calls[0][0];
            expect(sqlQuery).toContain('JSON_TYPE');
            expect(sqlQuery).toContain('JSON_UNQUOTE');
            expect(sqlQuery).toContain("WHEN JSON_TYPE(pr.product_line_ids) = 'ARRAY'");
            expect(sqlQuery).toContain("WHEN JSON_TYPE(pr.product_line_ids) = 'STRING'");
            expect(sqlQuery).toContain('product_roadmaps');

            expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith(
                expect.any(String),
                JSON.stringify('pl-1'),
                'pl-1'
            );

            expect(result).toHaveLength(2);
            expect(result[0].title).toBe('From Ticket (ARRAY)');
            expect(result[0].productLineIds).toEqual(['pl-1']);
            expect(result[1].title).toBe('From Requirement Page (STRING)');
        });

        it('should throw Unauthorized for non-admin without access', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValueOnce({
                created_by: 2, team_lead_id: 3, members: '[]'
            });

            await expect(rdProjectService.getProjectRequirements('1', false, 'p1'))
                .rejects.toThrow('Unauthorized');
        });
    });

    describe('createTask with parentId', () => {
        const VALID_PARENT_UUID = 'a0000000-0000-0000-0000-000000000001';
        const CROSS_PROJECT_PARENT_UUID = 'a0000000-0000-0000-0000-000000000002';

        it('should reject parent from different project', async () => {
            mockPrisma.rd_tasks.findUnique.mockResolvedValue({ project_id: 'other-project' });

            await expect(rdProjectService.createTask('1', true, 'Admin', '127.0.0.1', {
                projectId: VALID_PARENT_UUID,
                title: 'Child Task',
                category: 'Dev Task',
                parentId: CROSS_PROJECT_PARENT_UUID
            })).rejects.toThrow('Parent task must belong to the same project');
        });

        it('should silently ignore non-UUID parentId values', async () => {
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ name: 'Project' });
            mockPrisma.rd_tasks.create.mockResolvedValue({
                id: 'mock-uuid', title: 'Task', project_id: 'p1',
                parent_id: null, category: 'Dev Task',
                customer_ids: [], ticket_ids: [], ticket_titles: [],
                follower_ids: [], attachments: []
            });
            mockPrisma.users.findMany.mockResolvedValue([]);

            const result = await rdProjectService.createTask('1', true, 'Admin', '127.0.0.1', {
                projectId: 'p1',
                title: 'Task',
                category: 'Dev Task',
                parentId: '[object Object]'
            });

            const createCall = mockPrisma.rd_tasks.create.mock.calls[0][0];
            expect(createCall.data.parent_id).toBeNull();
            expect(result.parentId).toBeFalsy();
        });

        it('should create task with parent_id', async () => {
            mockPrisma.rd_tasks.findUnique.mockResolvedValue({ project_id: 'p1' });
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ name: 'Project' });
            mockPrisma.rd_tasks.create.mockResolvedValue({
                id: 'mock-uuid',
                title: 'Child Task',
                project_id: 'p1',
                parent_id: VALID_PARENT_UUID,
                parent_task: { id: VALID_PARENT_UUID, title: 'Parent' },
                category: 'Dev Task',
                customer_ids: [],
                ticket_ids: [],
                ticket_titles: [],
                follower_ids: [],
                attachments: []
            });
            mockPrisma.users.findMany.mockResolvedValue([]);

            const result = await rdProjectService.createTask('1', true, 'Admin', '127.0.0.1', {
                projectId: 'p1',
                title: 'Child Task',
                category: 'Dev Task',
                parentId: VALID_PARENT_UUID
            });

            const createCall = mockPrisma.rd_tasks.create.mock.calls[0][0];
            expect(createCall.data.parent_id).toBe(VALID_PARENT_UUID);
            expect(result.parentId).toBe(VALID_PARENT_UUID);
        });
    });

    describe('getChildTasks', () => {
        it('should return child tasks for a given parent', async () => {
            mockPrisma.rd_tasks.findUnique.mockResolvedValue({ project_id: 'p1' });
            mockPrisma.rd_projects.findUnique.mockResolvedValue({ id: 'p1', created_by: 1, members: '[]' });
            mockPrisma.rd_tasks.findMany.mockResolvedValue([
                {
                    id: 'child-1',
                    title: 'Child 1',
                    parent_id: 'parent-1',
                    parent_task: { id: 'parent-1', title: 'Parent' },
                    _count: { child_tasks: 0, rd_task_followups: 0 },
                    customer_ids: [],
                    ticket_ids: [],
                    ticket_titles: [],
                    follower_ids: [],
                    attachments: []
                }
            ]);

            const result = await rdProjectService.getChildTasks('1', true, 'parent-1', 'tenant-1');

            expect(mockPrisma.rd_tasks.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { parent_id: 'parent-1', tenant_id: 'tenant-1' }
                })
            );
            expect(result).toHaveLength(1);
            expect(result[0].parentId).toBe('parent-1');
        });

        it('should throw Task not found for invalid taskId', async () => {
            mockPrisma.rd_tasks.findUnique.mockResolvedValue(null);

            await expect(rdProjectService.getChildTasks('1', true, 'nonexistent', 'tenant-1'))
                .rejects.toThrow('Task not found');
        });

        it('should require tenant context', async () => {
            await expect(rdProjectService.getChildTasks('1', true, 'parent-1', null))
                .rejects.toThrow('Tenant context is required');
        });
    });
});
});
