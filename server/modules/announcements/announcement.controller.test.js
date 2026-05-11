
import { jest } from '@jest/globals';

const mockService = {
    getAll: jest.fn(),
    getActive: jest.fn(),
    getById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
};

jest.unstable_mockModule('./announcement.service.js', () => ({
    default: mockService
}));

const { default: announcementController } = await import('./announcement.controller.js');

describe('Announcement Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            params: {},
            body: {},
            headers: {},
            user: { id: 123 },
            auth: { userId: null, pageAccess: [] }
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis(),
            send: jest.fn()
        };
    });

    describe('getAll', () => {
        it('should return announcements when user has ANNOUNCEMENTS READ', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_READ'];
            mockService.getAll.mockResolvedValue([{ id: 1 }]);

            await announcementController.getAll(req, res);

            expect(mockService.getAll).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
        });

        it('should return 403 without permission', async () => {
            await announcementController.getAll(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith({ error: 'Access denied. Announcements read permission required.' });
        });

        it('should handle errors', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_READ'];
            mockService.getAll.mockRejectedValue(new Error('DB Error'));
            await announcementController.getAll(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch announcements' });
        });
    });

    describe('getActive', () => {
        it('should return active announcements', async () => {
            mockService.getActive.mockResolvedValue([{ id: 1 }]);
            await announcementController.getActive(req, res);
            expect(mockService.getActive).toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
        });

        it('should handle errors', async () => {
            mockService.getActive.mockRejectedValue(new Error('DB Error'));
            await announcementController.getActive(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch active announcements' });
        });
    });

    describe('getById', () => {
        it('should return announcement when user has READ', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_READ'];
            req.params.id = '1';
            mockService.getById.mockResolvedValue({ id: 1 });

            await announcementController.getById(req, res);

            expect(mockService.getById).toHaveBeenCalledWith('1');
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should return 404 if not found', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_READ'];
            req.params.id = '1';
            mockService.getById.mockResolvedValue(null);

            await announcementController.getById(req, res);

            expect(res.status).toHaveBeenCalledWith(404);
            expect(res.json).toHaveBeenCalledWith({ error: 'Announcement not found' });
        });

        it('should return 403 without permission', async () => {
            req.params.id = '1';
            await announcementController.getById(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });

        it('should handle errors', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_READ'];
            req.params.id = '1';
            mockService.getById.mockRejectedValue(new Error('DB Error'));
            await announcementController.getById(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch announcement' });
        });
    });

    describe('create', () => {
        it('should create announcement when user has EDIT', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_EDIT'];
            req.body = { title: 'New' };
            mockService.create.mockResolvedValue({ id: 1 });

            await announcementController.create(req, res);

            expect(mockService.create).toHaveBeenCalledWith({
                title: 'New',
                createdBy: 123
            });
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should return 403 without permission', async () => {
            await announcementController.create(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });

        it('should handle errors', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_EDIT'];
            mockService.create.mockRejectedValue(new Error('DB Error'));
            await announcementController.create(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to create announcement' });
        });
    });

    describe('update', () => {
        it('should update announcement when user has EDIT', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_EDIT'];
            req.params.id = '1';
            req.body = { title: 'Updated' };
            mockService.update.mockResolvedValue({ id: 1 });

            await announcementController.update(req, res);

            expect(mockService.update).toHaveBeenCalledWith('1', { title: 'Updated' });
            expect(res.json).toHaveBeenCalledWith({ id: 1 });
        });

        it('should return 403 without permission', async () => {
            req.params.id = '1';
            await announcementController.update(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });

        it('should handle errors', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_EDIT'];
            req.params.id = '1';
            mockService.update.mockRejectedValue(new Error('DB Error'));
            await announcementController.update(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to update announcement' });
        });
    });

    describe('delete', () => {
        it('should delete announcement when user has DELETE', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_DELETE'];
            req.params.id = '1';
            mockService.delete.mockResolvedValue();

            await announcementController.delete(req, res);

            expect(mockService.delete).toHaveBeenCalledWith('1');
            expect(res.status).toHaveBeenCalledWith(204);
            expect(res.send).toHaveBeenCalled();
        });

        it('should return 403 without permission', async () => {
            req.params.id = '1';
            await announcementController.delete(req, res);
            expect(res.status).toHaveBeenCalledWith(403);
        });

        it('should handle errors', async () => {
            req.auth.pageAccess = ['API_ANNOUNCEMENTS_DELETE'];
            req.params.id = '1';
            mockService.delete.mockRejectedValue(new Error('DB Error'));
            await announcementController.delete(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete announcement' });
        });
    });
});
