import { jest } from '@jest/globals';

const mockPrisma = {
    job_postings: {
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
    },
};

const mockLogAction = jest.fn();

jest.unstable_mockModule('../../../utils/prisma.js', () => ({
    default: mockPrisma,
}));

jest.unstable_mockModule('../../../auditService.js', () => ({
    logAction: mockLogAction,
}));

const { getJobs, createJob, updateJob, deleteJob } = await import('./job.service.js');

describe('Job Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getJobs', () => {
        test('should return formatted jobs', async () => {
            const mockJobs = [{
                id: 1,
                title: 'Dev',
                department: 'IT',
                location: 'Remote',
                type: 'Full_time',
                description: 'Desc',
                requirements: 'Reqs',
                posted_date: new Date('2023-01-01'),
                status: 'Open'
            }];

            mockPrisma.job_postings.findMany.mockResolvedValue(mockJobs);

            const result = await getJobs();

            expect(mockPrisma.job_postings.findMany).toHaveBeenCalledWith({
                orderBy: [
                    { status: 'asc' },
                    { posted_date: 'desc' }
                ]
            });

            expect(result).toHaveLength(1);
            expect(result[0]).toMatchObject({
                id: 1,
                title: 'Dev',
                type: 'Full_time', // Note: Service maps type but the map logic handles 'Full-time' -> 'Full_time' on input, output map is simpler
                postedDate: expect.any(Date)
            });
        });
    });

    describe('createJob', () => {
        test('should create job and log action', async () => {
            const input = {
                title: 'Dev',
                department: 'IT',
                type: 'Full-time', // Frontend format
                status: 'Open'
            };

            mockPrisma.job_postings.create.mockResolvedValue({
                id: 100,
                ...input,
                type: 'Full_time', // DB format
                posted_date: new Date()
            });

            const user = { id: 1, name: 'Test User', ip: '127.0.0.1' };
            const result = await createJob(input, user);

            expect(mockPrisma.job_postings.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    title: 'Dev',
                    type: 'Full_time', // Should be mapped
                    status: 'Open'
                })
            });

            expect(mockLogAction).toHaveBeenCalledWith(
                1, 'Test User', 'Create', 'JobPosting', '100', expect.stringContaining('Created job posting'), '127.0.0.1'
            );
            expect(result.id).toBe(100);
        });

        test('should handle invalid type and status', async () => {
            const input = {
                title: 'Dev',
                type: 'InvalidType',
                status: 'InvalidStatus'
            };

            mockPrisma.job_postings.create.mockResolvedValue({ id: 102, ...input });

            await createJob(input, { id: 1 });

            expect(mockPrisma.job_postings.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    type: 'InvalidType', // Fallback
                    status: 'InvalidStatus' // Fallback
                })
            });
        });

        test('should handle missing user', async () => {
            const input = { title: 'Dev' };
            mockPrisma.job_postings.create.mockResolvedValue({ id: 101, title: 'Dev' });

            await createJob(input, null);

            expect(mockLogAction).toHaveBeenCalledWith(
                'system', 'System', 'Create', 'JobPosting', '101', expect.any(String), undefined
            );
        });
    });

    describe('updateJob', () => {
        test('should update all fields', async () => {
            const input = {
                title: 'New Title',
                department: 'HR',
                location: 'NY',
                type: 'Contract',
                description: 'New Desc',
                requirements: 'New Reqs',
                status: 'Closed',
                postedDate: new Date('2023-02-01')
            };

            mockPrisma.job_postings.update.mockResolvedValue({ id: 1 });

            await updateJob('1', input, { id: 1 });

            expect(mockPrisma.job_postings.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    title: 'New Title',
                    department: 'HR',
                    location: 'NY',
                    type: 'Contract',
                    description: 'New Desc',
                    requirements: 'New Reqs',
                    status: 'Closed',
                    posted_date: input.postedDate
                }
            });
        });

        test('should update partial fields', async () => {
            const input = {
                title: 'New Title'
            };

            mockPrisma.job_postings.update.mockResolvedValue({ id: 1 });

            await updateJob('1', input, { id: 1 });

            expect(mockPrisma.job_postings.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: {
                    title: 'New Title'
                }
            });
        });

        test('should handle missing user', async () => {
             mockPrisma.job_postings.update.mockResolvedValue({ id: 1 });
             await updateJob(1, { title: 'T' }, null);
             expect(mockLogAction).toHaveBeenCalledWith(
                 'system', 'System', 'Update', 'JobPosting', '1', expect.any(String), undefined
             );
        });
    });

    describe('deleteJob', () => {
        test('should delete job', async () => {
            mockPrisma.job_postings.delete.mockResolvedValue({ id: 1 });

            await deleteJob('1', { id: 1 });

            expect(mockPrisma.job_postings.delete).toHaveBeenCalledWith({
                where: { id: 1 }
            });
            expect(mockLogAction).toHaveBeenCalled();
        });

        test('should handle missing user', async () => {
            mockPrisma.job_postings.delete.mockResolvedValue({ id: 1 });
            await deleteJob(1, null);
            expect(mockLogAction).toHaveBeenCalledWith(
                'system', 'System', 'Delete', 'JobPosting', '1', expect.any(String), undefined
            );
        });
    });
});
