import { jest } from '@jest/globals';

// Mock dependencies
const mockFindMany = jest.fn();
const mockFindUnique = jest.fn();
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
    default: {
        project_schedule_events: {
            findMany: mockFindMany,
            findUnique: mockFindUnique,
            create: mockCreate,
            update: mockUpdate,
            delete: mockDelete
        }
    }
}));

// Dynamic import
const scheduleEventService = await import('./scheduleEvent.service.js');

describe('Schedule Event Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getScheduleEventsByProject', () => {
        test('should return formatted events', async () => {
            const mockEvents = [
                {
                    id: 1,
                    project_id: 101,
                    title: 'Meeting',
                    type: 'Meeting',
                    start_date: new Date('2023-01-01'),
                    end_date: new Date('2023-01-01'),
                    description: 'Desc',
                    created_at: new Date(),
                    updated_at: new Date()
                }
            ];
            mockFindMany.mockResolvedValue(mockEvents);

            const result = await scheduleEventService.getScheduleEventsByProject(101);

            expect(mockFindMany).toHaveBeenCalledWith({
                where: { project_id: 101 },
                orderBy: [
                    { start_date: 'asc' },
                    { created_at: 'desc' }
                ]
            });
            expect(result[0].id).toBe('1');
            expect(result[0].start_date).toBe('2023-01-01');
        });

        test('should handle null dates and description', async () => {
            const mockEvents = [
                {
                    id: 1,
                    project_id: 101,
                    title: 'Meeting',
                    type: 'Meeting',
                    start_date: null,
                    end_date: null,
                    description: null,
                    created_at: new Date(),
                    updated_at: new Date()
                }
            ];
            mockFindMany.mockResolvedValue(mockEvents);

            const result = await scheduleEventService.getScheduleEventsByProject(101);

            expect(result[0].start_date).toBeNull();
            expect(result[0].end_date).toBeNull();
            expect(result[0].description).toBe('');
        });
    });

    describe('getScheduleEventById', () => {
        test('should return formatted event if found', async () => {
            mockFindUnique.mockResolvedValue({
                id: 1,
                project_id: 101,
                title: 'Meeting',
                type: 'Meeting',
                start_date: new Date('2023-01-01'),
                created_at: new Date(),
                updated_at: new Date()
            });

            const result = await scheduleEventService.getScheduleEventById(1);

            expect(result.id).toBe('1');
        });

        test('should throw if not found', async () => {
            mockFindUnique.mockResolvedValue(null);

            await expect(scheduleEventService.getScheduleEventById(1))
                .rejects.toThrow('Schedule event not found');
        });
    });

    describe('createScheduleEvent', () => {
        test('should create event with all fields', async () => {
            const input = {
                projectId: 101,
                title: 'Meeting',
                type: 'Meeting',
                start_date: '2023-01-01',
                end_date: '2023-01-02',
                description: 'Desc'
            };

            mockCreate.mockResolvedValue({
                id: 1,
                project_id: 101,
                title: 'Meeting',
                type: 'Meeting',
                start_date: new Date('2023-01-01'),
                end_date: new Date('2023-01-02'),
                description: 'Desc',
                created_at: new Date(),
                updated_at: new Date()
            });

            const result = await scheduleEventService.createScheduleEvent(input);

            expect(mockCreate).toHaveBeenCalledWith({
                data: {
                    project_id: 101,
                    title: 'Meeting',
                    type: 'Meeting',
                    start_date: expect.any(Date),
                    end_date: expect.any(Date),
                    description: 'Desc'
                }
            });
            expect(result.title).toBe('Meeting');
        });

        test('should handle optional fields defaults', async () => {
            const input = {
                projectId: 101,
                title: 'Meeting',
                start_date: '2023-01-01'
            };

            mockCreate.mockResolvedValue({
                id: 1,
                project_id: 101,
                title: 'Meeting',
                type: 'Other',
                start_date: new Date('2023-01-01'),
                end_date: null,
                description: '',
                created_at: new Date(),
                updated_at: new Date()
            });

            await scheduleEventService.createScheduleEvent(input);

            expect(mockCreate).toHaveBeenCalledWith({
                data: {
                    project_id: 101,
                    title: 'Meeting',
                    type: 'Other',
                    start_date: expect.any(Date),
                    end_date: null,
                    description: ''
                }
            });
        });
    });

    describe('updateScheduleEvent', () => {
        test('should update provided fields', async () => {
            const updateData = {
                title: 'Updated',
                type: 'Updated Type',
                start_date: '2023-02-01',
                end_date: '2023-02-02',
                description: 'Updated Desc'
            };

            mockUpdate.mockResolvedValue({
                id: 1,
                project_id: 101,
                title: 'Updated',
                type: 'Updated Type',
                start_date: new Date('2023-02-01'),
                end_date: new Date('2023-02-02'),
                description: 'Updated Desc',
                created_at: new Date(),
                updated_at: new Date()
            });

            const result = await scheduleEventService.updateScheduleEvent(1, updateData);

            expect(mockUpdate).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    title: 'Updated',
                    type: 'Updated Type',
                    start_date: expect.any(Date),
                    end_date: expect.any(Date),
                    description: 'Updated Desc'
                }
            });
            expect(result.title).toBe('Updated');
        });

        test('should handle partial updates and nulls', async () => {
            const updateData = {
                end_date: null,
                description: null
            };

            mockUpdate.mockResolvedValue({
                id: 1,
                project_id: 101,
                title: 'Meeting',
                type: 'Meeting',
                start_date: new Date('2023-01-01'),
                end_date: null,
                description: '',
                created_at: new Date(),
                updated_at: new Date()
            });

            await scheduleEventService.updateScheduleEvent(1, updateData);

            expect(mockUpdate).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    end_date: null,
                    description: ''
                }
            });
        });
    });

    describe('deleteScheduleEvent', () => {
        test('should delete event if found', async () => {
            mockFindUnique.mockResolvedValue({ id: 1 });

            await scheduleEventService.deleteScheduleEvent(1);

            expect(mockDelete).toHaveBeenCalledWith({
                where: { id: 1 }
            });
        });

        test('should throw if not found', async () => {
            mockFindUnique.mockResolvedValue(null);

            await expect(scheduleEventService.deleteScheduleEvent(1))
                .rejects.toThrow('Schedule event not found');
        });
    });
});
