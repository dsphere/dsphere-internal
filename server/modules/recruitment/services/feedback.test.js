
import { jest } from '@jest/globals';

const mockPrisma = {
    $queryRaw: jest.fn(),
    interviews: {
        update: jest.fn(),
    },
    interview_feedback: {
        findMany: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
    }
};

const mockLogAction = jest.fn();

jest.unstable_mockModule('../../../utils/prisma.js', () => ({
    default: mockPrisma,
}));

jest.unstable_mockModule('../../../auditService.js', () => ({
    logAction: mockLogAction,
}));

const { createInterviewFeedback, getInterviewFeedback, getCandidateFeedback, updateInterviewFeedback, deleteInterviewFeedback } = await import('./feedback.service.js');

describe('Feedback Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('createInterviewFeedback', () => {
        test('should create feedback using raw query and update interview status', async () => {
            const input = {
                interviewId: '1',
                candidateId: '10',
                result: 'Pass',
                rating: '5',
                feedback: 'Great',
                strengths: 'Tech',
                weaknesses: 'None'
            };
            const user = { id: 20, name: 'Bob', ip: '127.0.0.1' };

            // Mock first queryRaw (INSERT) - usually returns metadata, but code ignores it
            mockPrisma.$queryRaw.mockResolvedValueOnce(undefined);
            
            // Mock second queryRaw (SELECT)
            const createdFeedback = { id: 100, ...input };
            mockPrisma.$queryRaw.mockResolvedValueOnce([createdFeedback]);

            mockPrisma.interviews.update.mockResolvedValue({ id: 1, status: 'Completed' });

            const result = await createInterviewFeedback(input, user);

            // Verify INSERT query arguments
            expect(mockPrisma.$queryRaw).toHaveBeenNthCalledWith(1, 
                expect.anything(), // Template strings array
                1, // interviewId
                20, // interviewerId
                10, // candidateId
                'Pass', // result
                5, // rating
                'Great', // feedback
                'Tech', // strengths
                'None' // weaknesses
            );

            // Verify SELECT query
            expect(mockPrisma.$queryRaw).toHaveBeenNthCalledWith(2, expect.anything());

            // Verify interview update
            expect(mockPrisma.interviews.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: { status: 'Completed' }
            });

            // Verify audit log
            expect(mockLogAction).toHaveBeenCalledWith(
                20, 'Bob', 'Create', 'InterviewFeedback', '100', expect.stringContaining('Submitted feedback'), '127.0.0.1'
            );

            expect(result).toEqual(createdFeedback);
        });

        test('should throw error if user id is missing', async () => {
            const input = { interviewId: 1 };
            const user = {}; // No id

            await expect(createInterviewFeedback(input, user)).rejects.toThrow('Interviewer ID is required');
        });

        test('should handle optional fields as null', async () => {
             const input = {
                interviewId: '1',
                candidateId: '10',
                result: 'Fail'
                // Missing rating, feedback, etc.
            };
            const user = { id: 20 };

            mockPrisma.$queryRaw.mockResolvedValueOnce(undefined);
            mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: 101 }]);

            await createInterviewFeedback(input, user);

            expect(mockPrisma.$queryRaw).toHaveBeenNthCalledWith(1,
                expect.anything(),
                1, 20, 10, 'Fail',
                null, null, null, null // Expect nulls for optional fields
            );
        });
    });

    describe('getInterviewFeedback', () => {
        test('should return feedback for interview', async () => {
            const mockFeedback = [{ id: 1, result: 'Pass' }];
            mockPrisma.interview_feedback.findMany.mockResolvedValue(mockFeedback);

            const result = await getInterviewFeedback(1);

            expect(mockPrisma.interview_feedback.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: { interview_id: 1 },
                include: expect.objectContaining({ interviewers: expect.any(Object) })
            }));
            expect(result).toEqual(mockFeedback);
        });
    });

    describe('getCandidateFeedback', () => {
        test('should return feedback for candidate', async () => {
            const mockFeedback = [{ id: 1, result: 'Pass' }];
            mockPrisma.interview_feedback.findMany.mockResolvedValue(mockFeedback);

            const result = await getCandidateFeedback(10);

            expect(mockPrisma.interview_feedback.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: { candidate_id: 10 }
            }));
            expect(result).toEqual(mockFeedback);
        });
    });

    describe('updateInterviewFeedback', () => {
        test('should update feedback and log action', async () => {
            const input = { result: 'Pass', rating: '4' };
            const updatedFeedback = { id: 1, ...input };
            mockPrisma.interview_feedback.update.mockResolvedValue(updatedFeedback);

            const user = { id: 20, name: 'Bob' };
            const result = await updateInterviewFeedback(1, input, user);

            expect(mockPrisma.interview_feedback.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: expect.objectContaining({
                    result: 'Pass',
                    rating: 4
                })
            });
            expect(mockLogAction).toHaveBeenCalled();
            expect(result).toEqual(updatedFeedback);
        });

        test('should handle null values in update', async () => {
            const input = { result: 'Fail', feedback: '' }; // Empty feedback
            mockPrisma.interview_feedback.update.mockResolvedValue({ id: 1 });

            await updateInterviewFeedback(1, input, { id: 20 });

            expect(mockPrisma.interview_feedback.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: expect.objectContaining({
                    feedback: null
                })
            });
        });
    });

    describe('deleteInterviewFeedback', () => {
        test('should delete feedback and log action', async () => {
            mockPrisma.interview_feedback.delete.mockResolvedValue({ id: 1 });

            const user = { id: 20, name: 'Bob' };
            await deleteInterviewFeedback(1, user);

            expect(mockPrisma.interview_feedback.delete).toHaveBeenCalledWith({
                where: { id: 1 }
            });
            expect(mockLogAction).toHaveBeenCalled();
        });
    });
});
