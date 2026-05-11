import { jest } from '@jest/globals';

const mockGetUserNotifications = jest.fn();
const mockGetUnreadSummary = jest.fn();
const mockMarkAsRead = jest.fn();
const mockMarkAllAsRead = jest.fn();
const mockDeleteNotification = jest.fn();
const mockDeleteAllNotifications = jest.fn();

jest.unstable_mockModule('./notification.service.js', () => ({
    getUserNotifications: mockGetUserNotifications,
    getUnreadSummary: mockGetUnreadSummary,
    markAsRead: mockMarkAsRead,
    markAllAsRead: mockMarkAllAsRead,
    deleteNotification: mockDeleteNotification,
    deleteAllNotifications: mockDeleteAllNotifications
}));

const { 
    getNotifications, 
    getUnreadCount, 
    markAsRead, 
    markAllAsRead, 
    deleteNotification, 
    deleteAll 
} = await import('./notification.controller.js');

describe('Notification Controller', () => {
    let req, res;

    beforeEach(() => {
        jest.clearAllMocks();
        req = {
            headers: {
                'x-user-id': '1'
            },
            query: {},
            params: {},
            auth: {}
        };
        res = {
            json: jest.fn(),
            status: jest.fn().mockReturnThis()
        };
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    describe('getNotifications', () => {
        test('should return notifications successfully', async () => {
            const notifications = [{ id: 1, title: 'Test' }];
            mockGetUserNotifications.mockResolvedValue(notifications);

            await getNotifications(req, res);

            expect(mockGetUserNotifications).toHaveBeenCalledWith(1, false, null);
            expect(res.json).toHaveBeenCalledWith(notifications);
        });

        test('should filter unread only', async () => {
            req.query.unreadOnly = 'true';
            mockGetUserNotifications.mockResolvedValue([]);

            await getNotifications(req, res);

            expect(mockGetUserNotifications).toHaveBeenCalledWith(1, true, null);
        });

        test('should return 401 if no user id', async () => {
            req.headers = {};
            await getNotifications(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
            expect(res.json).toHaveBeenCalledWith({ error: 'Unauthorized' });
        });

        test('should handle errors', async () => {
            const error = new Error('Service error');
            mockGetUserNotifications.mockRejectedValue(error);

            await getNotifications(req, res);

            expect(console.error).toHaveBeenCalled();
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch notifications' });
        });
    });

    describe('getUnreadCount', () => {
        test('should return count and latest_unread successfully', async () => {
            mockGetUnreadSummary.mockResolvedValue({
                count: 5,
                latestUnread: { id: 9, title: 'Hi', message: 'There' }
            });

            await getUnreadCount(req, res);

            expect(mockGetUnreadSummary).toHaveBeenCalledWith(1, null);
            expect(res.json).toHaveBeenCalledWith({
                count: 5,
                latest_unread: { id: 9, title: 'Hi', message: 'There' }
            });
        });

        test('should return 401 if no user id', async () => {
            req.headers = {};
            await getUnreadCount(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        test('should handle errors', async () => {
            mockGetUnreadSummary.mockRejectedValue(new Error('Error'));
            await getUnreadCount(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to fetch unread count' });
        });
    });

    describe('markAsRead', () => {
        test('should mark as read successfully', async () => {
            req.params.id = '10';
            
            await markAsRead(req, res);

            expect(mockMarkAsRead).toHaveBeenCalledWith(10, 1, null);
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        test('should return 401 if no user id', async () => {
            req.headers = {};
            await markAsRead(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        test('should handle errors', async () => {
            req.params.id = '10';
            mockMarkAsRead.mockRejectedValue(new Error('Error'));
            
            await markAsRead(req, res);
            
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to mark notification as read' });
        });
    });

    describe('markAllAsRead', () => {
        test('should mark all as read successfully', async () => {
            await markAllAsRead(req, res);

            expect(mockMarkAllAsRead).toHaveBeenCalledWith(1, null);
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        test('should return 401 if no user id', async () => {
            req.headers = {};
            await markAllAsRead(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        test('should handle errors', async () => {
            mockMarkAllAsRead.mockRejectedValue(new Error('Error'));
            await markAllAsRead(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to mark all notifications as read' });
        });
    });

    describe('deleteNotification', () => {
        test('should delete notification successfully', async () => {
            req.params.id = '10';
            
            await deleteNotification(req, res);

            expect(mockDeleteNotification).toHaveBeenCalledWith(10, 1, null);
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        test('should return 401 if no user id', async () => {
            req.headers = {};
            await deleteNotification(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        test('should handle errors', async () => {
            req.params.id = '10';
            mockDeleteNotification.mockRejectedValue(new Error('Error'));
            
            await deleteNotification(req, res);
            
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete notification' });
        });
    });

    describe('deleteAll', () => {
        test('should delete all notifications successfully', async () => {
            await deleteAll(req, res);

            expect(mockDeleteAllNotifications).toHaveBeenCalledWith(1, null);
            expect(res.json).toHaveBeenCalledWith({ success: true });
        });

        test('should return 401 if no user id', async () => {
            req.headers = {};
            await deleteAll(req, res);
            expect(res.status).toHaveBeenCalledWith(401);
        });

        test('should handle errors', async () => {
            mockDeleteAllNotifications.mockRejectedValue(new Error('Error'));
            await deleteAll(req, res);
            expect(res.status).toHaveBeenCalledWith(500);
            expect(res.json).toHaveBeenCalledWith({ error: 'Failed to delete all notifications' });
        });
    });
});
