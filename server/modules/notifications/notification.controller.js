import * as notificationService from './notification.service.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

/**
 * Get all notifications for the current user
 * Query params: unreadOnly (boolean)
 */
export const getNotifications = async (req, res) => {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        if (req.query.page != null && isNaN(parseInt(req.query.page))) {
            return res.status(400).json({ error: 'Invalid page parameter' });
        }
        if (req.query.limit != null && isNaN(parseInt(req.query.limit))) {
            return res.status(400).json({ error: 'Invalid limit parameter' });
        }

        const unreadOnly = req.query.unreadOnly === 'true';
        const tenantId = tenantIdFromReq(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context required' });
        }
        const notifications = await notificationService.getUserNotifications(userId, unreadOnly, tenantId);

        res.json(notifications);
    } catch (error) {
        console.error('Error fetching notifications:', error);
        res.status(500).json({ error: 'Failed to fetch notifications' });
    }
};

/**
 * Get count of unread notifications for the current user
 */
export const getUnreadCount = async (req, res) => {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const tenantId = tenantIdFromReq(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context required' });
        }
        const summary = await notificationService.getUnreadSummary(userId, tenantId);
        res.json({
            count: summary.count,
            latest_unread: summary.latestUnread
        });
    } catch (error) {
        console.error('Error fetching unread count:', error);
        res.status(500).json({ error: 'Failed to fetch unread count' });
    }
};

/**
 * Mark a notification as read
 */
export const markAsRead = async (req, res) => {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const notificationId = parseInt(req.params.id);
        if (isNaN(notificationId)) {
            return res.status(400).json({ error: 'Invalid notification ID' });
        }
        const tenantId = tenantIdFromReq(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context required' });
        }
        await notificationService.markAsRead(notificationId, userId, tenantId);

        res.json({ success: true });
    } catch (error) {
        console.error('Error marking notification as read:', error);
        res.status(500).json({ error: 'Failed to mark notification as read' });
    }
};

/**
 * Mark all notifications as read for the current user
 */
export const markAllAsRead = async (req, res) => {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const tenantId = tenantIdFromReq(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context required' });
        }
        await notificationService.markAllAsRead(userId, tenantId);
        res.json({ success: true });
    } catch (error) {
        console.error('Error marking all notifications as read:', error);
        res.status(500).json({ error: 'Failed to mark all notifications as read' });
    }
};

/**
 * Delete a notification
 */
export const deleteNotification = async (req, res) => {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const notificationId = parseInt(req.params.id);
        if (isNaN(notificationId)) {
            return res.status(400).json({ error: 'Invalid notification ID' });
        }
        const tenantId = tenantIdFromReq(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context required' });
        }
        await notificationService.deleteNotification(notificationId, userId, tenantId);

        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting notification:', error);
        res.status(500).json({ error: 'Failed to delete notification' });
    }
};

/**
 * Delete all notifications
 */
export const deleteAll = async (req, res) => {
    try {
        const userId = parseInt(req.headers['x-user-id']);
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized' });
        }

        const tenantId = tenantIdFromReq(req);
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context required' });
        }
        await notificationService.deleteAllNotifications(userId, tenantId);

        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting all notifications:', error);
        res.status(500).json({ error: 'Failed to delete all notifications' });
    }
};
