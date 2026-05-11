import express from 'express';
import * as notificationController from './notification.controller.js';

const router = express.Router();

/**
 * GET /api/notifications
 * Get all notifications for the current user
 * Query params: unreadOnly (boolean)
 */
router.get('/', notificationController.getNotifications);

/**
 * GET /api/notifications/unread-count
 * Get count of unread notifications for the current user
 */
router.get('/unread-count', notificationController.getUnreadCount);

/**
 * PUT /api/notifications/:id/read
 * Mark a notification as read
 */
router.put('/:id/read', notificationController.markAsRead);

/**
 * PUT /api/notifications/read-all
 * Mark all notifications as read for the current user
 */
router.put('/read-all', notificationController.markAllAsRead);

/**
 * DELETE /api/notifications/:id
 * Delete a notification
 */
router.delete('/:id', notificationController.deleteNotification);

/**
 * DELETE /api/notifications
 * Delete all notifications
 */
router.delete('/', notificationController.deleteAll);

export default router;
