import { jest } from '@jest/globals';

const mockPrisma = {
    deployment_records: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
    },
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({
    default: mockPrisma,
}));

const {
    getDeploymentRecordsByProject,
    getDeploymentRecordById,
    createDeploymentRecord,
    updateDeploymentRecord,
    deleteDeploymentRecord,
} = await import('./deploymentRecord.service.js');

describe('Deployment Record Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getDeploymentRecordsByProject', () => {
        test('should return formatted records', async () => {
            const mockRecords = [
                {
                    id: 1,
                    project_id: 101,
                    environment: 'Production',
                    date: new Date('2023-01-01'),
                    members: ['Alice', 'Bob'],
                    comments: 'Initial deploy',
                    created_at: new Date(),
                    updated_at: new Date(),
                },
            ];
            mockPrisma.deployment_records.findMany.mockResolvedValue(mockRecords);

            const result = await getDeploymentRecordsByProject(101);

            expect(mockPrisma.deployment_records.findMany).toHaveBeenCalledWith({
                where: { project_id: 101 },
                orderBy: [{ date: 'desc' }, { created_at: 'desc' }],
            });
            expect(result).toHaveLength(1);
            expect(result[0].environment).toBe('Production');
            expect(result[0].members).toEqual(['Alice', 'Bob']);
        });

        test('should handle null fields in formatting', async () => {
            const mockRecords = [
                {
                    id: 2,
                    project_id: 101,
                    environment: 'Staging',
                    date: null,
                    members: null,
                    comments: null,
                    created_at: new Date(),
                    updated_at: new Date(),
                },
            ];
            mockPrisma.deployment_records.findMany.mockResolvedValue(mockRecords);

            const result = await getDeploymentRecordsByProject(101);

            expect(result[0].date).toBeNull();
            expect(result[0].members).toEqual([]);
            expect(result[0].comments).toBe('');
        });
    });

    describe('getDeploymentRecordById', () => {
        test('should return formatted record if found', async () => {
            const mockRecord = {
                id: 1,
                project_id: 101,
                environment: 'Production',
                date: new Date('2023-01-01'),
                members: ['Alice'],
                comments: 'Test',
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.deployment_records.findUnique.mockResolvedValue(mockRecord);

            const result = await getDeploymentRecordById(1);

            expect(mockPrisma.deployment_records.findUnique).toHaveBeenCalledWith({
                where: { id: 1 },
            });
            expect(result.id).toBe('1');
        });

        test('should throw error if not found', async () => {
            mockPrisma.deployment_records.findUnique.mockResolvedValue(null);

            await expect(getDeploymentRecordById(999)).rejects.toThrow('Deployment record not found');
        });
    });

    describe('createDeploymentRecord', () => {
        test('should create and return formatted record', async () => {
            const inputData = {
                projectId: '101',
                environment: 'Production',
                date: '2023-01-01',
                members: ['Alice'],
                comments: 'Deploy',
            };
            const mockCreated = {
                id: 1,
                project_id: 101,
                environment: 'Production',
                date: new Date('2023-01-01'),
                members: ['Alice'],
                comments: 'Deploy',
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.deployment_records.create.mockResolvedValue(mockCreated);

            const result = await createDeploymentRecord(inputData);

            expect(mockPrisma.deployment_records.create).toHaveBeenCalledWith({
                data: {
                    project_id: 101,
                    environment: 'Production',
                    date: new Date('2023-01-01'),
                    members: ['Alice'],
                    comments: 'Deploy',
                },
            });
            expect(result.environment).toBe('Production');
        });

        test('should handle optional fields during creation', async () => {
            const inputData = {
                projectId: '101',
                environment: 'Staging',
            };
            const mockCreated = {
                id: 2,
                project_id: 101,
                environment: 'Staging',
                date: null,
                members: [],
                comments: '',
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.deployment_records.create.mockResolvedValue(mockCreated);

            await createDeploymentRecord(inputData);

            expect(mockPrisma.deployment_records.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    environment: 'Staging',
                    date: null,
                    members: [],
                    comments: '',
                })
            }));
        });
    });

    describe('updateDeploymentRecord', () => {
        test('should update fields and return formatted record', async () => {
            const updateData = {
                environment: 'Prod',
                date: '2023-02-01',
                members: ['Bob'],
                comments: 'Updated',
            };
            const mockUpdated = {
                id: 1,
                project_id: 101,
                environment: 'Prod',
                date: new Date('2023-02-01'),
                members: ['Bob'],
                comments: 'Updated',
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.deployment_records.update.mockResolvedValue(mockUpdated);

            const _result = await updateDeploymentRecord(1, updateData);

            expect(mockPrisma.deployment_records.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    environment: 'Prod',
                    date: new Date('2023-02-01'),
                    members: ['Bob'],
                    comments: 'Updated',
                },
            });
        });

        test('should update specific fields only', async () => {
             const updateData = {
                environment: 'Pre-Prod',
            };
            const mockUpdated = {
                id: 1,
                project_id: 101,
                environment: 'Pre-Prod',
                date: new Date('2023-01-01'),
                members: ['Alice'],
                comments: 'Test',
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.deployment_records.update.mockResolvedValue(mockUpdated);

            await updateDeploymentRecord(1, updateData);

            expect(mockPrisma.deployment_records.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    environment: 'Pre-Prod',
                },
            });
        });

        test('should clear optional fields', async () => {
             const updateData = {
                date: null,
                members: null,
                comments: null,
            };
            // Note: service uses "date ? ... : null", "members || []", "comments || ''"
            // For update: 
            // if (date !== undefined) updateData.date = date ? new Date(date) : null;
            // if (members !== undefined) updateData.members = members || [];
            // if (comments !== undefined) updateData.comments = comments || '';

            const mockUpdated = {
                id: 1,
                project_id: 101,
                environment: 'Prod',
                date: null,
                members: [],
                comments: '',
                created_at: new Date(),
                updated_at: new Date(),
            };
            mockPrisma.deployment_records.update.mockResolvedValue(mockUpdated);

            await updateDeploymentRecord(1, updateData);

            expect(mockPrisma.deployment_records.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    date: null,
                    members: [],
                    comments: '',
                },
            });
        });
    });

    describe('deleteDeploymentRecord', () => {
        test('should delete record if found', async () => {
            mockPrisma.deployment_records.findUnique.mockResolvedValue({ id: 1 });
            mockPrisma.deployment_records.delete.mockResolvedValue({ id: 1 });

            const result = await deleteDeploymentRecord(1);

            expect(mockPrisma.deployment_records.findUnique).toHaveBeenCalledWith({
                where: { id: 1 },
            });
            expect(mockPrisma.deployment_records.delete).toHaveBeenCalledWith({
                where: { id: 1 },
            });
            expect(result).toEqual({ message: 'Deployment record deleted successfully' });
        });

        test('should throw error if record to delete not found', async () => {
             mockPrisma.deployment_records.findUnique.mockResolvedValue(null);

             await expect(deleteDeploymentRecord(999)).rejects.toThrow('Deployment record not found');
             
             expect(mockPrisma.deployment_records.delete).not.toHaveBeenCalled();
        });
    });
});
