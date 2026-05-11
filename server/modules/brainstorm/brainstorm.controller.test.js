import { jest } from '@jest/globals';

const mockGetIdeas = jest.fn();
const mockCreateIdea = jest.fn();
const mockUpdateIdea = jest.fn();
const mockVoteIdea = jest.fn();
const mockDeleteIdea = jest.fn();

jest.unstable_mockModule('./brainstorm.service.js', () => ({
    getIdeas: mockGetIdeas,
    createIdea: mockCreateIdea,
    updateIdea: mockUpdateIdea,
    voteIdea: mockVoteIdea,
    deleteIdea: mockDeleteIdea
}));

const { getIdeas, createIdea, updateIdea, voteIdea, deleteIdea } = await import('./brainstorm.controller.js');

describe('Brainstorm Controller', () => {
    let req, res, next;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            body: {},
            params: {},
            headers: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis(),
            send: jest.fn()
        };
        next = jest.fn();
    });

    describe('getIdeas', () => {
        test('should return ideas', async () => {
            const ideas = [{ id: '1' }];
            mockGetIdeas.mockResolvedValue(ideas);

            await getIdeas(req, res, next);

            expect(mockGetIdeas).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith(ideas);
        });

        test('should handle error', async () => {
            const error = new Error('Fail');
            mockGetIdeas.mockRejectedValue(error);

            await getIdeas(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });
    });

    describe('createIdea', () => {
        test('should create idea', async () => {
            req.body = { title: 'New' };
            req.headers['x-user-id'] = '1';
            req.headers['x-user-name'] = 'User';

            mockCreateIdea.mockResolvedValue({ id: '1' });

            await createIdea(req, res, next);

            expect(mockCreateIdea).toHaveBeenCalledWith({
                title: 'New',
                author_id: 1,
                author_name: 'User'
            });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalled();
        });
    });

    describe('updateIdea', () => {
        test('should update idea', async () => {
            req.params.id = '1';
            req.body = { title: 'Updated' };
            req.headers['x-user-id'] = '1';

            mockUpdateIdea.mockResolvedValue({ id: '1', title: 'Updated' });

            await updateIdea(req, res, next);

            expect(mockUpdateIdea).toHaveBeenCalledWith('1', { title: 'Updated' }, 1);
            expect(res.json).toHaveBeenCalled();
        });
    });

    describe('voteIdea', () => {
        test('should vote', async () => {
            req.params.id = '1';
            req.headers['x-user-id'] = '1';
            mockVoteIdea.mockResolvedValue({ voted: true });

            await voteIdea(req, res, next);

            expect(mockVoteIdea).toHaveBeenCalledWith('1', 1);
            expect(res.json).toHaveBeenCalledWith({ voted: true });
        });

        test('should 401 if no user header', async () => {
            await voteIdea(req, res, next);
            expect(res.status).toHaveBeenCalledWith(401);
        });
    });

    describe('deleteIdea', () => {
        test('should delete', async () => {
            req.params.id = '1';
            req.headers['x-user-id'] = '1';

            await deleteIdea(req, res, next);

            expect(mockDeleteIdea).toHaveBeenCalledWith('1', 1);
            expect(res.status).toHaveBeenCalledWith(204);
        });
    });
});
