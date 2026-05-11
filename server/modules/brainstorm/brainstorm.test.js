import { jest } from '@jest/globals';

const mockIdeasFindMany = jest.fn();
const mockIdeasFindUnique = jest.fn();
const mockIdeasCreate = jest.fn();
const mockIdeasUpdate = jest.fn();
const mockIdeasDelete = jest.fn();

const mockVotesFindUnique = jest.fn();
const mockVotesCreate = jest.fn();
const mockVotesDelete = jest.fn();
const mockVotesCount = jest.fn();

// Mock PrismaClient constructor
jest.unstable_mockModule('@prisma/client', () => ({
    PrismaClient: jest.fn(() => ({
        brainstorm_ideas: {
            findMany: mockIdeasFindMany,
            findUnique: mockIdeasFindUnique,
            create: mockIdeasCreate,
            update: mockIdeasUpdate,
            delete: mockIdeasDelete
        },
        brainstorm_votes: {
            findUnique: mockVotesFindUnique,
            create: mockVotesCreate,
            delete: mockVotesDelete,
            count: mockVotesCount
        }
    }))
}));

// Mock UUID
jest.unstable_mockModule('uuid', () => ({
    v4: () => 'mock-uuid'
}));

const { getIdeas, createIdea, updateIdea, voteIdea, deleteIdea } = await import('./brainstorm.service.js');

describe('Brainstorm Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getIdeas', () => {
        test('should return ideas with mapped votes', async () => {
            mockIdeasFindMany.mockResolvedValue([
                { id: '1', title: 'Idea 1' },
                { id: '2', title: 'Idea 2' }
            ]);

            mockVotesCount
                .mockResolvedValueOnce(5)
                .mockResolvedValueOnce(0);

            const result = await getIdeas();

            expect(mockIdeasFindMany).toHaveBeenCalled();
            expect(mockVotesCount).toHaveBeenCalledTimes(2);
            expect(result).toHaveLength(2);
            expect(result[0].votes).toBe(5);
            expect(result[1].votes).toBe(0);
        });
    });

    describe('createIdea', () => {
        test('should create idea with correct data', async () => {
            const input = {
                title: 'New Idea',
                description: 'Desc',
                author_id: 1,
                author_name: 'User',
                tags: ['tag1']
            };

            mockIdeasCreate.mockResolvedValue({ ...input, id: 'mock-uuid', created_at: new Date() });

            const result = await createIdea(input);

            expect(mockIdeasCreate).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    title: 'New Idea',
                    author_id: 1,
                    id: 'mock-uuid'
                })
            }));
            expect(result.id).toBe('mock-uuid');
        });
    });

    describe('updateIdea', () => {
        test('should update idea if exists', async () => {
            const id = 'idea-1';
            const input = { title: 'Updated' };

            mockIdeasFindUnique.mockResolvedValue({ id }); // Exists
            mockIdeasUpdate.mockResolvedValue({ id, ...input });

            const result = await updateIdea(id, input, 1);

            expect(mockIdeasFindUnique).toHaveBeenCalledWith({ where: { id } });
            expect(mockIdeasUpdate).toHaveBeenCalledWith(expect.objectContaining({
                where: { id },
                data: expect.objectContaining({ title: 'Updated' })
            }));
            expect(result.title).toBe('Updated');
        });

        test('should throw if idea not found', async () => {
            mockIdeasFindUnique.mockResolvedValue(null);
            await expect(updateIdea('bad-id', {}, 1)).rejects.toThrow('Idea not found');
        });
    });

    describe('voteIdea', () => {
        test('should vote if not voted', async () => {
            mockVotesFindUnique.mockResolvedValue(null); // Not voted
            mockVotesCreate.mockResolvedValue({ id: 'vote-uuid' });

            const result = await voteIdea('idea-1', 1);

            expect(mockVotesFindUnique).toHaveBeenCalled();
            expect(mockVotesCreate).toHaveBeenCalled();
            expect(result.voted).toBe(true);
        });

        test('should unvote if already voted', async () => {
            mockVotesFindUnique.mockResolvedValue({ id: 'vote-1' }); // Voted

            const result = await voteIdea('idea-1', 1);

            expect(mockVotesDelete).toHaveBeenCalled();
            expect(result.voted).toBe(false);
        });
    });

    describe('deleteIdea', () => {
        test('should delete idea if exists', async () => {
            mockIdeasFindUnique.mockResolvedValue({ id: '1' });
            await deleteIdea('1', 1);
            expect(mockIdeasDelete).toHaveBeenCalledWith({ where: { id: '1' } });
        });

        test('should throw if idea not found', async () => {
            mockIdeasFindUnique.mockResolvedValue(null);
            await expect(deleteIdea('bad-id', 1)).rejects.toThrow('Idea not found');
        });
    });
});
