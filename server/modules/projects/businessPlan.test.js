import { jest } from '@jest/globals';

const mockPrisma = {
    business_plan_records: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
    },
    project_checklists: {
        findUnique: jest.fn(),
    },
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({
    default: mockPrisma,
}));

const {
    getBusinessPlanRecordsByProject,
    getBusinessPlanRecordById,
    createBusinessPlanRecord,
    updateBusinessPlanRecord,
    deleteBusinessPlanRecord,
} = await import('./businessPlan.service.js');

describe('Business Plan Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getBusinessPlanRecordsByProject', () => {
        test('should return formatted records', async () => {
            const mockRecords = [
                {
                    id: 1,
                    project_id: 101,
                    stage: 'Sending_Quotes',
                    date: new Date('2023-01-01'),
                    member: 'John',
                    comments: 'Test comment',
                    created_at: new Date(),
                    updated_at: new Date(),
                },
            ];
            mockPrisma.business_plan_records.findMany.mockResolvedValue(mockRecords);

            const result = await getBusinessPlanRecordsByProject(101);

            expect(mockPrisma.business_plan_records.findMany).toHaveBeenCalledWith({
                where: { project_id: 101 },
                orderBy: [{ date: 'asc' }, { created_at: 'asc' }],
            });
            expect(result).toHaveLength(1);
            expect(result[0].stage).toBe('Sending Quotes');
        });

        test('should return formatted records with null date', async () => {
            const mockRecords = [
                {
                    id: 1,
                    project_id: 101,
                    stage: 'Sending_Quotes',
                    date: null,
                    member: 'John',
                    comments: 'Test comment',
                    created_at: new Date(),
                    updated_at: new Date(),
                },
            ];
            mockPrisma.business_plan_records.findMany.mockResolvedValue(mockRecords);

            const result = await getBusinessPlanRecordsByProject(101);

            expect(result[0].date).toBeNull();
        });
    });

    describe('getBusinessPlanRecordById', () => {
        test('should return formatted record if found', async () => {
            const mockRecord = {
                id: 1,
                project_id: 101,
                stage: 'Proposing',
                date: new Date('2023-01-01'),
                member: 'John',
                comments: 'Test',
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.business_plan_records.findUnique.mockResolvedValue(mockRecord);

            const result = await getBusinessPlanRecordById(1);

            expect(mockPrisma.business_plan_records.findUnique).toHaveBeenCalledWith({
                where: { id: 1 },
            });
            expect(result.id).toBe('1');
        });

        test('should throw error if not found', async () => {
            mockPrisma.business_plan_records.findUnique.mockResolvedValue(null);

            await expect(getBusinessPlanRecordById(999)).rejects.toThrow('Business plan record not found');
        });
    });

    describe('createBusinessPlanRecord', () => {
        test('should create and return formatted record', async () => {
            const inputData = {
                projectId: '101',
                stage: 'Sending Quotes',
                date: '2023-01-01',
                member: 'John',
                comments: 'New record',
            };
            const mockCreated = {
                id: 1,
                project_id: 101,
                stage: 'Sending_Quotes', // Mapped
                date: new Date('2023-01-01'),
                member: 'John',
                comments: 'New record',
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.business_plan_records.create.mockResolvedValue(mockCreated);

            const result = await createBusinessPlanRecord(inputData);

            expect(mockPrisma.business_plan_records.create).toHaveBeenCalledWith({
                data: {
                    project_id: 101,
                    stage: 'Sending_Quotes',
                    date: new Date('2023-01-01'),
                    member: 'John',
                    comments: 'New record',
                },
            });
            expect(result.stage).toBe('Sending Quotes');
        });

        test('should handle fallback stage mapping', async () => {
             const inputData = {
                projectId: '101',
                stage: 'Unknown Stage',
                date: '2023-01-01',
            };
             const mockCreated = {
                id: 2,
                project_id: 101,
                stage: 'Proposing', // Fallback
                date: new Date('2023-01-01'),
                member: null,
                comments: null,
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.business_plan_records.create.mockResolvedValue(mockCreated);

            const result = await createBusinessPlanRecord(inputData);

            expect(mockPrisma.business_plan_records.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    stage: 'Proposing'
                })
            }));
            expect(result.stage).toBe('Proposing');
        });
    });

    describe('updateBusinessPlanRecord', () => {
        test('should update fields and return formatted record', async () => {
            const updateData = {
                stage: 'Finalization Order',
                comments: 'Updated',
            };
            const mockUpdated = {
                id: 1,
                project_id: 101,
                stage: 'Finalization_Order',
                date: new Date('2023-01-01'),
                member: 'John',
                comments: 'Updated',
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.business_plan_records.update.mockResolvedValue(mockUpdated);

            const result = await updateBusinessPlanRecord(1, updateData);

            expect(mockPrisma.business_plan_records.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    stage: 'Finalization_Order',
                    comments: 'Updated',
                },
            });
            expect(result.stage).toBe('Finalization Order');
        });

        test('should update specific fields only', async () => {
             const updateData = {
                member: 'New Member',
                date: '2023-02-01',
            };
            const mockUpdated = {
                id: 1,
                project_id: 101,
                stage: 'Proposing',
                date: new Date('2023-02-01'),
                member: 'New Member',
                comments: null,
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.business_plan_records.update.mockResolvedValue(mockUpdated);

            await updateBusinessPlanRecord(1, updateData);

            expect(mockPrisma.business_plan_records.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    member: 'New Member',
                    date: new Date('2023-02-01'),
                },
            });
        });

        test('should clear optional fields', async () => {
             const updateData = {
                member: '',
                comments: '',
            };
            const mockUpdated = {
                id: 1,
                project_id: 101,
                stage: 'Proposing',
                date: new Date('2023-02-01'),
                member: null,
                comments: null,
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.business_plan_records.update.mockResolvedValue(mockUpdated);

            await updateBusinessPlanRecord(1, updateData);

            expect(mockPrisma.business_plan_records.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    member: null,
                    comments: null,
                },
            });
        });
    });

    describe('deleteBusinessPlanRecord', () => {
        test('should delete record', async () => {
            mockPrisma.business_plan_records.delete.mockResolvedValue({ id: 1 });

            const result = await deleteBusinessPlanRecord(1);

            expect(mockPrisma.business_plan_records.delete).toHaveBeenCalledWith({
                where: { id: 1 },
            });
            expect(result).toEqual({ success: true });
        });
    });
});
