
import { jest } from '@jest/globals';

const mockPrisma = {
    $queryRaw: jest.fn(),
    interviews: {
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn(),
        delete: jest.fn(),
    },
};

const mockLogAction = jest.fn();
const mockNotifyInterviewAssignment = jest.fn();

jest.unstable_mockModule('../../../utils/prisma.js', () => ({
    default: mockPrisma,
}));

jest.unstable_mockModule('../../../auditService.js', () => ({
    logAction: mockLogAction,
}));

jest.unstable_mockModule('../recruitment.notifications.js', () => ({
    notifyInterviewAssignment: mockNotifyInterviewAssignment,
}));

const { getMyInterviews, getCandidateInterviews, createInterview, updateInterview, deleteInterview } = await import('./interview.service.js');

describe('Interview Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getMyInterviews', () => {
        const mockInterviewsRaw = [
            {
                id: 1,
                candidate_id: 10,
                candidate_name: 'Alice',
                scheduled_at: new Date('2023-10-27T10:00:00Z'),
                type: 'Video',
                interviewer_name: 'Bob',
                interviewer_id: 20,
                status: 'Scheduled',
                feedback_text: 'Great',
                feedback_rating: 5,
                feedback_result: 'Pass',
                duration_minutes: 60,
                comments: 'Notes'
            }
        ];

        test('should return formatted interviews from raw query', async () => {
            mockPrisma.$queryRaw.mockResolvedValue(mockInterviewsRaw);

            const result = await getMyInterviews(20);

            expect(mockPrisma.$queryRaw).toHaveBeenCalled();
            expect(result).toHaveLength(1);
            expect(result[0].candidateName).toBe('Alice');
            expect(result[0].rating).toBe(5);
        });

        test('should handle sparse data in raw query', async () => {
             const sparseRaw = [{
                id: 2,
                candidate_id: 11,
                scheduled_at: null, // Missing date
                candidate_name: null, // Missing name
                interviewer_name: null,
                feedback: 'fb', // Fallback for feedback_text
                rating: 3
             }];
             mockPrisma.$queryRaw.mockResolvedValue(sparseRaw);

             const result = await getMyInterviews(20);

             expect(result[0].interviewDate).toBe('');
             expect(result[0].candidateName).toBe('');
             expect(result[0].interviewer).toBe('');
             expect(result[0].feedback).toBe('fb');
        });

        test('should fallback to findMany on raw query error', async () => {
            mockPrisma.$queryRaw.mockRejectedValue(new Error('Column not found'));
            
            const mockInterviewsFallback = [
                {
                    id: 1,
                    candidate_id: 10,
                    candidates: { name: 'Alice' },
                    users: { name: 'Bob' },
                    scheduled_at: new Date('2023-10-27T10:00:00Z'),
                    type: 'Video',
                    interviewer_id: 20,
                    status: 'Scheduled',
                    feedback: 'Great',
                    rating: 5,
                    duration_minutes: 60
                }
            ];
            mockPrisma.interviews.findMany.mockResolvedValue(mockInterviewsFallback);

            const result = await getMyInterviews(20);

            expect(mockPrisma.$queryRaw).toHaveBeenCalled();
            expect(mockPrisma.interviews.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: { interviewer_id: 20 }
            }));
            expect(result).toHaveLength(1);
            expect(result[0].candidateName).toBe('Alice');
        });

        test('should handle sparse data in fallback', async () => {
            mockPrisma.$queryRaw.mockRejectedValue(new Error('Error'));
            const sparseFallback = [{
                id: 2,
                candidate_id: 11,
                scheduled_at: null,
                candidates: null,
                users: null
            }];
            mockPrisma.interviews.findMany.mockResolvedValue(sparseFallback);

            const result = await getMyInterviews(20);

            expect(result[0].candidateName).toBe('');
            expect(result[0].interviewer).toBe('');
            expect(result[0].interviewDate).toBe('');
        });
    });

    describe('getCandidateInterviews', () => {
        test('should return formatted interviews for candidate', async () => {
            const mockInterviews = [
                {
                    id: 1,
                    candidate_id: 10,
                    candidates: { name: 'Alice' },
                    users: { name: 'Bob' },
                    scheduled_at: new Date('2023-10-27T10:00:00Z'),
                    type: 'Video',
                    interviewer_id: 20,
                    status: 'Scheduled'
                }
            ];
            mockPrisma.interviews.findMany.mockResolvedValue(mockInterviews);

            const result = await getCandidateInterviews(10);

            expect(mockPrisma.interviews.findMany).toHaveBeenCalledWith(expect.objectContaining({
                where: { candidate_id: 10 }
            }));
            expect(result).toHaveLength(1);
            expect(result[0].candidateName).toBe('Alice');
        });

        test('should handle sparse data for candidate interviews', async () => {
             const mockInterviews = [{
                id: 1,
                candidate_id: 10,
                scheduled_at: null,
                candidates: null,
                users: null
             }];
             mockPrisma.interviews.findMany.mockResolvedValue(mockInterviews);

             const result = await getCandidateInterviews(10);

             expect(result[0].candidateName).toBe('');
             expect(result[0].interviewer).toBe('');
             expect(result[0].interviewDate).toBe('');
        });
    });

    describe('createInterview', () => {
        test('should create interview, log action, and notify', async () => {
            const input = {
                candidateId: 10,
                candidateName: 'Alice',
                interviewDate: '2023-10-27',
                interviewTime: '10:00',
                type: 'Video',
                interviewerIds: [20, 21]
            };
            const createdInterview = { id: 1, ...input };
            mockPrisma.interviews.create.mockResolvedValue(createdInterview);

            const user = { id: 20, name: 'Bob' };
            const result = await createInterview(input, user);

            expect(mockPrisma.interviews.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    candidate_id: 10,
                    type: 'Video',
                    interviewer_id: 20,
                    interviewers: [20, 21]
                })
            });
            expect(mockLogAction).toHaveBeenCalled();
            expect(mockNotifyInterviewAssignment).toHaveBeenCalled();
            expect(result).toEqual(createdInterview);
        });

        test('should use first interviewer id as primary if user id not provided', async () => {
             const input = {
                candidateId: 10,
                interviewerIds: [25, 26]
            };
            mockPrisma.interviews.create.mockResolvedValue({ id: 1 });

            await createInterview(input, null); // No user

            expect(mockPrisma.interviews.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    interviewer_id: 25
                })
            });
        });

        test('should handle notification error gracefully', async () => {
            const input = { candidateId: 10, interviewerIds: [20] };
            mockPrisma.interviews.create.mockResolvedValue({ id: 1 });
            mockNotifyInterviewAssignment.mockRejectedValue(new Error('Email failed'));

            await createInterview(input, { id: 20 });
            
            // Should not throw
            expect(mockNotifyInterviewAssignment).toHaveBeenCalled();
        });

        test('should map On-site type correctly', async () => {
             const input = {
                candidateId: 10,
                type: 'On-site',
                interviewerIds: [20]
            };
            mockPrisma.interviews.create.mockResolvedValue({ id: 1 });

            await createInterview(input, { id: 20 });

            expect(mockPrisma.interviews.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    type: 'On_site'
                })
            });
        });
    });

    describe('updateInterview', () => {
        test('should update interview and log action', async () => {
            const input = { status: 'Completed', rating: 5 };
            const updatedInterview = { id: 1, status: 'Completed', rating: 5 };
            mockPrisma.interviews.update.mockResolvedValue(updatedInterview);

            const user = { id: 20, name: 'Bob' };
            const result = await updateInterview(1, input, user);

            expect(mockPrisma.interviews.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: expect.objectContaining({ status: 'Completed', rating: 5 })
            });
            expect(mockLogAction).toHaveBeenCalled();
            expect(result).toEqual(updatedInterview);
        });
        
        test('should update interviewers if provided', async () => {
            const input = { interviewerIds: [22] };
            mockPrisma.interviews.update.mockResolvedValue({ id: 1 });
            
            await updateInterview(1, input, { id: 20 });
            
            expect(mockPrisma.interviews.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: expect.objectContaining({
                    interviewers: [22],
                    interviewer_id: 22
                })
            });
        });

        test('should update scheduled date and comments', async () => {
            const input = { 
                interviewDate: '2023-12-01', 
                interviewTime: '14:00',
                comments: 'Rescheduled'
            };
            mockPrisma.interviews.update.mockResolvedValue({ id: 1 });

            await updateInterview(1, input, { id: 20 });

            expect(mockPrisma.interviews.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: expect.objectContaining({
                    scheduled_at: new Date('2023-12-01T14:00:00'),
                    comments: 'Rescheduled'
                })
            });
        });

        test('should set comments to null if empty string provided', async () => {
            const input = { comments: '' };
            mockPrisma.interviews.update.mockResolvedValue({ id: 1 });

            await updateInterview(1, input, { id: 20 });

            expect(mockPrisma.interviews.update).toHaveBeenCalledWith({
                where: { id: 1 },
                data: expect.objectContaining({
                    comments: null
                })
            });
        });
    });

    describe('deleteInterview', () => {
        test('should delete interview and log action', async () => {
            mockPrisma.interviews.findUnique.mockResolvedValue({ id: 1, candidates: { name: 'Alice' } });
            mockPrisma.interviews.delete.mockResolvedValue({ id: 1 });

            const user = { id: 20, name: 'Bob' };
            await deleteInterview(1, user);

            expect(mockPrisma.interviews.delete).toHaveBeenCalledWith({
                where: { id: 1 }
            });
            expect(mockLogAction).toHaveBeenCalledWith(
                20, 'Bob', 'Delete', 'Interview', '1', expect.stringContaining('Alice'), undefined
            );
        });

        test('should handle unknown candidate name in delete log', async () => {
            mockPrisma.interviews.findUnique.mockResolvedValue(null); // Interview not found or no candidate
            mockPrisma.interviews.delete.mockResolvedValue({ id: 1 });

            const user = { id: 20, name: 'Bob' };
            await deleteInterview(1, user);

            expect(mockLogAction).toHaveBeenCalledWith(
                20, 'Bob', 'Delete', 'Interview', '1', expect.stringContaining('unknown'), undefined
            );
        });
    });

    describe('createInterview defaults', () => {
        test('should use default status and duration', async () => {
             const input = {
                candidateId: 10,
                // No status, no duration
                type: 'Phone',
                interviewerIds: [20]
            };
            mockPrisma.interviews.create.mockResolvedValue({ id: 1 });

            await createInterview(input, { id: 20 });

            expect(mockPrisma.interviews.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    status: 'Scheduled',
                    duration_minutes: 30
                })
            });
        });
    });
});
