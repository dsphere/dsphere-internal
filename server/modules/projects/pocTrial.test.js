import { jest } from '@jest/globals';

// Mock dependencies
const mockFindMany = jest.fn();
const mockFindUnique = jest.fn();
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
    default: {
        poc_trials: {
            findMany: mockFindMany,
            findUnique: mockFindUnique,
            create: mockCreate,
            update: mockUpdate,
            delete: mockDelete
        }
    }
}));

// Dynamic import
const pocTrialService = await import('./pocTrial.service.js');

describe('POC Trial Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getPOCTrialsByProject', () => {
        test('should return formatted trials', async () => {
            const mockTrials = [
                {
                    id: 1,
                    project_id: 101,
                    stage: 'Product_Introduction',
                    date: new Date('2023-01-01'),
                    members: ['user1'],
                    comments: 'Test comment',
                    created_at: new Date(),
                    updated_at: new Date()
                }
            ];
            mockFindMany.mockResolvedValue(mockTrials);

            const result = await pocTrialService.getPOCTrialsByProject(101);

            expect(mockFindMany).toHaveBeenCalledWith({
                where: { project_id: 101 },
                orderBy: [
                    { date: 'asc' },
                    { created_at: 'asc' }
                ]
            });
            expect(result).toHaveLength(1);
            expect(result[0].id).toBe('1');
            expect(result[0].stage).toBe('Product Introduction');
            expect(result[0].date).toBe('2023-01-01');
        });

        test('should handle unknown stage and null date', async () => {
            const mockTrials = [
                {
                    id: 1,
                    project_id: 101,
                    stage: 'Unknown_Stage',
                    date: null,
                    members: null,
                    comments: null,
                    created_at: new Date(),
                    updated_at: new Date()
                }
            ];
            mockFindMany.mockResolvedValue(mockTrials);

            const result = await pocTrialService.getPOCTrialsByProject(101);

            expect(result[0].stage).toBe('Unknown_Stage');
            expect(result[0].date).toBeNull();
            expect(result[0].members).toEqual([]);
            expect(result[0].comments).toBe('');
        });
    });

    describe('getPOCTrialById', () => {
        test('should return formatted trial if found', async () => {
            const mockTrial = {
                id: 1,
                project_id: 101,
                stage: 'User_Onboarding',
                date: new Date('2023-01-01'),
                created_at: new Date(),
                updated_at: new Date()
            };
            mockFindUnique.mockResolvedValue(mockTrial);

            const result = await pocTrialService.getPOCTrialById(1);

            expect(mockFindUnique).toHaveBeenCalledWith({
                where: { id: 1 }
            });
            expect(result.id).toBe('1');
            expect(result.stage).toBe('User Onboarding');
        });

        test('should throw if not found', async () => {
            mockFindUnique.mockResolvedValue(null);

            await expect(pocTrialService.getPOCTrialById(1))
                .rejects.toThrow('POC trial not found');
        });
    });

    describe('createPOCTrial', () => {
        test('should create trial with all fields', async () => {
            const input = {
                projectId: 101,
                stage: 'Deployment',
                date: '2023-01-01',
                members: ['user1'],
                comments: 'Test'
            };

            mockCreate.mockResolvedValue({
                id: 1,
                project_id: 101,
                stage: 'Deployment',
                date: new Date('2023-01-01'),
                members: ['user1'],
                comments: 'Test',
                created_at: new Date(),
                updated_at: new Date()
            });

            const result = await pocTrialService.createPOCTrial(input);

            expect(mockCreate).toHaveBeenCalledWith({
                data: {
                    project_id: 101,
                    stage: 'Deployment',
                    date: expect.any(Date),
                    members: ['user1'],
                    comments: 'Test'
                }
            });
            expect(result.stage).toBe('Deployment');
        });

        test('should handle optional fields defaults', async () => {
            const input = {
                projectId: 101,
                stage: 'Unknown Stage'
            };

            mockCreate.mockResolvedValue({
                id: 1,
                project_id: 101,
                stage: 'Product_Introduction',
                date: null,
                members: [],
                comments: '',
                created_at: new Date(),
                updated_at: new Date()
            });

            await pocTrialService.createPOCTrial(input);

            expect(mockCreate).toHaveBeenCalledWith({
                data: {
                    project_id: 101,
                    stage: 'Product_Introduction', // Default mapping
                    date: null,
                    members: [],
                    comments: ''
                }
            });
        });
    });

    describe('updatePOCTrial', () => {
        test('should update provided fields', async () => {
            const updateData = {
                stage: 'Evaluation Review',
                date: '2023-02-01',
                members: ['user2'],
                comments: 'Updated'
            };

            mockUpdate.mockResolvedValue({
                id: 1,
                project_id: 101,
                stage: 'Evaluation_Review',
                date: new Date('2023-02-01'),
                members: ['user2'],
                comments: 'Updated',
                created_at: new Date(),
                updated_at: new Date()
            });

            const result = await pocTrialService.updatePOCTrial(1, updateData);

            expect(mockUpdate).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    stage: 'Evaluation_Review',
                    date: expect.any(Date),
                    members: ['user2'],
                    comments: 'Updated'
                }
            });
            expect(result.stage).toBe('Evaluation Review');
        });

        test('should handle partial updates and nulls', async () => {
            const updateData = {
                date: null
            };

            mockUpdate.mockResolvedValue({
                id: 1,
                project_id: 101,
                stage: 'Product_Introduction',
                date: null,
                members: [],
                comments: '',
                created_at: new Date(),
                updated_at: new Date()
            });

            await pocTrialService.updatePOCTrial(1, updateData);

            expect(mockUpdate).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    date: null
                }
            });
        });

        test('should update optional fields when provided', async () => {
             const updateData = {
                members: ['u1'],
                comments: 'c1'
            };

            mockUpdate.mockResolvedValue({
                id: 1,
                project_id: 101,
                stage: 'Product_Introduction',
                date: null,
                members: ['u1'],
                comments: 'c1',
                created_at: new Date(),
                updated_at: new Date()
            });

            await pocTrialService.updatePOCTrial(1, updateData);

            expect(mockUpdate).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    members: ['u1'],
                    comments: 'c1'
                }
            });
        });

        test('should handle null optional fields in update', async () => {
             const updateData = {
                members: null,
                comments: null
            };

            mockUpdate.mockResolvedValue({
                id: 1,
                project_id: 101,
                stage: 'Product_Introduction',
                date: null,
                members: [],
                comments: '',
                created_at: new Date(),
                updated_at: new Date()
            });

            await pocTrialService.updatePOCTrial(1, updateData);

            expect(mockUpdate).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    members: [],
                    comments: ''
                }
            });
        });
    });

    describe('deletePOCTrial', () => {
        test('should delete trial if found', async () => {
            mockFindUnique.mockResolvedValue({ id: 1 });

            await pocTrialService.deletePOCTrial(1);

            expect(mockDelete).toHaveBeenCalledWith({
                where: { id: 1 }
            });
        });

        test('should throw if not found', async () => {
            mockFindUnique.mockResolvedValue(null);

            await expect(pocTrialService.deletePOCTrial(1))
                .rejects.toThrow('POC trial not found');
        });
    });
});
