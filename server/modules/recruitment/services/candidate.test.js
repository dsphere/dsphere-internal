
import { jest } from '@jest/globals';

const mockPrisma = {
    candidates: {
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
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

const { getCandidates, getCandidateById, createCandidate, updateCandidate, deleteCandidate } = await import('./candidate.service.js');

describe('Candidate Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getCandidates', () => {
        const mockCandidates = [
            {
                id: 1,
                job_id: 101,
                job_postings: { title: 'Developer' },
                name: 'Alice',
                email: 'alice@example.com',
                phone: '1234567890',
                status: 'New',
                created_at: new Date(),
                resume_url: 'http://example.com/resume.pdf',
                education_history: [{ school: 'MIT' }],
                candidate_evaluations: [{
                    id: 1,
                    overall_score: 85,
                    recommendation: 'Hire',
                    summary: 'Good',
                    strengths: [],
                    weaknesses: [],
                    skills_match: 80,
                    experience_match: 80,
                    education_match: 90
                }]
            },
            {
                id: 2,
                job_id: 102,
                job_postings: { title: 'Designer' },
                name: 'Bob',
                email: 'bob@example.com',
                status: 'Interview',
                created_at: new Date(),
                education_history: [{ school: 'Stanford' }],
                candidate_evaluations: []
            }
        ];

        test('should return paginated candidates with filters', async () => {
            mockPrisma.candidates.count.mockResolvedValue(2);
            mockPrisma.candidates.findMany.mockResolvedValue(mockCandidates);

            const result = await getCandidates({ status: 'New' }, 1, 10, 1);

            expect(mockPrisma.candidates.count).toHaveBeenCalledWith(expect.objectContaining({
                where: expect.objectContaining({ status: 'New' })
            }));
            expect(mockPrisma.candidates.findMany).toHaveBeenCalled();
            expect(result.data).toHaveLength(2);
            expect(result.pagination.total).toBe(2);
            expect(result.data[0].name).toBe('Alice');
            expect(result.data[0].jobTitle).toBe('Developer');
        });

        test('should filter by college (in-memory)', async () => {
            mockPrisma.candidates.findMany.mockResolvedValue(mockCandidates);

            const result = await getCandidates({ college: 'mit' }, 1, 10, 1);

            expect(mockPrisma.candidates.findMany).toHaveBeenCalled(); // No count called for in-memory filter
            expect(result.data).toHaveLength(1);
            expect(result.data[0].name).toBe('Alice');
            expect(result.pagination.total).toBe(1);
        });

        test('should transform aliyun resume url', async () => {
            const aliyunCandidate = {
                ...mockCandidates[0],
                resume_url: 'https://oss.aliyuncs.com/resume.pdf'
            };
            mockPrisma.candidates.count.mockResolvedValue(1);
            mockPrisma.candidates.findMany.mockResolvedValue([aliyunCandidate]);

            const result = await getCandidates({}, 1, 10, 999);

            expect(result.data[0].resumeUrl).toContain('/api/recruitment/candidates/1/resume?auth_user_id=999');
        });
    });

    describe('getCandidateById', () => {
        test('should return candidate by id', async () => {
            const mockCandidate = { id: 1, name: 'Alice' };
            mockPrisma.candidates.findUnique.mockResolvedValue(mockCandidate);

            const result = await getCandidateById(1);

            expect(mockPrisma.candidates.findUnique).toHaveBeenCalledWith({
                where: { id: 1 }
            });
            expect(result).toEqual(mockCandidate);
        });
    });

    describe('createCandidate', () => {
        test('should create candidate and log action', async () => {
            const input = {
                name: 'Charlie',
                email: 'charlie@example.com',
                job_id: '101'
            };
            const createdCandidate = { id: 3, ...input, status: 'New', resume_url: null };
            mockPrisma.candidates.create.mockResolvedValue(createdCandidate);

            const user = { id: 1, name: 'Admin', ip: '127.0.0.1' };
            const result = await createCandidate(input, user);

            expect(mockPrisma.candidates.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    name: 'Charlie',
                    job_postings: { connect: { id: 101 } }
                })
            });
            expect(mockLogAction).toHaveBeenCalledWith(
                1, 'Admin', 'Create', 'Candidate', '3', expect.stringContaining('Charlie'), '127.0.0.1'
            );
            expect(result).toEqual(createdCandidate);
        });

        test('should transform aliyun resume url on create', async () => {
            const input = {
                name: 'Dave',
                resume_url: 'https://oss.aliyuncs.com/resume.pdf'
            };
            const createdCandidate = { id: 4, ...input };
            mockPrisma.candidates.create.mockResolvedValue(createdCandidate);

            const user = { id: 99, name: 'Recruiter' };
            const result = await createCandidate(input, user);

            expect(result.resume_url).toContain('/api/recruitment/candidates/4/resume?auth_user_id=99');
        });
    });

    describe('updateCandidate', () => {
        test('should update candidate and log action', async () => {
            const input = { name: 'Alice', status: 'Hired' };
            const updatedCandidate = { id: 1, name: 'Alice', status: 'Hired' };
            mockPrisma.candidates.update.mockResolvedValue(updatedCandidate);

            const user = { id: 1, name: 'Admin' };
            const result = await updateCandidate(1, input, user);

            expect(mockPrisma.candidates.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: expect.objectContaining({ status: 'Hired', name: 'Alice' })
            });
            expect(mockLogAction).toHaveBeenCalledWith(
                1, 'Admin', 'Update', 'Candidate', '1', expect.stringContaining('Alice'), undefined
            );
            expect(result).toEqual(updatedCandidate);
        });

        test('should transform aliyun resume url on update', async () => {
            const input = { resume_url: 'https://oss.aliyuncs.com/new-resume.pdf', name: 'Alice' };
            const updatedCandidate = { id: 1, ...input };
            mockPrisma.candidates.update.mockResolvedValue(updatedCandidate);

            const user = { id: 99, name: 'Recruiter' };
            const result = await updateCandidate(1, input, user);

            expect(result.resume_url).toContain('/api/recruitment/candidates/1/resume?auth_user_id=99');
        });

        test('should handle partial updates and default user', async () => {
            const input = { age: '25', gender: 'Female' };
            const updatedCandidate = { id: 1, name: 'Alice', age: 25, gender: 'Female' };
            mockPrisma.candidates.update.mockResolvedValue(updatedCandidate);

            const _result = await updateCandidate(1, input); // No user provided

            expect(mockPrisma.candidates.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: expect.objectContaining({ age: 25, gender: 'Female' })
            });
            expect(mockLogAction).toHaveBeenCalledWith(
                'system', 'System', 'Update', 'Candidate', '1', expect.any(String), undefined
            );
        });
    });

    describe('getCandidates edge cases', () => {
        test('should filter by other criteria', async () => {
            mockPrisma.candidates.count.mockResolvedValue(1);
            mockPrisma.candidates.findMany.mockResolvedValue([]);

            await getCandidates({ 
                jobId: '101', 
                name: 'Alice', 
                skills: 'React', 
                minScore: '80' 
            }, 1, 10, 1);

            expect(mockPrisma.candidates.count).toHaveBeenCalledWith({
                where: {
                    job_id: 101,
                    OR: [
                        { name: { contains: 'Alice' } },
                        { email: { contains: 'Alice' } },
                        { phone: { contains: 'Alice' } },
                        { skills: { contains: 'Alice' } }
                    ],
                    skills: { contains: 'React' },
                    candidate_evaluations: {
                        some: { overall_score: { gte: 80 } }
                    }
                }
            });
        });

        test('should handle college filtering with no education history', async () => {
            const candidates = [
                { id: 1, education_history: null },
                { id: 2, education_history: 'not an array' }
            ];
            mockPrisma.candidates.findMany.mockResolvedValue(candidates);

            const result = await getCandidates({ college: 'MIT' }, 1, 10, 1);
            expect(result.data).toHaveLength(0);
        });
    });

    describe('deleteCandidate', () => {
        test('should delete candidate and log action', async () => {
            mockPrisma.candidates.delete.mockResolvedValue({ id: 1 });

            const user = { id: 1, name: 'Admin' };
            await deleteCandidate(1, user);

            expect(mockPrisma.candidates.delete).toHaveBeenCalledWith({
                where: { id: 1 }
            });
            expect(mockLogAction).toHaveBeenCalled();
        });
    });
});
